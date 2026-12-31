import test from 'node:test';
import assert from 'node:assert/strict';
import {rolesApp} from '../ui/roles.js';
import {normalizePool} from '../core/auto-voice.js';

const pool = normalizePool([
  {engine:'fish',voice:'A'}, {engine:'fish',voice:'B'}, {engine:'mini',voice:'B'}, {engine:'fish',voice:'C'}
]);

// Use the same row and bulk actions as the favorites sheet, with a delayed confirmation.
function openPool() {
  let voices = structuredClone(pool), saves = 0, toolbar, form;
  const notices = [], answer = Promise.withResolvers();
  const doc = {createElement:node,addEventListener(){},removeEventListener(){}};
  function node() {
    const clicks = [];
    return {ownerDocument:doc,dataset:{},contains:Boolean,classList:{toggle(){},add(){},remove(){}},
      setAttribute(){},remove(){},after(el){toolbar=el;},querySelectorAll:()=>[],querySelector:()=>({}),
      addEventListener(type,fn){if (type==='click') clicks.push(fn);},
      click(target,ctrlKey=false) {for (const fn of clicks) fn({target,ctrlKey,preventDefault(){},stopPropagation(){}});}};
  }
  const list = node();
  const api = {getState:()=>({routes:[],general:{},voicePool:structuredClone(voices)}),
    saveVoicePool:next=>{voices=normalizePool(next);saves++;}};
  const view = rolesApp({api,doc,win:{AbortController,MutationObserver:class {observe(){} disconnect(){}},setTimeout:fn=>fn()},
    dialog(title,html) {
      const d = {body:{...node(),querySelector:()=>list},overlay:node(),onClose(){},close(){}};
      if (title==='收藏的音色') {
        form = d;
        form.html = html;
        d.body.querySelector = s=>({value:s==='[data-field=fav-name]'?'新名字':''});
      }
      return d;
    },
    confirm:()=>answer.promise,notify:message=>notices.push(message)});
  view.root.click({matches:()=>false,closest:s=>s==='[data-action]'?{dataset:{action:'voice-pool'}}:null});
  return {list,answer,get toolbar(){return toolbar;},get form(){return form;},
    change(fn){voices=fn(voices);}, finish(){view.dispose();return {voices,saves,notices};}};
}

async function remove(indexes, change, ok=true) {
  const sheet = openPool();
  for (const i of indexes) sheet.list.click({closest:s=>s==='.sw-row'?{dataset:{swipe:String(i)}}:
    s==='.sw-act' && indexes.length===1?{dataset:{swAct:'delete'}}:null},true);
  if (indexes.length>1) sheet.toolbar.click({closest:()=>({dataset:{swBulk:'delete'}})});
  sheet.change(change);
  sheet.answer.resolve(ok);
  await new Promise(resolve=>setImmediate(resolve));
  return sheet.finish();
}

test('音色收藏夹确认期间插入和重排后只删除原选中音色，区分相同 ID 的不同引擎',async()=>{
  const extra = normalizePool([{engine:'fish',voice:'X'}])[0];
  const result = await remove([1],rows=>[extra,...rows]);
  assert.deepEqual(result.voices,[extra,pool[0],pool[2],pool[3]]);
  const bulk = await remove([0,1],rows=>rows.reverse());
  assert.deepEqual(bulk.voices,[pool[3],pool[2]]);
  assert.equal(bulk.saves,1);
});

test('音色收藏夹多选中有一项被移除或编辑则整批拒绝，取消不保存',async()=>{
  for (const change of [rows=>rows.slice(1),rows=>rows.map((r,i)=>i===1?{...r,name:'新备注'}:r)]) {
    const result = await remove([0,1],change);
    assert.equal(result.saves,0);
    assert.match(result.notices.at(-1),/重新选择/);
  }
  assert.equal((await remove([1],rows=>rows,false)).saves,0);
  assert.deepEqual((await remove([1,2],rows=>rows)).voices,[pool[0],pool[3]]);
});

function edit(action, change, {swipe=false,before=rows=>rows}={}) {
  const sheet = openPool();
  sheet.change(before);
  sheet.list.click({closest:s=>s==='.sw-row'?{dataset:{swipe:'1'}}:
    s==='.sw-act' && swipe?{dataset:{swAct:'edit'}}:null});
  assert.match(sheet.form.html,/Fish[^<]* · B</);
  sheet.change(change);
  if (action) sheet.form.body.click({closest:s=>s==='[data-action=fav-'+action+']'});
  else sheet.form.close();
  return sheet.finish();
}

test('收藏编辑按显示的引擎和音色保存或取消收藏，列表插入和重排不影响其他条目',()=>{
  const extra = normalizePool([{engine:'fish',voice:'X'}])[0];
  const saved = edit('save',rows=>[extra,...rows.reverse()]);
  assert.deepEqual(saved.voices,[extra,pool[3],pool[2],{...pool[1],name:'新名字'},pool[0]]);
  assert.equal(saved.saves,1);
  const removed = edit('remove',rows=>rows.reverse(),{swipe:true,before:rows=>[extra,...rows]});
  assert.deepEqual(removed.voices,[pool[3],pool[2],pool[0],extra]);
  assert.equal(removed.saves,1);
});

test('收藏编辑期间目标删除或资料更新，旧保存和取消收藏都不写入，关闭弹窗不保存',()=>{
  for (const action of ['save','remove']) {
    for (const change of [rows=>rows.filter((_,i)=>i!==1),rows=>rows.map((r,i)=>i===1?{...r,style:'更新的备注'}:r)]) {
      const result = edit(action,change);
      assert.equal(result.saves,0);
      assert.deepEqual(result.voices,change(pool));
      assert.match(result.notices.at(-1),/重新选择/);
    }
  }
  assert.equal(edit(null,rows=>rows).saves,0);
});
