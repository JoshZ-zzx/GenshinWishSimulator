const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = vm.createContext({Math});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/engine.js'),'utf8'), context);

const banner = {
  fiveCharacters:['A','B','C'], fiveWeapons:['W1','W2'],
  fourCharacters:['c4a','c4b'], fourWeapons:['w4a','w4b'], threeWeapons:['w3']
};
const fresh = (extra) => Object.assign({fivePity:0,fourPity:0,fate:0,targetName:'A',targetType:'角色',
  total:0,totalFive:0,totalFour:0,totalThree:0,targetCount:0,offTargetCount:0,fivePitySum:0,fourPitySum:0,
  targetCyclePulls:0,lastTargetPulls:0,targetPullsSum:0}, extra);
// A scripted random source: returns the queued values, then 0.99.
const script = (...values) => () => values.length ? values.shift() : .99;

test('hard pity and soft pity boundaries', () => {
 assert.equal(context.fiveRate(73), .006);
 assert.equal(context.fiveRate(74), .066);
 assert.equal(context.fiveRate(90), 1);
 assert.equal(context.fourRate(10), 1);
});

test('fate 0: a roll below 50% hits the target and keeps fate at 0', () => {
 const s = fresh({fivePity:89});
 const item = context.chronicledPull(s, banner, script(0, .1));
 assert.equal(item.rarity,5); assert.equal(item.name,'A'); assert.equal(item.isTarget,true);
 assert.equal(s.fate,0); assert.equal(s.fivePity,0);
});

test('fate 0: a roll at or above 50% gives another 5-star of the same category and sets fate to 1', () => {
 const s = fresh({fivePity:89});
 const item = context.chronicledPull(s, banner, script(0, .5, .0));
 assert.equal(item.isTarget,false); assert.equal(item.type,'角色');
 assert.notEqual(item.name,'A'); assert(banner.fiveCharacters.includes(item.name));
 assert.equal(s.fate,1);
});

test('fate 1: the next 5-star is always the target and clears fate without touching pity', () => {
 const s = fresh({fivePity:89,fate:1,fourPity:3});
 const item = context.chronicledPull(s, banner, script(0, .99));
 assert.equal(item.name,'A'); assert.equal(item.isTarget,true);
 assert.equal(s.fate,0); assert.equal(s.fivePity,0); assert.equal(s.fourPity,4);
});

test('weapon target only yields 5-star weapons', () => {
 const s = fresh({fivePity:89,targetName:'W1',targetType:'武器'});
 const miss = context.chronicledPull(s, banner, script(0,.9,.9));
 assert.equal(miss.name,'W2'); assert.equal(miss.type,'武器'); assert.equal(s.fate,1);
});

test('a lone 5-star in the category always hits the target', () => {
 const s = fresh({fivePity:89});
 const item = context.chronicledPull(s, {fiveCharacters:['A'],fiveWeapons:[],fourCharacters:[],fourWeapons:[],threeWeapons:[]}, script(0,.99));
 assert.equal(item.isTarget,true); assert.equal(s.fate,0);
});

test('changing the target clears fate and keeps pity; re-selecting the same target keeps fate', () => {
 const s = fresh({fate:1,fivePity:40,fourPity:5});
 context.chronicledSetTarget(s,'A','角色'); assert.equal(s.fate,1);
 context.chronicledSetTarget(s,'W1','武器');
 assert.equal(s.fate,0); assert.equal(s.targetName,'W1'); assert.equal(s.targetType,'武器');
 assert.equal(s.fivePity,40); assert.equal(s.fourPity,5);
});

test('4-star results ignore the target and do not change fate', () => {
 const s = fresh({fourPity:9,fate:1});
 const item = context.chronicledPull(s, banner, script(.99, .0));
 // 4-star: roll lands in the 4-star band; the next value picks character vs weapon.
 assert.equal(item.rarity,4); assert.equal(s.fate,1); assert.equal(s.fourPity,0);
 assert(banner.fourCharacters.includes(item.name) || banner.fourWeapons.includes(item.name));
});

test('4-star item type is split evenly between characters and weapons', () => {
 let seed = 1; const random = () => (seed = (seed*16807) % 2147483647) / 2147483647;
 let characters = 0, weapons = 0;
 for (let i = 0; i < 200000; i++) {
  const s = fresh({fourPity:9});
  const item = context.chronicledPull(s, banner, random);
  if (item.rarity === 4) (item.type === '角色' ? characters++ : weapons++);
 }
 const share = characters / (characters + weapons);
 assert(Math.abs(share - .5) < .01, String(share));
});

test('guarantees: never more than 89 non-5-star pulls and 9 non-4-star-or-better pulls', () => {
 const s = fresh(); let sinceFive = 0, sinceFour = 0;
 for (let i = 0; i < 20000; i++) {
  const item = context.chronicledPull(s, banner, () => .999999);
  sinceFive = item.rarity === 5 ? 0 : sinceFive + 1;
  sinceFour = item.rarity >= 4 ? 0 : sinceFour + 1;
  assert(sinceFive <= 89); assert(sinceFour <= 9);
 }
});

test('at most 180 pulls to obtain the target from pity 0 and fate 0', () => {
 // Worst case: always miss the 50% roll first, then take the hard pity twice.
 const s = fresh(); let pulls = 0, got = false;
 const random = () => .999999;
 while (!got && pulls < 400) { pulls++; const item = context.chronicledPull(s, banner, random); got = item.rarity === 5 && item.isTarget; }
 assert.equal(pulls, 180);
});

test('record keeps target and off-target statistics', () => {
 const s = fresh();
 context.chronicledRecord(s,{rarity:3,pity:1});
 context.chronicledRecord(s,{rarity:5,pity:80,isTarget:false});
 context.chronicledRecord(s,{rarity:5,pity:60,isTarget:true});
 assert.equal(s.total,3); assert.equal(s.totalFive,2); assert.equal(s.totalThree,1);
 assert.equal(s.targetCount,1); assert.equal(s.offTargetCount,1);
 assert.equal(s.lastTargetPulls,3); assert.equal(s.targetCyclePulls,0); assert.equal(s.fivePitySum,140);
});
