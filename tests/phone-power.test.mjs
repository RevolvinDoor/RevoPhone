import test from 'node:test';
import assert from 'node:assert/strict';
import {NAMESPACE} from '../core/state.js';

test('总开关关闭时刷新只挂载一次设置入口，宿主停用后移除入口', async t => {
  const settings = {[NAMESPACE + 'Disabled']:true};
  const controls = new Map();
  let entry;
  const mount = {
    append(node) { assert.equal(entry, undefined); entry = node; },
    querySelector() { return entry; }
  };
  globalThis.document = {
    readyState:'loading', addEventListener() {},
    querySelector(selector) { return selector === '#extensions_settings' ? mount : entry; },
    createElement() {
      return {
        remove() { entry = undefined; },
        querySelector(selector) {
          if (!controls.has(selector)) controls.set(selector, {
            setAttribute(key, value) { this[key] = value; },
            addEventListener(type, fn) { this[type] = fn; }
          });
          return controls.get(selector);
        }
      };
    }
  };
  globalThis.SillyTavern = {getContext:() => ({extensionSettings:settings})};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.SillyTavern;
    delete globalThis.stIphonieInterceptor;
  });
  const phone = await import('../index.js');
  await phone.enable();
  await phone.enable();
  assert.equal(entry.id, 'sttts-extension-entry');
  assert.equal(controls.get('#sttts-power')['aria-checked'], 'false');
  assert.equal(typeof controls.get('#sttts-power').click, 'function');
  assert.equal(controls.get('.sttts-powered').hidden, true);
  assert.equal(globalThis.__stIphoniePanelBridge, undefined);
  await phone.disable();
  assert.equal(entry, undefined);
});
