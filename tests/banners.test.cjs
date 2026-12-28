const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const WishSession = require('../js/session.js');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const catalog = fs.readFileSync(path.join(__dirname, '../data/catalog.js'), 'utf8');
const banners = fs.readFileSync(path.join(__dirname, '../data/banners.js'), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const preset = {
  fiveStars: ['测试限定甲', '测试限定乙'],
  fourStars: ['测试四星甲', '测试四星乙', '测试四星丙']
};
const customFive = '自选限定';
const customFour = ['自选四星甲', '自选四星乙', '自选四星丙'];

function harness(saved, rolls = []) {
  const storage = new Map(saved ? [[saved.modes ? 'test' : 'test-legacy', JSON.stringify(saved)]] : []);
  const batches = [];
  const c = vm.createContext({
    WishSession,
    window: { setTimeout(callback) { callback(); }, clearTimeout() {} },
    STORAGE_KEY: 'test',
    LEGACY_STORAGE_KEY: 'test-legacy',
    saveLoadFailed: false,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    pulling: false,
    activeMode: 'character',
    lastBatches: {},
    wishTimer: 0,
    canWish() { return true; },
    motionEnabled() { return true; },
    setWishButtonsDisabled() {},
    randomUnit() {
      assert.ok(rolls.length, 'consumed an unexpected random value');
      return rolls.shift();
    },
    buildResultGrid(results) { return results; },
    id() {
      return { replaceChildren(results) { if (Array.isArray(results)) batches.push(plain(results)); } };
    },
    wishElement() {},
    renderState() {},
    populateSettings() {},
    showToast() {}
  });
  vm.runInContext(catalog, c);
  vm.runInContext(banners, c);
  c.DEFAULT_CATALOGS.limitedFive = [...preset.fiveStars, customFive];
  c.DEFAULT_CATALOGS.fourCharacters = [...preset.fourStars, ...customFour];
  c.DEFAULT_CONFIG.up5 = preset.fiveStars[0];
  c.DEFAULT_CONFIG.up4 = preset.fourStars.slice();
  c.DEFAULT_CONFIG.fourPool = c.DEFAULT_CATALOGS.fourCharacters.slice();
  c.currentCharacterBanners = preset.fiveStars.map(up5 => ({ ...c.DEFAULT_CONFIG, up5 }));
  for (const name of preset.fiveStars) c.DEFAULT_ELEMENTS[name] = '岩';
  for (const name of preset.fourStars) c.DEFAULT_ELEMENTS[name] = '风';
  vm.runInContext(app.slice(app.indexOf('      function clone('), app.indexOf('      function randomUnit(')), c);
  vm.runInContext(app.slice(app.indexOf('      async function makeWishes('), app.indexOf('      function setWishButtonsDisabled(')), c);
  vm.runInContext(app.slice(app.indexOf('      function matchesFeaturedFour('), app.indexOf('      function renderState(')), c);
  c.config = plain(c.DEFAULT_CONFIG);
  c.catalogs = plain(c.DEFAULT_CATALOGS);
  c.elementMap = plain(c.DEFAULT_ELEMENTS);
  c.weaponTypes = Object.create(null);
  c.wishState = plain(c.DEFAULT_STATE);
  c.save = WishSession.createSave(c.WishBanners.current, Date.parse('2026-12-20'));
  c.loadData();
  return { c, storage, batches };
}

test('the checked-in banners, new-save defaults and featured catalogs agree', () => {
  const c = vm.createContext({});
  vm.runInContext(catalog, c);
  vm.runInContext(banners, c);
  const fiveStars = ['安娜丝塔夏', '达妮卡'];
  const fourStars = ['阿罗夏', '莱依拉', '砂糖'];
  const activeBanners = Array.from(c.WishBanners.current.character, c.WishBanners.createCharacterConfig);
  assert.deepEqual(activeBanners.map(banner => banner.up5), fiveStars);
  for (const banner of activeBanners) assert.deepEqual(plain(banner.up4), fourStars);
  assert.equal(c.DEFAULT_CONFIG.up5, fiveStars[0]);
  assert.deepEqual(plain(c.DEFAULT_CONFIG.up4), fourStars);
  for (const name of fiveStars) assert.ok(c.DEFAULT_CATALOGS.limitedFive.includes(name), name);
  for (const name of fourStars) {
    assert.ok(c.DEFAULT_CATALOGS.fourCharacters.includes(name), name);
    assert.ok(c.DEFAULT_CONFIG.fourPool.includes(name), name);
  }
});

test('switching to either preset persists the new lineup and preserves the full wish state', () => {
  const { c, storage } = harness();
  for (const [index, key] of Object.keys(c.wishState).entries()) {
    c.wishState[key] = typeof c.wishState[key] === 'boolean' ? true : index + 1;
  }
  c.wishState.radianceLosses = 2;
  const before = plain(c.wishState);

  for (const name of [preset.fiveStars[1], preset.fiveStars[0]]) {
    c.selectCurrentBanner(name);
    assert.equal(c.config.up5, name);
    assert.deepEqual(plain(c.config.up4), preset.fourStars);
    assert.deepEqual(plain(c.wishState), before);
    const saved = JSON.parse(storage.get('test'));
    assert.deepEqual(saved.modes.character.state, before);
    const reloaded = harness(saved).c;
    assert.equal(reloaded.config.up5, name);
    assert.deepEqual(plain(reloaded.config.up4), preset.fourStars);
    assert.deepEqual(plain(reloaded.wishState), before);
  }
});

test('custom saves retain their lineup and switching restores missing preset characters', () => {
  const base = harness().c;
  const saved = {
    config: { ...plain(base.config), up5: customFive, up4: customFour, fourPool: [customFour[0]] },
    catalogs: { ...plain(base.catalogs), limitedFive: [customFive], fourCharacters: customFour },
    state: plain(base.wishState),
    elements: {}
  };
  const { c } = harness(saved);
  assert.equal(c.config.up5, customFive);
  assert.deepEqual(plain(c.config.up4), customFour);
  assert.deepEqual(plain(c.config.fourPool), [customFour[0]]);
  for (const name of c.WishCatalog.previewFiveCharacters) assert.ok(c.catalogs.limitedFive.includes(name));
  const upgraded = harness({ ...saved, catalogRevision: 1 }).c;
  assert.deepEqual(plain(upgraded.catalogs.limitedFive).filter(name => upgraded.WishCatalog.previewFiveCharacters.includes(name)), ['萍末']);
  assert.ok(upgraded.catalogs.fourCharacters.includes('青枰'));
  assert.ok(upgraded.catalogs.fiveWeapons.includes('吹葭'));
  assert.deepEqual(plain(upgraded.config), plain(c.config));
  const edited = harness({ ...saved, catalogRevision: 2 }).c;
  assert.ok(!edited.catalogs.limitedFive.includes('萍末'));
  assert.ok(!edited.catalogs.fourCharacters.includes('青枰'));

  const featuredFive = preset.fiveStars[1];
  c.selectCurrentBanner(featuredFive);
  assert.equal(c.config.up5, featuredFive);
  assert.deepEqual(plain(c.config.up4), preset.fourStars);
  assert.ok(c.catalogs.limitedFive.includes(featuredFive));
  assert.deepEqual(plain(c.config.fourPool), [customFour[0], ...preset.fourStars]);
  for (const name of preset.fourStars) assert.ok(c.catalogs.fourCharacters.includes(name), name);
});

test('switching is blocked during a wish and unknown banners are rejected', () => {
  const { c, storage } = harness();
  const before = plain(c.config);
  c.pulling = true;
  c.selectCurrentBanner(preset.fiveStars[1]);
  assert.deepEqual(plain(c.config), before);
  c.pulling = false;
  c.selectCurrentBanner('未知卡池');
  assert.deepEqual(plain(c.config), before);
  assert.equal(storage.has('test'), false);
});


test('a legacy save can draw, carry both guarantees through a switch, and reload after ten sequential wishes', async () => {
  const base = harness().c;
  const saved = {
    config: { ...base.config, up5: customFive },
    catalogs: base.catalogs,
    state: {
      fivePity: 89, fourPity: 9, guaranteed4: true, radianceLosses: 2,
      total: 179, totalFive: 2, totalFour: 20, totalThree: 157,
      upFiveCount: 1, offBannerFiveCount: 1, fivePitySum: 100, fourPitySum: 180,
      lastUpPulls: 90, upPullsSum: 90
    }
  };
  const rolls = [
    .99, .75, .0, // Five-star hard pity, losing the 50/50 and picking an off-banner character.
    .99, .0, .001, // Postponed four-star, then a guaranteed featured five-star.
    ...Array.from({ length: 8 }, () => [.99, .0]).flat()
  ];
  const { c, storage, batches } = harness(saved, rolls);
  assert.equal(c.config.up5, customFive);
  assert.equal(c.wishState.upCyclePulls, 89);

  await c.makeWishes(1);
  assert.deepEqual(batches[0].map(item => [item.name, item.rarity]), [[base.config.standard5[0], 5]]);
  const stateAfterSingle = plain(c.wishState);
  assert.equal(stateAfterSingle.guaranteed5, true);
  assert.equal(stateAfterSingle.guaranteed4, true);
  assert.equal(stateAfterSingle.radianceLosses, 3);

  c.selectCurrentBanner(preset.fiveStars[1]);
  assert.deepEqual(plain(c.wishState), stateAfterSingle);
  await c.makeWishes(10);
  assert.equal(rolls.length, 0);
  assert.deepEqual(batches[1].map(item => item.rarity), [4, 5, 3, 3, 3, 3, 3, 3, 3, 3]);
  assert.deepEqual(batches[1].slice(0, 2).map(item => [item.name, item.pity]), [
    [preset.fourStars[0], 11],
    [preset.fiveStars[1], 2]
  ]);
  const expected = {
    fivePity: 8, fourPity: 9, guaranteed5: false, guaranteed4: false, radianceLosses: 3,
    total: 190, totalFive: 4, totalFour: 21, totalThree: 165,
    upFiveCount: 2, offBannerFiveCount: 2, fivePitySum: 192, fourPitySum: 191,
    upCyclePulls: 8, lastUpPulls: 92, upPullsSum: 182
  };
  assert.deepEqual(JSON.parse(storage.get('test-legacy')).state, saved.state);
  const persisted = JSON.parse(storage.get('test'));
  assert.deepEqual(persisted.modes.character.state, expected);
  assert.equal(Object.values(persisted.modes.character.obtained).reduce((sum, item) => sum + item.count, 0), 11);
  const reloaded = harness(persisted).c;
  assert.equal(reloaded.config.up5, preset.fiveStars[1]);
  assert.deepEqual(plain(reloaded.wishState), expected);
});
