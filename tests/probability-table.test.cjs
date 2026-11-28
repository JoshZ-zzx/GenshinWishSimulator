// Reference: OneBST pity probability tables for the standard and character
// event wishes (5-star and 4-star). Values are copied from the published tables.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = vm.createContext({Math});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/engine.js'), 'utf8'), context);

// pull: [rate %, probability the 5-star lands on this pull %, cumulative %]
const FIVE_STAR = {
  74: [6.6, 4.25, 39.81], 75: [12.6, 7.58, 47.39], 76: [18.6, 9.79, 57.18],
  77: [24.6, 10.53, 67.71], 78: [30.6, 9.88, 77.59], 79: [36.6, 8.2, 85.79],
  80: [42.6, 6.05, 91.85], 81: [48.6, 3.96, 95.81], 82: [54.6, 2.29, 98.1],
  83: [60.6, 1.15, 99.25], 84: [66.6, 0.5, 99.75], 85: [72.6, 0.18, 99.93],
  86: [78.6, 0.05, 99.99], 87: [84.6, 0.01, 100]
};
// The table prints these three as fractions (2.05E-05 = 0.00205 %).
const FIVE_STAR_TAIL = {88: [90.6, 2.05e-5], 89: [96.6, 2.05e-6], 90: [100, 7.23e-8]};

function fiveStarDistribution() {
  const rows = {}; let alive = 1, cumulative = 0;
  for (let pull = 1; pull <= 90; pull++) {
    const rate = context.fiveRate(pull), hit = alive * rate;
    alive *= 1 - rate; cumulative += hit;
    rows[pull] = {rate: rate * 100, hit: hit * 100, cumulative: cumulative * 100, hitFraction: hit};
  }
  return rows;
}

test('5-star rate equals 0.6% up to pull 73 and rises by 6% per pull to 100% at pull 90', () => {
  for (let pull = 1; pull <= 73; pull++) assert.equal(context.fiveRate(pull), .006);
  const rows = fiveStarDistribution();
  for (const pull of Object.keys(FIVE_STAR)) assert.ok(Math.abs(rows[pull].rate - FIVE_STAR[pull][0]) < 1e-9, `rate @${pull}`);
  for (const pull of Object.keys(FIVE_STAR_TAIL)) assert.ok(Math.abs(rows[pull].rate - FIVE_STAR_TAIL[pull][0]) < 1e-9, `rate @${pull}`);
});

test('5-star per-pull and cumulative probabilities match the published table', () => {
  const rows = fiveStarDistribution();
  for (const [pull, [, hit, cumulative]] of Object.entries(FIVE_STAR)) {
    assert.ok(Math.abs(rows[pull].hit - hit) <= .006, `hit @${pull}: ${rows[pull].hit} vs ${hit}`);
    assert.ok(Math.abs(rows[pull].cumulative - cumulative) <= .006, `cumulative @${pull}: ${rows[pull].cumulative} vs ${cumulative}`);
  }
  for (const [pull, [, fraction]] of Object.entries(FIVE_STAR_TAIL)) {
    const actual = rows[pull].hitFraction;
    assert.ok(Math.abs(actual - fraction) / fraction < .01, `hit @${pull}: ${actual} vs ${fraction}`);
  }
  assert.ok(Math.abs(rows[90].cumulative - 100) < 1e-9);
});

test('4-star rate is 5.1% for pulls 1-8, 56.1% at pull 9 and 100% from pull 10', () => {
  for (let pull = 1; pull <= 8; pull++) assert.equal(context.fourRate(pull), .051);
  assert.equal(context.fourRate(9), .561);
  for (const pull of [10, 11, 20]) assert.equal(context.fourRate(pull), 1);
});

// pull number -> [lands on this pull %, cumulative %]; index 11 means ">= 11".
const FOUR_STAR = {
  1: [5.1, 5.1], 2: [4.84, 9.94], 3: [4.59, 14.53], 4: [4.36, 18.89], 5: [4.14, 23.03],
  6: [3.93, 26.95], 7: [3.73, 30.68], 8: [3.54, 34.21], 9: [36.89, 71.11],
  10: [28.55, 99.66], 11: [.34, 100]
};

function seededRandom(seed) { // mulberry32, deterministic
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BANNER = {
  fiveCharacters: ['A', 'B'], fiveWeapons: ['W'], fourCharacters: ['c'], fourWeapons: ['w'], threeWeapons: ['t']
};

test('simulated 4-star spacing (including 5-star priority) matches the published table', () => {
  const random = seededRandom(20240901);
  const state = {fivePity: 0, fourPity: 0, fate: 0, targetName: 'A', targetType: '角色',
    total: 0, totalFive: 0, totalFour: 0, totalThree: 0, targetCount: 0, offTargetCount: 0,
    fivePitySum: 0, fourPitySum: 0, targetCyclePulls: 0, lastTargetPulls: 0, targetPullsSum: 0};
  const gaps = new Array(12).fill(0);
  let since = 0, fours = 0, pulls = 3_000_000, rarityFour = 0;
  for (let i = 0; i < pulls; i++) {
    const item = context.chronicledPull(state, BANNER, random); since++;
    if (item.rarity === 4) { gaps[Math.min(since, 11)]++; fours++; since = 0; }
    if (item.rarity >= 4) rarityFour++;
  }
  let cumulative = 0;
  for (const [pull, [hit, expectedCumulative]] of Object.entries(FOUR_STAR)) {
    const share = gaps[pull] / fours * 100; cumulative += share;
    assert.ok(Math.abs(share - hit) < .15, `4-star gap ${pull}: ${share.toFixed(3)} vs ${hit}`);
    assert.ok(Math.abs(cumulative - expectedCumulative) < .3, `4-star cumulative ${pull}: ${cumulative.toFixed(3)} vs ${expectedCumulative}`);
  }
  // Published combined rate for 4-star items including pity: 13.000 %.
  assert.ok(Math.abs(fours / pulls * 100 - 13) < .1, `combined 4-star rate ${(fours / pulls * 100).toFixed(3)}`);
});

test('simulated 5-star combined rate including pity is about 1.6%', () => {
  const random = seededRandom(7);
  const state = {fivePity: 0, fourPity: 0, fate: 0, targetName: 'A', targetType: '角色',
    total: 0, totalFive: 0, totalFour: 0, totalThree: 0, targetCount: 0, offTargetCount: 0,
    fivePitySum: 0, fourPitySum: 0, targetCyclePulls: 0, lastTargetPulls: 0, targetPullsSum: 0};
  let fives = 0; const pulls = 3_000_000;
  for (let i = 0; i < pulls; i++) if (context.chronicledPull(state, BANNER, random).rarity === 5) fives++;
  const rate = fives / pulls * 100;
  assert.ok(Math.abs(rate - 1.6) < .05, `combined 5-star rate ${rate.toFixed(3)}`);
});
