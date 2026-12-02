const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const WishSession = require('../js/session.js');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const catalog = fs.readFileSync(path.join(__dirname, '../data/catalog.js'), 'utf8');
const banners = fs.readFileSync(path.join(__dirname, '../data/banners.js'), 'utf8');
const storageKey = 'test-save';

function harness(entries = []) {
  const elements = new Map();
  const storage = new Map(entries);
  const downloads = [];
  const blobs = new Map();
  const notices = [];
  function id(key) {
    if (!elements.has(key)) {
      elements.set(key, { hidden: true, value: '', addEventListener(type, listener) { this[type] = listener; } });
    }
    return elements.get(key);
  }
  const context = vm.createContext({
    id,
    WishSession,
    currentSave() {
      const save = WishSession.createSave(undefined, Date.parse('2026-12-01'));
      save.catalogs = context.catalogs;
      save.elements = context.elementMap;
      save.modes.character.config = context.config;
      save.modes.character.state = context.wishState;
      return save;
    },
    STORAGE_KEY: storageKey,
    LEGACY_STORAGE_KEY: storageKey + '-legacy',
    activeMode: 'weapon',
    lastBatches: { weapon: ['previous'] },
    pulling: false,
    saveLoadFailed: false,
    unreadableSave: null,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    confirm: () => true,
    sanitizeCatalogs: structuredClone,
    sanitizeElements: structuredClone,
    sanitizeConfig: structuredClone,
    activeChronicled() { return null; },
    syncSettings() { context.settingsSynced = true; },
    updateSelectionPreviews() {},
    switchWishMode(mode, persist) { context.renderedMode = { mode, persist }; },
    showToast(message, tone = 'success') { notices.push({ message, tone }); },
    Blob,
    URL: {
      createObjectURL(blob) {
        const url = 'blob:test-save';
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL(url) { blobs.delete(url); }
    },
    document: {
      createElement(tag) {
        assert.equal(tag, 'a');
        return { click() { downloads.push({ name: this.download, file: blobs.get(this.href) }); } };
      }
    },
    setTimeout(callback) { callback(); }
  });
  vm.runInContext(catalog, context);
  vm.runInContext(banners, context);
  context.config = context.DEFAULT_CONFIG;
  context.wishState = { ...context.DEFAULT_STATE, total: 89, fivePity: 89, guaranteed5: true };
  context.catalogs = context.DEFAULT_CATALOGS;
  context.elementMap = context.DEFAULT_ELEMENTS;
  id('settings-modal').hidden = false;
  const load = app.indexOf('      function readStoredSave()');
  const afterSave = app.indexOf('      function randomUnit()', load);
  context.clone = structuredClone;
  vm.runInContext(app.slice(load, afterSave) + '\nloadData();', context);
  const start = app.indexOf('      function renderSaveRecovery()');
  const end = app.indexOf('      try { animationsEnabled', start);
  vm.runInContext(app.slice(start, end) + '\nbindSaveEvents();', context);
  return { context, id, storage, downloads, notices };
}

async function importFile(h, file) {
  const target = { files: [file], value: 'file' };
  await h.id('backup-import').change({ target });
  assert.equal(target.value, '');
}

test('a complete exported JSON file can be reimported and preserves the previous save', async () => {
  const source = harness();
  source.id('backup-export').click();
  const [{ name, file }] = source.downloads;
  assert.match(name, /^genshin-wish-save-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(file.type, 'application/json');
  const envelope = JSON.parse(await file.text());
  assert.equal(envelope.format, 'teyvat-wish-save');
  assert.equal(envelope.version, 2);
  const expected = JSON.parse(JSON.stringify(source.context.currentSave()));
  assert.deepEqual(envelope.data, expected);

  const destination = harness();
  destination.storage.set(storageKey, 'previous');
  await importFile(destination, file);
  assert.deepEqual(JSON.parse(destination.storage.get(storageKey)), expected);
  assert.equal(destination.storage.get(storageKey + '-before-import'), 'previous');
  assert.equal(destination.context.settingsSynced, true);
  assert.equal(destination.context.wishState.total, expected.modes.character.state.total);
  assert.equal(destination.context.renderedMode.mode, 'weapon');
  assert.equal(destination.context.renderedMode.persist, false);
  assert.deepEqual(Object.keys(destination.context.lastBatches), []);
  assert.equal(destination.id('settings-modal').hidden, false);
  assert.deepEqual(destination.notices.at(-1), { message: '存档已导入，四池数据已更新', tone: 'success' });
});

test('import continues to accept legacy saves without an envelope', async () => {
  const h = harness();
  const data = { state: { fivePity: 89, guaranteed5: true }, config: h.context.config, catalogs: h.context.catalogs };
  const file = new Blob([JSON.stringify(data)]);
  h.storage.set(storageKey + '-legacy', 'previous legacy');
  await importFile(h, file);
  assert.equal(h.storage.get(storageKey + '-before-import'), 'previous legacy');
  assert.equal(h.storage.get(storageKey + '-legacy'), 'previous legacy');
  const saved = JSON.parse(h.storage.get(storageKey));
  assert.equal(saved.modes.character.state.fivePity, 89);
  assert.equal(saved.modes.character.state.guaranteed5, true);
  assert.deepEqual(saved.modes.character.obtained, {});
  assert.ok(saved.modes.weapon.config);
  assert.equal(h.context.wishState.fivePity, 89);
  assert.equal(h.id('settings-modal').hidden, false);
});

test('invalid or oversized saves do not overwrite current data', async () => {
  const files = [
    new Blob(['{"format":"other","version":1}']),
    new Blob(['{"state":{"fivePity":-1},"config":{},"catalogs":{}}']),
    new Blob(['{}']),
    { size: 5 * 1024 * 1024 + 1 }
  ];
  for (const file of files) {
    const h = harness();
    h.storage.set(storageKey, 'previous');
    await importFile(h, file);
    assert.equal(h.storage.get(storageKey), 'previous');
    assert.equal(h.storage.has(storageKey + '-before-import'), false);
    assert.match(h.id('backup-status').textContent, /未导入/);
    assert.equal(h.notices.at(-1).tone, 'error');
    assert.equal(h.id('settings-modal').hidden, false);
  }
});

test('unreadable current and legacy saves survive automatic writes and can be downloaded verbatim', async () => {
  for (const [key, raw] of [
    [storageKey, '{broken json'],
    [storageKey, ''],
    [storageKey + '-legacy', '{"format":"teyvat-wish-save","version":99,"data":{}}']
  ]) {
    const h = harness([[key, raw]]);
    assert.equal(h.id('save-recovery').hidden, false);
    assert.match(h.id('save-recovery-message').textContent, /原始数据已保留/);
    h.context.wishState.total = 1;
    h.context.saveData();
    assert.equal(h.context.save.modes.character.state.total, 1);
    assert.deepEqual([...h.storage], [[key, raw]]);

    const original = h.id('backup-export-original');
    assert.equal(original.hidden, false);
    original.click();
    assert.equal(await h.downloads[0].file.text(), raw);

    const valid = new Blob([JSON.stringify(WishSession.exportSave(WishSession.createSave()))]);
    await importFile(h, valid);
    assert.equal(h.storage.get(storageKey + '-before-import'), raw);
    assert.equal(h.id('save-recovery').hidden, true);
    assert.equal(h.context.saveLoadFailed, false);
    assert.equal(h.id('settings-modal').hidden, false);
  }
});
