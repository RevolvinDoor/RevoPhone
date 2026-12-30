import test from 'node:test';
import assert from 'node:assert/strict';
import {TTSBackend} from '../core/backend.js';
import {freshState} from '../core/state.js';
import {MomentStore} from '../core/moments-store.js';
import {createMomentsHost} from '../host-moments.js';
import {createAssistantTools} from '../core/assistant-tools.js';
import {MemoryStore,memoryIDB} from './helpers.mjs';

function fixture() {
  const b=new TTSBackend({settings:freshState(),library:{listPhotos:async()=>[]}});
  b.apps=new MemoryStore();
  b.moments=new MomentStore('test',{indexedDB:memoryIDB()});
  b.chats.list=b.chats.exportThreads=async()=>[];
  b.setSpace({key:'card:a',name:'世界',members:[]},{syncRoles:false});
  const requests=[], aux=[], ctx={chatId:'A',name1:'玩家',chat:[],characters:[],getWorldInfoPrompt:async scan=>{aux.push(scan);return {};}};
  const switchTo=key=>{
    ctx.chatId=key;
    b.activeChatKey='card:a|'+key;
    b.xenoChatEpoch=(b.xenoChatEpoch||0)+1;
    b.xenoChatRecords.set(b.activeChatKey,{sessionId:'session-'+key});
  };
  switchTo('A');
  const api=b.api();
  const role=api.saveRoute({name:'林遥',engine:'fish',persona:'ALICE'});
  api.saveRoute({name:'宁雪',engine:'fish',persona:'BOB'});
  b.saveContact({name:'小云',persona:'CAROL'});
  const memory={aboutPeople:async names=>{aux.push(names);return '';},recallStory:async text=>{aux.push(text);return '';}};
  const settings=()=>b.cardState();
  const host=createMomentsHost({context:()=>ctx,settings,backend:b,memory});
  b.generateText=async(_,r)=>{requests.push(JSON.stringify(r.prompt));return '【动态】林遥：今天天气好\n【赞】林遥、宁雪、小云\n【评论】林遥：你好\n【评论】宁雪：好\n【评论】小云：来了';};
  const post=(mode,names=[],text='PRIVATE_'+mode)=>api.postMoment({text,visit:api.statusVisit(),
    audience:{mode,members:api.momentAudience().members.filter(m=>names.includes(m.name))}});
  return {api,b,ctx,host,memory,requests,aux,switchTo,role,post,settings};
}

test('玩家能查看四档范围，按角色与联系人编号限制点赞评论，公开刷新不引用受限动态',async()=>{
  const {api,b,host,requests,aux,post,settings}=fixture();
  const published=await api.postMoment({text:'PUBLIC_OLD'});
  const only=await post('only',['林遥','小云']), except=await post('except',['小云','林遥']), self=await post('self');
  assert.equal((await api.listMoments()).length,4);
  assert.equal((await api.getMoment(self.id)).text,'PRIVATE_self');
  const {comment}=await api.commentMoment(self.id,{text:'SELF_COMMENT'});
  assert.equal(await host.react(self.id),null);
  assert.equal(await host.reply(self.id,comment.id),null);
  assert.deepEqual([requests,aux],[[],[]]);
  const first=await host.react(only.id);
  assert.deepEqual(first.likes,['林遥','小云']);
  assert.deepEqual(first.comments.map(c=>c.from),first.likes);
  assert.match(requests[0],/PRIVATE_only/);
  assert.match(requests[0],/CAROL/);
  assert.doesNotMatch(requests[0],/BOB|宁雪|PRIVATE_self|PRIVATE_except/);
  const second=await host.react(except.id);
  assert.deepEqual(second.likes,['宁雪']);
  assert.doesNotMatch(requests[1],/林遥|小云|ALICE|CAROL|PRIVATE_only/);
  const response=await api.commentMoment(only.id,{text:'PRIVATE_COMMENT',to:'林遥'});
  await host.reply(only.id,response.comment.id);
  assert.match(requests[2],/PRIVATE_COMMENT/);
  assert.doesNotMatch(requests[2],/BOB|宁雪/);
  await host.refresh();
  assert.match(requests[3],/PUBLIC_OLD/);
  assert.doesNotMatch(requests[3],/PRIVATE_|SELF_COMMENT/);
  assert.doesNotMatch(JSON.stringify(aux),/PRIVATE_|SELF_COMMENT/);
  const tools=createAssistantTools({backend:b,settings,hosts:()=>({momentsReact:host.react})});
  const run=(name,...args)=>tools.execute({name,args});
  assert.doesNotMatch(JSON.stringify(await run('listMoments')),/PRIVATE_|SELF_COMMENT/);
  assert.equal(await run('getMoment',only.id),null);
  await assert.rejects(run('momentsReact',only.id),/公开动态/);
  assert.equal((await run('getMoment',published.id)).text,'PUBLIC_OLD');
  assert.equal(requests.length,4);
});

