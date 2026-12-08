"""Maintain site WebP images and prepare the whole batch before writing files."""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

try:
    Image = __import__('PIL.Image', fromlist=['Image'])
except ModuleNotFoundError as error:
    if error.name == 'PIL':
        raise RuntimeError('Pillow is required; install it with: python -m pip install Pillow') from error
    raise

ROOT = Path(__file__).resolve().parents[1]
KINDS = {'characters', 'weapons', 'elements'}
NOTE = ('Non-official fan simulator. Game images and character designs belong to their '
        'respective rights holders. Source URLs record provenance, not a grant of license. '
        'Images resized and encoded to WebP for this site.')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def asset_path(entry):
    stem = entry.get('filename') or re.sub(r'[^a-zA-Z0-9_-]', '-', Path(urlparse(entry['urls'][0]).path).stem)
    if not isinstance(stem, str) or not re.fullmatch(r'[a-zA-Z0-9_-]+', stem):
        raise ValueError('Image URL must include a file name: ' + entry['name'])
    return Path('assets') / entry['type'] / (stem + '.webp')


def fetch_image(url):
    last = None
    for attempt in range(2):
        try:
            request = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'image/webp,image/png,image/*;q=0.8'})
            with urlopen(request, timeout=20) as response:
                raw = response.read(5 * 1024 * 1024 + 1)
            if len(raw) > 5 * 1024 * 1024:
                raise ValueError('Image exceeds 5 MB')
            return raw
        except Exception as error:
            last = error
            if attempt == 0:
                time.sleep(1)
    raise last


def download(entry, fetch):
    errors = []
    for url in entry['urls']:
        try:
            with Image.open(io.BytesIO(fetch(url))) as image:
                image.load()
                original = list(image.size)
                image = image.convert('RGBA')
                if crop := entry.get('crop'):
                    if not (0 <= crop[0] < crop[2] <= image.width and 0 <= crop[1] < crop[3] <= image.height):
                        raise ValueError('Crop is outside the source image')
                    image = image.crop(crop)
                image.thumbnail((64, 64) if entry['type'] == 'elements' else (192, 192), Image.Resampling.LANCZOS)
                buffer = io.BytesIO()
                image.save(buffer, 'WEBP', quality=85, method=6)
                encoded = buffer.getvalue()
                return webp_record(entry, url, original, list(image.size), encoded), encoded
        except Exception as error:
            errors.append(f'{url}: {error}')
    raise RuntimeError(entry['name'] + ': ' + '; '.join(errors))


def webp_record(entry, source, original_size, size, data):
    return {**entry, 'path': str(asset_path(entry)), 'source': source,
            'originalSize': original_size, 'size': size, 'bytes': len(data),
            'sha256': digest(data), 'encoding': 'WebP'}


def extract_legacy(root, path, cached):
    legacy = path.with_suffix('.svg')
    if cached.get('path') != str(legacy) or not (root / legacy).is_file():
        return None
    svg = (root / legacy).read_bytes()
    if digest(svg) != cached.get('sha256'):
        return None
    embedded = re.search(rb'href="data:image/webp;base64,([A-Za-z0-9+/=]+)"', svg)
    if not embedded:
        return None
    data = base64.b64decode(embedded[1], validate=True)
    if digest(data) == cached.get('embeddedWebpSha256') and len(data) == cached.get('embeddedWebpBytes'):
        return data
    return None


def json_text(value):
    return json.dumps(value, ensure_ascii=False, indent=2) + '\n'


