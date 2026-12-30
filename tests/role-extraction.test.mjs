import test from 'node:test';
import assert from 'node:assert/strict';
import {openRoleExtraction} from '../host-role-extraction.js';
import {loreBooks} from '../host-lore.js';
import {TTSBackend} from '../core/backend.js';
import {freshState} from '../core/state.js';
import {MemoryStore} from './helpers.mjs';

const roles = [
  {name:'林遥', persona:'经营花店', appearance:'silver hair, blue eyes', id:'old', roleType:'protagonist', voice:'ignored'},
  {name:'白宁', persona:'喜欢下棋', appearance:''},
];
function fixture() {
  const b = new TTSBackend({settings:freshState(),library:{listPhotos: async()=>[]}});
  b.apps = new MemoryStore();
  b.chats.exportThreads = b.chats.list = b.moments.list = async()=>[];
  b.setSpace({key:'card:a',name:'卡',members:[]},{syncRoles:false});
  b.activeChatKey = 'card:a|A';
  b.xenoChatEpoch = 1;
  const original = b.saveRoute({name:'已有',aliases:['旧名'],engine:'fish',persona:'原有资料',appearance:'black hair'});
  const requests = [], long = '甲'.repeat(130) + '完整资料末尾 {{lastMessage}}';
  const books = {
    global:{entries:[{uid:1,comment:'未选全局',content:'GLOBAL_PRIVATE'}]},
    local:{entries:[{uid:1,comment:'花店',key:['店主'],content:long},{uid:2,comment:'未选',content:'LOCAL_PRIVATE'},
      {uid:3,disable:true,content:'DISABLED'}]},
    other:{entries:[{uid:1,content:'OTHER_CHAT'}]}
  };
  const ctx = {name1:'玩家',chatId:'A',chat:[{mes:'CHAT_PRIVATE'}],chatMetadata:{world_info:'local'},
    powerUserSettings:{persona_description:'PERSONA_PRIVATE'},loadWorldInfo:async name=>books[name],
    generateRaw:async request=>{requests.push(request);return JSON.stringify({roles});},
    getWorldInfoPrompt:assert.fail,substituteParams:assert.fail};
  const context = ()=>ctx, load = async()=>({selected_world_info:['global']});
  const open = ()=>openRoleExtraction({backend:b,context,spaceKey:()=>b.cardKey(),check(){},load});
  return {b,ctx,context,load,open,requests,long,original};
}

test('只提交明确选中的全文，同 UID 跨书不混入，模板不展开，默认筛选接口仍只给预览', async()=>{
  const {b,ctx,context,load,open,requests,long} = fixture(), before=b.getState();
  const books = await loreBooks(context,load);
  assert.equal(books[1].entries[0].preview.length,80);
  assert.equal('content' in books[1].entries[0],false);
  const session = await open();
  assert.equal(session.sources.length,4);
  const index = session.sources.findIndex(r=>r.title==='花店');
  await assert.rejects(session.extract([]),/勾选/);
  await assert.rejects(session.extract([99]),/失效/);
  assert.equal(requests.length,0);
  const preview = session.preview([index]);
  assert.deepEqual(JSON.parse(preview),[{title:'花店',content:long}]);
  const rows = await session.extract([index]);
  assert.equal(requests[0].prompt[1].content,preview);
  assert.doesNotMatch(JSON.stringify(requests),/PRIVATE|DISABLED|OTHER_CHAT|旧名|原有资料|\{\{lastMessage/);
  assert.equal(rows[0].voice,undefined);
  await session.extract([0]);
  assert.deepEqual(JSON.parse(requests[1].prompt[1].content),[{title:'当前玩家人设',content:'PERSONA_PRIVATE'}]);
  ctx.powerUserSettings.persona_description='已切换';
  await assert.rejects(session.extract([0]),/人设已变化/);
  assert.equal(requests.length,2);
  assert.deepEqual(b.getState(),before);
});

test('确认才批量新增普通角色，原有姓名、别名、批内重名及确认前新增冲突均不覆盖', async()=>{
  const {b,open,original}=fixture(), session=await open();
  assert.throws(()=>session.register(roles),/先核对/);
  const rows=await session.extract([0]);
  b.saveRoute({name:'刚新增',voice:'',engine:'fish'});
  const before=b.getState(), revision=b.revision;
  for (const name of ['已有','旧名','刚新增','玩家','旁白','林遥']) {
    assert.throws(()=>session.register([rows[0],{...rows[1],name}]),/冲突|同名/);
  }
  assert.throws(()=>session.register([{...rows[0],appearance:'临时衣物'}]),/英文/);
  assert.throws(()=>session.register([{...rows[0],persona:'字'.repeat(4001)}]),/4000/);
  assert.deepEqual(b.getState(),before);
  rows[0].persona='用户修订';
  assert.equal(session.register(rows),2);
  assert.equal(b.revision,revision+1);
  const state=b.cardState();
  assert.deepEqual(state.routes.find(r=>r.id===original.id),original);
  const added=state.routes.find(r=>r.name==='林遥');
  assert.deepEqual([added.card,added.persona,added.roleType,added.appearance,added.voice],['card:a','用户修订','normal','silver hair, blue eyes','']);
  assert.equal(state.xeno.targets.find(t=>t.name==='林遥').outfit.outerwear,'');
  assert.throws(()=>session.register(rows),/先核对/);
});

test('读取中、发送前、等待模型及确认时换聊天或返回原聊天，旧会话失效', async()=>{
  const {b,open,ctx,requests}=fixture();
  const loading=open();
  b.xenoChatEpoch++;
  await assert.rejects(loading,/切换/);
  const session=await open();
  ctx.chatId='B';
  await assert.rejects(session.extract([0]),/切换/);
  assert.equal(requests.length,0);
  ctx.chatId='A';
  const rows=await session.extract([0]);
  let finish;
  ctx.generateRaw=()=>new Promise(resolve=>{finish=resolve;});
  const pending=session.extract([0]);
  await assert.rejects(session.extract([0]),/正在进行/);
  b.xenoChatEpoch+=2;
  finish(JSON.stringify({roles}));
  await assert.rejects(pending,/切换/);
  assert.throws(()=>session.register(rows),/切换/);
  assert.equal(b.routesHere().length,1);
});

test('超长输入不截断发送，取消或返回不完整均不能登记，保存失败可重试', async()=>{
  const {b,open,ctx,requests}=fixture(), before=b.getState();
  ctx.powerUserSettings.persona_description='甲'.repeat(30001);
  const session=await open();
  await assert.rejects(session.extract([0]),/分批/);
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(session.extract([1],controller.signal),/取消/);
  assert.equal(requests.length,0);
  ctx.generateRaw=async()=> '{"roles":[';
  await assert.rejects(session.extract([1]),/JSON/);
  assert.throws(()=>session.register(roles),/先核对/);
  ctx.generateRaw=async()=>JSON.stringify({roles});
  const rows=await session.extract([1]);
  const persist=b.persist;
  b.persist=()=>{throw Error('模拟保存失败');};
  assert.throws(()=>session.register(rows),/模拟保存失败/);
  assert.deepEqual(b.getState(),before);
  b.persist=persist;
  assert.equal(session.register([rows[1]]),1);
  assert.equal(b.routesHere().some(r=>r.name===rows[0].name),false);
});
