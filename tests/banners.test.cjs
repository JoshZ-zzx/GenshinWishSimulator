const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
function harness(saved) {
  const storage = new Map(saved ? [['test', JSON.stringify(saved)]] : []);
  const c = vm.createContext({JSON, Number, STORAGE_KEY:'test', localStorage:{getItem:k=>storage.get(k)||null, setItem:(k,v)=>storage.set(k,v)}, pulling:false});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../data/catalog.js'), 'utf8'), c);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/engine.js'), 'utf8'), c);
  vm.runInContext(app.slice(app.indexOf('      function clone('), app.indexOf('      function randomUnit(')), c);
  vm.runInContext(app.slice(app.indexOf('      function selectCurrentBanner('), app.indexOf('      function renderState(')), c);
  vm.runInContext('config = clone(DEFAULT_CONFIG); catalogs = clone(DEFAULT_CATALOGS); elementMap = clone(DEFAULT_ELEMENTS); wishState = clone(DEFAULT_STATE); chronicled = clone(DEFAULT_CHRONICLED);',c);
  for (const key of ['renderState','populateSettings','showToast']) c[key]=()=>{};
  c.loadData();
  return {c,storage};
}
const plain = value => JSON.parse(JSON.stringify(value));
test('new saves default to the first current banner with the shared featured four-stars',()=>{
  const {c}=harness(); const b=plain(c.CURRENT_BANNERS);
  assert.equal(c.config.up5,b.fiveStars[0]);
  assert.deepEqual(plain(c.config.up4), b.fourStars);
  for(const name of b.fiveStars) assert(c.catalogs.limitedFive.includes(name));
  for(const name of b.fourStars) assert(c.catalogs.fourCharacters.includes(name));
});
test('both switches preserve every pity and statistic, persist and reload',()=>{
  const {c,storage}=harness();
  Object.keys(c.wishState).forEach((key,i)=>{c.wishState[key]=typeof c.wishState[key]==='boolean'?true:i+1;});
  const before=plain(c.wishState);
  const fives=plain(c.CURRENT_BANNERS.fiveStars);
  for(const name of fives.slice().reverse().concat(fives[0])) {
    c.selectCurrentBanner(name);
    assert.equal(c.config.up5,name); assert.deepEqual(plain(c.wishState),before);
    assert.deepEqual(plain(c.config.up4),plain(c.CURRENT_BANNERS.fourStars));
    assert.deepEqual(JSON.parse(storage.get('test')).state,before);
    assert.equal(harness(JSON.parse(storage.get('test'))).c.config.up5,name);
  }
});
test('legacy custom saves retain their banner and pools; preset restores removed characters',()=>{
  const base=harness().c; const b=plain(base.CURRENT_BANNERS);
  const customFive=base.catalogs.limitedFive.find(n=>!b.fiveStars.includes(n));
  const customFours=base.catalogs.fourCharacters.filter(n=>!b.fourStars.includes(n)).slice(0,3);
  assert(customFive && customFours.length===3);
  const saved={config:plain(base.config),catalogs:plain(base.catalogs),state:plain(base.wishState),elements:{}};
  saved.config.up5=customFive;saved.config.up4=customFours.slice();
  saved.catalogs.limitedFive=saved.catalogs.limitedFive.filter(n=>!b.fiveStars.includes(n));
  saved.catalogs.fourCharacters=saved.catalogs.fourCharacters.filter(n=>!b.fourStars.includes(n));
  saved.config.fourPool=[customFours[0]];
  const {c}=harness(saved);
  assert.equal(c.config.up5,customFive); assert.deepEqual(plain(c.config.up4),customFours);
  assert.deepEqual(plain(c.config.fourPool),[customFours[0]]);
  const target=b.fiveStars[b.fiveStars.length-1];
  c.selectCurrentBanner(target);
  for(const name of b.fourStars) {assert(c.catalogs.fourCharacters.includes(name));assert(c.config.fourPool.includes(name));}
  assert(c.catalogs.limitedFive.includes(target));
});
test('switching refuses changes while pulling, and rejects unknown banners',()=>{
  const {c}=harness(); const before=plain(c.config);
  c.pulling=true;c.selectCurrentBanner(c.CURRENT_BANNERS.fiveStars[0]);assert.deepEqual(plain(c.config),before);
  c.pulling=false;c.selectCurrentBanner('unknown');assert.deepEqual(plain(c.config),before);
});