def sync(root=ROOT, refresh=False, fetch=fetch_image, check=False):
    root = Path(root)
    sources = json.loads((root / 'data/image-sources.json').read_text())
    if not isinstance(sources, list) or not sources:
        raise ValueError('Image source list must be a non-empty array')
    names, paths = set(), set()
    for entry in sources:
        if (not isinstance(entry, dict) or not isinstance(entry.get('name'), str)
                or not entry['name'].strip() or entry.get('type') not in KINDS
                or not isinstance(entry.get('urls'), list) or not entry['urls']):
            raise ValueError('Each image needs a name, a valid type and a list of URLs')
        if 'crop' in entry and (not isinstance(entry['crop'], list) or len(entry['crop']) != 4
                                or not all(type(value) is int for value in entry['crop'])):
            raise ValueError('Crop needs four integer coordinates: ' + entry['name'])
        for url in entry['urls']:
            parsed = urlparse(url)
            if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError('Use public HTTPS image URLs: ' + entry['name'])
        key = (entry['type'], entry['name'])
        path = str(asset_path(entry))
        if key in names or path in paths:
            raise ValueError('Duplicate image name or destination: ' + entry['name'])
        names.add(key)
        paths.add(path)

    manifest_path = root / 'assets/manifest.json'
    old = json.loads(manifest_path.read_text()) if manifest_path.exists() else {'assets': []}
    previous = {(item['type'], item['name']): item for item in old['assets']}
    records, pending, payloads = [], [], {}
    migrated = 0
    for entry in sources:
        cached = previous.get((entry['type'], entry['name']))
        path = asset_path(entry)
        if not refresh and cached and all(cached.get(key) == value for key, value in entry.items()):
            if (cached.get('path') == str(path) and (root / path).is_file()
                    and digest((root / path).read_bytes()) == cached.get('sha256')):
                records.append(cached)
                continue
            data = extract_legacy(root, path, cached)
            if data is not None:
                records.append(webp_record(entry, cached['source'], cached['originalSize'], cached['size'], data))
                payloads[str(path)] = data
                migrated += 1
                continue
        pending.append(entry)
    failures = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(download, entry, fetch): entry for entry in pending}
        for future in as_completed(futures):
            try:
                record, data = future.result()
                records.append(record)
                payloads[record['path']] = data
                print('Downloaded:', record['name'], flush=True)
            except Exception as error:
                failures.append(str(error))
    if failures:
        raise RuntimeError('Download failed; no files changed.\n' + '\n'.join(failures))

    records.sort(key=lambda item: (item['type'], item['name']))
    manifest = {'generatedAt': old.get('generatedAt') if records == old['assets'] else datetime.now(timezone.utc).date().isoformat(),
                'note': old.get('note', NOTE), 'assets': records}
    items = {item['name']: ['./' + item['path'] + '?v=' + item['sha256'][:12]]
             for item in records if item['type'] != 'elements'}
    elements = {item['name']: ['./' + item['path'] + '?v=' + item['sha256'][:12]]
                for item in records if item['type'] == 'elements'}
    mapping = ('// Site-hosted optimized images. Source URLs and hashes: assets/manifest.json.\n'
               'var ITEM_IMAGES = ' + json.dumps(items, ensure_ascii=False, indent=2) + ';\n'
               'var ELEMENT_IMAGES = ' + json.dumps(elements, ensure_ascii=False, indent=2) + ';\n')
    payloads['assets/manifest.json'] = json_text(manifest).encode()
    payloads['data/images.js'] = mapping.encode()
    index = root / 'index.html'
    if index.exists():
        version = digest(mapping.encode())[:12]
        html, count = re.subn(r'(src=[\"\']\./data/images\.js)(?:\?[^\"\']*)?([\"\'])',
                              lambda match: match[1] + '?v=' + version + match[2], index.read_text())
        if count != 1:
            raise ValueError('Expected one image mapping script in index.html')
        payloads['index.html'] = html.encode()
    obsolete = {item['path'] for item in old['assets']} - paths
    for path in obsolete:
        if not re.fullmatch(r'assets/(characters|weapons|elements)/[a-zA-Z0-9_-]+\.(?:svg|webp)', path):
            raise ValueError('Unexpected stale asset path: ' + path)
    changes = {path: data for path, data in payloads.items()
               if not (root / path).exists() or (root / path).read_bytes() != data}
    if not check:
        for path, data in changes.items():
            target = root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        for path in obsolete:
            (root / path).unlink(missing_ok=True)
    return {'total': len(records), 'downloaded': len(pending), 'reused': len(sources) - len(pending),
            'migrated': migrated, 'changedFiles': len(changes) + len(obsolete), 'checkedOnly': check}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='Re-download existing images as well')
    parser.add_argument('--check', action='store_true', help='Validate and report without writing files')
    args = parser.parse_args()
    try:
        result = sync(refresh=args.refresh, check=args.check)
        print(json.dumps(result, ensure_ascii=False))
        summary = os.environ.get('GITHUB_STEP_SUMMARY')
        if summary:
            with open(summary, 'a') as stream:
                stream.write(f"## 图片更新\n\n总计 {result['total']} 张，复用 {result['reused']} 张（其中无损迁移 {result['migrated']} 张），下载 {result['downloaded']} 张，变更 {result['changedFiles']} 个文件。\n")
    except Exception as error:
        print(str(error), flush=True)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
