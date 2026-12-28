const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { itemsById, defaultCatalogs } = require('../data/catalog.js');
const { current } = require('../data/banners.js');

const root = path.join(__dirname, '..');
const context = vm.createContext({});
const mapping = fs.readFileSync(path.join(root, 'data/images.js'), 'utf8');
vm.runInContext(mapping, context);
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/manifest.json'), 'utf8')).assets;

test('the static asset registry points to real relative WebP files with matching checksums', () => {
  for (const entry of manifest) {
    assert.match(entry.path, /^assets\/(characters|weapons|elements)\/[A-Za-z0-9_-]+\.webp$/);
    const expected = `./${entry.path}?v=${entry.sha256.slice(0, 12)}`;
    const urls = entry.type === 'elements' ? context.ELEMENT_IMAGES : context.ITEM_IMAGES;
    assert.equal(urls[entry.name]?.[0], expected);
    const data = fs.readFileSync(path.join(root, entry.path));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF');
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert.equal(data.length, entry.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), entry.sha256);
  }
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const version = createHash('sha256').update(mapping).digest('hex').slice(0, 12);
  assert.ok(index.includes(`src="./data/images.js?v=${version}"`));
});

test('all preset drops have a registered image', () => {
  const pools = [...current.character, current.weapon, current.standard];
  if (current.chronicled) pools.push(current.chronicled);
  const items = new Set(pools.flatMap(pool => Object.values(pool.drops).flat()).map(id => itemsById[id].name));
  for (const name of items) assert.ok(context.ITEM_IMAGES[name]?.length, name);
});

test('7.4 selections have local icons and stay outside current presets', () => {
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const c = vm.createContext({ ITEM_IMAGES: { ...context.ITEM_IMAGES } });
  vm.runInContext(app.slice(app.indexOf('var previewIcons'), app.indexOf('function itemImages')), c);
  for (const [name, group, id] of [
    ['萍末', 'limitedFive', 'character:10000142'],
    ['青枰', 'fourCharacters', 'character:10000144'],
    ['吹葭', 'fiveWeapons', 'weapon:13518'],
    ['金滕之镗', 'fiveWeapons', 'weapon:13519']
  ]) {
    assert.equal(itemsById[id].name, name);
    assert.ok(defaultCatalogs[group].includes(name));
    assert.ok(fs.existsSync(path.join(root, c.ITEM_IMAGES[name][0].split('?')[0])));
    for (const pool of [...current.character, current.weapon, current.standard, current.chronicled].filter(Boolean)) {
      assert.ok(!Object.values(pool.drops).flat().includes(id));
    }
  }
});
