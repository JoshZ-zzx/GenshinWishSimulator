var WishBanners = (function (catalog) {
  "use strict";

  var groups = {
    fiveCharacters: { type: "character", rarity: 5 },
    fiveWeapons: { type: "weapon", rarity: 5 },
    fourCharacters: { type: "character", rarity: 4 },
    fourWeapons: { type: "weapon", rarity: 4 },
    threeWeapons: { type: "weapon", rarity: 3 }
  };

  // 7.2 下半，国服（北京时间）。结束时刻不含在开放区间内。
  // https://genshin.hoyoverse.com/zh-tw/news/detail/167370
  // https://ys.mihoyo.com/main/m/news/detail/167388
  // 瓦列里从 7.3 起进入常驻；御三家只补入本期的常驻池。
  var eventFourCharacters = [
    "阿罗夏", "布伦妮", "叶洛亚", "雅珂达", "爱诺", "伊法", "塔利雅", "伊安珊",
    "蓝砚", "欧洛伦", "卡齐娜", "赛索斯", "夏沃蕾", "嘉明", "夏洛蒂", "菲米尼",
    "琳妮特", "绮良良", "卡维", "米卡", "瑶瑶", "珐露珊", "莱依拉", "坎蒂丝",
    "多莉", "柯莱", "鹿野院平藏", "久岐忍", "云堇", "五郎", "九条裟罗", "早柚",
    "托马", "烟绯", "罗莎莉亚", "辛焱", "迪奥娜", "砂糖", "重云", "诺艾尔",
    "班尼特", "菲谢尔", "凝光", "行秋", "北斗", "香菱", "雷泽", "芭芭拉"
  ];
  var standardFiveCharacters = catalog.defaultCatalogs.standardFive;
  var standardFiveWeapons = catalog.standardFiveWeapons;
  var standardFourWeapons = catalog.standardFourWeapons;
  var threeWeapons = catalog.defaultCatalogs.threeWeapons;
  var featuredFourCharacters = ["叶洛亚", "爱诺", "凝光"];
  var featuredFiveWeapons = ["朏魄含光", "霜结的誓金枝"];
  var featuredFourWeapons = ["便携动力锯", "测距规", "祭礼剑", "西风长枪", "昭心"];

  var current = {
    id: "7.2-2",
    label: "7.2 下半",
    startsAt: "2026-11-24T18:00:00+08:00",
    endsAt: "2026-12-15T15:00:00+08:00",
    character: [
      characterBanner("7.2-2-character-1", "华黍由仪", "兹白", featuredFourCharacters),
      characterBanner("7.2-2-character-2", "呀吼吼博物志", "莉奈娅", featuredFourCharacters)
    ],
    weapon: {
      id: "7.2-2-weapon",
      name: "神铸赋形",
      featured: {
        fiveWeapons: itemIds(featuredFiveWeapons, "fiveWeapons"),
        fourWeapons: itemIds(featuredFourWeapons, "fourWeapons")
      },
      drops: makeDrops({
        fiveWeapons: Array.from(new Set(featuredFiveWeapons.concat(standardFiveWeapons))),
        fourCharacters: eventFourCharacters,
        fourWeapons: Array.from(new Set(standardFourWeapons.concat(featuredFourWeapons))),
        threeWeapons: threeWeapons
      })
    },
    chronicled: {
      id: "7.2-2-chronicled",
      name: "炎天铸名",
      drops: makeDrops({
        fiveCharacters: ["瓦雷莎", "恰斯卡", "希诺宁", "玛拉妮", "基尼奇"],
        fiveWeapons: ["溢彩心念", "星鹫赤羽", "岩峰巡歌", "冲浪时光", "山王长牙"],
        fourCharacters: ["伊法", "伊安珊", "欧洛伦", "卡齐娜"],
        fourWeapons: standardFourWeapons.concat(["弥坚骨", "硕果钩", "镇山之钉", "乘浪的回旋", "缀花之翎"]),
        threeWeapons: threeWeapons
      }),
      displayPairs: [
        ["玛拉妮", "冲浪时光"],
        ["基尼奇", "山王长牙"],
        ["希诺宁", "岩峰巡歌"],
        ["恰斯卡", "星鹫赤羽"],
        ["瓦雷莎", "溢彩心念"]
      ].map(function (pair) {
        return {
          character: pair[0] ? itemId(pair[0], "fiveCharacters") : null,
          weapon: pair[1] ? itemId(pair[1], "fiveWeapons") : null
        };
      })
    },
    standard: {
      id: "standard",
      name: "奔行世间",
      drops: makeDrops({
        fiveCharacters: standardFiveCharacters,
        fiveWeapons: standardFiveWeapons,
        fourCharacters: eventFourCharacters.concat(catalog.starterFour),
        fourWeapons: standardFourWeapons,
        threeWeapons: threeWeapons
      })
    }
  };

  function itemId(name, group) {
    var expected = groups[group];
    var item = catalog.getItem(name);
    if (!item || item.type !== expected.type || item.rarity !== expected.rarity) {
      throw new Error("Invalid " + group + " item: " + name);
    }
    return item.id;
  }

  function itemIds(names, group) {
    return names.map(function (name) { return itemId(name, group); });
  }

  function makeDrops(lists) {
    var result = {};
    Object.keys(groups).forEach(function (group) {
      result[group] = itemIds(lists[group] || [], group);
    });
    return result;
  }

  function characterBanner(id, name, featuredFive, featuredFour) {
    return {
      id: id,
      name: name,
      featured: {
        fiveCharacters: itemIds([featuredFive], "fiveCharacters"),
        fourCharacters: itemIds(featuredFour, "fourCharacters")
      },
      drops: makeDrops({
        fiveCharacters: [featuredFive].concat(standardFiveCharacters),
        fourCharacters: eventFourCharacters,
        fourWeapons: standardFourWeapons,
        threeWeapons: threeWeapons
      })
    };
  }

  // Existing character saves and settings use names; only published presets use IDs.
  function createCharacterConfig(banner) {
    function names(ids) {
      return ids.map(function (id) { return catalog.itemsById[id].name; });
    }
    var featuredFive = banner.featured.fiveCharacters[0];
    return {
      up5: catalog.itemsById[featuredFive].name,
      standard5: names(banner.drops.fiveCharacters.filter(function (id) { return id !== featuredFive; })),
      up4: names(banner.featured.fourCharacters),
      fourPool: names(banner.drops.fourCharacters),
      fourWeapons: names(banner.drops.fourWeapons),
      threeWeapons: names(banner.drops.threeWeapons)
    };
  }

  function getActiveChronicled(preset, now) {
    var banner = preset.chronicled;
    if (!banner) return null;
    var time = now === undefined ? Date.now() : now;
    var start = Date.parse(banner.startsAt || preset.startsAt);
    var end = Date.parse(banner.endsAt || preset.endsAt);
    return time >= start && time < end ? banner : null;
  }

  function validateItems(ids, group, label) {
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length) {
      throw new Error(label + " has a missing or duplicate " + group + " list");
    }
    var expected = groups[group];
    ids.forEach(function (id) {
      var item = catalog.itemsById[id];
      if (!item || item.type !== expected.type || item.rarity !== expected.rarity) {
        throw new Error(label + " has an invalid " + group + " item: " + id);
      }
    });
  }

  function validateDrops(banner, requiredGroups, emptyGroups) {
    Object.keys(groups).forEach(function (group) {
      validateItems(banner.drops[group], group, banner.id);
    });
    if (requiredGroups.some(function (group) { return !banner.drops[group].length; }) ||
        emptyGroups.some(function (group) { return banner.drops[group].length; })) {
      throw new Error(banner.id + " has an invalid drop group");
    }
  }

  function validateFeatured(banner, counts) {
    Object.keys(counts).forEach(function (group) {
      var ids = banner.featured[group];
      validateItems(ids, group, banner.id + " featured");
      if (ids.length !== counts[group] || ids.some(function (id) { return !banner.drops[group].includes(id); })) {
        throw new Error(banner.id + " has an incomplete or non-droppable featured " + group + " list");
      }
    });
  }

  function validatePairs(banner) {
    if (!Array.isArray(banner.displayPairs) || !banner.displayPairs.length ||
        banner.displayPairs.some(function (pair) { return !pair.character && !pair.weapon; })) {
      throw new Error(banner.id + " has an empty display pair");
    }
    [["character", "fiveCharacters"], ["weapon", "fiveWeapons"]].forEach(function (column) {
      var group = column[1];
      var ids = banner.displayPairs.map(function (pair) { return pair[column[0]]; }).filter(Boolean);
      validateItems(ids, group, banner.id + " display");
      if (ids.length !== banner.drops[group].length || ids.some(function (id) { return !banner.drops[group].includes(id); })) {
        throw new Error(banner.id + " display pairs do not match " + group + " drops");
      }
    });
  }

  function validatePreset(preset) {
    var start = Date.parse(preset.startsAt);
    var end = Date.parse(preset.endsAt);
    if (!(start < end)) throw new Error(preset.id + " has an invalid time range");
    if (preset.character.length !== 2) throw new Error(preset.id + " needs two character banners");
    var pools = preset.character.concat(preset.weapon, preset.standard);
    if (preset.chronicled) pools.push(preset.chronicled);
    if (new Set(pools.map(function (banner) { return banner.id; })).size !== pools.length) {
      throw new Error(preset.id + " has duplicate banner IDs");
    }
    var baseGroups = ["fourCharacters", "fourWeapons", "threeWeapons"];
    preset.character.forEach(function (banner) {
      validateDrops(banner, baseGroups.concat("fiveCharacters"), ["fiveWeapons"]);
      validateFeatured(banner, { fiveCharacters: 1, fourCharacters: 3 });
    });
    if (preset.character[0].featured.fiveCharacters[0] === preset.character[1].featured.fiveCharacters[0]) {
      throw new Error(preset.id + " has duplicate featured five-star characters");
    }
    validateDrops(preset.weapon, baseGroups.concat("fiveWeapons"), ["fiveCharacters"]);
    validateFeatured(preset.weapon, { fiveWeapons: 2, fourWeapons: 5 });
    validateDrops(preset.standard, Object.keys(groups), []);
    if (preset.chronicled) {
      var chronicled = preset.chronicled;
      var chronicledStart = Date.parse(chronicled.startsAt || preset.startsAt);
      var chronicledEnd = Date.parse(chronicled.endsAt || preset.endsAt);
      if (!(start <= chronicledStart && chronicledStart < chronicledEnd && chronicledEnd <= end)) {
        throw new Error(chronicled.id + " has an invalid time range");
      }
      validateDrops(chronicled, ["threeWeapons"], []);
      if (!chronicled.drops.fourCharacters.length && !chronicled.drops.fourWeapons.length) {
        throw new Error(chronicled.id + " has no four-star items");
      }
      validatePairs(chronicled);
    }
  }

  validatePreset(current);
  return {
    current: current,
    createCharacterConfig: createCharacterConfig,
    getActiveChronicled: getActiveChronicled,
    validatePreset: validatePreset
  };
}(typeof module !== "undefined" && module.exports ? require("./catalog.js") : WishCatalog));

var DEFAULT_CONFIG = WishBanners.createCharacterConfig(WishBanners.current.character[0]);

if (typeof module !== "undefined" && module.exports) {
  module.exports = WishBanners;
}
