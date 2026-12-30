import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryIDB,MemoryStore} from './helpers.mjs';
import {ChatStore} from '../core/chats.js';
import {TTSBackend} from '../core/backend.js';
import {freshState} from '../core/state.js';
import {xenoDrawTagsFor,ensureTarget} from '../core/xeno.js';
import {vnPortraitChoices} from '../core/vn-portraits.js';
import {createXenoHost} from '../host-xeno.js';
import {createChatHost} from '../host-chat.js';
import {createCallHost} from '../host-call.js';
import {createVoiceHost} from '../host-voices.js';
import {replayOutfit} from '../host-vn.js';
import {storyBlocks} from '../core/story-context.js';
import {runSync} from '../core/sync.js';
import {writeBackup} from '../core/backup.js';

function memoryStorage() {
  const data=new Map();
  return {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}

const original = {id:'uniform',name:'蓝色校服',source:'restock',category:'apparel',slot:'outerwear',summary:'长袖',drawPrompt:'blue uniform',listed:true,owned:true};
const fixture = () => {
  const settings=freshState();settings.xeno.items.push({...original});settings.xeno.wardrobeSets=[{id:'school',name:'校服搭配',pieces:{outerwear:'uniform'}}];settings.xeno.protagonist.name='林遥';
  settings.xeno.vnSprites=[{card:'card:a',name:'林遥',photo:'fallback'},{card:'card:a',name:'林遥',photo:'photo-school',wardrobeId:'school'}];
  const photos=new Map([['photo-school',{id:'photo-school',name:'a.jpg',blob:new Blob(['image'],{type:'image/jpeg'})}]]);
  const storage=memoryStorage();
  const b=new TTSBackend({settings,syncStorage:()=>storage,library:{
    listPhotos:async()=>[...photos.values()],getPhoto:async id=>photos.get(id),deletePhoto:async id=>photos.delete(id),getPhone:async()=>({}),
    addPhoto:async value=>{const row={...value,id:crypto.randomUUID()};photos.set(row.id,row);return row;},
    exportRows:async keys=>Object.fromEntries(keys.map(k=>[k,k==='photos'?[...photos.values()]:[]])),
    importRows:async (rows,{replace,merge}={})=>{
      if(rows.photos){
        const incoming=replace && merge ? merge([...photos.values()],'photos') : rows.photos;
        if(replace) photos.clear();
        for(const r of incoming) photos.set(r.id,r);
      }
      return {photos:rows.photos?.length||0};
    }
  }});
  b.apps=new MemoryStore();b.moments.list=b.chats.list=b.chats.photoThreads=b.chats.exportThreads=b.moments.exportPosts=b.exportChatMemories=b.exportAssistantThreads=async()=>[];
  b.setSpace({key:'card:a',name:'世界'},{syncRoles:false}); b.activeChatKey='card:a|A';b.xenoChatEpoch=1;
  return {b,photos,api:b.api()};
};
const check = b=>{const x=b.cardState().xeno,e=x.protagonist;return {name:e.name,appearance:e.appearance,wear:e.outfit.outerwear,id:e.outfit.outerwearItemId,owned:x.items.find(i=>i.id==='uniform')?.owned,tags:xenoDrawTagsFor(x,'__protagonist__'),sprite:vnPortraitChoices(x,{card:b.cardKey(),name:'林遥',outfit:e.outfit})[0]}}
const mockSync=async(b)=>{const ctx={name1:'林遥',chat:[{mes:'林遥穿着红裙。',name:'旁白'}]};b.generateText=async()=>'<xeno_sync>主角|林遥|旅客|女|银发|高挑|健康|红裙|白衫</xeno_sync>';return createXenoHost({context:()=>ctx,settings:()=>b.cardState(),backend:b}).syncFromStory()};
const equip = b=>b.xenoAct('equipItem',{itemId:'uniform'});

const chatFixture=()=>{const {b,api,photos}=fixture();b.chats=new ChatStore('test',{indexedDB: memoryIDB()});return {b,api,photos};};

const update='<xeno_update>主角|林遥|旅客|女|银发|高挑|健康|红裙|白衫</xeno_update>';
test('本地新楼保留生成期间的编辑、锁定和脱衣，同时允许其他更新', async()=>{
  const {b}=fixture(); await equip(b);
  b.snapshotXenoBeforeFloor(2);
  await b.xenoAct('editCharacterStatus',{field:'appearance',value:'金发'});
  await b.xenoAct('editCharacterStatus',{field:'bodyBuild',locked:true});
  await b.xenoAct('unequipSlot',{slot:'outerwear'});
  await b.applyXenoFloorReply(2,0,update);
  const e=b.cardState().xeno.protagonist;
  assert.equal(e.appearance,'金发');assert.ok(e.statusLocks.bodyBuild);
  assert.ok(!e.outfit.outerwearItemId && e.outfit.outerwear==='无');
  assert.equal(e.outfit.underwear,'');
});
test('关闭自动同步后忽略状态块',async()=>{
  const {b}=fixture(); b.settings.xeno.autoUpdateTag=false;
  await b.applyXenoFloorReply(2,0,update);
  assert.notEqual(check(b).appearance,'银发');
});
test('自动与手动剧情同步都不替换穿搭、绘图与立绘绑定，玩家仍能改',async()=>{
  for(const manual of [false,true]){
    const {b}=fixture();await equip(b);
    await b.applyXenoFloorReply(2,0,update.replace('红裙','蓝色校服'));
    assert.equal(check(b).id,'uniform');
    if(manual) await mockSync(b); else await b.applyXenoFloorReply(3,0,update);
    assert.equal(check(b).id,'uniform');assert.match(String(check(b).tags),/blue uniform/);
    assert.equal(check(b).appearance,'银发');
    assert.ok(JSON.stringify(check(b).sprite).includes('photo-school'));
    await b.xenoAct('editCharacterStatus',{field:'outerwear',value:'红裙'});
    const v=check(b); assert.equal(v.wear,'红裙');assert.ok(!v.id);assert.doesNotMatch(String(v.tags),/blue uniform/);
    assert.ok(!JSON.stringify(v.sprite || '').includes('photo-school'));
  }
});
test('批量进货保留购买和绑定，换槽或超量整批拒绝',async()=>{
  const {b}=fixture();await equip(b);
  await b.xenoAct('importItems',{items:[{...original,owned:false,price:20}]});
  assert.ok(check(b).owned);assert.equal(check(b).id,'uniform');
  const previous=b.settings.xeno.items;
  assert.throws(()=>b.xenoAct('importItems',{items:[{...original,slot:'underwear'}]}),/冲突|槽位/);
  const items=Array.from({length:201-previous.length},(_,i)=>({name:'单品'+i}));
  assert.throws(()=>b.xenoAct('importItems',{items}),/200/);
  assert.deepEqual(b.settings.xeno.items,previous);
  await b.xenoAct('importItems',{items:items.slice(1)});assert.equal(b.settings.xeno.items.length,200);
  await b.xenoAct('importItems',{replaceRestock:true,items:[{name:'新品'}]});
  assert.equal(check(b).id,'uniform');
});
test('转账、红包、礼物并发领取仅一次入账且只发送一条通知',async()=>{
  const {b,api}=chatFixture(); const dm=await api.createThread({members:['方宁']});
  const before=b.wallet().balance;
  for(const kind of ['transfer','redpacket','gift']){
    const row=await b.chats.append(dm.id,[{from:'方宁',kind,amount:'30',state:'sent',gift:{name:'雪糕',emoji:'🍦'}}]);
    await Promise.all([1,2,3].map(()=>api.takeSent(dm.id,row.messages.at(-1).id,true)));
  }
  assert.equal(b.wallet().balance,before+60);assert.equal(b.wallet().received.length,1);
  assert.equal((await b.chats.get(dm.id)).messages.filter(m=>m.kind==='notice').length,3);
});

const waitTurn=()=>new Promise(resolve=>setTimeout(resolve,0));
test('手机普通回复只引用已显示正文，未渲染楼层沿用原文清理，世界书仍按原窗口扫描',async()=>{
  const {b,api}=chatFixture(), dm=await api.createThread({members:['方宁']});
  const chat=[
    {mes:'旧楼。“早安”<tts>方宁|平静|VOICE_ONLY</tts>'},
    {mes:'开头。REMOVED<details>FOLDED</details>结尾。'},
    {mes:'HIDDEN_WHOLE'},
    {mes:'<xeno_update>正常正文。<xeno_update>方宁|职员|女|INTERNAL</xeno_update>再见。'},
    {mes:'<tts>未闭合之后仍有正文。'},
    {is_system:true,mes:'SYSTEM_ONLY'}
  ];
  const original=structuredClone(chat);
  const rendered=[null,'开头。结尾。','','正常正文。再见。','未闭合之后仍有正文。2 < 3 且 4 > 1。'];
  let scan, prompt;
  const ctx={name1:'林遥',chat,getWorldInfoPrompt:async texts=>{scan=texts;return {};}};
  b.generateText=async(_,request)=>{prompt=JSON.stringify(request.prompt);return '方宁：收到。';};
  const host=createChatHost({backend:b,settings:()=>b.cardState(),context:()=>ctx,visibleFloorText:id=>rendered[id]});
  await host.reply(dm.id);
  assert.match(prompt,/旧楼。“早安”/);
  for(const text of rendered.filter(Boolean)) assert.ok(prompt.includes(text),text);
  assert.doesNotMatch(prompt,/REMOVED|FOLDED|HIDDEN_WHOLE|INTERNAL|VOICE_ONLY|SYSTEM_ONLY/);
  assert.match(scan.join('\n'),/REMOVEDFOLDED/);
  assert.match(scan.join('\n'),/HIDDEN_WHOLE/);
  assert.deepEqual(chat,original);
});

test('同卡聊天隔离带入、删好友和通话，切回后原选择只消费一次',async()=>{
  const {b,api}=chatFixture(),storage=memoryStorage();
  const a=b.activeChatKey;
  const options={backend:b,context:()=>({name1:'林遥',chat:[]}),settings:()=>b.cardState(),notice(){},storage};
  const dm=await api.createThread({members:['方宁']});
  const saved=await b.chats.append(dm.id,[{kind:'text',from:'方宁',text:'A_ONLY'}]);
  const host=createChatHost(options);
  await host.bring(dm.id,[saved.messages[0].id]);
  b.contacts=()=>[{name:'方宁',voice:false,persona:'摄影师'}];
  b.generateText=async()=>'方宁：你好。';
  const phone=createCallHost(options);
  phone.ring('方宁');phone.answer();await phone.say('A_CALL');
  await b.chats.update(dm.id,{friend:{by:'me',at:Date.now(),requests:[]}});
  b.emit('chat',{threadId:dm.id,friend:true});await waitTurn();
  assert.match(JSON.stringify(host.storyPlan()),/方宁/);
  b.activeChatKey='card:a|B';b.xenoChatEpoch++;
  assert.deepEqual(host.bringPlan('normal',false),[]);assert.deepEqual(host.storyPlan(),[]);
  await assert.rejects(host.bring(dm.id,[saved.messages[0].id]),/当前/);
  await phone.hangup();phone.dispose();
  assert.equal((await b.threads()).length,0);
  assert.match(JSON.stringify(await b.chats.get(dm.id)),/A_CALL/);
  b.activeChatKey=a;b.xenoChatEpoch++;
  const reopened=createChatHost(options);
  assert.match(JSON.stringify(reopened.bringPlan('normal',true)),/A_ONLY/);
  assert.equal(reopened.bringPlan('normal',false).length,1);
  assert.equal(reopened.bringPlan('normal',false).length,0);
});
test('自动音色返回前切走再切回或手动改资料，均取消写入',async()=>{
  for(const navigate of [true,false]){
    const {b}=fixture();let finish;
    b.saveVoicePool([{engine:'fish',voice:'voice-a',name:'普通话',language:'zh'}]);
    b.saveRoute({name:'方宁',persona:'A_ONLY',engine:'fish',language:'zh',voice:''});
    b.generateText=()=>new Promise(resolve=>{finish=resolve;});
    b.voices=async()=>({voices:[]});
    const host=createVoiceHost({backend:b,context:()=>({chat:[]}),settings:()=>b.cardState()});
    const picking=host.pick('方宁',{force:true});await waitTurn();
    if(navigate) b.xenoChatEpoch+=2;
    else b.saveRoute({...b.routesHere().find(r=>r.name==='方宁'),voice:'manual'});
    finish('1|清晰');
    await assert.rejects(picking,/切换|修改/);
    assert.notEqual(b.routesHere().find(r=>r.name==='方宁').voice,'voice-a');
  }
});
test('显式恢复覆盖旧删除记录，未选项仍删除，再次删除有效',async()=>{
  const {b,api}=chatFixture();
  const dm=await api.createThread({members:['方宁']});
  const {messages}=await b.chats.append(dm.id,[{kind:'text',from:'方宁',text:'备份原句'}]);
  const pic=await api.addPhoto({name:'a.jpg',blob:new Blob(['abc'],{type:'image/jpeg'})});
  const backup=await b.exportBackup(['chats','photos']);
  b.noteGone('chats',[dm.id+'/'+messages[0].id,dm.id+'/other']);
  await api.deleteThread(dm.id);await api.deletePhoto(pic.id);
  assert.ok(b.syncDeletions().chats[dm.id]);
  await b.importBackup(backup.blob,{parts:['chats','photos']});
  assert.deepEqual(Object.keys(b.syncDeletions().chats || {}),[dm.id+'/other']);
  assert.ok(!b.syncDeletions().photos?.[pic.id]);
  await api.deletePhoto(pic.id);assert.ok(b.syncDeletions().photos[pic.id]);
  await b.importBackup(await writeBackup({library:{photos:[]}}),{parts:['photos'],replace:true});
  assert.ok(await api.getPhoto('photo-school'));
});
test('两台设备连续同步，恢复的聊天、消息、备忘录和照片保留，旧副本不能自行复活',async()=>{
  const remote=new Map(),files={read:async k=>remote.get(k)??null,write:async(k,v)=>remote.set(k,v),remove:async k=>remote.delete(k)};
  const original={chats:[{id:'dm',messages:[{id:'m',text:'消息'}]}],notes:[{id:'n',text:'文字'}],
    photos:[{id:'pic',type:'image/jpeg',blob:new Blob(['image'])}]};
  const client=()=>{
    const rows=structuredClone(original);
    const stores={read:async part=>rows[part],photoBlob:r=>r.blob,
      write:async(part,items,{merge})=>{rows[part]=merge(rows[part]);}};
    return {rows,memory:{},async sync(){
      const result=await runSync({stores,files,memory:this.memory,parts:Object.keys(rows)});
      this.memory=result.memory;
    }};
  };
  const a=client(),b=client();await a.sync();await b.sync();
  const at=Date.now();
  a.memory.gone={chats:{dm:at,'dm/m':at},notes:{n:at},photos:{pic:at}};
  await a.sync();await b.sync();assert.deepEqual(b.rows,{chats:[],notes:[],photos:[]});
  Object.assign(a.rows,structuredClone(original));
  a.memory.revived={chats:{dm:at+1,'dm/m':at+1},notes:{n:at+1},photos:{pic:at+1}};
  await a.sync();await b.sync();await a.sync();await b.sync();
  assert.equal(b.rows.chats[0].messages[0].text,'消息');
  assert.equal(b.rows.notes[0].text,'文字');assert.equal(await b.rows.photos[0].blob.text(),'image');
  b.memory.gone={photos:{pic:at+2}};await b.sync();await a.sync();assert.equal(a.rows.photos.length,0);
});
test('相册清除 Soul 缩略图，旧快照不会重建照片，未引用的删除不保存聊天',async()=>{
  const {b,api}=chatFixture();
  for (const name of ['方宁','林宁','程望']) await api.createThread({members:[name]});
  const pic=await api.addPhoto({name:'soul.jpg',blob:new Blob(['img'],{type:'image/jpeg'})});
  const other=await api.addPhoto({name:'blank.jpg',blob:pic.blob});
  await b.saveSoul({candidates:[{id:'person',name:'白昼',age:24,photoId:pic.id,imageData:'data:image/jpeg;base64,QQ==',imageState:'done'}]});
  const record={soul:b.getSoul()};let writes=0;
  b.persistActiveChatXeno=async()=>{writes++;};
  await api.deletePhoto(other.id);assert.equal(writes,0);
  assert.match((await api.photoUsage(pic.id)).labels.join(),/白昼/);
  await api.deletePhoto(pic.id);assert.equal(writes,1);
  assert.ok(!b.getSoul().candidates[0].imageData);
  await b.loadSoulSnapshot(record,b.activeChatKey);
  assert.ok(!b.getSoul().candidates[0].photoId);assert.equal((await b.library.listPhotos()).length,1);
});
test('精简模式保留锁定与本轮点名的角色，不再注入库存，报告不跨聊天',async()=>{
  const {b}=fixture(),x=b.settings.xeno;
  ensureTarget(x,'未出场');ensureTarget(x,'已点名');
  ensureTarget(x,'已锁定').statusLocks.appearance={value:'黑发',rawValue:'黑发'};
  const plan=input=>storyBlocks(x,null,{input});
  const full=plan('打开窗户');
  x.compactContext=true;
  const compact=plan('已点名打开窗户'),text=JSON.stringify(compact);
  assert.match(text,/已锁定/);assert.match(text,/已点名/);assert.doesNotMatch(text,/未出场|xeno-actions/);
  assert.ok(JSON.stringify(full).length>text.length);assert.doesNotMatch(JSON.stringify(plan('穿蓝色校服')),/uniform|xeno_action/);
  assert.match(JSON.stringify(storyBlocks(x,null,{local:false})),/未出场/);
  b.recordStory(compact,'normal',false);b.recordStory(full,'quiet',false);b.recordStory(full,'normal',true);
  assert.equal(b.storyReport().total,compact.reduce((sum,p)=>sum+[...p.text].length,0));
  b.xenoChatEpoch++;assert.equal(b.storyReport(),null);
});
test('回放采用匹配楼层的穿戴，变化按可见原文核对和单项撤销，锁定及过期记录不能覆盖',async()=>{
  const {b}=fixture();await equip(b);
  await b.applyXenoFloorReply(0,0,'上学了。');
  await b.applyXenoFloorReply(1,0,'换上红裙。'+update);
  const chat=[{mes:'上学了。'},{mes:'换上红裙。'+update}];
  const floors=b.getChatFloors();
  assert.equal(replayOutfit(floors,chat,0,'林遥').outfit.outerwearItemId,'uniform');
  assert.equal(floors[1].swipes['0'].protagonist.outfit.outerwearItemId,'uniform');
  // Old chat history can still contain outfit edits. Restore only on a manual undo request.
  assert.equal(b.statusHistory('__protagonist__',()=>'',chat).some(c=>c.field==='outerwear'),false);
  await b.xenoAct('editCharacterStatus',{field:'outerwear',value:'红裙'});
  floors[1].swipes['0'].protagonist.outfit = structuredClone(b.settings.xeno.protagonist.outfit);
  assert.equal(replayOutfit(floors,chat,1,'林遥'),null);
  assert.ok(!replayOutfit(floors,[{mes:'改过'},chat[1]],0,'林遥').outfit);
  const changes=b.statusHistory('__protagonist__',()=> '换上红裙。',chat);
  const outfit=changes.find(c=>c.field==='outerwear'),hair=changes.find(c=>c.field==='appearance');
  assert.equal(outfit.evidence,'换上红裙。');assert.equal(hair.evidence,'');
  await b.xenoAct('undoStatus',outfit);assert.equal(check(b).id,'uniform');assert.equal(check(b).appearance,'银发');
  assert.throws(()=>b.xenoAct('undoStatus',outfit),/状态已变化/);
  await b.xenoAct('editCharacterStatus',{field:'appearance',locked:true});
  assert.throws(()=>b.xenoAct('undoStatus',hair),/被锁定/);
  b.xenoChatEpoch++;
  assert.throws(()=>b.xenoAct('undoStatus',hair),/原本地聊天/);
});

test('钱包保存失败时恢复为待领取，重试只入账一次',async()=>{
  const {b,api}=chatFixture();
  const thread=await api.createThread({members:['方宁']});
  const row=await b.chats.append(thread.id,[{kind:'transfer',from:'方宁',amount:'30',state:'sent'}]);
  const id=row.messages[0].id,before=b.wallet().balance;
  const save=b.save.bind(b);b.save=()=>{throw Error('模拟保存失败');};
  await assert.rejects(api.takeSent(thread.id,id),/模拟保存失败/);
  assert.equal((await b.chats.get(thread.id)).messages[0].state,'sent');
  b.save=save;await api.takeSent(thread.id,id);await api.takeSent(thread.id,id);
  assert.equal(b.wallet().balance,before+30);
});

test('删除尾楼后最终本地副本与聊天元数据均没有旧快照',async()=>{
  const {b}=fixture();let metadata;
  const key=b.activeChatKey;
  b.xenoChatStores.set(key,{write:async record=>{metadata=structuredClone(record);return true;}});
  b.snapshotXenoBeforeFloor(3);
  await b.applyXenoFloorReply(3,0,update);
  await b.xenoChatWrites.get(key);
  assert.ok(metadata.floors[3]);
  await b.rollbackXenoOnDelete(3);
  await b.xenoChatWrites.get(key);
  assert.ok(!metadata.floors[3]);
  assert.ok(!(await b.apps.get('xeno-chat:'+key)).floors[3]);
});

test('本地关闭异构后残留指令不改状态，开启精简时仍注入特殊关系并忽略旧待购单和衣柜清单',async()=>{
  const {b}=fixture(),x=b.settings.xeno;
  x.enabled=false;
  await b.applyXenoFloorReply(0,0,update);
  assert.notEqual(b.cardState().xeno.protagonist.appearance,'银发');
  const state=b.settings.xeno;state.enabled=true;state.compactContext=true;
  ensureTarget(state,'南晴');state.possession.anchors=[{targetName:'南晴'}];
  const text=input=>storyBlocks(state,null,{input}).map(p=>p.text).join('$');
  assert.match(text('开窗'),/南晴/);
  assert.doesNotMatch(text('看看衣柜库存'),/uniform/);
  state.wardrobePending={itemId:'uniform',targetKey:'__protagonist__',price:80};
  assert.doesNotMatch(text('好的'),/uniform/);
});

test('同一正文档的多个私聊共用图片时只保存一次，并回退到未删版本',async()=>{
  const {b,api}=chatFixture();
  const photo=await api.addPhoto({name:'mine.jpg',blob:new Blob(['img'],{type:'image/jpeg'})});
  const ids=[];
  for (const name of ['方宁','李文']){
    const thread=await api.createThread({members:[name]});ids.push(thread.id);
    await b.chats.append(thread.id,[{kind:'photo',from:name,photoId:photo.id,imageVersions:['photo-school',photo.id]}]);
  }
  const writes=[];b.persistActiveChatXeno=async key=>{writes.push(key);};
  const usage=await api.photoUsage(photo.id);assert.equal(usage.labels.length,2);
  await api.deletePhoto(photo.id);
  assert.deepEqual(writes,[b.activeChatKey]);
  for(const id of ids){
    const m=(await b.chats.get(id)).messages[0];
    assert.equal(m.photoId,'photo-school');assert.deepEqual(m.imageVersions,['photo-school']);
  }
});
