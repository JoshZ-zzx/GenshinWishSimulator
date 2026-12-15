const { getItem } = require('../../data/catalog.js');
const { current } = require('../../data/banners.js');

const itemId = name => getItem(name).id;
const drops = {
  fiveCharacters: ['玛拉妮', '基尼奇', '希诺宁', '恰斯卡', '瓦雷莎'].map(itemId),
  fiveWeapons: ['冲浪时光', '山王长牙', '岩峰巡歌', '星鹫赤羽', '溢彩心念'].map(itemId),
  fourCharacters: ['伊法', '伊安珊', '欧洛伦', '卡齐娜'].map(itemId),
  fourWeapons: current.standard.drops.fourWeapons,
  threeWeapons: current.standard.drops.threeWeapons
};

module.exports = {
  ...current,
  chronicled: {
    id: 'test-chronicled',
    name: '炎天铸名',
    drops,
    displayPairs: drops.fiveCharacters.map((character, index) => ({ character, weapon: drops.fiveWeapons[index] }))
  }
};
