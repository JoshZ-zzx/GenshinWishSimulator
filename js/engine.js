var WishEngine = (function (catalog) {
  "use strict";

  function fivePityLimit(mode) {
    return mode === "weapon" ? 77 : 90;
  }

  function fiveRate(nextPity) {
    if (nextPity >= fivePityLimit("character")) return 1;
    if (nextPity <= 73) return .006;
    return Math.min(1, .006 + .06 * (nextPity - 73));
  }

  function fourRate(nextPity) {
    if (nextPity >= 10) return 1;
    if (nextPity === 9) return .561;
    return .051;
  }

  function pick(list, random) {
    return list[Math.floor(random() * list.length)];
  }

  function rarityPrefix(rarity, pity) {
    if (rarity === 5 && pity >= fivePityLimit("character")) return "五星硬保底 · ";
    if (rarity === 5 && pity >= 74) return "五星软保底 · ";
    if (rarity === 4 && pity >= 10) return "四星保底补发 · ";
    if (rarity === 4 && pity === 9) return "四星软保底 · ";
    return "";
  }

  function resolveFive(config, state, fallbackStandardFive, random, nextPity) {
    var name = config.up5;
    var mechanism = rarityPrefix(5, nextPity);
    // Keep the original save key for the counter used by the 5.0 probability tables.
    var radianceCounter = state.radianceLosses ?? 0;

    if (state.guaranteed5) {
      mechanism += "大保底：必定获得当期 UP";
      state.guaranteed5 = false;
    } else if (radianceCounter >= 3) {
      mechanism += "捕获明光：明光计数达到 3，必定触发";
      state.radianceLosses = 1;
    } else if (random() < .5) {
      mechanism += "小保底：50/50 未歪";
      state.radianceLosses = Math.max(0, radianceCounter - 1);
    } else {
      var standardPool = config.standard5.filter(function (character) {
        return character !== config.up5;
      });
      if (!standardPool.length) standardPool = fallbackStandardFive;
      name = pick(standardPool, random);

      mechanism += "小保底歪：下个五星进入大保底";
      state.guaranteed5 = true;
      state.radianceLosses = radianceCounter + 1;
    }

    state.fivePity = 0;
    state.fourPity += 1;

    return {
      name: name,
      rarity: 5,
      type: "角色",
      mechanism: mechanism,
      pity: nextPity,
      isUp: name === config.up5
    };
  }

  function resolveFour(config, state, random, nextPity) {
    var name;
    var type = "角色";
    var mechanism = rarityPrefix(4, nextPity);

    if (state.guaranteed4 || random() < .5) {
      name = pick(config.up4, random);
      mechanism += state.guaranteed4
        ? "四星大保底：获得 UP 四星"
        : "四星小保底：命中 UP 角色";
      state.guaranteed4 = false;
    } else {
      var offBannerCharacters = config.fourPool.filter(function (character) {
        return config.up4.indexOf(character) === -1;
      });
      if (offBannerCharacters.length && random() < .5) {
        name = pick(offBannerCharacters, random);
      } else {
        name = pick(config.fourWeapons, random);
        type = "武器";
      }
      mechanism += "四星小保底歪：下个四星必为 UP";
      state.guaranteed4 = true;
    }

    state.fivePity += 1;
    state.fourPity = 0;

    return {
      name: name,
      rarity: 4,
      type: type,
      mechanism: mechanism,
      pity: nextPity
    };
  }

  function resolveThree(config, state, random, nextPity) {
    state.fivePity += 1;
    state.fourPity += 1;

    return {
      name: pick(config.threeWeapons, random),
      rarity: 3,
      type: "武器",
      mechanism: "常规祈愿",
      pity: nextPity
    };
  }

  // random() supplies each roll in [0, 1). Return a new state for the next wish.
  function resolveWish(config, state, fallbackStandardFive, random) {
    var nextState = Object.assign({}, state);
    var nextFivePity = state.fivePity + 1;
    var nextFourPity = state.fourPity + 1;
    var fiveProbability = fiveRate(nextFivePity);
    var fourProbability = Math.min(fourRate(nextFourPity), 1 - fiveProbability);
    var roll = random();
    var item;

    if (roll < fiveProbability) {
      item = resolveFive(config, nextState, fallbackStandardFive, random, nextFivePity);
    } else if (roll < fiveProbability + fourProbability) {
      item = resolveFour(config, nextState, random, nextFourPity);
    } else {
      item = resolveThree(config, nextState, random, nextFivePity);
    }

    var type = item.type === "角色" ? "character" : "weapon";
    item.itemId = catalog.getItem(item.name, type, item.rarity).id;
    return { item: item, state: nextState };
  }

  // The reference weapon curve reaches 100% on pull 77.
  function weaponFiveRate(nextPity) {
    if (nextPity >= fivePityLimit("weapon")) return 1;
    return (7 + 70 * Math.max(0, nextPity - 62)) / 1000;
  }

  function weaponFourRate(nextPity) {
    if (nextPity >= 10) return 1;
    if (nextPity === 9) return .99;
    return nextPity === 8 ? .66 : .06;
  }

  function mixedDrop(characters, weapons, random) {
    if (!characters.length) return pick(weapons, random);
    if (!weapons.length) return pick(characters, random);
    return pick(random() < .5 ? characters : weapons, random);
  }

  function weaponFive(banner, state, target, random) {
    var featured = banner.featured.fiveWeapons;
    var offBanner = banner.drops.fiveWeapons.filter(function (item) { return !featured.includes(item); });
    var id;
    if (target && state.fatePoints) {
      id = target;
    } else if (state.guaranteed5 || !offBanner.length || random() < .75) {
      id = pick(featured, random);
    } else {
      id = pick(offBanner, random);
    }
    var isFeatured = featured.includes(id);
    var hit = target ? id === target : isFeatured;
    state.guaranteed5 = !isFeatured;
    state.fatePoints = target && !hit ? 1 : 0;
    return {
      id: id, isFeatured: isFeatured, isUp: hit,
      mechanism: hit ? (target ? "获得定轨武器" : "获得当期 UP 武器")
        : (isFeatured ? "获得另一把当期 UP 武器" : "获得非当期 UP 武器")
    };
  }

  function weaponFour(banner, state, random) {
    var featured = banner.featured.fourWeapons;
    var offWeapons = banner.drops.fourWeapons.filter(function (item) { return !featured.includes(item); });
    var hasOffBanner = banner.drops.fourCharacters.length || offWeapons.length;
    if (state.guaranteed4 || !hasOffBanner || random() < .75) {
      state.guaranteed4 = false;
      return { id: pick(featured, random), isFeatured: true, mechanism: "获得当期 UP 四星武器" };
    }
    state.guaranteed4 = true;
    return { id: mixedDrop(banner.drops.fourCharacters, offWeapons, random), isFeatured: false, mechanism: "四星未命中 UP，下一四星必为当期 UP" };
  }

  function chronicledFive(banner, state, target, random) {
    var group = catalog.findItem(target).type === "character" ? banner.drops.fiveCharacters : banner.drops.fiveWeapons;
    var hit = state.fatePoints > 0 || group.length === 1 || random() < .5;
    state.fatePoints = hit ? 0 : 1;
    var id = hit ? target : pick(group.filter(function (item) { return item !== target; }), random);
    return { id: id, isUp: hit, mechanism: hit ? "获得定轨目标" : "偏离定轨，获得同类别五星" };
  }

  function targetOptions(mode, banner) {
    if (!banner) return [];
    if (mode === "weapon") return banner.featured.fiveWeapons;
    if (mode === "chronicled") return banner.drops.fiveCharacters.concat(banner.drops.fiveWeapons);
    return [];
  }

  function resolvePoolWish(mode, banner, state, target, random) {
    if (!["weapon", "chronicled", "standard"].includes(mode)) throw new Error("未知祈愿类型");
    if (!banner) throw new Error("请先配置卡池");
    if (mode === "chronicled" && !target) throw new Error("请先选择集录祈愿定轨目标");
    if (target && !targetOptions(mode, banner).includes(target)) throw new Error("定轨目标不在当前卡池内");
    var nextState = Object.assign({}, state);
    var fivePity = state.fivePity + 1;
    var fourPity = state.fourPity + 1;
    var five = mode === "weapon" ? weaponFiveRate(fivePity) : fiveRate(fivePity);
    var four = mode === "weapon" ? weaponFourRate(fourPity) : fourRate(fourPity);
    var roll = random();
    var result;
    var pity;
    if (roll < five) {
      pity = fivePity;
      nextState.fivePity = 0;
      nextState.fourPity = fourPity;
      if (mode === "weapon") result = weaponFive(banner, nextState, target, random);
      else if (mode === "chronicled") result = chronicledFive(banner, nextState, target, random);
      else result = { id: mixedDrop(banner.drops.fiveCharacters, banner.drops.fiveWeapons, random), mechanism: "常驻祈愿" };
    } else if (roll < five + Math.min(four, 1 - five)) {
      pity = fourPity;
      nextState.fivePity = fivePity;
      nextState.fourPity = 0;
      if (mode === "weapon") result = weaponFour(banner, nextState, random);
      else result = { id: mixedDrop(banner.drops.fourCharacters, banner.drops.fourWeapons, random), mechanism: "常规祈愿" };
    } else {
      pity = fivePity;
      nextState.fivePity = fivePity;
      nextState.fourPity = fourPity;
      result = { id: pick(banner.drops.threeWeapons, random), mechanism: "常规祈愿" };
    }
    var item = catalog.findItem(result.id);
    if (!item) throw new Error("当前卡池缺少可抽取的物品");
    return {
      item: { itemId: item.id, name: item.name, rarity: item.rarity,
        type: item.type === "character" ? "角色" : "武器", pity: pity,
        mechanism: result.mechanism, isUp: result.isUp, isFeatured: result.isFeatured },
      state: nextState
    };
  }

  return { fivePityLimit: fivePityLimit, fiveRate: fiveRate, fourRate: fourRate, resolveWish: resolveWish, resolvePoolWish: resolvePoolWish, targetOptions: targetOptions };
}(typeof module !== "undefined" && module.exports ? require("../data/catalog.js") : WishCatalog));

if (typeof module !== "undefined" && module.exports) {
  module.exports = WishEngine;
}
