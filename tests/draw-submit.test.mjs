import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as turn} from 'node:timers/promises';
import {TTSBackend} from '../core/backend.js';
import {freshState} from '../core/state.js';
import {parsePictures,storyPictureInputs} from '../core/draw.js';
import {drawApp} from '../ui/draw.js';

// Dispatch through the view's actual button listener, even while an old button
// is still mounted during an asynchronous render.
async function editor(t, {ask = false, engine = 'gpt'} = {}) {
  const settings = freshState();
  settings.draw.engine = engine;
  settings.draw.gpt.ask = ask;
  const backend = new TTSBackend({settings});
  const clicks = [], requests = [], questions = [], notices = [];
  const doc = {createElement: () => root, addEventListener() {}};
  const root = {dataset:{}, ownerDocument:doc, contains:el=>!!el, querySelectorAll:()=>[], querySelector:()=>null,
    addEventListener(type, fn) { if (type === 'click') clicks.push(fn); }};
  const api = {...backend.api(), drawReady:()=>true, getPhoto:async()=>null,
    generateImage(input) {
      const job = Promise.withResolvers();
      requests.push({...job, input});
      return job.promise;
    }};
  const view = drawApp({doc, win:{AbortController}, api, notify:message=>notices.push(message),
    confirm(title) {
      const question = Promise.withResolvers();
      questions.push({...question, title});
      return question.promise;
    }});
  t.after(()=>view.dispose());
  view.load({prompt:'lake'});
  await turn();
  function click(action, data = {}) {
    assert.ok(root.innerHTML.includes('data-action="' + action + '"'));
    const el = {matches:()=>false, dataset:{action,...data}, closest:s=>s==='[data-action]' ? el : null};
    for (const fn of clicks) fn({target:el, preventDefault() {}});
  }
  const fire = ()=>click('generate');
  return {api, view, requests, questions, notices, fire, count:n=>click('count',{count:String(n)})};
}

test('绘图按钮连点只提交一次所选批量，首张失败也等待整批结束后才可重试', async t=>{
  const f = await editor(t);
  f.count(3);
  f.fire(); f.fire(); f.fire();
  await turn();
  assert.equal(f.requests.length,3);
  assert.equal(f.questions.length,0);
  assert.deepEqual(f.requests.map(r=>r.input.allowPaid),[false,false,false]);
  f.requests[0].reject(Error('模拟失败'));
  f.requests[1].resolve({params:{},photoId:'two'});
  await turn();
  f.fire();
  await turn();
  assert.equal(f.requests.length,3);
  f.requests[2].resolve({params:{},photoId:'three'});
  await turn();
  assert.deepEqual(f.notices,['模拟失败']);
  f.count(1); f.fire();
  await turn();
  assert.equal(f.requests.length,4);
  f.requests[3].resolve({params:{},photoId:'four'});
  await turn();
});

test('付费批量只弹一次确认，取消不入队，重试按确认时显示的张数提交',async t=>{
  const f = await editor(t,{ask:true});
  f.count(2);
  f.fire(); f.fire();
  assert.equal(f.questions.length,1);
  assert.match(f.questions[0].title,/2 张/);
  f.questions[0].resolve(false);
  await turn();
  assert.equal(f.requests.length,0);
  f.fire(); f.fire();
  assert.equal(f.questions.length,2);
  f.count(4);
  f.questions[1].resolve(true);
  await turn();
  assert.deepEqual(f.requests.map(r=>r.input.allowPaid),[true,true]);
  for (const r of f.requests) r.resolve({params:{},photoId:'ok'});
  await turn();
});

test('确认时立绘目标变化、校验报错和同步提交异常均释放生成按钮',async t=>{
  const f = await editor(t,{ask:true});
  f.view.load({portrait:{name:'A',verify(){}},prompt:'lake'});
  f.fire();
  f.view.load({portrait:{name:'B',verify(){throw Error('目标失效');}},prompt:'lake'});
  f.questions[0].resolve(true);
  await turn();
  assert.equal(f.requests.length,0);
  f.fire();
  await turn();
  assert.deepEqual(f.notices,['目标失效']);
  f.view.load({prompt:'lake'});
  const submit = f.api.generateImage;
  f.api.generateImage = ()=>{throw Error('提交失败');};
  f.fire();
  f.questions[1].resolve(true);
  await turn();
  assert.ok(f.notices.includes('提交失败'));
  f.api.generateImage = submit;
  f.fire();
  f.questions[2].resolve(true);
  await turn();
  assert.equal(f.requests.length,1);
  f.requests[0].resolve({params:{},photoId:'ok'});
  await turn();
});

test('ComfyUI 入口在异步分发前固定立绘目标，队列取消后可重新提交',async t=>{
  const f = await editor(t,{engine:'comfy'});
  f.view.load({portrait:{name:'A',verify(){}},prompt:'lake'});
  f.fire(); f.fire();
  f.view.load({prompt:'other'});
  await turn();
  assert.equal(f.requests.length,0);
  f.fire(); f.fire();
  await turn();
  assert.equal(f.requests.length,1);
  f.requests[0].reject(Object.assign(Error('已取消'),{cancelled:true}));
  await turn();
  assert.deepEqual(f.notices,[]);
  f.fire();
  await turn();
  assert.equal(f.requests.length,2);
  f.requests[1].resolve({params:{},photoId:'ok'});
  await turn();
});

test('ComfyUI 重画正文插图按出图块和当前方案定画幅，不沿用 NovelAI 的方图和种子', () => {
  const settings = freshState(), {draw} = settings;
  draw.engine = 'comfy';
  Object.assign(draw.params,{width:1024,height:1024,seed:123456});
  Object.assign(draw.comfy,{width:896,height:1344,model:'current.safetensors',steps:19});
  const backend = new TTSBackend({settings});
  for (const [body,width,height] of [
    ['画幅：横\n场景：blue sky',1344,896],
    ['画幅：竖\n场景：blue sky',896,1344],
    ['画幅：方\n场景：blue sky',1096,1096],
    ['blue sky',896,1344]
  ]) {
    const mes = '<img>'+body+'</img>';
    const input = storyPictureInputs(settings,[{mes}],0,parsePictures(mes)[0]);
    const quote = backend.drawQuote(input.params);
    assert.equal(quote.engine,'comfy');
    const p = quote.params;
    assert.deepEqual([p.width,p.height,p.seed,p.model,p.steps],[width,height,-1,'current.safetensors',19]);
  }
  assert.equal(draw.params.seed,123456);
});