test('受限动态备份保留范围，切聊和同名替换不可继承，旧发布窗口失效',async()=>{
  const {b,api,host,switchTo,post,role,requests}=fixture();
  const a=await post('only',['林遥']), oldVisit=api.statusVisit();
  const backup=await b.moments.exportPosts();
  await b.moments.importPosts(backup,{replace:true});
  assert.deepEqual((await api.getMoment(a.id)).audience,a.audience);
  await assert.rejects(b.moments.importPosts([{...a,audience:{mode:'invalid'}}],{replace:true}),/可见范围/);
  await assert.rejects(post('only',[]),/可见范围/);
  switchTo('B');
  assert.equal(await api.getMoment(a.id),null);
  assert.deepEqual(await api.listMoments(),[]);
  await assert.rejects(host.react(a.id),/找不到/);
  await assert.rejects(api.commentMoment(a.id,{text:'跨聊'}),/找不到/);
  assert.equal(await api.clearMoments(),0);
  switchTo('A');
  await assert.rejects(api.postMoment({text:'stale',visit:oldVisit,audience:a.audience}),/切换/);
  assert.equal((await api.listMoments()).length,1);
  b.settings.routes.find(r=>r.id===role.id).id='replacement';
  assert.equal(await host.react(a.id),null);
  b.settings.chat.contacts.push({id:'ambiguous',name:'林遥',storyChatKey:b.activeChatKey});
  assert.equal(api.momentAudience().members.some(m=>m.name==='林遥'),false);
  assert.equal(requests.length,0);
});

test('准备请求、等待回复和提交互动时变更受众或切换聊天，旧任务停止',async()=>{
  const {api,b,host,memory,switchTo,post,requests}=fixture();
  const a=await post('only',['林遥']);
  const started=Promise.withResolvers(), pause=Promise.withResolvers();
  memory.aboutPeople=async()=>{started.resolve();return pause.promise;};
  const preparing=host.react(a.id);
  await started.promise;
  switchTo('B');switchTo('A');pause.resolve('');
  await assert.rejects(preparing,/切换/);
  assert.equal(requests.length,0);
  b.generateText=async()=>{switchTo('B');return '【赞】林遥';};
  await assert.rejects(host.react(a.id),/切换/);
  switchTo('A');
  b.generateText=async()=>{b.settings.routes[0].id='other';return '【赞】林遥';};
  await assert.rejects(host.react(a.id),/变化/);
  assert.deepEqual((await api.getMoment(a.id)).likes,[]);
});

test('受限动态在准备期间删除或在存储事务前切聊时不再发送或写入互动',async()=>{
  const {b,api,post,memory,host,requests,switchTo}=fixture();
  const a=await post('only',['林遥']);
  memory.aboutPeople=async()=>{await api.deleteMoment(a.id);return '';};
  await assert.rejects(host.react(a.id),/动态已变化/);
  assert.equal(requests.length,0);
  memory.aboutPeople=async()=>'';
  const other=await post('except',['小云']);
  const react=b.moments.react.bind(b.moments);
  b.moments.react=(...args)=>{switchTo('B');return react(...args);};
  await assert.rejects(host.react(other.id),/切换/);
  switchTo('A');
  assert.deepEqual((await api.getMoment(other.id)).comments,[]);
  assert.equal(requests.length,1);
});
