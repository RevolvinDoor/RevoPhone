import test from 'node:test';
import assert from 'node:assert/strict';
import {openVoiceListPicker} from '../ui/voice-picker.js';

test('音色续页失败保留已有行，重试沿用页码与游标，换搜索和关闭后忽略迟到结果',async()=>{
  const pending = [], notices = [], events = {};
  const api = {getState:()=>({connections:{}}),voices(engine,connection,query) {
    const request = Promise.withResolvers();
    pending.push({...request,engine,query});
    return request.promise;
  }};
  const more = {dataset:{},hasAttribute:key=>key==='data-more',remove(){}};
  const list = {dataset:{},querySelector:()=>more,insertAdjacentHTML(_,html){this.innerHTML+=html;}};
  const body = {querySelector:s=>s==='[data-voices]'?list:s==='.search'?{value:'新搜索'}:null,
    addEventListener(type,fn){events[type]=fn;}};
  const dialog = openVoiceListPicker({api,dialog:()=>({body,live:true}),notify:m=>notices.push(m)});
  const click = button=>events.click({target:{closest:()=>button}});
  const result = id=>({voices:[{id,name:id}],token:'next',more:true});
  pending[0].resolve(result('first'));
  await Promise.resolve();
  click(more);
  assert.equal(more.disabled,true);
  pending[1].reject(Error('续页失败'));
  await Promise.resolve();
  assert.match(list.innerHTML,/data-voice="first"/);
  assert.equal(more.disabled,false);
  assert.deepEqual(notices,['续页失败']);
  click(more);
  assert.deepEqual(pending[2].query,{page:1,search:'',token:'next'});
  click({dataset:{action:'search'},hasAttribute:()=>false});
  pending[3].resolve(result('new'));
  pending[2].resolve(result('late'));
  await Promise.resolve();
  assert.match(list.innerHTML,/data-voice="new"/);
  assert.doesNotMatch(list.innerHTML,/data-voice="first"|data-voice="late"/);
  click(more);
  dialog.live=false;
  pending[4].reject(Error('已关闭'));
  await Promise.resolve();
  assert.deepEqual(notices,['续页失败']);
});
