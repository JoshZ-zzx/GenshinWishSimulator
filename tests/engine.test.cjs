const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fiveRate, fourRate, resolveWish } = require('../js/engine.js');

const config = Object.freeze({
  up5: '限定五星',
  standard5: Object.freeze(['常驻甲', '常驻乙']),
  up4: Object.freeze(['限定四星甲', '限定四星乙', '限定四星丙']),
  fourPool: Object.freeze(['限定四星甲', '常驻四星']),
  fourWeapons: Object.freeze(['四星武器']),
  threeWeapons: Object.freeze(['三星武器'])
});
const defaultState = {
  fivePity: 0,
  fourPity: 0,
  guaranteed5: false,
  guaranteed4: false,
  radianceLosses: 0,
  total: 100
};

function draw(state, rolls, banner = config) {
  let used = 0;
  const result = resolveWish(banner, Object.freeze(state), config.standard5, () => {
    assert.ok(used < rolls.length, 'consumed an unexpected random value');
    return rolls[used++];
  });
  assert.equal(used, rolls.length);
  return result;
}

test('hard pity and soft pity boundaries retain the original rates and strict roll comparison', () => {
  assert.equal(fiveRate(73), .006);
  assert.equal(fiveRate(74), .066);
  assert.equal(fiveRate(90), 1);
  assert.equal(fourRate(8), .051);
  assert.equal(fourRate(9), .561);
  assert.equal(fourRate(10), 1);

  const state = { ...defaultState, fivePity: 73 };
  const below = draw(state, [.065, .1]);
  assert.equal(below.item.rarity, 5);
  assert.equal(below.item.pity, 74);
  assert.match(below.item.mechanism, /五星软保底/);
  const at = draw(state, [.066, .1, .5]);
  assert.equal(at.item.name, config.up4[1]);
  assert.equal(at.state.fivePity, 74);
});

test('five-star hard pity takes precedence and the postponed four-star consumes its guarantee next', () => {
  const start = { ...defaultState, fivePity: 89, fourPity: 9, guaranteed5: true, guaranteed4: true, radianceLosses: 3 };
  const five = draw(start, [.999]);
  assert.deepEqual(five.item, {
    name: config.up5,
    rarity: 5,
    type: '角色',
    mechanism: '五星硬保底 · 大保底：必定获得当期 UP',
    pity: 90,
    isUp: true,
    itemId: "custom:character:5:限定五星"
  });
  assert.deepEqual(five.state, { ...start, fivePity: 0, fourPity: 10, guaranteed5: false });

  const four = draw(five.state, [.999, .9]);
  assert.equal(four.item.name, config.up4[2]);
  assert.equal(four.item.pity, 11);
  assert.equal(four.item.mechanism, '四星保底补发 · 四星大保底：获得 UP 四星');
  assert.deepEqual(four.state, { ...five.state, fivePity: 1, fourPity: 0, guaranteed4: false });
});

test('Capturing Radiance counts losses, subtracts ordinary wins and resets to one when triggered', () => {
  const mustRollFive = { ...defaultState, fivePity: 89 };
  for (const [counter, afterWin] of [[0, 0], [1, 0], [2, 1]]) {
    const start = { ...mustRollFive, radianceLosses: counter };
    const won = draw(start, [.999, .499]);
    assert.equal(won.item.name, config.up5);
    assert.match(won.item.mechanism, /50\/50 未歪/);
    assert.equal(won.state.radianceLosses, afterWin);
    assert.equal(won.state.guaranteed5, false);

    const lost = draw(start, [.999, .5, .9], { ...config, standard5: [config.up5] });
    assert.equal(lost.item.name, config.standard5[1]);
    assert.equal(lost.item.isUp, false);
    assert.equal(lost.state.guaranteed5, true);
    assert.equal(lost.state.radianceLosses, counter + 1);
  }

  const guaranteed = draw({ ...mustRollFive, guaranteed5: true, radianceLosses: 3 }, [.999]);
  assert.match(guaranteed.item.mechanism, /大保底/);
  assert.equal(guaranteed.state.radianceLosses, 3);
  const radiance = draw({ ...guaranteed.state, fivePity: 89 }, [.999]);
  assert.equal(radiance.item.name, config.up5);
  assert.match(radiance.item.mechanism, /捕获明光.*必定触发/);
  assert.equal(radiance.state.radianceLosses, 1);
  assert.equal(radiance.state.guaranteed5, false);
});

test('off-banner four-star paths and three-star drops preserve their types and update pity', () => {
  const start = { ...defaultState, fourPity: 8 };
  const character = draw(start, [.05, .5, .1, .1]);
  assert.equal(character.item.name, '常驻四星');
  assert.equal(character.item.type, '角色');
  assert.match(character.item.mechanism, /四星软保底/);
  assert.deepEqual(character.state, { ...start, fivePity: 1, fourPity: 0, guaranteed4: true });

  const weaponOnly = { ...config, fourPool: config.up4 };
  const weapon = draw(start, [.05, .5, .1], weaponOnly);
  assert.equal(weapon.item.name, config.fourWeapons[0]);
  assert.equal(weapon.item.type, '武器');
  assert.deepEqual(weapon.state, character.state);

  const three = draw(character.state, [.99, .1]);
  assert.equal(three.item.name, config.threeWeapons[0]);
  assert.equal(three.item.rarity, 3);
  assert.deepEqual(three.state, { ...character.state, fivePity: 2, fourPity: 1 });
});
