
    (function () {
      "use strict";


      function setItemArt(host, urls, fallback, eager, pendingImages) {
        var originalKey = (urls || []).join('|');
        var key = originalKey + ':' + fallback;
        if (host.getAttribute('data-image-key') === key) return;
        host.setAttribute('data-image-key', key);
        host.classList.add('remote-art');
        host.classList.remove('is-loaded', 'is-missing');
        host.replaceChildren();
        host.setAttribute('aria-hidden', 'true');
        var placeholder = document.createElement('span');
        placeholder.className = 'asset-fallback';
        placeholder.textContent = fallback;
        host.append(placeholder);
        if (!urls || !urls.length) { host.classList.add('is-missing'); return; }
        var image = document.createElement('img');
        image.alt = '';
        image.loading = eager ? 'eager' : 'lazy';
        image.decoding = 'async';
        image.fetchPriority = eager ? 'high' : 'low';
        image.referrerPolicy = 'no-referrer';
        var ready;
        if (pendingImages) pendingImages.push(new Promise(function (resolve) { ready = resolve; }));
        var next = 0;
        image.onload = async function () {
          if (pendingImages && typeof image.decode === 'function') {
            try {
              await image.decode();
            } catch (error) {
              tryNextImage();
              return;
            }
          }
          if (image.parentNode !== host) return;
          host.classList.add('is-loaded');
          host.removeAttribute('title');
          ready?.();
        };
        function tryNextImage() {
          if (image.parentNode !== host) return;
          next += 1;
          if (next < urls.length) image.src = urls[next];
          else {
            host.classList.add('is-missing');
            host.title = '图片暂不可用，名称与抽卡结果仍可正常查看';
            image.remove();
            ready?.();
          }
        }
        image.onerror = tryNextImage;
        host.append(image);
        image.src = urls[0];
      }

      function characterElement(name, elements = elementMap) {
        var key = WishCatalog.normalizeName(name);
        var element = Object.prototype.hasOwnProperty.call(elements, key) ? elements[key] : '';
        return Object.prototype.hasOwnProperty.call(ELEMENT_THEMES, element) ? element : '风';
      }

      function setElementColors(host, element) {
        var theme = ELEMENT_THEMES[element];
        host.style.setProperty('--card-primary', theme.primary);
        host.style.setProperty('--card-deep', theme.deep);
        host.style.setProperty('--card-rgb', theme.rgb);
      }

      function elementSymbol(element, eager = false, pendingImages) {
        var art = wishElement('span', 'element-art');
        setItemArt(art, ELEMENT_IMAGES[element], element, eager, pendingImages);
        setElementColors(art, element);
        return art;
      }

      function renderElementImage(host, element, text, eager = false, pendingImages) {
        host.replaceChildren(elementSymbol(element, eager, pendingImages), wishElement('span', '', text));
      }

      function characterName(name, text = name) {
        var element = characterElement(name);
        var label = wishElement('span', 'character-name');
        label.title = element + '元素';
        renderElementImage(label, element, text, true);
        return label;
      }

      function itemTypeLabel(item) {
        if (item.type === 'character') return characterElement(item.name) + '元素';
        return item.weaponType || WishCatalog.getItem(item.name)?.weaponType || weaponTypes[item.name] || '武器类型未设置';
      }

      function renderItemKind(host, item, pendingImages) {
        host.classList.add('item-kind');
        if (item.type === 'character') {
          var element = characterElement(item.name);
          setElementColors(host, element);
          renderElementImage(host, element, element + '元素', Boolean(pendingImages), pendingImages);
        } else host.textContent = itemTypeLabel(item);
      }

      // Original symbols for previews without a portrait or weapon image.
      var previewIcons = {
        "萍末": ["./assets/characters/pingmo.svg"],
        "青枰": ["./assets/characters/qingping.svg"],
        "吹葭": ["./assets/weapons/chuijia.svg"],
        "金滕之镗": ["./assets/weapons/jinteng.svg"]
      };

      for (const name of Object.keys(previewIcons)) {
        if (!ITEM_IMAGES[name]) ITEM_IMAGES[name] = previewIcons[name];
      }

      function itemImages(name, itemId) {
        var item = itemId ? WishCatalog.itemsById[itemId] : WishCatalog.getItem(name);
        var imageName = item ? item.name : WishCatalog.normalizeName(name);
        return Object.prototype.hasOwnProperty.call(ITEM_IMAGES, imageName) ? ITEM_IMAGES[imageName] : undefined;
      }

      function renderSelectionPreview(select) {
        var preview = document.getElementById(select.id + '-preview');
        if (!preview) return;
        var name = select.value;
        setItemArt(preview.querySelector('.remote-art'), itemImages(name), '✦', false);
        var element = characterElement(name, settingsDraftElements || elementMap);
        renderElementImage(preview.querySelector('small'), element, name + ' · ' + element + '元素');
      }

      function setupSelectionPreviews() {
        ['up-five-select','up-four-1','up-four-2','up-four-3'].forEach(function (selectId) {
          var select = id(selectId);
          var wrap = document.createElement('div');
          wrap.className = 'up-picker';
          select.parentNode.insertBefore(wrap, select);
          wrap.append(select);
          var preview = document.createElement('div');
          preview.className = 'up-selection-preview';
          preview.id = selectId + '-preview';
          var art = document.createElement('div');
          art.className = 'remote-art';
          preview.append(art, wishElement('small', 'item-kind'));
          wrap.append(preview);
          select.addEventListener('change', function () { renderSelectionPreview(select); });
        });
      }

      function updateSelectionPreviews() {
        ['up-five-select','up-four-1','up-four-2','up-four-3'].forEach(function (selectId) {
          renderSelectionPreview(id(selectId));
        });
      }

      function preloadImage(url, signal) {
        return new Promise(function (resolve) {
          var image = new Image();
          image.fetchPriority = 'low';
          image.referrerPolicy = 'no-referrer';
          var timer = window.setTimeout(stop, 15000);

          function finish(loaded) {
            window.clearTimeout(timer);
            signal.removeEventListener('abort', stop);
            image.onload = image.onerror = null;
            resolve(loaded);
          }

          function stop() {
            finish(false);
            image.removeAttribute('src');
          }

          image.onload = function () { finish(true); };
          image.onerror = function () { finish(false); };
          signal.addEventListener('abort', stop);
          image.src = url;
        });
      }

      function setupImagePreload() {
        var urls = Array.from(new Set([
          './assets/backgrounds/wish-sky.webp',
          ...Object.values(ITEM_IMAGES).flat(),
          ...Object.values(ELEMENT_IMAGES).flat()
        ]));
        var progress = id('image-preload-progress');
        var status = id('image-preload-status');
        var count = id('image-preload-count');
        var button = id('image-preload-button');
        var loaded = new Set();
        var failed = 0;
        var job = null;
        progress.max = urls.length;

        function updateCount() {
          progress.value = loaded.size + failed;
          count.textContent = '已加载 ' + loaded.size + ' / ' + urls.length + ' 张，失败 ' + failed + ' 张';
        }

        updateCount();
        button.addEventListener('click', async function () {
          if (job) {
            job.abort();
            button.disabled = true;
            return;
          }
          if (loaded.size === urls.length) loaded.clear();
          var queue = urls.filter(function (url) { return !loaded.has(url); });
          var next = 0;
          job = new AbortController();
          var signal = job.signal;
          failed = 0;
          status.textContent = '正在预加载…';
          button.textContent = '暂停预加载';
          updateCount();

          async function loadImages() {
            while (!signal.aborted && next < queue.length) {
              var url = queue[next++];
              var success = await preloadImage(url, signal);
              if (signal.aborted) return;
              if (success) loaded.add(url);
              else failed += 1;
              updateCount();
            }
          }
          await Promise.all(Array.from({ length: Math.min(5, queue.length) }, loadImages));
          job = null;
          button.disabled = false;
          if (signal.aborted) {
            status.textContent = '预加载已暂停';
            button.textContent = '继续预加载';
          } else if (failed) {
            status.textContent = '部分图片加载失败';
            button.textContent = '重试失败图片';
          } else {
            status.textContent = '图片预加载完成';
            button.textContent = '重新预加载';
          }
        });
      }

      var STORAGE_KEY = "teyvat-wish-standalone-v2";
      var LEGACY_STORAGE_KEY = "teyvat-wish-standalone-v1";
      var ANIMATIONS_KEY = STORAGE_KEY + '-animations';
      var PRIMOGEMS_PER_WISH = 160n;
      var saveLoadFailed = false;
      var unreadableSave = null;

      var currentCharacterBanners = WishBanners.current.character.map(WishBanners.createCharacterConfig);
      var config = clone(DEFAULT_CONFIG);
      var catalogs = clone(DEFAULT_CATALOGS);
      var elementMap = clone(DEFAULT_ELEMENTS);
      var weaponTypes = Object.create(null);
      var settingsDraftCatalogs = null;
      var settingsDraftElements = null;
      var settingsDraftWeaponTypes = null;
      var save = WishSession.createSave();
      var wishState = clone(DEFAULT_STATE);
      var modeLabels = { character: '限定五星角色祈愿', weapon: '武器祈愿', chronicled: '集录祈愿', standard: '常驻祈愿' };
      var activeMode = 'character';
      var modeMotionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
      var animationsEnabled = true;
      var modeAnimations = [];
      var lastBatches = {};
      var pulling = false;
      var wishTimer = 0;
      var toastTimer = 0;
      var toastExitTimer = 0;
      var toastReturnFocus = null;

      function id(name) {
        return document.getElementById(name);
      }

      function clone(value) {
        return JSON.parse(
          JSON.stringify(value)
        );
      }

      function unique(values) {
        return values.filter(
          function (value, index, list) {
            return list.indexOf(value) === index;
          }
        );
      }

      function clampInteger(
        value,
        minimum,
        maximum
      ) {
        value = Number(value);

        if (!Number.isFinite(value)) {
          return minimum;
        }

        return Math.max(
          minimum,
          Math.min(
            maximum,
            Math.floor(value)
          )
        );
      }

      function migrateName(value) {
        return WishCatalog.normalizeName(value);
      }

      function validSelection(
        values,
        catalog,
        fallback
      ) {
        if (!Array.isArray(values)) {
          return fallback.slice();
        }

        var cleaned = unique(
          values
            .map(migrateName)
            .filter(function (value) {
              return catalog.indexOf(value) !== -1;
            })
        );

        var fallbackValues = fallback
          .map(migrateName)
          .filter(function (value) {
            return catalog.indexOf(value) !== -1;
          });

        return cleaned.length
          ? cleaned
          : fallbackValues.length
            ? fallbackValues
            : catalog.slice();
      }

      function cleanCatalog(values) {
        if (!Array.isArray(values)) {
          return [];
        }

        return unique(
          values
            .map(function (value) {
              return migrateName(
                String(value).trim()
              );
            })
            .filter(function (value) {
              return value.length > 0;
            })
        );
      }

      function sanitizeCatalogs(value) {
        value =
          value && typeof value === "object"
            ? value
            : {};

        var next = {};

        Object.keys(DEFAULT_CATALOGS)
          .forEach(function (key) {
            var cleaned = cleanCatalog(
              value[key]
            );

            next[key] = cleaned.length
              ? cleaned
              : DEFAULT_CATALOGS[key].slice();
          });

        next.limitedFive =
          next.limitedFive.filter(
            function (name) {
              return (
                next.standardFive.indexOf(name) ===
                -1
              );
            }
          );

        if (!next.limitedFive.length) {
          next.limitedFive =
            DEFAULT_CATALOGS.limitedFive
              .filter(function (name) {
                return (
                  next.standardFive.indexOf(name) ===
                  -1
                );
              });
        }

        return next;
      }

      function sanitizeElements(value) {
        var next = clone(DEFAULT_ELEMENTS);
        var allowed = Object.keys(
          ELEMENT_THEMES
        );

        if (
          !value ||
          typeof value !== "object"
        ) {
          return next;
        }

        Object.keys(value).forEach(
          function (name) {
            if (
              allowed.indexOf(value[name]) !==
              -1
            ) {
              next[migrateName(name)] =
                value[name];
            }
          }
        );

        return next;
      }

      function sanitizeConfig(value) {
        value =
          value && typeof value === "object"
            ? value
            : {};

        var up4 = validSelection(
          value.up4,
          catalogs.fourCharacters,
          DEFAULT_CONFIG.up4
        );

        if (up4.length !== 3) {
          up4 =
            catalogs.fourCharacters
              .slice(0, 3);
        }

        var up5 = migrateName(value.up5);

        return {
          up5:
            catalogs.limitedFive.indexOf(
              up5
            ) !== -1
              ? up5
              : catalogs.limitedFive[0],

          standard5: validSelection(
            value.standard5,
            catalogs.standardFive,
            DEFAULT_CONFIG.standard5
          ),

          up4: up4,

          fourPool: validSelection(
            value.fourPool,
            catalogs.fourCharacters,
            DEFAULT_CONFIG.fourPool
          ),

          fourWeapons: validSelection(
            value.fourWeapons,
            catalogs.fourWeapons,
            DEFAULT_CONFIG.fourWeapons
          ),

          threeWeapons: validSelection(
            value.threeWeapons,
            catalogs.threeWeapons,
            DEFAULT_CONFIG.threeWeapons
          )
        };
      }

      function sanitizeState(value) {
        value =
          value && typeof value === "object"
            ? value
            : {};

        return {
          fivePity: clampInteger(
            value.fivePity,
            0,
            89
          ),

          fourPity: clampInteger(
            value.fourPity,
            0,
            99
          ),

          guaranteed5:
            value.guaranteed5 === true,

          guaranteed4:
            value.guaranteed4 === true,

          radianceLosses: clampInteger(
            value.radianceLosses,
            0,
            3
          ),

          total: clampInteger(
            value.total,
            0,
            1000000000
          ),

          totalFive: clampInteger(
            value.totalFive,
            0,
            1000000000
          ),

          totalFour: clampInteger(
            value.totalFour,
            0,
            1000000000
          ),

          totalThree: clampInteger(
            value.totalThree,
            0,
            1000000000
          ),

          upFiveCount: clampInteger(
            value.upFiveCount,
            0,
            1000000000
          ),

          offBannerFiveCount: clampInteger(
            value.offBannerFiveCount,
            0,
            1000000000
          ),

          fivePitySum: clampInteger(
            value.fivePitySum,
            0,
            90000000000
          ),

          fourPitySum: clampInteger(
            value.fourPitySum,
            0,
            10000000000
          ),

          upCyclePulls: clampInteger(
            value.upCyclePulls === undefined
              ? value.fivePity
              : value.upCyclePulls,
            0,
            1000000000
          ),

          lastUpPulls: clampInteger(
            value.lastUpPulls,
            0,
            1000000000
          ),

          upPullsSum: clampInteger(
            value.upPullsSum,
            0,
            100000000000
          )
        };
      }

      function currentSave() {
        var index = currentCharacterBanners.findIndex(function (banner) {
          return banner.up5 === config.up5 && matchesFeaturedFour(banner.up4, config.up4);
        });
        var character = Object.assign({}, save.modes.character, {
          bannerId: index < 0 ? 'custom-character' : WishBanners.current.character[index].id,
          config: config,
          state: wishState
        });
        return Object.assign({}, save, {
          catalogs: catalogs,
          catalogRevision: 2,
          elements: elementMap,
          weaponTypes: Object.keys(weaponTypes).length ? weaponTypes : undefined,
          modes: Object.assign({}, save.modes, { character: character })
        });
      }

      function readStoredSave() {
        return localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
      }

      function applyLoadedSave(saved) {
        catalogs = sanitizeCatalogs(saved.catalogs);
        if (!saved.catalogRevision) {
          var preview = WishCatalog.previewFiveCharacters.filter(function (name) {
            return !catalogs.limitedFive.includes(name) && !catalogs.standardFive.includes(name);
          });
          catalogs.limitedFive.unshift(...preview);
        }

        if ((saved.catalogRevision || 0) < 2) {
          if (!catalogs.limitedFive.includes("萍末") && !catalogs.standardFive.includes("萍末")) catalogs.limitedFive.unshift("萍末");
          if (!catalogs.fourCharacters.includes("青枰")) catalogs.fourCharacters.unshift("青枰");
          for (var weapon of ["吹葭", "金滕之镗"]) {
            if (!catalogs.fiveWeapons.includes(weapon)) catalogs.fiveWeapons.push(weapon);
          }
        }

        // Keep the former preset characters available in legacy custom catalogs.
        if (!catalogs.limitedFive.includes("米提亚") && !catalogs.standardFive.includes("米提亚")) catalogs.limitedFive.unshift("米提亚");
        if (!catalogs.fourCharacters.includes("瓦列里")) catalogs.fourCharacters.unshift("瓦列里");

        elementMap = sanitizeElements(saved.elements);
        weaponTypes = Object.create(null);
        Object.entries(saved.weaponTypes || {}).forEach(function ([name, type]) {
          if (WishCatalog.weaponTypes.includes(type)) weaponTypes[WishCatalog.normalizeName(name)] = type;
        });
        config = sanitizeConfig(saved.modes.character.config);
        wishState = saved.modes.character.state;
        save = saved;
      }

      function loadData() {
        var raw = null;
        try {
          raw = readStoredSave();
          if (raw === null) return;
          applyLoadedSave(WishSession.readSave(JSON.parse(raw)));
        } catch (error) {
          saveLoadFailed = true;
          unreadableSave = raw;
          config = clone(DEFAULT_CONFIG);
          catalogs = clone(DEFAULT_CATALOGS);
          elementMap = clone(DEFAULT_ELEMENTS);
          weaponTypes = Object.create(null);
          wishState = clone(DEFAULT_STATE);
          save = WishSession.createSave();
        }
      }

      function saveData(reportFailure = true) {
        save = currentSave();
        if (saveLoadFailed) return false;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
          return true;
        } catch (error) {
          if (reportFailure) showToast("浏览器阻止了本地存档，本次仍可继续使用", 'error');
          return false;
        }
      }

      function randomUnit() {
        if (
          window.crypto &&
          window.crypto.getRandomValues
        ) {
          var data = new Uint32Array(1);

          window.crypto.getRandomValues(data);

          return data[0] / 4294967296;
        }

        return Math.random();
      }

      async function makeWishes(count) {
        if (pulling || !canWish()) return;

        pulling = true;
        setWishButtonsDisabled(true);

        var batch;
        try {
          batch = WishSession.draw(currentSave(), activeMode, count, randomUnit, catalogs.standardFive);
        } catch (error) {
          pulling = false;
          setWishButtonsDisabled(false);
          showToast(error.message, 'error');
          return;
        }
        save = batch.save;
        wishState = save.modes.character.state;
        var mode = activeMode;
        lastBatches[mode] = batch.results;
        var pendingImages = [];
        var grid = buildResultGrid(batch.results, pendingImages);
        renderState();
        saveData();

        var stage = id('result-stage');
        var loadingTimer = window.setTimeout(function () {
          if (lastBatches[mode] === batch.results) {
            stage.replaceChildren(wishElement('p', 'result-loading', '正在准备祈愿图片…'));
          }
        }, 150);
        var imageDeadline;
        await Promise.race([
          Promise.all(pendingImages),
          new Promise(function (resolve) { imageDeadline = window.setTimeout(resolve, 1200); })
        ]);
        window.clearTimeout(loadingTimer);
        window.clearTimeout(imageDeadline);
        // An import can replace the save while the images are loading.
        if (lastBatches[mode] !== batch.results) return;
        stage.replaceChildren(grid);

        function finishWish() {
          pulling = false;
          setWishButtonsDisabled(false);
        }
        if (motionEnabled()) wishTimer = window.setTimeout(finishWish, count === 10 ? 720 : 420);
        else finishWish();
      }

      function setWishButtonsDisabled(disabled) {
        id('single-wish').disabled = disabled || !canWish();
        id('ten-wish').disabled = disabled || !canWish();
        id('settings-open').disabled = disabled;
        document.querySelectorAll('[data-wish-mode], #path-picker button, #path-controls button').forEach(function (button) {
          button.disabled = disabled;
        });
        renderCurrentBanners();
      }

      function formatAverage(
        total,
        count
      ) {
        if (!count) {
          return "—";
        }

        return (
          Math.round(
            total / count * 10
          ) / 10
        ) + " 抽";
      }

      function renderFiveCharacterCard(card, name, label) {
        if (!card.firstElementChild) card.append(id('featured-five-template').content.cloneNode(true));
        var element = characterElement(name);
        setElementColors(card, element);
        setItemArt(card.querySelector('.featured-avatar'), itemImages(name), '✦', true);
        card.querySelector('strong').textContent = name;
        card.querySelector('.featured-label').textContent = label;
        renderElementImage(card.querySelector('.element-badge'), element, element + '元素', true);
      }

      function renderFeaturedRoster() {
        renderFiveCharacterCard(id('up-five-card'), config.up5, '本期五星概率 UP');

        config.up4.forEach(
          function (character, index) {
            var number = index + 1;

            var element = characterElement(character);

            var card = id(
              "up-four-card-" + number
            );

            id(
              "up-four-name-" + number
            ).textContent = character;

            setItemArt(id("up-four-avatar-" + number), itemImages(character), '✦', true);
            renderElementImage(id("up-four-element-" + number), element, element + "元素", true);
            setElementColors(card, element);

            card.setAttribute(
              "aria-label",
              character +
              "，" +
              element +
              "元素，本期四星概率提升角色"
            );
          }
        );
      }

      function matchesFeaturedFour(first, second) {
        return first.length === second.length && first.every(function (name) { return second.includes(name); });
      }

      function setupCurrentBanners() {
        var host = id("current-banners");
        currentCharacterBanners.forEach(function (banner) {
          var button = document.createElement("button");
          button.type = "button";
          button.className = "current-banner-button";
          button.setAttribute("data-current-banner", banner.up5);
          button.addEventListener("click", function () { selectCurrentBanner(banner.up5); });
          host.append(button);
        });
      }

      function renderCurrentBanners() {
        Array.prototype.forEach.call(id("current-banners").children, function (button, index) {
          var banner = currentCharacterBanners[index];
          var selected = config.up5 === banner.up5 && matchesFeaturedFour(config.up4, banner.up4);
          button.setAttribute("aria-pressed", String(selected));
          button.replaceChildren(characterName(banner.up5, banner.up5 + (selected ? " · 当前祈愿" : " · 切换祈愿")));
          button.disabled = pulling;
        });
        var note = id('banner-switch-note');
        note.textContent = '切换继承保底与统计';
        var sharedFour = currentCharacterBanners[0].up4;
        if (currentCharacterBanners.every(function (banner) { return matchesFeaturedFour(banner.up4, sharedFour); })) {
          note.append(' · 共用四星 UP：');
          sharedFour.forEach(function (name, index) {
            if (index) note.append('、');
            note.append(characterName(name));
          });
        }
      }

      function selectCurrentBanner(name) {
        var banner = currentCharacterBanners.find(function (candidate) { return candidate.up5 === name; });
        if (pulling || !banner) return;
        // Restore preset characters even if they were removed in custom settings.
        catalogs.standardFive = catalogs.standardFive.filter(function (item) { return item !== name; });
        catalogs.limitedFive = unique(catalogs.limitedFive.concat(name));
        catalogs.fourCharacters = unique(catalogs.fourCharacters.concat(banner.up4));
        config.up5 = name;
        config.up4 = banner.up4.slice();
        config.fourPool = unique(config.fourPool.concat(config.up4));
        config.standard5 = config.standard5.filter(function (item) { return item !== name; });
        if (!config.standard5.length) {
          config.standard5 = banner.standard5.slice();
          catalogs.standardFive = unique(catalogs.standardFive.concat(config.standard5));
          catalogs.limitedFive = catalogs.limitedFive.filter(function (item) { return config.standard5.indexOf(item) === -1; });
        }
        [name].concat(config.up4).forEach(function (item) { elementMap[item] = DEFAULT_ELEMENTS[item]; });
        var stored = saveData(false);
        renderState();
        populateSettings(catalogs);
        showToast("已切换至" + name + "祈愿，保底与统计已继承" +
          (stored ? '' : '，仅在当前页面生效'), stored ? 'success' : 'info');
      }

      function renderState() {
        var character = activeMode === 'character';
        var standard = activeMode === 'standard';
        var pool = save.modes[activeMode];
        var banner = playablePool(activeMode);
        var state = character ? wishState : pool.state;
        var targetId = banner ? pool.targetId : null;
        var fatePoints = targetId ? state.fatePoints : 0;
        id('character-roster').hidden = !character;
        id('current-banners').hidden = !character;
        id('banner-switch-note').hidden = !character;
        id('wish-mode-label').parentElement.hidden = standard;
        id('wish-mode-label').textContent = modeLabels[activeMode];
        id('banner-name').hidden = standard || (!character && !banner);
        if (character) {
          id('banner-name').replaceChildren(characterName(config.up5, '「' + config.up5 + '」角色活动祈愿'));
          renderFeaturedRoster();
          renderCurrentBanners();
        } else id('banner-name').textContent = banner?.name || '';
        renderPathPicker(banner, pool);

        var fiveLimit = WishEngine.fivePityLimit(activeMode);
        var fourDisplay = Math.min(state.fourPity, 10);
        id('five-pity').replaceChildren(document.createTextNode(String(state.fivePity)), createCounterSuffix('/ ' + fiveLimit));
        id('five-progress').max = fiveLimit;
        id('five-progress').value = state.fivePity;
        id('four-pity').replaceChildren(document.createTextNode(String(fourDisplay)), createCounterSuffix('/ 10'));
        id('four-progress').value = fourDisplay;

        var guarantee = id('guarantee-state');
        guarantee.closest('.pity-item').hidden = standard;
        var awaitingPath = activeMode === 'chronicled' && !targetId;
        var guaranteedFive = (character || activeMode === 'weapon') && state.guaranteed5;
        var radianceReady = character && state.radianceLosses >= 3;
        guarantee.textContent = awaitingPath ? '—' : (guaranteedFive || fatePoints > 0 ? '大保底'
          : (radianceReady ? '明光保底' : '小保底'));
        guarantee.classList.toggle('gold', guaranteedFive || fatePoints > 0 || radianceReady);
        id('guarantee-detail').textContent = fatePoints > 0 ? '必定命中定轨目标'
          : (guaranteedFive ? '必定命中当期 UP' : (character ? (radianceReady ? '必定触发捕获明光' : '50% 命中当期 UP')
            : (activeMode === 'weapon' ? '75% 命中当期 UP' : (targetId ? '50% 命中定轨' : '等待定轨'))));

        var radiance = id('radiance-state');
        radiance.closest('.pity-item').hidden = !character;
        if (character) {
          radiance.textContent = state.radianceLosses + ' / 3';
          radiance.classList.toggle('gold', radianceReady);
          id('radiance-detail').textContent = radianceReady ? '下次小保底必定触发' : '歪了加 1，小保底命中减 1';
        }
        var supportsPath = activeMode === 'weapon' || activeMode === 'chronicled';
        id('fate-card').hidden = !supportsPath;
        id('fate-points').textContent = targetId ? fatePoints + ' / 1' : '—';
        id('fate-points').classList.toggle('gold', fatePoints > 0);
        id('fate-detail').textContent = targetId ? (fatePoints ? '下次出金命中定轨' : '偏离定轨时累积') : '尚未选择定轨';

        id('total-wishes').textContent = state.total + ' 抽';
        id('rarity-counts').textContent = state.totalFive + state.totalFour + state.totalThree || !state.total
          ? '五星 ' + state.totalFive + ' · 四星 ' + state.totalFour : '详细分类从本版开始记录';
        var allWishes = Object.values(save.modes).reduce(function (total, mode) {
          return total + BigInt(mode.state.total);
        }, 0n);
        id('all-wishes').textContent = allWishes.toLocaleString('zh-CN') + ' 抽';
        id('all-wishes-primogems').textContent = '约合 ' + (allWishes * PRIMOGEMS_PER_WISH).toLocaleString('zh-CN') + ' 原石';
        ['up-cycle-pulls', 'last-up-pulls', 'average-up-pulls'].forEach(function (key) {
          id(key).closest('.pity-item').hidden = standard;
        });
        id('up-cycle-pulls').textContent = state.upCyclePulls + ' 抽';
        id('up-cycle-detail').textContent = supportsPath && targetId ? '追踪当前定轨目标'
          : (activeMode === 'weapon' ? '追踪任一当期 UP' : '从上次 UP 后累计');
        id('last-up-pulls').textContent = state.lastUpPulls ? '第 ' + state.lastUpPulls + ' 抽' : '—';
        id('average-up-pulls').textContent = formatAverage(state.upPullsSum, state.upFiveCount);
        id('up-count-detail').textContent = '已获得 ' + state.upFiveCount + ' 个 UP 五星';
        id('average-five-pity').textContent = formatAverage(state.fivePitySum, state.totalFive);
        var tracked = state.upFiveCount + state.offBannerFiveCount;
        id('five-count-detail').textContent = standard ? '五星样本 ' + state.totalFive
          : (tracked ? 'UP ' + (100 * state.upFiveCount / tracked).toFixed(1) + '% · 歪 ' + (100 * state.offBannerFiveCount / tracked).toFixed(1) + '%'
            : 'UP — · 歪 —');
        id('single-wish-cost').textContent = standard ? '相遇之缘 ×1' : '✦ ' + PRIMOGEMS_PER_WISH.toLocaleString('zh-CN');
        id('ten-wish-cost').textContent = standard ? '相遇之缘 ×10' : '✦ ' + (10n * PRIMOGEMS_PER_WISH).toLocaleString('zh-CN');
        setWishButtonsDisabled(pulling);
      }

      function createCounterSuffix(text) {
        var suffix =
          document.createElement("i");

        suffix.textContent = text;

        return suffix;
      }

      function renderEmpty() {
        var stage =
          id("result-stage");

        stage.replaceChildren();

        var empty =
          document.createElement("div");

        empty.className = "empty";

        var symbol =
          document.createElement("span");

        symbol.className =
          "empty-symbol";

        symbol.setAttribute(
          "aria-hidden",
          "true"
        );

        symbol.textContent = "✧";

        var title =
          document.createElement("p");

        title.textContent =
          "星辰尚未回应";

        var detail =
          document.createElement("small");

        detail.textContent =
          "进行祈愿后，结果与触发机制会在这里展开";

        empty.append(
          symbol,
          title,
          detail
        );

        stage.append(empty);
      }

      function buildResultGrid(results, pendingImages) {
        var displayResults =
          results.length === 10
            ? results
                .slice()
                .sort(
                  function (
                    first,
                    second
                  ) {
                    return (
                      second.rarity -
                      first.rarity
                    );
                  }
                )
            : results;

        var grid =
          document.createElement("div");

        grid.className =
          "result-grid" +
          (
            displayResults.length === 1
              ? " single"
              : ""
          );

        displayResults.forEach(
          function (result, index) {
            var item = { name: result.name, type: result.type === '角色' ? 'character' : 'weapon' };
            var card =
              document.createElement(
                "button"
              );

            card.type = "button";

            card.className =
              "result-card rarity-" +
              result.rarity;

            card.style.animationDelay =
              String(index * 55) + "ms";

            card.setAttribute(
              "aria-label",
              result.name +
              "，" +
              result.rarity +
              "星" +
              result.type +
              "，" + itemTypeLabel(item) +
              "。本轮触发：" +
              result.mechanism
            );

            var rarity =
              document.createElement("div");

            rarity.className = "rarity";

            rarity.textContent =
              "★".repeat(result.rarity);

            var icon =
              document.createElement("div");

            icon.className = "item-icon";

            icon.setAttribute(
              "aria-hidden",
              "true"
            );

            setItemArt(icon, itemImages(result.name, result.itemId), result.type === "角色" ? '✦' : '⌁', true, pendingImages);

            var name =
              document.createElement(
                "strong"
              );

            name.className =
              "result-name";

            name.textContent =
              result.name;

            var type =
              document.createElement("span");

            type.className =
              "result-type";

            renderItemKind(type, item, pendingImages);

            var mechanism =
              document.createElement("div");

            mechanism.className =
              "mechanism";

            var trigger =
              document.createElement("span");

            trigger.textContent =
              "本轮触发";

            mechanism.append(
              trigger,
              document.createTextNode(
                result.mechanism
              )
            );

            card.append(
              rarity,
              icon,
              name,
              type,
              mechanism
            );

            if (result.rarity >= 4) {
              var pity =
                document.createElement(
                  "small"
                );

              pity.className =
                "pity-note";

              pity.textContent =
                "第 " +
                result.pity +
                " 抽出" +
                (
                  result.rarity === 5
                    ? "金"
                    : "紫"
                );

              card.append(pity);
            }

            grid.append(card);
          }
        );

        return grid;
      }

      function populateSelect(
        select,
        values
      ) {
        select.replaceChildren();

        values.forEach(
          function (value) {
            var option =
              document.createElement(
                "option"
              );

            option.value = value;
            option.textContent = value;

            select.append(option);
          }
        );
      }

      function setMultipleValue(
        select,
        values
      ) {
        Array.prototype.forEach.call(
          select.options,
          function (option) {
            option.selected =
              values.indexOf(
                option.value
              ) !== -1;
          }
        );
      }

      function getMultipleValue(select) {
        return Array.prototype.map.call(
          select.selectedOptions,
          function (option) {
            return option.value;
          }
        );
      }

      function populateSettings(source) {
        source = source || catalogs;

        populateSelect(
          id("up-five-select"),
          source.limitedFive
        );

        populateSelect(
          id("up-four-1"),
          source.fourCharacters
        );

        populateSelect(
          id("up-four-2"),
          source.fourCharacters
        );

        populateSelect(
          id("up-four-3"),
          source.fourCharacters
        );

        populateSelect(
          id("standard-five-select"),
          source.standardFive
        );

        populateSelect(
          id("four-character-select"),
          source.fourCharacters
        );

        populateSelect(
          id("four-weapon-select"),
          source.fourWeapons
        );

        populateSelect(
          id("three-weapon-select"),
          source.threeWeapons
        );
      }

      function syncSettings() {
        settingsDraftCatalogs =
          clone(catalogs);

        settingsDraftElements =
          clone(elementMap);
        settingsDraftWeaponTypes = Object.assign(Object.create(null), weaponTypes);

        populateSettings(
          settingsDraftCatalogs
        );

        id("up-five-select").value =
          config.up5;

        id("up-four-1").value =
          config.up4[0];

        id("up-four-2").value =
          config.up4[1];

        id("up-four-3").value =
          config.up4[2];

        setMultipleValue(
          id("standard-five-select"),
          config.standard5
        );

        setMultipleValue(
          id("four-character-select"),
          config.fourPool
        );

        setMultipleValue(
          id("four-weapon-select"),
          config.fourWeapons
        );

        setMultipleValue(
          id("three-weapon-select"),
          config.threeWeapons
        );

        syncCharacterStartingState();
        renderCatalogManager();
        syncPoolSettings();
      }

      function syncCharacterStartingState() {
        id("settings-five-pity").value =
          wishState.fivePity;

        id("settings-four-pity").value =
          wishState.fourPity;

        id("settings-guarantee-five").value =
          wishState.guaranteed5
            ? "big"
            : "small";

        id("settings-guarantee-four").value =
          wishState.guaranteed4
            ? "big"
            : "small";

        id("settings-radiance-losses").value =
          String(wishState.radianceLosses);

        id("settings-total").value =
          wishState.total;

        id("settings-total-five").value =
          wishState.totalFive;

        id("settings-total-four").value =
          wishState.totalFour;

        id("settings-total-three").value =
          wishState.totalThree;

        id("settings-up-five-count").value =
          wishState.upFiveCount;

        id("settings-off-banner-five-count")
          .value =
            wishState.offBannerFiveCount;

        id("settings-five-pity-sum").value =
          wishState.fivePitySum;

        id("settings-four-pity-sum").value =
          wishState.fourPitySum;

        id("settings-up-cycle-pulls").value =
          wishState.upCyclePulls;

        id("settings-last-up-pulls").value =
          wishState.lastUpPulls;

        id("settings-up-pulls-sum").value =
          wishState.upPullsSum;
      }

      function captureSettingsSelection() {
        return {
          up5: id("up-five-select").value,
          up4: [
            id("up-four-1").value,
            id("up-four-2").value,
            id("up-four-3").value
          ],
          standard5: getMultipleValue(
            id("standard-five-select")
          ),
          fourPool: getMultipleValue(
            id("four-character-select")
          ),
          fourWeapons: getMultipleValue(
            id("four-weapon-select")
          ),
          threeWeapons: getMultipleValue(
            id("three-weapon-select")
          )
        };
      }

      function setSingleValue(
        select,
        preferred
      ) {
        select.value = preferred;

        if (!select.value && select.options.length) {
          select.selectedIndex = 0;
        }
      }

      function setPoolValue(
        select,
        preferred
      ) {
        var valid = preferred.filter(
          function (value) {
            return Array.prototype.some.call(
              select.options,
              function (option) {
                return option.value === value;
              }
            );
          }
        );

        if (!valid.length) {
          valid = Array.prototype.map.call(
            select.options,
            function (option) {
              return option.value;
            }
          );
        }

        setMultipleValue(select, valid);
      }

      function refreshSettingsOptions(
        preserved
      ) {
        populateSettings(
          settingsDraftCatalogs
        );

        setSingleValue(
          id("up-five-select"),
          preserved.up5
        );

        var chosen = [];

        [
          id("up-four-1"),
          id("up-four-2"),
          id("up-four-3")
        ].forEach(function (select, index) {
          var preferred =
            preserved.up4[index];

          var preferredAvailable =
            Array.prototype.some.call(
              select.options,
              function (option) {
                return (
                  option.value === preferred
                );
              }
            );

          if (
            preferredAvailable &&
            chosen.indexOf(preferred) === -1
          ) {
            select.value = preferred;
          } else {
            var replacement =
              settingsDraftCatalogs
                .fourCharacters
                .filter(function (value) {
                  return (
                    chosen.indexOf(value) === -1
                  );
                })[0];

            select.value = replacement || "";
          }

          chosen.push(select.value);
        });

        setPoolValue(
          id("standard-five-select"),
          preserved.standard5
        );

        setPoolValue(
          id("four-character-select"),
          preserved.fourPool
        );

        setPoolValue(
          id("four-weapon-select"),
          preserved.fourWeapons
        );

        setPoolValue(
          id("three-weapon-select"),
          preserved.threeWeapons
        );
        Object.values(poolForms).forEach(function (form) { refreshPoolFields(form); });
      }

      function renderCatalogManager() {
        if (!settingsDraftCatalogs) {
          return;
        }

        var category =
          id("catalog-manager-category")
            .value;

        var values =
          settingsDraftCatalogs[category];

        populateSelect(
          id("catalog-manager-list"),
          values
        );

        var isCharacter =
          CHARACTER_CATALOGS.indexOf(
            category
          ) !== -1;

        id("catalog-item-element").hidden =
          !isCharacter;
        id('catalog-item-weapon-type').hidden = isCharacter;
        syncManagerWeaponType();

        id("catalog-manager-note").textContent =
          CATALOG_LABELS[category] +
          "现有 " +
          values.length +
          " 项。" +
          (
            isCharacter
              ? "添加或更新角色时请选择元素属性。"
              : "已收录武器会自动显示类型。添加或更新自定义武器时请选择武器类型。"
          );
      }

      function syncManagerWeaponType() {
        var select = id('catalog-item-weapon-type');
        if (select.hidden || !settingsDraftWeaponTypes) return;
        var name = migrateName(id('catalog-item-name').value.trim());
        var knownType = WishCatalog.getItem(name)?.weaponType;
        select.value = knownType || settingsDraftWeaponTypes[name] || '';
        select.disabled = Boolean(knownType);
      }

      function syncManagerSelectedItem() {
        var category =
          id("catalog-manager-category")
            .value;

        var selected = getMultipleValue(
          id("catalog-manager-list")
        );

        if (selected.length !== 1) {
          return;
        }

        id("catalog-item-name").value =
          selected[0];

        if (
          CHARACTER_CATALOGS.indexOf(
            category
          ) !== -1
        ) {
          id("catalog-item-element").value =
            settingsDraftElements[
              selected[0]
            ] || "风";
        } else syncManagerWeaponType();
      }

      function addCatalogItem() {
        var category =
          id("catalog-manager-category")
            .value;

        var name = migrateName(
          id("catalog-item-name")
            .value.trim()
        );

        if (!name) {
          showToast("请输入角色或武器名称", 'error');
          return;
        }

        var isCharacter =
          CHARACTER_CATALOGS.indexOf(
            category
          ) !== -1;

        if (isCharacter) {
          var conflictingCategory =
            CHARACTER_CATALOGS.filter(
              function (key) {
                return (
                  key !== category &&
                  settingsDraftCatalogs[key]
                    .indexOf(name) !== -1
                );
              }
            )[0];

          if (conflictingCategory) {
            showToast(
              name +
              "已存在于“" +
              CATALOG_LABELS[
                conflictingCategory
              ] +
              "”，请先从原分类删除", 'error'
            );

            return;
          }

          settingsDraftElements[name] =
            id("catalog-item-element").value;
        } else if (!WishCatalog.getItem(name)?.weaponType) {
          var weaponType = id('catalog-item-weapon-type').value;
          if (!WishCatalog.weaponTypes.includes(weaponType)) {
            showToast('请选择自定义武器的类型', 'error');
            return;
          }
          settingsDraftWeaponTypes[name] = weaponType;
        }

        var exists =
          settingsDraftCatalogs[category]
            .indexOf(name) !== -1;

        if (!exists) {
          settingsDraftCatalogs[category]
            .push(name);
        }

        var preserved =
          captureSettingsSelection();

        refreshSettingsOptions(preserved);
        id("catalog-item-name").value = "";
        renderCatalogManager();

        showToast(
          exists
            ? isCharacter
              ? "条目的元素属性已更新"
              : "武器条目已更新"
            : "已添加到" +
              CATALOG_LABELS[category]
        );
      }

      function deleteCatalogItems() {
        var category =
          id("catalog-manager-category")
            .value;

        var selected = getMultipleValue(
          id("catalog-manager-list")
        );

        if (!selected.length) {
          showToast("请先选择要删除的条目", 'error');
          return;
        }

        var minimum =
          category === "fourCharacters"
            ? 3
            : 1;

        if (
          settingsDraftCatalogs[category]
            .length - selected.length <
          minimum
        ) {
          showToast(
            category === "fourCharacters"
              ? "四星角色至少保留 3 名"
              : "每个分类至少保留 1 项", 'error'
          );

          return;
        }

        var preserved =
          captureSettingsSelection();

        settingsDraftCatalogs[category] =
          settingsDraftCatalogs[category]
            .filter(function (value) {
              return selected.indexOf(value) === -1;
            });

        selected.forEach(function (name) {
          var stillUsed =
            CHARACTER_CATALOGS.some(
              function (key) {
                return (
                  settingsDraftCatalogs[key]
                    .indexOf(name) !== -1
                );
              }
            );

          if (!stillUsed) {
            delete settingsDraftElements[name];
          }
        });

        refreshSettingsOptions(preserved);
        id("catalog-item-name").value = "";
        renderCatalogManager();
        showToast("已删除所选条目");
      }

      function restoreCatalogCategory() {
        var category =
          id("catalog-manager-category")
            .value;

        var preserved =
          captureSettingsSelection();

        settingsDraftCatalogs[category] =
          DEFAULT_CATALOGS[category].slice();

        if (
          category === "limitedFive" ||
          category === "standardFive"
        ) {
          var other =
            category === "limitedFive"
              ? "standardFive"
              : "limitedFive";

          settingsDraftCatalogs[category] =
            settingsDraftCatalogs[category]
              .filter(function (name) {
                return (
                  settingsDraftCatalogs[other]
                    .indexOf(name) === -1
                );
              });
        }

        Object.keys(DEFAULT_ELEMENTS)
          .forEach(function (name) {
            settingsDraftElements[name] =
              DEFAULT_ELEMENTS[name];
          });

        refreshSettingsOptions(preserved);
        renderCatalogManager();
        showToast("已恢复该分类默认条目");
      }

      function resetUpPool() {
        if (!settingsDraftCatalogs) {
          return;
        }

        var preserved =
          captureSettingsSelection();

        settingsDraftCatalogs.standardFive =
          settingsDraftCatalogs.standardFive
            .filter(function (name) {
              return name !== DEFAULT_CONFIG.up5;
            });

        settingsDraftCatalogs.fourCharacters =
          settingsDraftCatalogs.fourCharacters
            .filter(function (name) {
              return name !== DEFAULT_CONFIG.up5;
            });

        if (
          settingsDraftCatalogs.limitedFive
            .indexOf(DEFAULT_CONFIG.up5) === -1
        ) {
          settingsDraftCatalogs.limitedFive
            .push(DEFAULT_CONFIG.up5);
        }

        DEFAULT_CONFIG.up4.forEach(
          function (name) {
            settingsDraftCatalogs.limitedFive =
              settingsDraftCatalogs.limitedFive
                .filter(function (value) {
                  return value !== name;
                });

            settingsDraftCatalogs.standardFive =
              settingsDraftCatalogs.standardFive
                .filter(function (value) {
                  return value !== name;
                });

            if (
              settingsDraftCatalogs.fourCharacters
                .indexOf(name) === -1
            ) {
              settingsDraftCatalogs.fourCharacters
                .push(name);
            }
          }
        );

        [DEFAULT_CONFIG.up5]
          .concat(DEFAULT_CONFIG.up4)
          .forEach(function (name) {
            if (DEFAULT_ELEMENTS[name]) {
              settingsDraftElements[name] =
                DEFAULT_ELEMENTS[name];
            }
          });

        preserved.up5 = DEFAULT_CONFIG.up5;
        preserved.up4 =
          DEFAULT_CONFIG.up4.slice();
        preserved.fourPool = unique(
          preserved.fourPool.concat(
            DEFAULT_CONFIG.up4
          )
        );

        refreshSettingsOptions(preserved);
        renderCatalogManager();
        showToast(
          "已恢复源码默认 UP，保存后生效"
        );
      }

      function saveSettings() {
        var up4 = [
          id("up-four-1").value,
          id("up-four-2").value,
          id("up-four-3").value
        ];

        var standard5 =
          getMultipleValue(
            id("standard-five-select")
          );

        var fourPool =
          getMultipleValue(
            id("four-character-select")
          );

        var fourWeapons =
          getMultipleValue(
            id("four-weapon-select")
          );

        var threeWeapons =
          getMultipleValue(
            id("three-weapon-select")
          );

        if (
          unique(up4).length !== 3
        ) {
          selectSettingsPage('character', true);
          showToast(
            "三名四星 UP 角色不能重复", 'error'
          );

          return;
        }

        if (
          !standard5.length ||
          !fourPool.length ||
          !fourWeapons.length ||
          !threeWeapons.length
        ) {
          selectSettingsPage('character', true);
          showToast(
            "常驻五星、四星角色、四星武器和三星武器池均不可为空", 'error'
          );

          return;
        }

        var nextSave = currentSave();
        for (var form of Object.values(poolForms)) {
          try {
            nextSave = readPoolSettings(nextSave, form);
          } catch (error) {
            selectSettingsPage(form.key, true);
            showToast(error.message, 'error');
            return;
          }
        }
        save = nextSave;
        catalogs = sanitizeCatalogs(
          settingsDraftCatalogs
        );

        elementMap = sanitizeElements(
          settingsDraftElements
        );
        weaponTypes = settingsDraftWeaponTypes;

        config = sanitizeConfig({
          up5:
            id("up-five-select").value,

          up4: up4,

          standard5: standard5,

          fourPool: fourPool,

          fourWeapons: fourWeapons,

          threeWeapons: threeWeapons
        });

        wishState = sanitizeState({
          fivePity:
            id("settings-five-pity").value,
          fourPity:
            id("settings-four-pity").value,
          guaranteed5:
            id("settings-guarantee-five")
              .value === "big",
          guaranteed4:
            id("settings-guarantee-four")
              .value === "big",
          radianceLosses:
            id("settings-radiance-losses")
              .value,
          total:
            id("settings-total").value,
          totalFive:
            id("settings-total-five").value,
          totalFour:
            id("settings-total-four").value,
          totalThree:
            id("settings-total-three").value,
          upFiveCount:
            id("settings-up-five-count").value,
          offBannerFiveCount:
            id("settings-off-banner-five-count")
              .value,
          fivePitySum:
            id("settings-five-pity-sum").value,
          fourPitySum:
            id("settings-four-pity-sum").value,
          upCyclePulls:
            id("settings-up-cycle-pulls").value,
          lastUpPulls:
            id("settings-last-up-pulls").value,
          upPullsSum:
            id("settings-up-pulls-sum").value
        });

        var stored = saveData(false);
        renderState();
        syncSettings();
        updateSelectionPreviews();
        showToast(stored ? "卡池与祈愿状态已保存" : "设置已应用，仅在当前页面生效", stored ? 'success' : 'info');
      }

      function openModal(modalId) {
        var modal = id(modalId);

        if (modalId === 'settings-modal') modal.querySelector('[role="dialog"]').append(id('notifications'));
        modal.hidden = false;

        document.body.style.overflow =
          "hidden";

        var focusTarget =
          modal.querySelector(
            "input, select, button"
          );

        if (focusTarget) {
          focusTarget.focus();
        }
      }

      function closeModal(modalId) {
        id(modalId).hidden = true;

        if (modalId === "records-modal") id("records-open").focus();

        if (modalId === "settings-modal") {
          document.body.append(id('notifications'));
          settingsDraftCatalogs = null;
          settingsDraftElements = null;
          settingsDraftWeaponTypes = null;
          id('settings-open').focus();
        }

        if (
          id("settings-modal").hidden &&
          id("rules-modal").hidden &&
          id("guide-modal").hidden &&
          id("records-modal").hidden
        ) {
          document.body.style.overflow =
            "";
        }
      }

      function showToast(message, tone = 'success') {
        var toast = id('toast');
        var presentation = {
          success: ['✓', '操作成功'],
          info: ['i', '提示'],
          error: ['!', '操作未完成']
        }[tone];
        if (!toast.contains(document.activeElement)) toastReturnFocus = document.activeElement;
        window.clearTimeout(toastExitTimer);
        toast.classList.remove('is-leaving');
        toast.dataset.tone = tone;
        id('toast-icon').textContent = presentation[0];
        id('toast-title').textContent = presentation[1];
        id('toast-message').textContent = message;
        toast.hidden = false;
        id('toast-status').textContent = tone === 'error' ? '' : message;
        id('toast-alert').textContent = tone === 'error' ? message : '';
        scheduleToastDismiss();
      }

      function scheduleToastDismiss() {
        var toast = id('toast');
        window.clearTimeout(toastTimer);
        if (toast.hidden || toast.classList.contains('is-leaving') || toast.matches(':hover') || toast.contains(document.activeElement)) return;
        toastTimer = window.setTimeout(dismissToast, toast.dataset.tone === 'error' ? 6500 : 4500);
      }

      function dismissToast() {
        var toast = id('toast');
        if (toast.hidden || toast.classList.contains('is-leaving')) return;
        window.clearTimeout(toastTimer);
        if (toast.contains(document.activeElement)) {
          if (toastReturnFocus?.getClientRects().length) toastReturnFocus.focus({ preventScroll: true });
          else if (!id('settings-modal').hidden) id('settings-modal').querySelector('[data-close="settings-modal"]').focus();
        }
        if (!motionEnabled()) {
          toast.hidden = true;
          return;
        }
        toast.classList.add('is-leaving');
        toastExitTimer = window.setTimeout(function () {
          toast.hidden = true;
          toast.classList.remove('is-leaving');
        }, 200);
      }

      function resetAllConfigs() {
        if (pulling) return;
        if (!window.confirm('将四个卡池恢复为当期默认配置？换期或失效的定轨将清除，设置中未保存的修改也会丢弃。')) return;

        save = WishSession.resetBannerConfigs(currentSave());
        config = save.modes.character.config;
        var required = {
          limitedFive: [config.up5],
          standardFive: config.standard5,
          fourCharacters: config.fourPool,
          fourWeapons: config.fourWeapons,
          threeWeapons: config.threeWeapons
        };
        // The character settings and save loader require configured drops to exist in the library.
        var categoryByItem = new Map();
        Object.entries(required).forEach(function ([category, names]) {
          names.forEach(function (name) { categoryByItem.set(name, category); });
        });
        Object.keys(catalogs).forEach(function (category) {
          var names = catalogs[category].filter(function (name) {
            return !categoryByItem.has(name) || categoryByItem.get(name) === category;
          });
          catalogs[category] = unique(names.concat(required[category] || []));
        });

        var stored = saveData(false);
        syncSettings();
        updateSelectionPreviews();
        renderState();
        showToast('四个卡池已恢复当期默认配置' + (stored ? '' : '，仅在当前页面生效'), stored ? 'success' : 'info');
      }

      function resetRecords(keys, label) {
        if (pulling) return;
        if (!window.confirm('确认清空' + label + '的保底、累计统计、获得记录和返还？卡池配置和定轨目标会保留。')) {
          showToast('已取消重置', 'info');
          return;
        }
        save = keys.reduce(WishSession.resetMode, currentSave());
        wishState = save.modes.character.state;
        keys.forEach(function (key) {
          delete lastBatches[key];
          if (key === 'character') syncCharacterStartingState();
          else syncPoolStartingState(poolForms[key]);
        });
        var stored = saveData(false);
        renderState();
        if (keys.includes(activeMode)) renderEmpty();
        showToast(label + '的数据已重置' + (stored ? '' : '，仅在当前页面生效'), stored ? 'success' : 'info');
      }

      function bindEvents() {
        modeMotionPreference.addEventListener('change', function (event) {
          if (event.matches) stopWishModeAnimations();
        });
        id('animations-enabled').addEventListener('change', function () {
          applyAnimationPreference(this.checked);
          var message = this.checked ? '页面动画已开启' : '页面动画已关闭';
          try {
            localStorage.setItem(ANIMATIONS_KEY, this.checked ? 'on' : 'off');
            showToast(message);
          } catch (error) {
            showToast(message + '，浏览器未能保存此设置', 'info');
          }
        });
        id('toast-close').addEventListener('click', dismissToast);
        ['mouseenter', 'mouseleave', 'focusin', 'focusout'].forEach(function (type) {
          id('toast').addEventListener(type, scheduleToastDismiss);
        });
        document.querySelectorAll('[data-wish-mode]').forEach(function (button) {
          button.addEventListener('click', function () { switchWishMode(button.dataset.wishMode, true); });
        });
        id('clear-path').addEventListener('click', function () { choosePath(null); });
        id('records-open').addEventListener('click', function () { renderRecords(); openModal('records-modal'); });
        id('backup-import-open').addEventListener('click', function () { id('backup-import').click(); });
        window.addEventListener('focus', function () {
          if (activeMode === 'chronicled' && !pulling) renderState();
        });
        id("single-wish")
          .addEventListener(
            "click",
            function () {
              makeWishes(1);
            }
          );

        id("ten-wish")
          .addEventListener(
            "click",
            function () {
              makeWishes(10);
            }
          );

        id("settings-open")
          .addEventListener(
            "click",
            function () {
              syncSettings();
              selectSettingsPage(activeMode, false);
              updateSelectionPreviews();
              openModal(
                "settings-modal"
              );
            }
          );

        id("guide-open")
          .addEventListener(
            "click",
            function () {
              openModal(
                "guide-modal"
              );
            }
          );

        id("rules-open")
          .addEventListener(
            "click",
            function () {
              openModal(
                "rules-modal"
              );
            }
          );

        id("settings-save")
          .addEventListener(
            "click",
            saveSettings
          );

        id("reset-up-pool")
          .addEventListener(
            "click",
            resetUpPool
          );

        id("catalog-manager-category")
          .addEventListener(
            "change",
            function () {
              id("catalog-item-name").value =
                "";
              renderCatalogManager();
            }
          );

        id("catalog-manager-list")
          .addEventListener(
            "change",
            syncManagerSelectedItem
          );

        id("catalog-add")
          .addEventListener(
            "click",
            addCatalogItem
          );

        id("catalog-delete")
          .addEventListener(
            "click",
            deleteCatalogItems
          );

        id("catalog-restore")
          .addEventListener(
            "click",
            restoreCatalogCategory
          );

        id("catalog-item-name")
          .addEventListener('input', syncManagerWeaponType);

        id("catalog-item-name")
          .addEventListener(
            "keydown",
            function (event) {
              if (event.key === "Enter") {
                event.preventDefault();
                addCatalogItem();
              }
            }
          );

        id('reset-record').addEventListener('click', function () { resetRecords(['character'], modeLabels.character); });
        id('reset-all-configs').addEventListener('click', resetAllConfigs);
        id('reset-all-records').addEventListener('click', function () { resetRecords(Object.keys(modeLabels), '所有卡池'); });

        document.addEventListener(
          "click",
          function (event) {
            var closeTarget =
              event.target.closest(
                "[data-close]"
              );

            if (closeTarget) {
              closeModal(
                closeTarget.getAttribute(
                  "data-close"
                )
              );
            }

            var resultCard =
              event.target.closest(
                ".result-card"
              );

            var resultCards =
              id("result-stage")
                .querySelectorAll(
                  ".result-card"
                );

            Array.prototype.forEach.call(
              resultCards,
              function (card) {
                if (card !== resultCard) {
                  card.classList.remove(
                    "is-active"
                  );
                }
              }
            );

            if (resultCard) {
              resultCard.classList.toggle(
                "is-active"
              );
            }

            if (
              event.target.id !== 'settings-modal' &&
              event.target.classList.contains(
                "modal-backdrop"
              )
            ) {
              closeModal(
                event.target.id
              );
            }
          }
        );

        document.addEventListener(
          "keydown",
          function (event) {
            if (
              event.key !== "Escape"
            ) {
              return;
            }

            if (
              !id("rules-modal").hidden
            ) {
              closeModal(
                "rules-modal"
              );
            }

            if (!id("records-modal").hidden) closeModal("records-modal");

            if (
              !id("guide-modal").hidden
            ) {
              closeModal(
                "guide-modal"
              );
            }
          }
        );
      }

      function activeChronicled() {
        return WishBanners.getActiveChronicled(WishBanners.current);
      }

      function playablePool(key) {
        var pool = save.modes[key];
        return pool.config && (key !== 'chronicled' || pool.config.custom || pool.bannerId === activeChronicled()?.id)
          ? pool.config : null;
      }

      function canWish() {
        return activeMode !== 'chronicled' || WishEngine.targetOptions('chronicled', playablePool('chronicled')).includes(save.modes.chronicled.targetId);
      }

      function motionEnabled() {
        return animationsEnabled && !modeMotionPreference.matches;
      }

      function applyAnimationPreference(enabled) {
        animationsEnabled = enabled;
        document.documentElement.toggleAttribute('data-animations-off', !enabled);
        id('animations-enabled').checked = enabled;
        if (!enabled) stopWishModeAnimations();
      }

      function stopWishModeAnimations() {
        modeAnimations.forEach(function (animation) { animation.cancel(); });
        modeAnimations = [];
      }

      function animateModeMove(element, x, y) {
        if (Math.abs(x) < .5 && Math.abs(y) < .5) return;
        modeAnimations.push(element.animate(
          [{ transform: 'translate(' + x + 'px, ' + y + 'px)' }, { transform: 'none' }],
          { duration: 300, easing: 'cubic-bezier(.22, 1, .36, 1)' }
        ));
      }

      function switchWishMode(key, persist) {
        if (pulling || (persist && key === activeMode) || !Object.prototype.hasOwnProperty.call(modeLabels, key)) return;
        var tabs = id('wish-mode-tabs');
        var indicator = id('wish-mode-indicator');
        var animate = persist && motionEnabled() && typeof tabs.animate === 'function';
        var positions = [];
        var indicatorLeft = 0;
        if (animate) {
          positions = Array.from(document.querySelectorAll(
            '#character-roster, #path-picker, #wish-mode-tabs, .eyebrow, #banner-name, #current-banners, ' +
            '#banner-switch-note, #path-controls, .stats-panel, #result-stage, .wish-controls, #rules-open, .tiny-footer'
          ), function (element) {
            return {
              element: element,
              before: element.getBoundingClientRect(),
              opacity: Number(getComputedStyle(element).opacity)
            };
          });
          indicatorLeft = indicator.getBoundingClientRect().left - tabs.getBoundingClientRect().left;
        }
        stopWishModeAnimations();
        activeMode = key;
        tabs.querySelectorAll('[data-wish-mode]').forEach(function (button, index) {
          var selected = button.dataset.wishMode === key;
          button.setAttribute('aria-pressed', String(selected));
          if (selected) tabs.style.setProperty('--selected-mode-column', index + 1);
        });
        renderState();
        if (lastBatches[key]) id('result-stage').replaceChildren(buildResultGrid(lastBatches[key]));
        else renderEmpty();
        if (animate) {
          // Measure the new layout before applying any transforms, including the menu's own motion.
          var indicatorTarget = indicator.getBoundingClientRect().left - tabs.getBoundingClientRect().left;
          positions.forEach(function (position) {
            position.after = position.element.getBoundingClientRect();
          });
          animateModeMove(indicator, indicatorLeft - indicatorTarget, 0);
          positions.forEach(function (position) {
            var before = position.before;
            var after = position.after;
            if (!after.width) return;
            if (before.width) {
              animateModeMove(position.element, before.left - after.left, before.top - after.top);
            }
            if (!before.width || position.opacity < 1) {
              modeAnimations.push(position.element.animate(
                [{ opacity: before.width ? position.opacity : 0 }, { opacity: 1 }],
                { duration: 180, delay: before.width ? 0 : 100, easing: 'ease-out', fill: 'backwards' }
              ));
            }
          });
        }
        if (persist) {
          try { localStorage.setItem(STORAGE_KEY + '-mode', key); } catch (error) { /* Keep the session selection. */ }
        }
      }

      function useCurrentPathBanner(key) {
        var banner = key === 'weapon' ? WishBanners.current.weapon : activeChronicled();
        if (!banner || pulling) return;
        save = WishSession.setBanner(currentSave(), key, banner.id, banner);
        saveData();
        renderState();
        id('path-preset').querySelector('button')?.focus();
      }

      function choosePath(targetId) {
        if (pulling) return;
        if (activeMode === 'chronicled' && !playablePool(activeMode)) {
          renderState();
          return;
        }
        save = WishSession.setTarget(currentSave(), activeMode, targetId);
        saveData();
        renderState();
        var cards = Array.from(id('path-options').querySelectorAll('button'));
        var selected = cards.find(function (button) { return button.dataset.target === targetId; });
        (selected || cards[0])?.focus({ preventScroll: Boolean(selected) });
      }

      function wishElement(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
      }

      function wishButton(className, text, action) {
        var button = wishElement('button', className, text);
        button.type = 'button';
        button.addEventListener('click', action);
        return button;
      }

      function pathCard(itemId, targetId) {
        var item = WishCatalog.findItem(itemId);
        var character = item.type === 'character';
        var card = wishButton(character ? 'featured-five-card' : 'path-card', undefined, function () { choosePath(itemId); });
        card.dataset.target = itemId;
        card.dataset.itemType = item.type;
        card.setAttribute('aria-pressed', String(itemId === targetId));
        card.setAttribute('aria-label', '定轨 ' + item.name + '，' + itemTypeLabel(item));
        if (character) {
          renderFiveCharacterCard(card, item.name, '五星角色');
          return card;
        }
        var art = wishElement('span');
        setItemArt(art, itemImages(item.name, item.id), '⌁', true);
        var copy = wishElement('span', 'path-card-copy');
        var kind = wishElement('span');
        renderItemKind(kind, item);
        copy.append(wishElement('strong', '', item.name), kind);
        card.append(art, copy);
        return card;
      }

      function chronicledColumns(banner) {
        if (banner.displayPairs?.length && !banner.custom) return banner.displayPairs;
        var characters = banner.drops.fiveCharacters;
        var weapons = banner.drops.fiveWeapons;
        return Array.from({ length: Math.max(characters.length, weapons.length) }, function (_, index) {
          return { character: characters[index], weapon: weapons[index] };
        });
      }

      function renderPathPicker(banner, pool) {
        var isChronicled = activeMode === 'chronicled';
        var show = activeMode === 'weapon' || isChronicled;
        id('path-picker').hidden = !show || !banner;
        id('path-controls').hidden = !show;
        if (!show) return;
        var presetHost = id('path-preset');
        var options = id('path-options');
        var bannerId = banner?.id || '';
        var sameBanner = options.dataset.bannerId === bannerId;
        var scrollLeft = sameBanner ? options.scrollLeft : 0;
        options.dataset.bannerId = bannerId;
        presetHost.replaceChildren();
        options.replaceChildren();
        options.classList.toggle('chronicled-options', isChronicled);
        options.classList.toggle('chronicled-weapons-only', Boolean(isChronicled && banner && !banner.drops.fiveCharacters.length));

        var published = isChronicled ? activeChronicled() : WishBanners.current.weapon;
        if (published) {
          var key = activeMode;
          var label = isChronicled ? '当期集录 · ' + published.name : '当期武器 · ' + published.featured.fiveWeapons.map(function (itemId) {
            return WishCatalog.findItem(itemId).name;
          }).join(' / ');
          var shortcut = wishButton('current-banner-button', label, function () { useCurrentPathBanner(key); });
          shortcut.setAttribute('aria-pressed', String(banner?.id === published.id));
          shortcut.disabled = pulling;
          presetHost.append(shortcut);
        }
        presetHost.hidden = !published;
        if (banner && isChronicled) {
          chronicledColumns(banner).forEach(function (pair) {
            var column = wishElement('div', 'path-column');
            if (pair.character) column.append(pathCard(pair.character, pool.targetId));
            if (pair.weapon) column.append(pathCard(pair.weapon, pool.targetId));
            options.append(column);
          });
        } else if (banner) {
          banner.featured.fiveWeapons.forEach(function (itemId) { options.append(pathCard(itemId, pool.targetId)); });
        }
        options.scrollLeft = scrollLeft;
        if (isChronicled && !sameBanner && pool.targetId) {
          var selected = options.querySelector('[aria-pressed="true"]');
          if (selected) {
            var overflow = selected.getBoundingClientRect().right - options.getBoundingClientRect().right + 3;
            if (overflow > 0) options.scrollLeft = overflow;
          }
        }
        var target = banner && WishCatalog.findItem(pool.targetId);
        var hint = id('path-hint');
        if (target?.type === 'character') hint.replaceChildren('已定轨 ', characterName(target.name));
        else if (target) hint.textContent = '已定轨 ' + target.name + ' · ' + itemTypeLabel(target);
        else if (!banner) hint.textContent = published ? '选择当期集录，或在设置中启用自定义卡池。' : '暂无当期集录，可在设置中启用自定义卡池。';
        else hint.textContent = isChronicled ? '选择一名五星角色或一把五星武器后开始祈愿。' : '可选择定轨武器。未定轨时，追 UP 统计计入任一当期 UP。';
        id('clear-path').hidden = !target;
      }

      function recordCard(item, owned) {
        var card = wishElement('article', 'record-item rarity-' + item.rarity);
        var character = item.type === 'character';
        var level = Math.min(character ? 6 : 5, character ? owned - 1 : owned);
        var badge = wishElement('span', 'record-level', String(level));
        badge.classList.toggle('is-max', level === (character ? 6 : 5));
        badge.setAttribute('aria-label', (character ? '命座 ' : '可精炼至 ') + level);
        badge.title = badge.getAttribute('aria-label');
        var art = wishElement('div');
        setItemArt(art, itemImages(item.name, item.id), character ? '✦' : '⌁', false);
        var kind = wishElement('span');
        renderItemKind(kind, item);
        var detail = '本池 ×' + item.count + ' · 全部 ×' + owned;
        if (!character && owned > 5) detail += ' · 额外 ' + (owned - 5) + ' 件';
        card.append(badge, art, wishElement('strong', '', item.name), kind, wishElement('small', '', detail));
        return card;
      }

      function formatRewardExchange(amount, cost, limit = Infinity) {
        var wishes = Math.min(Math.floor(amount / cost), limit);
        return amount + '（可兑' + wishes + '抽,余' + (amount - wishes * cost) + '）';
      }

      function renderRecords() {
        var host = id('records-content');
        host.replaceChildren();
        Object.keys(modeLabels).forEach(function (key) {
          var pool = save.modes[key];
          var section = wishElement('section', 'records-section');
          section.append(wishElement('h3', '', modeLabels[key]));
          var reward = pool.rewards;
          var rewards = wishElement('p', 'records-rewards');
          rewards.append(
            wishElement('span', '', '星尘 ' + formatRewardExchange(reward.stardust, 75, 5)),
            wishElement('span', '', '星辉 ' + formatRewardExchange(reward.starglitter, 5)),
            wishElement('span', '', '无主的命星 ' + reward.masterlessStellaFortuna)
          );
          section.append(rewards);
          var items = Object.values(pool.obtained).sort(function (a, b) {
            return b.rarity - a.rarity || a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'zh-CN');
          });
          if (items.length) {
            var grid = wishElement('div', 'records-grid');
            items.forEach(function (item) { grid.append(recordCard(item, WishSession.ownedCount(save, item.id))); });
            section.append(grid);
          } else section.append(wishElement('p', 'records-empty', '暂无获得记录'));
          host.append(section);
        });
        host.scrollTop = 0;
      }

      var poolSchemas = {
        fiveCharacters: ['五星角色', 'character', 5, ['standardFive', 'limitedFive']],
        fiveWeapons: ['五星武器', 'weapon', 5, ['fiveWeapons']],
        fourCharacters: ['四星角色', 'character', 4, ['fourCharacters']],
        fourWeapons: ['四星武器', 'weapon', 4, ['fourWeapons']],
        threeWeapons: ['三星武器', 'weapon', 3, ['threeWeapons']]
      };
      var poolForms = {};

      function fieldLabel(text, control, className) {
        var label = wishElement('label', className || 'field');
        label.append(wishElement('span', '', text), control);
        return label;
      }

      function settingsHeading(text) {
        var header = wishElement('header', 'settings-page-head');
        header.append(wishElement('h3', '', text));
        return header;
      }

      function selectOptions(select, pairs, selected) {
        select.replaceChildren();
        pairs.forEach(function (pair) {
          var option = wishElement('option', '', pair[1]);
          option.value = pair[0];
          select.append(option);
        });
        if (select.multiple) setMultipleValue(select, selected);
        else select.value = selected;
      }

      function poolItems(field, selected) {
        var schema = poolSchemas[field];
        var choices = schema[3].flatMap(function (category) { return settingsDraftCatalogs[category]; });
        var ids = unique(selected.concat(choices.map(function (name) {
          return WishCatalog.getItem(name, schema[1], schema[2]).id;
        })));
        return ids.map(function (itemId) { return [itemId, WishCatalog.findItem(itemId).name]; });
      }

      function refreshPoolFields(form, values) {
        form.groups.forEach(function (field) {
          var selected = values ? (values[field.section]?.[field.key] || []) : getMultipleValue(field.select);
          selectOptions(field.select, poolItems(field.key, selected), selected);
        });
      }

      function draftPoolConfig(form) {
        var drops = { fiveCharacters: [], fiveWeapons: [], fourCharacters: [], fourWeapons: [], threeWeapons: [] };
        var featured = {};
        form.groups.forEach(function (field) {
          var list = field.section === 'drops' ? drops : featured;
          list[field.key] = getMultipleValue(field.select);
        });
        if (form.key === 'weapon') {
          drops.fiveWeapons = unique(drops.fiveWeapons.concat(featured.fiveWeapons));
          drops.fourWeapons = unique(drops.fourWeapons.concat(featured.fourWeapons));
        }
        return form.key === 'weapon' ? { drops: drops, featured: featured } : { drops: drops };
      }

      function refreshDraftTargets(form, preferred) {
        if (!form.target) return;
        var available = form.source?.value === 'none' ? null : draftPoolConfig(form);
        var eligible = WishEngine.targetOptions(form.key, available);
        var target = eligible.includes(preferred) ? preferred : '';
        var choices = eligible.map(function (itemId) { return [itemId, WishCatalog.findItem(itemId).name]; });
        selectOptions(form.target, [['', '未定轨']].concat(choices), target);
        form.target.disabled = !eligible.length;
        form.fate.disabled = !target;
        if (target !== preferred || !target) form.fate.value = 0;
      }

      function loadPoolForm(form, banner) {
        refreshPoolFields(form, banner);
        form.fieldset.disabled = Boolean(form.source && form.source.value !== 'custom');
        form.fieldset.hidden = form.source?.value === 'none';
      }

      function numberSetting(maximum) {
        var input = wishElement('input');
        input.type = 'number';
        input.min = 0;
        input.step = 1;
        input.max = maximum;
        input.inputMode = 'numeric';
        input.required = true;
        return input;
      }

      function setupPoolSettings() {
        ['weapon', 'chronicled', 'standard'].forEach(function (key) {
          var panel = id('settings-panel-' + key);
          var form = { key: key, groups: [], fields: {} };
          poolForms[key] = form;
          panel.append(settingsHeading('卡池配置'));
          if (key === 'chronicled') {
            form.source = wishElement('select');
            panel.append(fieldLabel('集录卡池', form.source));
            form.source.addEventListener('change', function () {
              if (form.source.value === 'preset') loadPoolForm(form, activeChronicled() || WishBanners.current.standard);
              else {
                form.fieldset.disabled = form.source.value !== 'custom';
                form.fieldset.hidden = form.source.value === 'none';
              }
              form.fate.value = 0;
              refreshDraftTargets(form, '');
            });
          } else {
            panel.append(wishButton('secondary-button settings-restore', '恢复默认卡池', function () {
              loadPoolForm(form, WishBanners.current[key]);
              if (form.fate) form.fate.value = 0;
              refreshDraftTargets(form, '');
              showToast('已恢复默认卡池，保存后生效');
            }));
          }
          var fieldset = wishElement('fieldset', 'settings-fieldset');
          fieldset.setAttribute('aria-label', '卡池名单');
          form.fieldset = fieldset;
          fieldset.append(wishElement('p', 'settings-pool-help', '可多选。电脑上按住 Ctrl 或 ⌘ 选择多项。'));
          var fields = wishElement('div', 'settings-page-fields');
          function addGroup(section, group, text) {
            var select = wishElement('select');
            select.multiple = true;
            select.size = 5;
            form.groups.push({ section: section, key: group, select: select });
            var label = fieldLabel(text, select);
            if (key === 'chronicled' && (group === 'fiveCharacters' || group === 'fiveWeapons')) {
              var actions = wishElement('div', 'settings-drop-group');
              var clear = wishButton('secondary-button settings-clear', '清空' + poolSchemas[group][0], function () {
                setMultipleValue(select, []);
                refreshDraftTargets(form, form.target.value);
                showToast('已清空' + poolSchemas[group][0] + '名单，保存后生效');
              });
              actions.append(label, clear);
              fields.append(actions);
            } else fields.append(label);
            select.addEventListener('change', function () { refreshDraftTargets(form, form.target?.value); });
          }
          if (key === 'weapon') {
            addGroup('featured', 'fiveWeapons', '五星 UP 武器');
            addGroup('featured', 'fourWeapons', '四星 UP 武器');
          }
          Object.keys(poolSchemas).forEach(function (group) {
            if (key === 'weapon' && group === 'fiveCharacters') return;
            addGroup('drops', group, poolSchemas[group][0] + '掉落名单');
          });
          fieldset.append(fields);
          panel.append(fieldset);

          var reset = wishElement('div', 'save-reset-zone');
          var description = wishElement('div');
          description.append(wishElement('b', '', '本池数据重置'), wishElement('p', '',
            '清除本池保底、累计统计、获得记录和返还，保留卡池配置。清除的物品将从全账号持有量扣除。'));
          var resetButton = wishButton('danger-button', '重置本池', function () { resetRecords([key], modeLabels[key]); });
          reset.append(description, resetButton);
          panel.append(reset);

          var starting = wishElement('section', 'settings-block');
          starting.append(settingsHeading('起始状态自定义'));
          var inputs = wishElement('div', 'settings-page-fields');
          form.fields.fivePity = numberSetting(WishEngine.fivePityLimit(key) - 1);
          form.fields.fourPity = numberSetting(99);
          inputs.append(fieldLabel('起始五星水位', form.fields.fivePity), fieldLabel('起始四星水位', form.fields.fourPity));
          if (key === 'weapon') {
            [['guaranteed5', '下一五星必为当期 UP'], ['guaranteed4', '下一四星必为当期 UP']].forEach(function (entry) {
              var input = wishElement('input');
              input.type = 'checkbox';
              form.fields[entry[0]] = input;
              inputs.append(fieldLabel(entry[1], input, 'field settings-check'));
            });
          }
          if (key !== 'standard') {
            form.target = wishElement('select');
            form.fate = numberSetting(1);
            form.target.addEventListener('change', function () { form.fate.value = 0; form.fate.disabled = !form.target.value; });
            inputs.append(fieldLabel('定轨目标', form.target), fieldLabel('起始命定值', form.fate));
          }
          starting.append(inputs);
          panel.append(starting);
        });
      }

      function syncPoolSettings() {
        Object.values(poolForms).forEach(function (form) {
          var pool = save.modes[form.key];
          var banner = playablePool(form.key);
          if (form.source) {
            var preset = activeChronicled();
            var choices = [['none', '未启用'], ['custom', '启用自定义集录']];
            if (preset) choices.unshift(['preset', '当期集录 · ' + preset.name]);
            selectOptions(form.source, choices, banner ? (banner.custom ? 'custom' : 'preset') : 'none');
          }
          loadPoolForm(form, banner || pool.config || WishBanners.current.standard);
          if (form.target) refreshDraftTargets(form, banner ? pool.targetId : '');
          syncPoolStartingState(form);
        });
      }

      function syncPoolStartingState(form) {
        var state = save.modes[form.key].state;
        Object.entries(form.fields).forEach(function (entry) {
          if (entry[1].type === 'checkbox') entry[1].checked = state[entry[0]];
          else entry[1].value = state[entry[0]];
        });
        if (form.fate) form.fate.value = form.target.value ? state.fatePoints : 0;
      }

      function sameLists(first, second) {
        return Object.keys(first).every(function (field) {
          var other = second[field];
          return first[field].length === other?.length && first[field].every(function (value) { return other.includes(value); });
        });
      }

      function readPoolSettings(account, form) {
        var key = form.key;
        var previous = account.modes[key];
        var draft = draftPoolConfig(form);
        var published = key === 'chronicled' ? activeChronicled() : WishBanners.current[key];
        var nextBanner;
        if (form.source?.value === 'none') nextBanner = null;
        else if (form.source?.value === 'preset') {
          if (!published) throw new Error('当期集录已结束，请启用自定义卡池。');
          nextBanner = published;
        } else if (!form.source && sameLists(draft.drops, published.drops) &&
            (!draft.featured || sameLists(draft.featured, published.featured))) nextBanner = published;
        else {
          if (key === 'weapon' && (draft.featured.fiveWeapons.length !== 2 || draft.featured.fourWeapons.length !== 5)) {
            throw new Error('请选择两把五星 UP 武器和五把四星 UP 武器。');
          }
          nextBanner = { ...draft, id: 'custom-' + key, name: '自定义' + modeLabels[key], custom: true };
        }

        var next = WishSession.setBanner(account, key, nextBanner?.id ?? null, nextBanner);
        var inputs = {};
        Object.entries(form.fields).forEach(function (entry) {
          if (!entry[1].checkValidity()) throw new Error('请填写范围内的起始水位。');
          inputs[entry[0]] = entry[1].type === 'checkbox' ? entry[1].checked : Number(entry[1].value);
        });
        if (form.target) {
          var target = nextBanner && form.target.value ? form.target.value : null;
          if (!form.fate.checkValidity()) throw new Error('起始命定值只能为 0 或 1。');
          var points = Number(form.fate.value);
          if (previous.bannerId !== next.modes[key].bannerId && target === previous.targetId && points === previous.state.fatePoints) points = 0;
          next = WishSession.setTarget(next, key, target);
          inputs.fatePoints = points;
        }
        return WishSession.setStartingState(next, key, inputs);
      }

      function selectSettingsPage(name, moveFocus) {
        var tabs = Array.from(document.querySelectorAll('[data-settings-page]'));
        tabs.forEach(function (tab) {
          var active = tab.dataset.settingsPage === name;
          tab.setAttribute('aria-selected', String(active));
          tab.tabIndex = active ? 0 : -1;
          id(tab.getAttribute('aria-controls')).hidden = !active;
          if (active && moveFocus) tab.focus();
        });
        var content = document.querySelector('.settings-content');
        if (content) content.scrollTop = 0;
      }

      function setupWorkspaceNavigation() {
        function bindTabs(selector, activate) {
          var tabs = Array.from(document.querySelectorAll(selector));
          tabs.forEach(function (tab, index) {
            tab.addEventListener('click', function () { activate(tab, false); });
            tab.addEventListener('keydown', function (event) {
              var next;
              if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % tabs.length;
              if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
              if (event.key === 'Home') next = 0;
              if (event.key === 'End') next = tabs.length - 1;
              if (next !== undefined) { event.preventDefault(); activate(tabs[next], true); }
            });
          });
        }
        bindTabs('[data-settings-page]', function (tab, focus) { selectSettingsPage(tab.dataset.settingsPage, focus); });
        var mobileSettings = window.matchMedia('(max-width: 600px)');
        function updateSettingsOrientation() {
          document.querySelector('.settings-nav').setAttribute('aria-orientation', mobileSettings.matches ? 'horizontal' : 'vertical');
        }
        updateSettingsOrientation();
        mobileSettings.addEventListener('change', updateSettingsOrientation);
        ['settings-modal', 'records-modal'].forEach(function (modalId) {
          id(modalId).addEventListener('keydown', trapModalFocus);
        });
        function trapModalFocus(event) {
          if (event.key !== 'Tab') return;
          var controls = Array.from(this.querySelectorAll('button, input, select, summary, a[href], [tabindex="0"]')).filter(function (el) {
            return !el.disabled && el.tabIndex >= 0 && el.getClientRects().length;
          });
          var first = controls[0], last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }

      function renderSaveRecovery() {
        id('save-recovery').hidden = !saveLoadFailed;
        id('backup-export-original').hidden = !saveLoadFailed || unreadableSave === null;
        if (saveLoadFailed) {
          id('save-recovery-message').textContent = unreadableSave !== null
            ? '本地存档无法读取，原始数据已保留。本次抽卡和设置仅在当前页面生效。可下载原始存档，或在设置中导入有效备份。'
            : '无法访问浏览器存档。本次抽卡和设置仅在当前页面生效，可在设置中导出。';
        }
      }

      function reportBackup(message, tone) {
        id('backup-status').textContent = message;
        showToast(message, tone);
      }

      function bindSaveEvents() {
        renderSaveRecovery();
        id('backup-export-original').addEventListener('click', function () {
          if (unreadableSave === null) return;
          downloadSaveFile(unreadableSave, 'genshin-wish-original-save');
          showToast('已导出原始存档');
        });
        id('backup-export').addEventListener('click', function () {
          try {
            downloadSave(WishSession.exportSave(currentSave()));
            reportBackup('已导出存档。请保留此文件，用于跨域名或跨设备恢复。');
          } catch (error) {
            reportBackup('未导出：' + error.message, 'error');
          }
        });
        id('backup-import').addEventListener('change', async function (event) {
          var file = event.target.files[0]; if (!file) return;
          var button = id('backup-import-open');
          if (button.disabled) return;
          button.disabled = true;
          try {
            if (file.size > 5 * 1024 * 1024) throw new Error('存档超过 5 MB 限制');
            var saved = WishSession.readSave(JSON.parse(await file.text()));
            if (!confirm('导入会覆盖四池的保底、累计统计、配置及获得记录，也会替换设置中未保存的卡池修改。确定导入？')) {
              reportBackup('已取消导入存档', 'info');
              return;
            }
            var previous = readStoredSave();
            if (previous !== null) localStorage.setItem(STORAGE_KEY + '-before-import', previous);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            if (pulling) {
              window.clearTimeout(wishTimer);
              pulling = false;
            }
            applyLoadedSave(saved);
            syncPublishedBanners();
            lastBatches = {};
            saveLoadFailed = false;
            unreadableSave = null;
            renderSaveRecovery();
            if (id('settings-modal').hidden) populateSettings(catalogs);
            else syncSettings();
            updateSelectionPreviews();
            switchWishMode(activeMode, false);
            reportBackup('存档已导入，四池数据已更新');
          } catch (error) {
            reportBackup('未导入：' + error.message, 'error');
          } finally {
            button.disabled = false;
            event.target.value = '';
          }
        });
      }
      function downloadSave(value) {
        downloadSaveFile(JSON.stringify(value, null, 2), 'genshin-wish-save');
      }
      function downloadSaveFile(contents, filename) {
        var url = URL.createObjectURL(new Blob([contents], {type: 'application/json'}));
        var link = document.createElement('a'); link.href = url; link.download = filename + '-' + new Date().toISOString().slice(0,10) + '.json'; link.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }

      function syncPublishedBanners() {
        ['weapon', 'standard'].forEach(function (key) {
          var preset = WishBanners.current[key];
          if (!save.modes[key].config.custom) save = WishSession.setBanner(save, key, preset.id, preset);
        });
        var publishedChronicled = activeChronicled();
        if (publishedChronicled && save.modes.chronicled.bannerId === publishedChronicled.id && !save.modes.chronicled.config?.custom) {
          save = WishSession.setBanner(save, 'chronicled', publishedChronicled.id, publishedChronicled);
        }
      }

      try { animationsEnabled = localStorage.getItem(ANIMATIONS_KEY) !== 'off'; } catch (error) { /* Use the default. */ }
      applyAnimationPreference(animationsEnabled);
      loadData();
      syncPublishedBanners();
      setupCurrentBanners();
      setupSelectionPreviews();
      setupPoolSettings();
      setupWorkspaceNavigation();
      setupImagePreload();
      selectOptions(id('catalog-item-weapon-type'), [['', '请选择武器类型']].concat(
        WishCatalog.weaponTypes.map(function (type) { return [type, type]; })
      ), '');
      populateSettings(catalogs);
      updateSelectionPreviews();
      bindEvents();
      bindSaveEvents();
      id('settings-modal').addEventListener('click', function () { window.setTimeout(updateSelectionPreviews, 0); });
      var restoredMode;
      try { restoredMode = localStorage.getItem(STORAGE_KEY + '-mode'); } catch (error) { /* Browser storage can be unavailable. */ }
      switchWishMode(Object.prototype.hasOwnProperty.call(modeLabels, restoredMode) ? restoredMode : 'character', false);
    }());
