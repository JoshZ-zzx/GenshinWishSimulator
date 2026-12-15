const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getItem, itemsById } = require('../data/catalog.js');
const { current, validatePreset, getActiveChronicled } = require('../data/banners.js');
const { resolveWish } = require('../js/engine.js');
const withChronicled = require('./fixtures/chronicled.cjs');

const names = ids => ids.map(id => itemsById[id].name);

test('7.3 phase I contains the published lineup and eligible drop pools', () => {
  assert.equal(current.id, '7.3-1');
  assert.equal(current.startsAt, '2026-12-16T11:00:00+08:00');
  assert.equal(current.endsAt, '2027-01-05T18:00:00+08:00');
  assert.doesNotThrow(() => validatePreset(current));

  const { character, weapon, chronicled, standard } = current;
  assert.deepEqual(character.map(banner => banner.name), ['极夜初晓时', '奉星执仪']);
  assert.deepEqual(names(weapon.featured.fiveWeapons), ['银昼', '春潮']);
  assert.deepEqual(names(weapon.featured.fourWeapons), ['柔风游弦', '匣里龙吟', '雨裁', '西风长枪', '祭礼残章']);
  assert.equal(chronicled, null);
  assert.deepEqual(names(standard.drops.fiveWeapons), [
    '风鹰剑', '天空之刃', '狼的末路', '天空之傲', '和璞鸢', '天空之脊', '四风原典', '天空之卷', '阿莫斯之弓', '天空之翼'
  ]);
  assert.deepEqual([standard.drops.fiveCharacters.length, standard.drops.fourCharacters.length,
    standard.drops.fourWeapons.length, standard.drops.threeWeapons.length], [8, 52, 18, 13]);
  assert.deepEqual(weapon.drops.fiveWeapons.filter(id => !weapon.featured.fiveWeapons.includes(id)), standard.drops.fiveWeapons);
  assert.deepEqual(weapon.drops.fourWeapons.filter(id => !standard.drops.fourWeapons.includes(id)), weapon.featured.fourWeapons.slice(0, 1));
  for (const banner of [standard, weapon, ...character]) {
    assert.ok(banner.drops.fourCharacters.includes(getItem('瓦列里').id));
  }
  for (const name of ['安柏', '凯亚', '丽莎']) {
    assert.ok(standard.drops.fourCharacters.includes(getItem(name).id));
    for (const banner of [weapon, ...character]) assert.ok(!banner.drops.fourCharacters.includes(getItem(name).id));
  }
  for (const banner of [weapon, ...character]) assert.deepEqual(banner.drops.threeWeapons, standard.drops.threeWeapons);
});

test('Chronicled Wish is optional and ends independently at the configured instant', () => {
  const start = Date.parse(current.startsAt);
  const end = Date.parse(current.endsAt);
  assert.equal(getActiveChronicled(current, start), null);
  assert.equal(getActiveChronicled(current, end - 1), null);
  assert.equal(getActiveChronicled(withChronicled, start - 1), null);
  assert.equal(getActiveChronicled(withChronicled, start), withChronicled.chronicled);
  assert.equal(getActiveChronicled(withChronicled, end - 1), withChronicled.chronicled);
  assert.equal(getActiveChronicled(withChronicled, end), null);

  const shortened = { ...withChronicled, chronicled: { ...withChronicled.chronicled, endsAt: '2026-12-23T18:00:00+08:00' } };
  const shortEnd = Date.parse(shortened.chronicled.endsAt);
  assert.doesNotThrow(() => validatePreset(shortened));
  assert.equal(getActiveChronicled(shortened, shortEnd - 1), shortened.chronicled);
  assert.equal(getActiveChronicled(shortened, shortEnd), null);
});

test('the validator allows half-filled display pairs and rejects broken references or lineups', () => {
  const unpaired = structuredClone(withChronicled);
  const { character, weapon } = unpaired.chronicled.displayPairs.shift();
  unpaired.chronicled.displayPairs.push({ character, weapon: null }, { character: null, weapon });
  assert.doesNotThrow(() => validatePreset(unpaired));
  assert.deepEqual(unpaired.chronicled.drops, withChronicled.chronicled.drops);

  const missing = structuredClone(withChronicled);
  missing.chronicled.displayPairs.pop();
  assert.throws(() => validatePreset(missing), /do not match/);

  const nonDrop = structuredClone(current);
  nonDrop.weapon.featured.fourWeapons[0] = getItem('弥坚骨').id;
  assert.throws(() => validatePreset(nonDrop), /non-droppable/);
  nonDrop.weapon.featured.fourWeapons.pop();
  assert.throws(() => validatePreset(nonDrop), /incomplete/);

  const invalid = structuredClone(current);
  invalid.standard.drops.fiveWeapons[0] = 'weapon:unknown';
  assert.throws(() => validatePreset(invalid), /invalid fiveWeapons item/);
  invalid.standard.drops.fiveWeapons[0] = getItem('瓦雷莎').id;
  assert.throws(() => validatePreset(invalid), /invalid fiveWeapons item/);
});

test('the same game ID is used by the preset, old names and engine results; custom identities retain type', () => {
  assert.equal(getItem('奥黛特（7.0）'), getItem('奥黛塔'));
  assert.equal(getItem('阿廖沙'), getItem('阿罗夏'));
  assert.equal(getItem('洛亨'), getItem('洛恩'));
  assert.equal(getItem('柔风游弦').id, current.weapon.featured.fourWeapons[0]);
  assert.equal(getItem('霜结的誓金枝').id, 'weapon:15516');
  assert.equal(getItem('朏魄含光').weaponType, '单手剑');
  assert.equal(getItem('山王长牙').weaponType, '双手剑');
  assert.equal(getItem('黑缨枪').weaponType, '长柄武器');
  assert.equal(getItem('冲浪时光').weaponType, '法器');
  assert.equal(getItem('霜结的誓金枝').weaponType, '弓');
  assert.equal(getItem('银昼').id, 'weapon:15517');
  assert.equal(getItem('银昼').weaponType, '弓');
  assert.equal(getItem('春潮').id, 'weapon:12517');
  assert.equal(getItem('春潮').weaponType, '双手剑');
  const result = resolveWish({ up5: '达妮卡' }, { fivePity: 89, fourPity: 0, guaranteed5: true }, [], () => .99);
  assert.equal(result.item.itemId, current.character[1].featured.fiveCharacters[0]);
  const custom = getItem('自制武器', 'weapon', 4);
  assert.deepEqual(custom, { id: 'custom:weapon:4:自制武器', name: '自制武器', type: 'weapon', rarity: 4 });
  assert.notEqual(getItem(custom.name, 'character', 4).id, custom.id);
});
