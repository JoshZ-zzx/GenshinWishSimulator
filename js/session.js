var WishSession = (function (engine, banners, catalog) {
  "use strict";

  const modes = ['character', 'weapon', 'chronicled', 'standard'];
  const groups = {
    fiveCharacters: ['character', 5], fiveWeapons: ['weapon', 5],
    fourCharacters: ['character', 4], fourWeapons: ['weapon', 4], threeWeapons: ['weapon', 3]
  };
  const format = 'teyvat-wish-save';
  const rewards = { stardust: 0, starglitter: 0, masterlessStellaFortuna: 0 };

  function createMode(mode, banner, config) {
    const state = { ...catalog.defaultState };
    if (mode === 'weapon' || mode === 'chronicled') state.fatePoints = 0;
    return { bannerId: banner?.id ?? null, config, targetId: null, state, obtained: {}, rewards: { ...rewards } };
  }

  function customChronicled(preset) {
    return { id: 'custom-chronicled', name: '自定义集录祈愿', custom: true, drops: preset.standard.drops };
  }

  function createSave(preset = banners.current, time = Date.now()) {
    const chronicled = banners.getActiveChronicled(preset, time) ?? customChronicled(preset);
    return {
      catalogs: catalog.defaultCatalogs,
      catalogRevision: undefined,
      elements: undefined,
      weaponTypes: undefined,
      modes: {
        character: createMode('character', preset.character[0], banners.createCharacterConfig(preset.character[0])),
        weapon: createMode('weapon', preset.weapon, preset.weapon),
        chronicled: createMode('chronicled', chronicled, chronicled),
        standard: createMode('standard', preset.standard, preset.standard)
      }
    };
  }

  function withMode(save, key, mode) {
    return { ...save, modes: { ...save.modes, [key]: mode } };
  }

  function getMode(save, key) {
    if (!modes.includes(key)) throw new Error('未知祈愿类型');
    return save.modes[key];
  }

  function setTarget(save, key, targetId) {
    const mode = getMode(save, key);
    if (key !== 'weapon' && key !== 'chronicled') throw new Error('该祈愿类型不支持定轨');
    if (targetId !== null && !engine.targetOptions(key, mode.config).includes(targetId)) {
      throw new Error('定轨目标不在当前卡池内');
    }
    if (mode.targetId === targetId) return save;
    return withMode(save, key, { ...mode, targetId, state: { ...mode.state, fatePoints: 0, upCyclePulls: 0 } });
  }

  function setBanner(save, key, bannerId, config) {
    const mode = getMode(save, key);
    validateConfig(key, config);
    if (config === null ? bannerId !== null : typeof bannerId !== 'string' || !bannerId.trim()) {
      throw new Error('卡池期号无效');
    }
    const next = { ...mode, bannerId, config };
    if (key === 'chronicled') {
      if (config === null) next.disabled = true;
      else delete next.disabled;
    }
    if ((key === 'weapon' || key === 'chronicled') &&
        (mode.bannerId !== bannerId || (mode.targetId && !engine.targetOptions(key, config).includes(mode.targetId)))) {
      next.targetId = null;
      next.state = { ...mode.state, fatePoints: 0, upCyclePulls: 0 };
    }
    return withMode(save, key, next);
  }

  function setStartingState(save, key, inputs) {
    const mode = getMode(save, key);
    const state = normalizeState(key, { ...mode.state, ...inputs });
    if (!mode.targetId && state.fatePoints) state.fatePoints = 0;
    return withMode(save, key, { ...mode, state });
  }

  function resetMode(save, key) {
    const mode = getMode(save, key);
    return withMode(save, key, { ...mode, state: createMode(key, null, null).state, obtained: {}, rewards: { ...rewards } });
  }

  function resetBannerConfigs(save, preset = banners.current, time = Date.now()) {
    const defaults = createSave(preset, time).modes;
    return modes.reduce((next, key) => {
      const { bannerId, config } = defaults[key];
      return setBanner(next, key, bannerId, config);
    }, save);
  }

  function ownedCount(save, itemId) {
    return modes.reduce((total, key) => total + (save.modes[key].obtained[itemId]?.count ?? 0), 0);
  }

  function awardFor(item, previous) {
    if (item.type === 'weapon') {
      if (item.rarity === 3) return { ...rewards, stardust: 15 };
      return { ...rewards, starglitter: item.rarity === 5 ? 10 : 2 };
    }
    if (!previous) return { ...rewards };
    if (previous >= 7) {
      return item.rarity === 5 ? { ...rewards, starglitter: 25, masterlessStellaFortuna: 1 }
        : { ...rewards, starglitter: 5 };
    }
    return { ...rewards, starglitter: item.rarity === 5 ? 10 : 2 };
  }

  function recordStatistics(state, item, trackUp) {
    state.total += 1;
    if (trackUp) state.upCyclePulls += 1;
    if (item.rarity === 5) {
      state.totalFive += 1;
      state.fivePitySum += item.pity;
      if (trackUp && item.isUp) {
        state.upFiveCount += 1;
        state.lastUpPulls = state.upCyclePulls;
        state.upPullsSum += state.upCyclePulls;
        state.upCyclePulls = 0;
      } else if (trackUp) {
        state.offBannerFiveCount += 1;
      }
    } else if (item.rarity === 4) {
      state.totalFour += 1;
      state.fourPitySum += item.pity;
    } else {
      state.totalThree += 1;
    }
  }

  function draw(save, key, count, random, fallbackStandardFive = catalog.defaultCatalogs.standardFive) {
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('无效的祈愿次数');
    const previous = getMode(save, key);
    const mode = { ...previous, obtained: { ...previous.obtained }, rewards: { ...previous.rewards } };
    const next = withMode(save, key, mode);
    const results = [];
    for (let index = 0; index < count; index += 1) {
      const result = key === 'character'
        ? engine.resolveWish(mode.config, mode.state, fallbackStandardFive, random)
        : engine.resolvePoolWish(key, mode.config, mode.state, mode.targetId, random);
      const item = catalog.findItem(result.item.itemId);
      if (!item) throw new Error('无法记录未知祈愿物品');
      const award = awardFor(item, ownedCount(next, item.id));
      mode.state = result.state;
      recordStatistics(mode.state, result.item, key !== 'standard');
      mode.obtained[item.id] = { ...item, count: (mode.obtained[item.id]?.count ?? 0) + 1 };
      for (const name of Object.keys(rewards)) mode.rewards[name] += award[name];
      results.push({ ...result.item, rewards: award });
    }
    return { save: next, results };
  }

  function getStatistics(save, key) {
    const { state } = getMode(save, key);
    const tracked = state.upFiveCount + state.offBannerFiveCount;
    return {
      ...state,
      averageFivePity: state.totalFive ? state.fivePitySum / state.totalFive : null,
      averageUpPulls: state.upFiveCount ? state.upPullsSum / state.upFiveCount : null,
      upRate: tracked ? state.upFiveCount / tracked : null,
      offBannerRate: tracked ? state.offBannerFiveCount / tracked : null
    };
  }

  function object(value) {
    return value && typeof value === 'object' && !Array.isArray(value);
  }

  function validateConfig(key, config) {
    if (key === 'chronicled' && config === null) return;
    if (!object(config)) throw new Error('文件缺少卡池配置');
    if (key === 'character') return; // The existing settings normalize names and preserve custom entries.
    if (!object(config.drops)) throw new Error('文件缺少掉落名单');
    for (const [group, [type, rarity]] of Object.entries(groups)) {
      const ids = config.drops[group];
      if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some(id => {
        const item = catalog.findItem(id);
        return !item || item.id !== id || item.type !== type || item.rarity !== rarity;
      })) throw new Error('存档含无效掉落物品');
    }
    const drops = config.drops;
    if (!drops.threeWeapons.length || !(drops.fiveCharacters.length || drops.fiveWeapons.length) ||
        !(drops.fourCharacters.length || drops.fourWeapons.length)) throw new Error('掉落名单缺少必需的星级');
    if (key === 'weapon') {
      if (drops.fiveCharacters.length || !object(config.featured)) throw new Error('武器祈愿的 UP 名单无效');
      for (const group of ['fiveWeapons', 'fourWeapons']) {
        const ids = config.featured[group];
        if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
            ids.some(id => !drops[group].includes(id))) throw new Error('武器祈愿的 UP 名单无效');
      }
    }
  }

  function normalizeState(key, value) {
    const state = { ...catalog.defaultState };
    if (key === 'weapon' || key === 'chronicled') state.fatePoints = 0;
    for (const [name, initial] of Object.entries(state)) {
      const input = value[name];
      if (input === undefined) continue;
      if (typeof initial === 'boolean') {
        state[name] = input === true;
      } else {
        if (!Number.isSafeInteger(input) || input < 0) throw new Error('存档含无效数值');
        state[name] = input;
      }
    }
    state.fivePity = Math.min(engine.fivePityLimit(key) - 1, state.fivePity);
    state.fourPity = Math.min(99, state.fourPity);
    state.radianceLosses = key === 'character' ? Math.min(3, state.radianceLosses) : 0;
    if (state.fatePoints !== undefined) state.fatePoints = Math.min(1, state.fatePoints);
    if (key === 'character' && value.upCyclePulls === undefined) state.upCyclePulls = state.fivePity;
    return state;
  }

  function idForPreview(id) {
    if (typeof id !== 'string' || !id.startsWith('custom:')) return id;
    const item = catalog.findItem(id);
    return item && (catalog.previewFiveCharacters.includes(item.name) ||
      ['青枰', '吹葭', '金滕之镗'].includes(item.name)) ? item.id : id;
  }

  function readSave(payload, preset = banners.current, time = Date.now()) {
    if (!object(payload)) throw new Error('存档格式无效');
    let saved = payload;
    if ('format' in payload) {
      if (payload.format !== format || ![1, 2].includes(payload.version) || !object(payload.data) ||
          (payload.version === 2) !== ('modes' in payload.data)) throw new Error('不支持的存档格式或版本');
      saved = payload.data;
    }
    if (!object(saved.catalogs) || (saved.elements !== undefined && !object(saved.elements))
        || (saved.weaponTypes !== undefined && !object(saved.weaponTypes))) {
      throw new Error('文件缺少角色与武器列表');
    }
    if (!('modes' in saved)) {
      if (!object(saved.config) || !object(saved.state)) throw new Error('文件缺少祈愿状态或配置');
      const fresh = createSave(preset, time);
      const migrated = { ...fresh, catalogs: saved.catalogs, catalogRevision: saved.catalogRevision,
        elements: saved.elements, weaponTypes: saved.weaponTypes };
      const match = preset.character.find(banner => banners.createCharacterConfig(banner).up5 === catalog.normalizeName(saved.config.up5));
      return withMode(migrated, 'character', { ...fresh.modes.character, bannerId: match?.id ?? 'custom-character',
        config: saved.config, state: normalizeState('character', saved.state) });
    }
    if (!object(saved.modes)) throw new Error('文件缺少四池存档');
    const parsed = { catalogs: saved.catalogs, catalogRevision: saved.catalogRevision,
      elements: saved.elements, weaponTypes: saved.weaponTypes, modes: {} };
    for (const key of modes) {
      let mode = saved.modes[key];
      if (!object(mode) || !object(mode.state) || !object(mode.rewards) || !object(mode.obtained) ||
          (mode.config === null ? mode.bannerId !== null : typeof mode.bannerId !== 'string' || !mode.bannerId.trim())) {
        throw new Error('文件缺少祈愿状态或配置');
      }
      if (object(mode.config?.drops)) {
        const config = { ...mode.config, drops: { ...mode.config.drops } };
        if (object(config.featured)) config.featured = { ...config.featured };
        for (const list of [config.drops, config.featured]) {
          if (!object(list)) continue;
          for (const group of ['fiveCharacters', 'fourCharacters', 'fiveWeapons']) {
            if (!Array.isArray(list[group])) continue;
            const ids = list[group].map(idForPreview);
            if (ids.some((id, i) => id !== list[group][i])) list[group] = [...new Set(ids)];
          }
        }
        if (Array.isArray(config.displayPairs)) config.displayPairs = config.displayPairs.map(pair =>
          pair ? { ...pair, character: idForPreview(pair.character), weapon: idForPreview(pair.weapon) } : pair);
        mode = { ...mode, config, targetId: idForPreview(mode.targetId) };
      }
      validateConfig(key, mode.config);
      if (mode.targetId !== null && !engine.targetOptions(key, mode.config).includes(mode.targetId)) {
        throw new Error('存档定轨目标无效');
      }
      const state = normalizeState(key, mode.state);
      if (!mode.targetId && state.fatePoints) state.fatePoints = 0;
      const obtained = {};
      for (const [id, record] of Object.entries(mode.obtained)) {
        const item = catalog.findItem(id);
        if (!item || !object(record) || !Number.isSafeInteger(record.count) || record.count < 1) {
          throw new Error('存档含无效获得记录');
        }
        const count = (obtained[item.id]?.count ?? 0) + record.count;
        if (!Number.isSafeInteger(count)) throw new Error('存档含无效获得记录');
        obtained[item.id] = { ...item, count };
      }
      const balance = {};
      for (const name of Object.keys(rewards)) {
        const amount = mode.rewards[name];
        if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('存档含无效祈愿返还');
        balance[name] = amount;
      }
      parsed.modes[key] = { bannerId: mode.bannerId, config: mode.config, targetId: mode.targetId, state, obtained, rewards: balance };
      if (key === 'chronicled' && mode.config === null && mode.disabled === true) parsed.modes[key].disabled = true;
    }
    const chronicled = parsed.modes.chronicled;
    // Old saves could have no default Chronicled pool without the user disabling it.
    if (!chronicled.disabled && !chronicled.config?.custom && !banners.getActiveChronicled(preset, time)) {
      const custom = customChronicled(preset);
      return setBanner(parsed, 'chronicled', custom.id, custom);
    }
    return parsed;
  }

  function exportSave(save, now = new Date()) {
    return { format, version: 2, exportedAt: now.toISOString(), data: save };
  }

  return { createSave, readSave, exportSave, setTarget, setBanner, setStartingState, draw, ownedCount, getStatistics, resetMode, resetBannerConfigs };
}(
  typeof module !== 'undefined' && module.exports ? require('./engine.js') : WishEngine,
  typeof module !== 'undefined' && module.exports ? require('../data/banners.js') : WishBanners,
  typeof module !== 'undefined' && module.exports ? require('../data/catalog.js') : WishCatalog
));

if (typeof module !== 'undefined' && module.exports) {
  module.exports = WishSession;
}
