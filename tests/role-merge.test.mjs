import test from 'node:test';
import assert from 'node:assert/strict';
import {rolesApp} from '../ui/roles.js';
import {cleanAliases} from '../core/routes.js';

async function merge(change, action='save-role', confirm=true) {
  const routes=['林遥','小遥','阿遥','其他'].map((name,i)=>({id:String(i),name,engine:'fish',persona:'旧资料'}));
  const calls=[], notices=[], events={}, doc={createElement:()=>root,addEventListener(){}};
  const root={dataset:{},ownerDocument:doc,contains:Boolean,querySelectorAll:()=>[],querySelector:()=>({}),
    addEventListener(type,fn){(events[type]??=[]).push(fn);}};
  function fire(type,selector,dataset,value) {
    const el={dataset,value,matches:()=>false,closest:s=>s===selector?el:null};
    for (const fn of events[type]) fn({target:el,preventDefault(){}});
  }
  const input=(field,value)=>fire('input','[data-field]',{field},value);
  let answer;
  const api={cleanAliases,engineSchema:()=>({models:[],connection:{model:'test'}}),pendingRole:()=>routes[0].name,
    getState:()=>({routes:structuredClone(routes),connections:{fish:{}},general:{}}),
    deleteRoute:id=>calls.push('delete '+id),saveRoute:r=>{calls.push('save '+r.id);return r;},resume:()=>calls.push('resume')};
  const view=rolesApp({api,doc,win:{AbortController},notify:m=>notices.push(m),
    confirm(title){assert.match(title,/小遥.*阿遥/);return new Promise(resolve=>{answer=resolve;});}});
  view.edit('0');
  input('aliases','小遥、阿遥');
  fire('click','[data-action]',{action});
  change(routes,input);
  answer(confirm);
  await new Promise(resolve=>setImmediate(resolve));
  view.dispose();
  return {calls,notices};
}

test('角色合并等待期间修改别名、目标或任一候选资料，整批不删除也不保存',async()=>{
  for (const change of [
    (_,input)=>input('aliases','其他'),
    (_,input)=>input('name','林晓'),
    routes=>{routes[2].persona='新资料';},
    routes=>{routes[0].appearance='blue eyes';},
    routes=>{routes[1].id='new';}
  ]) {
    const {calls,notices}=await merge(change,'continue-role');
    assert.deepEqual(calls,[]);
    assert.match(notices.at(-1),/重新确认/);
  }
});

test('无关角色更新仍可确认合并并继续，拒绝合并不删除',async()=>{
  const unrelated=routes=>{routes[3].persona='新资料';};
  assert.deepEqual((await merge(unrelated,'continue-role')).calls,['delete 1','delete 2','save 0','resume']);
  assert.deepEqual((await merge(unrelated,'save-role',false)).calls,['save 0']);
});
