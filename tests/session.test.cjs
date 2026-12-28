const { test } = require('node:test');
const assert = require('node:assert/strict');
const { current, createCharacterConfig } = require('../data/banners.js');
const { getItem } = require('../data/catalog.js');
const session = require('../js/session.js');
const withChronicled = require('./fixtures/chronicled.cjs');

const midPhase = Date.parse('2026-12-20T12:00:00+08:00');
const fresh = () => session.createSave(withChronicled, midPhase);

function withState(save, key, patch) {
  return {
    ...save,
    modes: { ...save.modes, [key]: { ...save.modes[key], state: { ...save.modes[key].state, ...patch } } }
  };
}

function draw(save, key, rolls, count = 1) {
  let index = 0;
  const result = session.draw(save, key, count, () => {
    assert.ok(index < rolls.length, 'used an unexpected random number');
    return rolls[index++];
  });
  assert.equal(index, rolls.length);
  return result;
}

const [weaponTarget, otherWeapon] = current.weapon.featured.fiveWeapons;
const [chronicledTarget, chronicledOther] = withChronicled.chronicled.drops.fiveCharacters;

test('resetting one pool clears its records and pity while retaining its configuration and path', () => {
  const blank = fresh();
  let save = session.setTarget(blank, 'chronicled', chronicledTarget);
  save = session.setBanner(save, 'weapon', 'custom-weapon', { ...current.weapon, custom: true });
  save = session.setTarget(save, 'weapon', weaponTarget);
  for (const key of Object.keys(save.modes)) {
    const mode = save.modes[key];
    save = withState(save, key, {
      fivePity: 50, fourPity: 7, guaranteed5: true, guaranteed4: true,
      total: 90, totalFive: 2, upCyclePulls: 15,
      ...('fatePoints' in mode.state ? { fatePoints: 1 } : {})
    });
    save.modes[key].obtained[weaponTarget] = { count: 2 };
    save.modes[key].rewards.stardust = 15;
    save.modes[key].rewards.starglitter = 10;
    save.modes[key].rewards.masterlessStellaFortuna = 1;
  }
  const original = structuredClone(save);

  for (const key of Object.keys(original.modes)) {
    const next = session.resetMode(save, key);
    const before = original.modes[key];
    assert.deepEqual(next.modes, {
      ...original.modes,
      [key]: {
        ...before,
        state: blank.modes[key].state,
        obtained: {},
        rewards: { stardust: 0, starglitter: 0, masterlessStellaFortuna: 0 }
      }
    }, key);
    assert.deepEqual(save, original);
  }
});

test('resetting banner configurations restores all four defaults and retains wish records', () => {
  const defaults = fresh();
  let save = session.setBanner(fresh(), 'character', current.character[1].id, createCharacterConfig(current.character[1]));
  for (const key of ['weapon', 'chronicled', 'standard']) {
    save = session.setBanner(save, key, 'custom-' + key, { ...withChronicled[key], custom: true });
  }
  save = session.setTarget(save, 'weapon', weaponTarget);
  save = session.setTarget(save, 'chronicled', chronicledTarget);
  for (const key of Object.keys(save.modes)) {
    save = withState(save, key, { fivePity: 50, total: 90, upCyclePulls: 15 });
    save.modes[key].obtained[weaponTarget] = { count: 1 };
    save.modes[key].rewards.starglitter = 10;
  }
  save = withState(save, 'weapon', { fatePoints: 1 });
  save = withState(save, 'chronicled', { fatePoints: 1 });

  const reset = session.resetBannerConfigs(save, withChronicled, midPhase);
  for (const [key, mode] of Object.entries(reset.modes)) {
    const previous = save.modes[key];
    assert.equal(mode.bannerId, defaults.modes[key].bannerId, key);
    assert.deepEqual(mode.config, defaults.modes[key].config, key);
    assert.equal(mode.targetId, null, key);
    assert.deepEqual(mode.state, key === 'weapon' || key === 'chronicled'
      ? { ...previous.state, fatePoints: 0, upCyclePulls: 0 }
      : previous.state, key);
    assert.deepEqual(mode.obtained, previous.obtained, key);
    assert.deepEqual(mode.rewards, previous.rewards, key);
  }

  const tracked = session.setTarget(reset, 'chronicled', chronicledTarget);
  assert.deepEqual(session.resetBannerConfigs(tracked, withChronicled, midPhase), tracked);
  const expired = session.resetBannerConfigs(tracked, current, midPhase);
  assert.equal(expired.modes.chronicled.config.custom, true);
  assert.equal(expired.modes.chronicled.targetId, null);
  assert.equal(expired.modes.chronicled.state.fivePity, 50);
});

