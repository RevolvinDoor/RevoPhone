import test from 'node:test';
import assert from 'node:assert/strict';

test('触屏展开折叠悬浮球不写历史，弹层返回只关闭一层，刷新后跳过旧保护项', async t => {
  const listeners = new Map(), overlays = [], calls = [];
  const host = {chat:'A'};
  const history = {
    state:host,
    pushState(state) { calls.push('push'); this.state = state; },
    go(delta) { calls.push(delta); },
    back() { calls.push('back'); }
  };
  const document = {
    readyState:'loading', addEventListener() {},
    querySelector:()=>overlays.at(-1), querySelectorAll:()=>overlays,
    dispatchEvent(event) { assert.equal(event.key,'Escape'); overlays.pop(); }
  };
  const globals = {document,history,matchMedia:()=>({matches:true}),
    addEventListener:(type,fn)=>listeners.set(type,fn),
    KeyboardEvent:class { constructor(type,options) { this.key = options.key; } }};
  Object.assign(globalThis,globals);
  t.after(()=>{
    for (const key of [...Object.keys(globals),'stIphonieInterceptor','__stIphonieCopies']) delete globalThis[key];
  });
  const tap = id => listeners.get('pointerdown')({type:'pointerdown',target:{
    closest:selector=>selector.split(',').includes(id) ? {} : null
  }});
  await import('../index.js');
  t.mock.timers.enable({apis:['setTimeout']});
  tap('#sttts-floating');
  t.mock.timers.tick(1600);
  assert.deepEqual(calls,[]);
  assert.equal(history.state,host);

  overlays.push({matches:()=>false},{matches:()=>false});
  tap('.sttts-viewer');
  t.mock.timers.tick(1);
  const guards = calls.length;
  assert.ok(guards>=2);
  const guarded = history.state;
  assert.equal(guarded.chat,host.chat);
  listeners.get('popstate')();
  t.mock.timers.tick(1);
  assert.equal(overlays.length,1);
  assert.equal(calls.length,guards);
  listeners.get('popstate')();
  t.mock.timers.tick(1);
  assert.equal(overlays.length,0);
  assert.deepEqual(calls.slice(guards),[-(guards-2)]);
  history.state = host;
  listeners.get('popstate')();

  // A forward traversal within this document must not skip its own entries.
  history.state = guarded;
  listeners.get('popstate')();
  assert.equal(calls.length,guards+1);
  listeners.clear();
  await import('../index.js?reload');
  listeners.get('popstate')();
  assert.equal(calls.at(-1),'back');
  history.state = host;
  listeners.get('popstate')();
  assert.equal(calls.length,guards+2);
});
