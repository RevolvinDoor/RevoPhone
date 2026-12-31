import test from 'node:test';
import assert from 'node:assert/strict';
import {rolesApp} from '../ui/roles.js';
import {normalizePool} from '../core/auto-voice.js';

const pool = normalizePool([
  {engine:'fish',voice:'A'}, {engine:'fish',voice:'B'}, {engine:'mini',voice:'B'}, {engine:'fish',voice:'C'}
]);

// Use the same row and bulk actions as the favorites sheet, with a delayed confirmation.
async function remove(indexes, change, ok=true) {
  let voices = structuredClone(pool), saves = 0, toolbar;
  const notices = [], answer = Promise.withResolvers();
  const doc = {createElement:node,addEventListener(){},removeEventListener(){}};
  function node() {
    const clicks = [];
    return {ownerDocument:doc,dataset:{},contains:Boolean,classList:{toggle(){},add(){},remove(){}},
      setAttribute(){},remove(){},after(el){toolbar=el;},querySelectorAll:()=>[],querySelector:()=>({}),
      addEventListener(type,fn){if (type==='click') clicks.push(fn);},
      click(target) {for (const fn of clicks) fn({target,ctrlKey:true,preventDefault(){},stopPropagation(){}});}};
  }
  const list = node();
  const api = {getState:()=>({routes:[],general:{},voicePool:structuredClone(voices)}),
    saveVoicePool:next=>{voices=normalizePool(next);saves++;}};
  const view = rolesApp({api,doc,win:{AbortController,MutationObserver:class {observe(){} disconnect(){}},setTimeout:fn=>fn()},
    dialog:()=>({body:{...node(),querySelector:()=>list},overlay:node(),onClose(){}}),
    confirm:()=>answer.promise,notify:message=>notices.push(message)});
  view.root.click({matches:()=>false,closest:s=>s==='[data-action]'?{dataset:{action:'voice-pool'}}:null});
  for (const i of indexes) list.click({closest:s=>s==='.sw-row'?{dataset:{swipe:String(i)}}:
    s==='.sw-act' && indexes.length===1?{dataset:{swAct:'delete'}}:null});
  if (indexes.length>1) toolbar.click({closest:()=>({dataset:{swBulk:'delete'}})});
  voices = change(voices);
  answer.resolve(ok);
  await new Promise(resolve=>setImmediate(resolve));
  view.dispose();
  return {voices,saves,notices};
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