test('a phase without an official Chronicled pool starts with an editable, usable custom pool', () => {
  const save = session.createSave(current, midPhase);
  const { bannerId, config, targetId } = save.modes.chronicled;
  assert.equal(bannerId, 'custom-chronicled');
  assert.equal(config.custom, true);
  assert.deepEqual(config.drops, current.standard.drops);
  assert.equal(targetId, null);
  const [target] = config.drops.fiveCharacters;
  const tracked = session.setTarget(save, 'chronicled', target);
  assert.equal(draw(tracked, 'chronicled', [.001, .1]).results[0].itemId, target);

  const edited = { ...config, drops: { ...config.drops, fiveWeapons: [] } };
  const customized = session.setBanner(tracked, 'chronicled', bannerId, edited);
  assert.deepEqual(session.readSave(customized, current, midPhase).modes.chronicled, customized.modes.chronicled);
});

test('old inactive Chronicled saves get the default while explicit disabling survives reload', () => {
  const save = session.createSave(current, midPhase);
  const disabled = session.setBanner(save, 'chronicled', null, null);
  assert.deepEqual(session.readSave(disabled, current, midPhase).modes.chronicled, disabled.modes.chronicled);
  assert.deepEqual(session.resetBannerConfigs(disabled, current, midPhase).modes.chronicled, save.modes.chronicled);

  const legacy = structuredClone(disabled);
  const pool = legacy.modes.chronicled;
  delete pool.disabled;
  pool.state.fivePity = 45;
  pool.state.total = 99;
  pool.obtained[weaponTarget] = { count: 2 };
  pool.rewards.stardust = 40;
  const migrated = session.readSave(legacy, current, midPhase).modes.chronicled;
  assert.deepEqual(migrated.config, save.modes.chronicled.config);
  assert.deepEqual(migrated.state, pool.state);
  assert.equal(migrated.obtained[weaponTarget].count, 2);
  assert.deepEqual(migrated.rewards, pool.rewards);
});

test('custom starting state changes only the chosen pool and requires a target for Fate Points', () => {
  const original = fresh();
  const untracked = session.setStartingState(original, 'weapon', { fivePity: 79, fourPity: 9, guaranteed4: true, fatePoints: 1 });
  assert.equal(untracked.modes.weapon.state.fivePity, 76);
  assert.equal(untracked.modes.weapon.state.fatePoints, 0);
  assert.equal(untracked.modes.weapon.state.guaranteed4, true);
  assert.equal(untracked.modes.standard, original.modes.standard);
  assert.equal(original.modes.weapon.state.fivePity, 0);

  const tracked = session.setTarget(untracked, 'weapon', weaponTarget);
  const resumed = session.setStartingState(tracked, 'weapon', { fatePoints: 1 });
  const result = draw(resumed, 'weapon', [.9999]);
  assert.equal(result.results[0].itemId, weaponTarget);
  assert.equal(result.results[0].pity, 77);
  assert.equal(result.save.modes.weapon.state.fatePoints, 0);
  assert.equal(result.save.modes.weapon.state.fourPity, 10);
});

test('weapon five-star soft pity starts at pull 63 and reaches certainty at pull 77', () => {
  const initial = session.setTarget(fresh(), 'weapon', weaponTarget);
  const beforeSoftPity = withState(initial, 'weapon', { fivePity: 61, fatePoints: 1 });
  assert.equal(draw(beforeSoftPity, 'weapon', [.01, .1, .1]).results[0].rarity, 4);
  const softPity = withState(initial, 'weapon', { fivePity: 62, fatePoints: 1 });
  assert.equal(draw(softPity, 'weapon', [.0769]).results[0].itemId, weaponTarget);
  assert.equal(draw(softPity, 'weapon', [.077, .1, .1]).results[0].rarity, 4);
  const finalSoftPull = withState(initial, 'weapon', { fivePity: 75, fatePoints: 1 });
  assert.equal(draw(finalSoftPull, 'weapon', [.99, .1, .1]).results[0].rarity, 4);
  const hardPity = withState(initial, 'weapon', { fivePity: 76, fatePoints: 1 });
  assert.equal(draw(hardPity, 'weapon', [.9999]).results[0].itemId, weaponTarget);
});

