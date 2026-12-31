import test from 'node:test';
import assert from 'node:assert/strict';
import {rolesApp} from '../ui/roles.js';
import {openVoiceListPicker} from '../ui/voice-picker.js';
import {normalizePool} from '../core/auto-voice.js';

const pool = normalizePool([
  {engine:'fish',voice:'A'}, {engine:'fish',voice:'B'}, {engine:'mini',voice:'B'}, {engine:'fish',voice:'C'}
]);

// Use the same row and bulk actions as the favorites sheet, with a delayed confirmation.
function openPool(downloads = []) {
  let voices = structuredClone(pool), saves = 0, toolbar, form, body, list;
  const notices = [], auditions = [], answer = Promise.withResolvers();
  const doc = {addEventListener(){},removeEventListener(){},body:{append(){}},
    defaultView:{URL:{createObjectURL:blob=>blob},setTimeout(){}},
    createElement:tag=>tag==='a'?{click(){downloads.push({name:this.download,blob:this.href});},remove(){}}:node()};
  function node() {
    const clicks = [];
    return {ownerDocument:doc,dataset:{},contains:Boolean,classList:{toggle(){},add(){},remove(){}},
      setAttribute(){},remove(){},after(el){toolbar=el;},querySelectorAll:()=>[],querySelector:()=>({}),
      addEventListener(type,fn){if (type==='click') clicks.push(fn);},
      click(target,ctrlKey=false) {for (const fn of clicks) fn({target,ctrlKey,preventDefault(){},stopPropagation(){}});}};
  }
  const api = {getState:()=>({routes:[],general:{},voicePool:structuredClone(voices)}),
    audition:route=>auditions.push(route),
    saveVoicePool:next=>{voices=normalizePool(next);saves++;}};
  const view = rolesApp({api,doc,win:{AbortController,MutationObserver:class {observe(){} disconnect(){}},setTimeout:fn=>fn()},
    dialog(title,html) {
      // Each new dialog mounts its own list and listeners, outside the previous click.
      const rows = node();
      const d = {body:{...node(),querySelector:()=>rows},overlay:node(),onClose(){},close(){}};
      if (title==='音色收藏夹') {body = d.body;list = rows;}
      if (title==='收藏的音色') {
        form = d;
        form.html = html;
        d.body.querySelector = s=>({value:s==='[data-field=fav-name]'?'新名字':''});
      }
      return d;
    },
    confirm:()=>answer.promise,notify:message=>notices.push(message)});
  view.root.click({matches:()=>false,closest:s=>s==='[data-action]'?{dataset:{action:'voice-pool'}}:null});
  return {list,body,auditions,answer,get toolbar(){return toolbar;},get form(){return form;},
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

async function exportSelection(indexes, change) {
  const downloads = [], sheet = openPool(downloads);
  for (const i of indexes) sheet.list.click({closest:s=>s==='.sw-row'?{dataset:{swipe:String(i)}}:null},true);
  sheet.change(change);
  sheet.toolbar.click({closest:()=>({dataset:{swBulk:'export'}})});
  await new Promise(resolve=>setImmediate(resolve));
  const {saves,notices} = sheet.finish();
  assert.equal(saves,0);
  return {downloads,notices};
}

test('收藏导出按原选择顺序核对音色，插入、删除其他项和重排不带出未选资料',async()=>{
  const extra = normalizePool([{engine:'fish',voice:'X',style:'未选备注'}])[0];
  for (const ids of [[1],[1,0]]) {
    const {downloads} = await exportSelection(ids,rows=>[extra,...rows.slice(0,3).reverse()]);
    assert.equal(downloads.length,1);
    assert.equal(downloads[0].name,'音色收藏夹.json');
    assert.deepEqual(JSON.parse(await downloads[0].blob.text()),
      {type:'st-iphonie-voice-pool',version:1,voices:ids.map(i=>pool[i])});
  }
});

test('收藏导出中有一项被删除、修改或无法识别时，不生成部分文件并提示重选',async()=>{
  for (const change of [rows=>rows.slice(1),rows=>rows.map((r,i)=>i===1?{...r,style:'新备注'}:r)]) {
    const {downloads,notices} = await exportSelection([0,1],change);
    assert.deepEqual(downloads,[]);
    assert.match(notices.at(-1),/重新选择/);
  }
  const unknown = await exportSelection([0,99],rows=>rows);
  assert.deepEqual(unknown.downloads,[]);
  assert.match(unknown.notices.at(-1),/重新选择/);
});

function audition(swipe,change) {
  const sheet = openPool();
  sheet.change(change);
  if (swipe) sheet.list.click({closest:s=>s==='.sw-row'?{dataset:{swipe:'1'}}:
    s==='.sw-act'?{dataset:{swAct:'audition'}}:null});
  else sheet.body.click({closest:s=>s==='[data-action=pool-audition]'?{dataset:{index:'1'}}:null});
  const {saves,notices} = sheet.finish();
  assert.equal(saves,0);
  return {auditions:sheet.auditions,notices};
}

for (const swipe of [false,true]) test('收藏夹'+(swipe?'侧滑':'行内')+'试听跟随显示的音色，资料变动或移除时不请求',()=>{
  const expected = [{name:'B',engine:'fish',voice:'B',model:'',language:''}];
  assert.deepEqual(audition(swipe,rows=>rows).auditions,expected);
  assert.deepEqual(audition(swipe,rows=>rows.reverse()).auditions,expected);
  for (const change of [rows=>rows.filter((_,i)=>i!==1),rows=>rows.map((v,i)=>i===1?{...v,model:'other'}:v)]) {
    const {auditions,notices} = audition(swipe,change);
    assert.deepEqual(auditions,[]);
    assert.match(notices.at(-1),/重新选择/);
  }
});

test('角色卡和引擎标签按引擎区分同 ID 音色，未收藏的引擎只显示原 ID',()=>{
  const voicePool = normalizePool([{engine:'fish',voice:'shared',name:'鱼声'},
    {engine:'mini',voice:'shared',name:'清泉'}]);
  const route = {id:'one',name:'林遥',engine:'mini',voice:'shared',
    bindings:{fish:{voice:'shared'},eleven:{voice:'shared'}}};
  const doc = {createElement:()=>root,addEventListener(){}};
  const root = {ownerDocument:doc,dataset:{},contains:Boolean,addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null};
  const api = {getState:()=>({voicePool,routes:[route],connections:{mini:{}},general:{}}),
    engineSchema:()=>({models:[],connection:{model:'test'}}),pendingRole:()=>''};
  const view = rolesApp({api,doc,win:{AbortController}});
  assert.ok(root.innerHTML.includes('<small>清泉<br>'),'MiniMax 角色卡应显示清泉');
  view.edit(route.id);
  assert.ok(root.innerHTML.includes('data-id-voice>清泉</span>'));
  for (const [engine,label] of [['fish','鱼声'],['mini','清泉'],['eleven','shared']])
    assert.match(root.innerHTML,new RegExp(`data-action="route-engine" data-engine="${engine}"[^<]*<small>${label}</small>`));
  view.dispose();
});

test('音色选择器按按钮显示的动作处理收藏，状态变化只刷新，同 ID 不跨引擎',async()=>{
  const other = {engine:'mini',voice:'B'}, mine = {engine:'fish',voice:'B',name:'保留备注'};
  const list = {dataset:{}}, events = {};
  let voicePool = [other], saves = 0;
  const api = {getState:()=>({voicePool,connections:{},general:{}}),
    voices:async()=>({voices:[{id:'B',name:'音色乙'}]}),saveVoicePool:rows=>{voicePool=rows;saves++;}};
  const body = {querySelector:s=>s==='[data-voices]'?list:null,addEventListener:(type,fn)=>{events[type]=fn;}};
  openVoiceListPicker({api,dialog:()=>({body,live:true}),notify(){}},{route:{engine:'fish'}});
  await new Promise(resolve=>setImmediate(resolve));
  function click(html) {
    const button = {dataset:{fav:'B',favEngine:html.match(/data-fav-engine="([^"]+)"/)[1]},
      getAttribute:key=>html.match(new RegExp(key+'="([^"]+)"'))[1]};
    events.click({target:{closest:()=>button}});
    return button.outerHTML;
  }
  assert.match(list.innerHTML,/aria-label="收藏"/);
  voicePool = [other,mine];
  const remove = click(list.innerHTML);
  assert.match(remove,/aria-label="取消收藏"/);
  assert.deepEqual(voicePool,[other,mine]);
  voicePool = [other];
  const add = click(remove);
  assert.match(add,/aria-label="收藏"/);
  assert.equal(saves,0);
  const saved = click(add);
  assert.equal(voicePool[1].engine,'fish');
  click(saved);
  assert.deepEqual(voicePool,[other]);
  assert.equal(saves,2);
  events.change({target:{matches:s=>s==='[data-voice-engine]',value:'mini'}});
  click(saved);
  assert.equal(saves,2);
});
