const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getItem, itemsById } = require('../data/catalog.js');
const { current, validatePreset, getActiveChronicled } = require('../data/banners.js');
const { resolveWish } = require('../js/engine.js');

const names = ids => ids.map(id => itemsById[id].name);

test('7.2 phase II contains the published lineup and the full eligible drop pools', () => {
  assert.equal(current.id, '7.2-2');
  assert.equal(current.startsAt, '2026-11-24T18:00:00+08:00');
  assert.equal(current.endsAt, '2026-12-15T15:00:00+08:00');
  assert.doesNotThrow(() => validatePreset(current));

  const { character, weapon, chronicled, standard } = current;
  assert.deepEqual(names(weapon.featured.fiveWeapons), ['朏魄含光', '霜结的誓金枝']);
  assert.deepEqual(names(weapon.featured.fourWeapons), ['便携动力锯', '测距规', '祭礼剑', '西风长枪', '昭心']);
  assert.deepEqual(names(chronicled.drops.fiveCharacters), ['瓦雷莎', '恰斯卡', '希诺宁', '玛拉妮', '基尼奇']);
  assert.deepEqual(names(chronicled.drops.fiveWeapons), ['溢彩心念', '星鹫赤羽', '岩峰巡歌', '冲浪时光', '山王长牙']);
  assert.deepEqual(names(chronicled.drops.fourCharacters), ['伊法', '伊安珊', '欧洛伦', '卡齐娜']);
  assert.deepEqual(names(chronicled.drops.fourWeapons.filter(id => !standard.drops.fourWeapons.includes(id))),
    ['弥坚骨', '硕果钩', '镇山之钉', '乘浪的回旋', '缀花之翎']);
  assert.deepEqual(chronicled.displayPairs.map(pair => names([pair.character, pair.weapon])), [
    ['玛拉妮', '冲浪时光'], ['基尼奇', '山王长牙'], ['希诺宁', '岩峰巡歌'],
    ['恰斯卡', '星鹫赤羽'], ['瓦雷莎', '溢彩心念']
  ]);
  assert.deepEqual(names(standard.drops.fiveWeapons), [
    '风鹰剑', '天空之刃', '狼的末路', '天空之傲', '和璞鸢', '天空之脊', '四风原典', '天空之卷', '阿莫斯之弓', '天空之翼'
  ]);
  assert.deepEqual([standard.drops.fiveCharacters.length, standard.drops.fourCharacters.length,
    standard.drops.fourWeapons.length, standard.drops.threeWeapons.length], [8, 51, 18, 13]);
  assert.deepEqual(weapon.drops.fiveWeapons.filter(id => !weapon.featured.fiveWeapons.includes(id)), standard.drops.fiveWeapons);
  assert.deepEqual(weapon.drops.fourWeapons.filter(id => !standard.drops.fourWeapons.includes(id)), weapon.featured.fourWeapons.slice(0, 2));
  for (const banner of [standard, weapon, ...character]) {
    assert.equal(banner.drops.fourCharacters.includes(getItem('瓦列里').id), false);
  }
  for (const name of ['安柏', '凯亚', '丽莎']) {
    assert.ok(standard.drops.fourCharacters.includes(getItem(name).id));
    for (const banner of [weapon, ...character]) assert.ok(!banner.drops.fourCharacters.includes(getItem(name).id));
  }
  for (const banner of [weapon, chronicled, ...character]) assert.deepEqual(banner.drops.threeWeapons, standard.drops.threeWeapons);
});

test('current Chronicled Wish is optional and ends independently at the configured instant', () => {
  const start = Date.parse(current.startsAt);
  const end = Date.parse(current.endsAt);
  assert.equal(getActiveChronicled(current, start - 1), null);
  assert.equal(getActiveChronicled(current, start), current.chronicled);
  assert.equal(getActiveChronicled(current, end - 1), current.chronicled);
  assert.equal(getActiveChronicled(current, end), null);

  const withoutChronicled = { ...current, chronicled: null };
  assert.doesNotThrow(() => validatePreset(withoutChronicled));
  assert.equal(getActiveChronicled(withoutChronicled, start), null);

  const shortened = { ...current, chronicled: { ...current.chronicled, endsAt: '2026-12-08T18:00:00+08:00' } };
  const shortEnd = Date.parse(shortened.chronicled.endsAt);
  assert.doesNotThrow(() => validatePreset(shortened));
  assert.equal(getActiveChronicled(shortened, shortEnd - 1), shortened.chronicled);
  assert.equal(getActiveChronicled(shortened, shortEnd), null);
});

test('the validator allows half-filled display pairs and rejects broken references or lineups', () => {
  const unpaired = structuredClone(current);
  const { character, weapon } = unpaired.chronicled.displayPairs.shift();
  unpaired.chronicled.displayPairs.push({ character, weapon: null }, { character: null, weapon });
  assert.doesNotThrow(() => validatePreset(unpaired));
  assert.deepEqual(unpaired.chronicled.drops, current.chronicled.drops);

  const missing = structuredClone(current);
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
  assert.equal(getItem('便携动力锯').id, current.weapon.featured.fourWeapons[0]);
  assert.equal(getItem('霜结的誓金枝').id, 'weapon:15516');
  assert.equal(getItem('朏魄含光').weaponType, '单手剑');
  assert.equal(getItem('山王长牙').weaponType, '双手剑');
  assert.equal(getItem('黑缨枪').weaponType, '长柄武器');
  assert.equal(getItem('冲浪时光').weaponType, '法器');
  assert.equal(getItem('霜结的誓金枝').weaponType, '弓');
  const result = resolveWish({ up5: '莉奈娅' }, { fivePity: 89, fourPity: 0, guaranteed5: true }, [], () => .99);
  assert.equal(result.item.itemId, current.character[1].featured.fiveCharacters[0]);
  const custom = getItem('自制武器', 'weapon', 4);
  assert.deepEqual(custom, { id: 'custom:weapon:4:自制武器', name: '自制武器', type: 'weapon', rarity: 4 });
  assert.notEqual(getItem(custom.name, 'character', 4).id, custom.id);
});