test('another featured weapon counts as featured and still earns a Fate Point for the tracked target', () => {
  let save = session.setTarget(fresh(), 'weapon', weaponTarget);
  save = withState(save, 'weapon', { fivePity: 76, fourPity: 9 });
  const first = draw(save, 'weapon', [.9999, .1, .9]);
  assert.equal(first.results[0].itemId, otherWeapon);
  assert.equal(first.results[0].isFeatured, true);
  assert.equal(first.results[0].isUp, false);
  assert.equal(first.save.modes.weapon.state.guaranteed5, false);
  assert.equal(first.save.modes.weapon.state.fatePoints, 1);
  assert.equal(first.save.modes.weapon.state.fourPity, 10);
  assert.equal(first.save.modes.weapon.rewards.starglitter, 10);
  assert.equal(save.modes.weapon.state.fatePoints, 0);

  const next = draw(first.save, 'weapon', [.001]);
  assert.equal(next.results[0].itemId, weaponTarget);
  assert.equal(next.save.modes.weapon.state.fatePoints, 0);
  const stats = session.getStatistics(next.save, 'weapon');
  assert.equal(stats.lastUpPulls, 2);
  assert.equal(stats.averageUpPulls, 2);
  assert.equal(stats.averageFivePity, 39);
  assert.equal(stats.upRate, .5);
  assert.equal(stats.offBannerRate, .5);
});

test('weapon pool UP guarantees are independent of the chosen target and survive a phase change', () => {
  let save = session.setTarget(fresh(), 'weapon', weaponTarget);
  save = withState(save, 'weapon', { fivePity: 76, fourPity: 5, guaranteed4: true });
  const loss = draw(save, 'weapon', [.9999, .9, .1]);
  assert.equal(loss.results[0].isFeatured, false);
  assert.equal(loss.save.modes.weapon.state.guaranteed5, true);
  assert.equal(loss.save.modes.weapon.state.fatePoints, 1);
  const cleared = session.setTarget(loss.save, 'weapon', null);
  const retargeted = session.setTarget(cleared, 'weapon', weaponTarget);
  assert.equal(retargeted.modes.weapon.state.fatePoints, 0);
  assert.equal(retargeted.modes.weapon.state.guaranteed5, true);
  assert.equal(draw(retargeted, 'weapon', [.001, .9]).results[0].itemId, otherWeapon);
  const changed = session.setBanner(loss.save, 'weapon', 'test-next-weapon', current.weapon);
  assert.equal(changed.modes.weapon.targetId, null);
  assert.deepEqual(changed.modes.weapon.state, { ...loss.save.modes.weapon.state, fatePoints: 0, upCyclePulls: 0 });
  const next = draw(changed, 'weapon', [.001, .9]);
  assert.equal(next.results[0].itemId, otherWeapon);
  assert.equal(next.results[0].isUp, true);
  assert.equal(next.save.modes.weapon.state.guaranteed5, false);
  assert.equal(next.save.modes.weapon.state.fatePoints, 0);
  assert.equal(next.save.modes.weapon.state.guaranteed4, true);

  let withoutPath = draw(withState(fresh(), 'weapon', { fourPity: 9 }), 'weapon', [.5, .9, .1, .1]);
  assert.equal(withoutPath.results[0].type, '角色');
  assert.equal(withoutPath.save.modes.weapon.state.guaranteed4, true);
  withoutPath = draw(withState(withoutPath.save, 'weapon', { fourPity: 9 }), 'weapon', [.5, .1]);
  assert.equal(withoutPath.results[0].itemId, current.weapon.featured.fourWeapons[0]);
  assert.equal(withoutPath.save.modes.weapon.state.guaranteed4, false);
});

