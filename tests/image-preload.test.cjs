const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const sky = './assets/backgrounds/wish-sky.webp';
const items = { first: ['./a.webp', './b.webp'], duplicate: ['./a.webp'], rest: ['./c.webp', './d.webp', './e.webp'] };
const elements = { wind: ['./f.webp', './b.webp'] };
const allUrls = [sky, './a.webp', './b.webp', './c.webp', './d.webp', './e.webp', './f.webp'];

// Execute the production functions, following save.test.cjs, without booting
// unrelated wish UI. Every image event and timer is controlled by the test.
function section(start, end) {
  const from = app.indexOf(start);
  const to = app.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing production section: ${start}`);
  return app.slice(from, to);
}

function harness() {
  const nodes = new Map();
  for (const name of ['progress', 'status', 'count', 'button']) {
    const key = `image-preload-${name}`;
    assert.match(html, new RegExp(`id="${key}"`));
    nodes.set(key, {
      value: 0, disabled: false,
      textContent: name === 'status' ? '等待开始' : name === 'button' ? '开始预加载' : '',
      addEventListener(type, listener) { assert.equal(type, 'click'); this.listener = listener; },
      click() { if (!this.disabled) return this.listener(); },
      focus() {}
    });
  }
  function id(key) {
    if (!nodes.has(key)) nodes.set(key, {
      hidden: true, focus() {}, querySelector() { return { append() {}, focus() {} }; }
    });
    return nodes.get(key);
  }
  const images = [];
  const timers = new Map();
  const signals = [];
  let timerId = 0;
  let peak = 0;
  class ControlledImage {
    constructor() { images.push(this); }
    set src(url) {
      this.url = url;
      this.active = true;
      peak = Math.max(peak, images.filter(image => image.active).length);
    }
    removeAttribute(name) { assert.equal(name, 'src'); this.active = false; this.removed = true; }
    settle(success = true) {
      assert.equal(this.active, true, 'image must still be pending');
      this.active = false;
      const callback = success ? this.onload : this.onerror;
      assert.equal(typeof callback, 'function');
      callback();
    }
  }
  class TrackedController extends AbortController {
    constructor() {
      super();
      const listeners = new Set();
      const signal = this.signal;
      const add = signal.addEventListener.bind(signal);
      const remove = signal.removeEventListener.bind(signal);
      signal.addEventListener = (type, listener) => { listeners.add(listener); add(type, listener); };
      signal.removeEventListener = (type, listener) => { listeners.delete(listener); remove(type, listener); };
      signals.push(listeners);
    }
  }
  const context = vm.createContext({
    id, ITEM_IMAGES: items, ELEMENT_IMAGES: elements,
    Image: ControlledImage, AbortController: TrackedController,
    document: { body: { style: {}, append() {} } },
    window: {
      setTimeout(callback, delay) { assert.equal(delay, 15000); timers.set(++timerId, callback); return timerId; },
      clearTimeout(key) { timers.delete(key); }
    }
  });
  vm.runInContext(section('      function preloadImage(', '      var STORAGE_KEY'), context);
  vm.runInContext(section('      function openModal(', '      function showToast('), context);
  vm.runInContext('setupImagePreload();', context);
  return {
    context, id, images, timers, signals,
    get peak() { return peak; },
    pending: () => images.filter(image => image.active),
    button: id('image-preload-button'),
    progress: id('image-preload-progress'),
    status: id('image-preload-status'),
    count: id('image-preload-count'),
    expire() {
      const [key, callback] = timers.entries().next().value;
      timers.delete(key);
      callback();
    }
  };
}

// A fixed microtask turn advances workers; no wall-clock sleeps or network.
async function flush() { for (let i = 0; i < 8; i++) await Promise.resolve(); }
async function finishPending(h) {
  for (let round = 0; round < allUrls.length; round++) {
    const pending = h.pending();
    if (!pending.length) return;
    pending.forEach(image => image.settle());
    await flush();
  }
  assert.fail('workers did not finish');
}
function clean(h) {
  assert.equal(h.timers.size, 0);
  assert.equal(h.pending().length, 0);
  assert.ok(h.signals.every(listeners => listeners.size === 0), 'abort listeners are removed');
  assert.ok(h.images.every(image => image.onload === null && image.onerror === null), 'image handlers are removed');
}
function count(h, loaded, failed) {
  assert.equal(h.progress.max, allUrls.length);
  assert.equal(h.progress.value, loaded + failed);
  assert.equal(h.count.textContent, `已加载 ${loaded} / ${allUrls.length} 张，失败 ${failed} 张`);
}

test('preloading is manual, deduplicates all image categories, caps concurrency and can restart', async () => {
  const h = harness();
  assert.equal(h.images.length, 0);
  assert.equal(h.timers.size, 0);
  assert.equal(h.status.textContent, '等待开始');
  assert.equal(h.button.textContent, '开始预加载');
  count(h, 0, 0);
  const run = h.button.click();
  assert.equal(h.status.textContent, '正在预加载…');
  assert.equal(h.button.textContent, '暂停预加载');
  assert.equal(h.pending().length, 5);
  h.images[2].settle(); // Complete out of order and observe the worker taking the next URL.
  await flush();
  count(h, 1, 0);
  assert.equal(h.pending().length, 5);
  await finishPending(h);
  await run;
  assert.deepEqual(h.images.map(image => image.url), allUrls);
  assert.equal(h.peak, 5);
  assert.ok(h.images.every(image => image.fetchPriority === 'low' && image.referrerPolicy === 'no-referrer'));
  count(h, 7, 0);
  assert.equal(h.status.textContent, '图片预加载完成');
  assert.equal(h.button.textContent, '重新预加载');
  clean(h);

  const restart = h.button.click();
  count(h, 0, 0);
  await finishPending(h);
  await restart;
  assert.deepEqual(h.images.slice(7).map(image => image.url), allUrls);
  count(h, 7, 0);
  clean(h);
});

test('closing and reopening settings preserves progress; pause cancels pending images and resume skips successes', async () => {
  const h = harness();
  h.context.openModal('settings-modal');
  const run = h.button.click();
  h.images[0].settle();
  await flush();
  h.context.closeModal('settings-modal');
  assert.equal(h.id('settings-modal').hidden, true);
  h.images[1].settle();
  await flush();
  count(h, 2, 0);
  h.context.openModal('settings-modal');
  assert.equal(h.status.textContent, '正在预加载…');
  const aborted = h.pending();
  const lateLoad = aborted[0].onload;
  h.button.click();
  assert.equal(h.button.disabled, true);
  h.button.click(); // A rapid additional click is ignored by the disabled control.
  await run;
  assert.equal(h.button.disabled, false);
  assert.equal(h.status.textContent, '预加载已暂停');
  assert.equal(h.button.textContent, '继续预加载');
  assert.ok(aborted.every(image => image.removed));
  count(h, 2, 0); // Aborts are not failures.
  clean(h);
  lateLoad();
  await flush();
  count(h, 2, 0);

  const before = h.images.length;
  const resume = h.button.click();
  await finishPending(h);
  await resume;
  assert.deepEqual(h.images.slice(before).map(image => image.url), allUrls.slice(2));
  count(h, 7, 0);
  assert.equal(h.status.textContent, '图片预加载完成');
  clean(h);
});

test('network errors and timeouts finish the batch, and retry requests only failed images', async () => {
  const h = harness();
  const run = h.button.click();
  const failedUrl = h.images[0].url;
  const timedOut = h.images[1];
  h.images[0].settle(false);
  h.expire();
  assert.equal(timedOut.removed, true);
  await flush();
  count(h, 0, 2);
  await finishPending(h);
  await run;
  count(h, 5, 2);
  assert.equal(h.status.textContent, '部分图片加载失败');
  assert.equal(h.button.textContent, '重试失败图片');
  assert.equal(h.button.disabled, false);
  clean(h);

  const before = h.images.length;
  const retry = h.button.click();
  count(h, 5, 0);
  assert.deepEqual(h.images.slice(before).map(image => image.url), [failedUrl, timedOut.url]);
  assert.equal(h.pending().length, 2);
  h.pending()[0].settle(false); // Repeated failure remains retryable.
  h.pending()[0].settle();
  await retry;
  count(h, 6, 1);
  assert.equal(h.button.textContent, '重试失败图片');
  clean(h);

  const last = h.button.click();
  assert.equal(h.pending().length, 1);
  assert.equal(h.pending()[0].url, failedUrl);
  h.pending()[0].settle();
  await last;
  count(h, 7, 0);
  assert.equal(h.status.textContent, '图片预加载完成');
  clean(h);
});