test('Chronicled Wish requires valid path selection, limits five stars to that category and clears points on change', () => {
  const start = fresh();
  let used = false;
  assert.throws(() => session.draw(start, 'chronicled', 1, () => { used = true; return 0; }), /定轨/);
  assert.equal(used, false);
  assert.throws(() => session.setTarget(start, 'chronicled', weaponTarget), /不在当前卡池/);
  let save = session.setTarget(start, 'chronicled', chronicledTarget);
  const loss = draw(save, 'chronicled', [.001, .9, .1]);
  assert.equal(loss.results[0].itemId, chronicledOther);
  assert.equal(loss.save.modes.chronicled.state.fatePoints, 1);
  assert.equal(session.setTarget(loss.save, 'chronicled', chronicledTarget), loss.save);
  const guarantee = draw(loss.save, 'chronicled', [.001]);
  assert.equal(guarantee.results[0].itemId, chronicledTarget);
  assert.equal(guarantee.save.modes.chronicled.state.fatePoints, 0);

  const target = withChronicled.chronicled.drops.fiveWeapons[0];
  save = session.setTarget(withState(loss.save, 'chronicled', { fivePity: 45, fourPity: 4 }), 'chronicled', target);
  assert.deepEqual([save.modes.chronicled.state.fivePity, save.modes.chronicled.state.fourPity, save.modes.chronicled.state.fatePoints], [45, 4, 0]);
  const weapon = draw(save, 'chronicled', [.001, .9, .1]);
  assert.equal(weapon.results[0].itemId, withChronicled.chronicled.drops.fiveWeapons[1]);
  const rollover = session.setBanner(weapon.save, 'chronicled', 'test-next-chronicled', withChronicled.chronicled);
  assert.equal(rollover.modes.chronicled.targetId, null);
  assert.deepEqual(rollover.modes.chronicled.state, { ...weapon.save.modes.chronicled.state, fatePoints: 0, upCyclePulls: 0 });
  assert.equal(session.createSave(withChronicled, Date.parse(current.endsAt)).modes.chronicled.config.custom, true);
});

test('standard wishes track their own pity without UP and award an eighth five-star character across pools', () => {
  const wishedId = current.standard.drops.fiveCharacters[0];
  const name = getItem('琴').name;
  assert.equal(wishedId, getItem(name).id);
  let save = fresh();
  const config = { ...createCharacterConfig(current.character[0]), up5: name };
  save = session.setBanner(save, 'character', 'test-custom', config);
  for (let count = 0; count < 7; count += 1) {
    save = draw(withState(save, 'character', { guaranteed5: true }), 'character', [.001]).save;
  }
  assert.equal(save.modes.character.rewards.starglitter, 60);
  const standard = draw(withState(save, 'standard', { fivePity: 89 }), 'standard', [.9999, .1, .1]);
  assert.equal(standard.results[0].itemId, wishedId);
  assert.deepEqual(standard.results[0].rewards, { stardust: 0, starglitter: 25, masterlessStellaFortuna: 1 });
  assert.equal(session.ownedCount(standard.save, wishedId), 8);
  assert.equal(standard.save.modes.character.rewards.starglitter, 60);
  assert.equal(standard.save.modes.standard.state.fivePity, 0);
  assert.equal(session.getStatistics(standard.save, 'standard').upRate, null);
  assert.equal(session.getStatistics(standard.save, 'standard').upCyclePulls, 0);

  const reset = session.resetMode(standard.save, 'character');
  assert.equal(session.ownedCount(reset, wishedId), 1);
  assert.equal(reset.modes.standard.rewards.masterlessStellaFortuna, 1);
  assert.deepEqual(reset.modes.character.config, config);
  assert.equal(reset.modes.character.state.total, 0);
  assert.deepEqual(reset.modes.character.obtained, {});
});

test('ten pulls settle in order and a failed batch cannot mutate the original save', () => {
  const save = fresh();
  const rolls = Array.from({ length: 9 }, () => [.9, .1]).flat();
  rolls.push(.9, .1, .1);
  const batch = draw(save, 'standard', rolls, 10);
  assert.deepEqual(batch.results.map(item => item.rarity), [3, 3, 3, 3, 3, 3, 3, 3, 3, 4]);
  assert.equal(batch.save.modes.standard.rewards.stardust, 135);
  assert.equal(batch.save.modes.standard.state.fourPity, 0);
  assert.equal(save.modes.standard.state.total, 0);
  let used = 0;
  assert.throws(() => session.draw(save, 'standard', 10, () => {
    if (used++ === 5) throw new Error('interrupted');
    return .9;
  }), /interrupted/);
  assert.equal(save.modes.standard.state.total, 0);
  assert.deepEqual(save.modes.standard.obtained, {});
});

test('v1 migration preserves names, catalogs and summary; v2 restores all four modes and records', () => {
  const original = { config: { ...createCharacterConfig(current.character[0]), up5: '自定义五星' },
    state: { fivePity: 75, guaranteed5: true, total: 138 }, catalogs: { limitedFive: ['自定义五星'] },
    weaponTypes: { 自定义武器: '双手剑' } };
  let save = session.readSave({ format: 'teyvat-wish-save', version: 1, data: original }, withChronicled, midPhase);
  assert.deepEqual(save.modes.character.config, original.config);
  assert.deepEqual(save.catalogs, original.catalogs);
  assert.equal(save.modes.character.state.upCyclePulls, 75);
  assert.deepEqual(save.modes.character.obtained, {});
  save = draw(save, 'character', [.001]).save;
  save = draw(session.setTarget(save, 'weapon', weaponTarget), 'weapon', [.001, .1, .9]).save;
  save = draw(session.setTarget(save, 'chronicled', chronicledTarget), 'chronicled', [.001, .1]).save;
  save = draw(save, 'standard', [.99, .1]).save;
  const envelope = JSON.parse(JSON.stringify(session.exportSave(save, new Date(midPhase))));
  const imported = session.readSave(envelope, withChronicled, midPhase);
  assert.deepEqual(imported, save);
  assert.equal(imported.weaponTypes.自定义武器, '双手剑');
  assert.equal(session.ownedCount(imported, 'custom:character:5:自定义五星'), 1);
  assert.equal(imported.modes.weapon.state.fatePoints, 1);
  delete envelope.data.modes.weapon;
  assert.throws(() => session.readSave(envelope), /缺少/);
});

test('v2 saves migrate the weapon pity limit and retain Radiance only for character wishes', () => {
  const legacy = fresh();
  for (const [key, mode] of Object.entries(legacy.modes)) {
    mode.state.fivePity = key === 'weapon' ? 79 : 89;
    mode.state.radianceLosses = 3;
  }
  legacy.modes.weapon.state.guaranteed5 = true;
  const saved = session.readSave(session.exportSave(legacy), current, midPhase);
  assert.equal(saved.modes.character.state.radianceLosses, 3);
  assert.equal(saved.modes.weapon.state.fivePity, 76);
  assert.equal(saved.modes.weapon.state.guaranteed5, true);
  assert.equal(saved.modes.chronicled.state.fivePity, 89);
  assert.equal(saved.modes.standard.state.fivePity, 89);
  for (const key of ['weapon', 'chronicled', 'standard']) {
    assert.equal(saved.modes[key].state.radianceLosses, 0);
  }
});

test('a custom Chronicled pool using a preview character resumes with the registered identity', () => {
  const save = fresh();
  const mode = save.modes.chronicled;
  const previousId = 'custom:character:5:安娜斯塔夏';
  mode.config = { ...mode.config, custom: true, drops: { ...mode.config.drops, fiveCharacters: [previousId] } };
  mode.targetId = previousId;
  mode.state.fatePoints = 1;
  mode.obtained = { [previousId]: { count: 2 } };
  const restored = session.readSave(save, current, midPhase);
  const id = getItem('安娜丝塔夏').id;
  assert.equal(restored.modes.chronicled.targetId, id);
  assert.equal(restored.modes.chronicled.state.fatePoints, 1);
  assert.equal(session.ownedCount(restored, id), 2);
  assert.equal(draw(restored, 'chronicled', [.001]).results[0].itemId, id);
});

test('7.4 custom weapon targets and four-star drops migrate to registered IDs', () => {
  const save = fresh();
  const mode = save.modes.weapon;
  const previous = ['custom:weapon:5:吹葭', 'custom:weapon:5:金滕之镗'];
  mode.config = {
    ...mode.config, custom: true,
    featured: { ...mode.config.featured, fiveWeapons: previous },
    drops: { ...mode.config.drops, fiveWeapons: previous, fourCharacters: ['custom:character:4:青枰'] }
  };
  mode.targetId = previous[1];
  mode.state.fatePoints = 1;
  const restored = session.readSave(save, current, midPhase).modes.weapon;
  assert.deepEqual(restored.config.featured.fiveWeapons, ['weapon:13518', 'weapon:13519']);
  assert.deepEqual(restored.config.drops.fourCharacters, ['character:10000144']);
  assert.equal(restored.targetId, 'weapon:13519');
  assert.equal(restored.state.fatePoints, 1);
});
