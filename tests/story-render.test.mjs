import test from 'node:test';
import assert from 'node:assert/strict';
import {DialoguePlayer} from '../core/player.js';
import {freshState} from '../core/state.js';
import {normalizeRoute} from '../core/routes.js';
import {parsePictures} from '../core/draw.js';
import {createPictureHost} from '../host-pictures.js';
import {createVisualNovel} from '../host-vn.js';
import {createRenderQueue,runRenderJobs} from '../core/render-queue.js';

const line={role:'林',emotion:'平静',text:'你好',translation:'你好'};
function voiceFixture(read) {
  const state=freshState();
  state.routes=[normalizeRoute({id:'lin',name:'林',engine:'fish',voice:'voice-a'})];
  let reads=0;
  const player=new DialoguePlayer({settings:()=>{reads++;return read?read(state):structuredClone(state);},
    providers:{references:new Map()},cache:{has:async()=>true},sink:{getVolume:()=>1,stop(){}}});
  return {state,player,reads:()=>reads};
}

test('语音状态查询只读取一次完整配置，缓存和已播放状态保持一致',async()=>{
  const f=voiceFixture();
  assert.equal(await f.player.lineState(line),'ready');
  assert.equal(f.reads(),1);
  const key=await f.player.lineKey(line);f.player.played.add(key);
  assert.equal(await f.player.lineState(line),'played');
});

test('同轮多个台词可共用状态快照且不再读取全局配置',async()=>{
  const f=voiceFixture(()=>{throw Error('不应再复制配置');}), snapshot=structuredClone(f.state);
  assert.deepEqual(await Promise.all(Array.from({length:100},()=>f.player.lineState(line,snapshot))),Array(100).fill('ready'));
  assert.equal(f.reads(),0);
  assert.deepEqual(snapshot,f.state);
});

function pictureFixture(t,options={}) {
  const state=freshState(), marker='render-test';let reads=0;
  const chat=[{is_user:true,mes:'用户'},
    {mes:'<img>\n位置：P1\n场景：park\n</img>\n<img>\n位置：P2\n场景：room\n</img>'},
    {mes:'<img>\n位置：P1\n场景：street\n</img>'}];
  const placeholders=chat.slice(1).map(m=>parsePictures(m.mes).map(tag=>({
    dataset:{stttsToken:marker,stttsHash:tag.hash},innerHTML:'',toggleAttribute(){}})));
  const elements=placeholders.map((pics,i)=>({getAttribute:()=>String(i+1),querySelectorAll:()=>pics}));
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{querySelectorAll:()=>elements}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;});
  const ctx={chat,chatId:'fixture'};
  const host=createPictureHost({context:()=>ctx,settings:()=>{reads++;return structuredClone(state);},
    backend:{subscribe(){}},marker,scheduleRender(){},notice(){},...options});
  return {host,ctx,state,placeholders,reads:()=>reads,current:id=>ctx.chat[id]};
}

test('同轮多个正文图片共用一次配置快照',t=>{
  const f=pictureFixture(t);f.host.decorate(f.current);
  assert.equal(f.reads(),1);
  for(const p of f.placeholders.flat())assert.match(p.innerHTML,/正文出图没有开启/);
  f.host.decorate(f.current);assert.equal(f.reads(),2);
});

test('定向刷新一层图片时不重读或更新其他楼层',t=>{
  const f=pictureFixture(t);f.host.decorate(f.current,{only:new Set([2])});
  assert.equal(f.reads(),1);
  assert.ok(f.placeholders[0].every(p=>p.innerHTML===''));
  assert.match(f.placeholders[1][0].innerHTML,/正文出图没有开启/);
});

function tapFixture(t) {
  t.mock.timers.enable({apis:['setTimeout','Date']});
  const {host,ctx,state,placeholders,current}=pictureFixture(t);
  state.draw.fold=false;
  const box=placeholders[0][0], hash=box.dataset.stttsHash;
  box.closest=()=>({getAttribute:()=>'1'});
  box.querySelector=()=>null;
  const button={dataset:{stttsPicAction:'tap'},closest:()=>box,
    getBoundingClientRect:()=>({left:0,top:0,right:60,bottom:60,width:60})};
  const click=target=>host.click({target,clientX:20,clientY:20,preventDefault(){}});
  const chats={A:ctx.chat,B:structuredClone(ctx.chat)};
  function show(chatId,swipe=0) {
    ctx.chatId=chatId;ctx.chat=chats[chatId];
    ctx.chat[1].swipe_id=swipe;
    ctx.chat[1].extra={sttts_pics:{[hash]:{url:'/'+chatId+swipe+'.png'}}};
  }
  show('A');
  return {show,cancel:host.cancelTap,tap:()=>click({closest:()=>button}),outside:()=>click({closest:()=>null}),
    folded(){host.decorate(current);return box.innerHTML.includes('sttts-pic-fold');}};
}

test('同层同标签图片按聊天和 swipe 独立记忆折叠状态，慢双击不打开旧图',t=>{
  const f=tapFixture(t);
  f.tap();t.mock.timers.tick(450);
  assert.equal(f.folded(),true);
  f.show('B');
  assert.equal(f.folded(),false);
  assert.equal(f.outside(),false);
  f.show('A',1);assert.equal(f.folded(),false);
  f.show('A');assert.equal(f.folded(),true);
});

test('单击待定时切换聊天或 swipe 不会延迟折叠或拼成双击',t=>{
  const f=tapFixture(t);
  f.tap();f.show('B');t.mock.timers.tick(450);
  assert.equal(f.folded(),false);
  f.show('A');assert.equal(f.folded(),false);
  f.tap();f.show('A',1);f.tap();t.mock.timers.tick(450);
  assert.equal(f.folded(),true);
  f.show('A');assert.equal(f.folded(),false);
  assert.equal(f.outside(),false);
});

test('快速切走再切回时旧单击已取消，其他楼层的切换不影响当前单击',t=>{
  const f=tapFixture(t);
  f.tap();f.show('B');f.cancel();f.show('A');t.mock.timers.tick(450);
  assert.equal(f.folded(),false);
  f.tap();f.cancel(2);t.mock.timers.tick(450);
  assert.equal(f.folded(),true);
});

function deferred(){let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};}
const turn=()=>new Promise(setImmediate);

function drawFixture(t) {
  const subscriptions=[],prompts=[],queued=[],uploads=[],saves=[];
  const backend={drawReady:()=>true,drawQuote:()=>({free:false}),base64:async()=>'mock',
    naiSubscription(){const gate=deferred();subscriptions.push(gate);return gate.promise;},
    async generateImage(input){queued.push(input);return {blob:new Blob(['fake']),seed:queued.length,params:{}};}};
  let redo;
  const {host,ctx,state,placeholders}=pictureFixture(t,{backend,
    viewImage:({actions})=>{redo=actions.find(a=>a.label==='重画').run;}});
  Object.assign(state.draw,{engine:'nai',enabled:true,auto:false});
  ctx.getRequestHeaders=()=>({});ctx.saveChat=async()=>saves.push(ctx.chatId);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'confirm');
  Object.defineProperty(globalThis,'confirm',{configurable:true,value:text=>{prompts.push(text);return !backend.decline;}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'confirm',previous);else delete globalThis.confirm;});
  t.mock.method(globalThis,'fetch',async endpoint=>{
    uploads.push(endpoint);return {ok:true,json:async()=>({path:'/image-'+uploads.length+'.png'})};
  });
  function click(index=0,action='draw') {
    const box=placeholders[0][index];box.closest=()=>({getAttribute:()=>'1'});
    const button={dataset:{stttsPicAction:action},closest:()=>box};
    host.click({target:{closest:()=>button},preventDefault(){}});
  }
  return {subscriptions,prompts,queued,uploads,saves,backend,ctx,host,draw:state.draw,box:placeholders[0][0],click,redo:()=>redo(),
    record:()=>ctx.chat[1].extra?.sttts_pics?.[placeholders[0][0].dataset.stttsHash]};
}

test('正文 ComfyUI 插图的绘图和重试提示不误标为 NovelAI',async t=>{
  const f=drawFixture(t),gate=deferred();
  f.draw.engine='comfy';f.backend.drawQuote=()=>({free:true});
  f.backend.generateImage=async()=>{await gate.promise;throw Object.assign(Error('模拟取消'),{cancelled:true});};
  f.click();await turn();
  for(const job of [null,{state:'running',attempt:0},{state:'running',attempt:1},{state:'busy',attempt:1}]){
    f.backend.drawQueue={get:()=>job};
    f.host.decorate(id=>f.ctx.chat[id]);
    assert.doesNotMatch(f.box.innerHTML,/NovelAI/);
    assert.match(f.box.innerHTML,job?.state==='busy'?/自动重试/:job?.attempt?/第 2 次尝试/:/正在绘图/);
  }
  gate.resolve();await turn();
});

test('正文插图等订阅时切换引擎，不拿 NovelAI 确认授权 GPT，重新点击使用当前引擎',async t=>{
  const f=drawFixture(t),quotes=[];
  f.backend.drawQuote=()=>{quotes.push(f.draw.engine);return {free:false};};
  f.click();f.draw.engine='gpt';f.subscriptions[0].resolve();await turn();
  assert.deepEqual(f.prompts,[]);assert.deepEqual(f.queued,[]);
  f.click();await turn();
  assert.deepEqual(quotes,['gpt']);assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/GPT/);
  assert.equal(f.queued.length,1);assert.equal(f.queued[0].allowPaid,true);
});

test('正文插图等待订阅时改参数，取消旧点击，新请求仍按新参数检查费用',async t=>{
  const f=drawFixture(t);
  f.draw.guard=false;f.draw.params.steps=20;
  f.backend.drawQuote=()=>({free:f.draw.params.steps<=28});
  f.click();f.draw.params.steps=40;f.subscriptions[0].resolve();await turn();
  assert.deepEqual(f.queued,[]);assert.deepEqual(f.prompts,[]);
  f.click();f.subscriptions[1].resolve();await turn();
  assert.equal(f.prompts.length,1);assert.equal(f.queued[0].params.steps,40);
  assert.equal(f.queued[0].allowPaid,true);
});

for(const free of [true,false])test(`整层绘图第一张完成后切换高步数，剩余图片不得复用${free?'免费判断':'付费确认'}`,async t=>{
  const f=drawFixture(t);
  const steps=free?20:30;
  f.draw.guard=false;f.draw.params.steps=steps;
  f.backend.drawQuote=()=>({free:f.draw.params.steps<=28});
  f.ctx.saveChat=async()=>{f.draw.params.steps=48;};
  const job=f.host.drawMessage(1);
  f.subscriptions[0].resolve();await job;
  assert.equal(f.prompts.length,free?0:1);
  assert.deepEqual(f.queued.map(v=>[v.params.steps,v.allowPaid]),[[steps,!free]]);
});

test('正文插图连点只检查和确认一次，完成后重画可追加一版',async t=>{
  const f=drawFixture(t);
  f.click();f.click();f.click();
  assert.equal(f.subscriptions.length,1);
  f.subscriptions[0].resolve();await turn();
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Anlas/);
  assert.equal(f.queued.length,1);assert.equal(f.queued[0].allowPaid,true);
  assert.deepEqual(f.uploads,['/api/images/upload']);assert.deepEqual(f.saves,['fixture']);
  assert.equal(f.record().versions.length,1);
  f.click(0,'zoom');f.redo();f.redo();
  assert.equal(f.subscriptions.length,2);
  f.subscriptions[1].resolve();await turn();
  assert.equal(f.prompts.length,2);assert.equal(f.queued.length,2);
  assert.deepEqual(f.record().versions.map(v=>v.url),['/image-1.png','/image-2.png']);
  assert.equal(f.record().index,1);
});

test('正文插图不同标签独立检查，取消确认或绘图失败后可重试，免费请求不授权付费',async t=>{
  const f=drawFixture(t);
  f.click();f.click(1);
  assert.equal(f.subscriptions.length,2);
  f.backend.decline=true;f.subscriptions[0].resolve();await turn();
  assert.equal(f.queued.length,0);
  f.backend.drawQuote=()=>({free:true});
  f.subscriptions[1].resolve();await turn();
  assert.equal(f.queued.length,1);assert.match(f.queued[0].prompt,/room/);
  const draw=f.backend.generateImage;
  f.backend.generateImage=async()=>{throw Error('模拟失败');};
  f.click();f.subscriptions[2].resolve();await turn();
  assert.equal(f.record(),undefined);
  f.backend.generateImage=draw;
  f.click();f.subscriptions[3].resolve();await turn();
  assert.equal(f.queued.length,2);assert.match(f.queued[1].prompt,/park/);
  assert.equal(f.prompts.length,1);assert.ok(f.queued.every(job=>!job.allowPaid));
});

test('正文插图等订阅时切换 swipe 不在新版本确认，回到原版可重试',async t=>{
  const f=drawFixture(t),message=f.ctx.chat[1];
  message.swipe_id=0;f.click();message.swipe_id=1;f.click();
  f.subscriptions[0].resolve();await turn();
  assert.deepEqual(f.prompts,[]);assert.deepEqual(f.queued,[]);
  f.subscriptions[1].resolve();await turn();
  message.swipe_id=0;f.click();f.subscriptions[2].resolve();await turn();
  assert.equal(f.queued.length,2);assert.notEqual(f.queued[0].key,f.queued[1].key);
});

function rewriteFixture(t,legacy=false) {
  let run,answer;
  const events=[], notices=[];
  const {host,ctx,state,placeholders}=pictureFixture(t,{
    viewImage:({actions})=>{run=actions.find(a=>a.label==='改提示词再画').run;},
    editPrompt:async()=>answer,notice:text=>notices.push(text),
    backend:{subscribe(){},drawReady:()=>true,drawQuote:()=>({free:true}),
      async generateImage({prompt}){events.push(prompt);throw Object.assign(Error('模拟队列'),{cancelled:true});}}
  });
  state.draw.engine='gpt';
  ctx.saveChat=async()=>events.push('save');
  const message=ctx.chat[1],box=placeholders[0][0];
  if(legacy)message.mes='<img prompt="park" />';
  message.swipe_id=1;message.swipes=['其他版本',message.mes];
  const tags=parsePictures(message.mes),hash=tags[0].hash;
  const pics=Object.fromEntries(tags.map(({hash},i)=>[hash,{versions:[{url:i+'a'},{url:i+'b'}],index:1}]));
  message.extra={sttts_pics:pics};
  box.dataset.stttsHash=hash;box.closest=()=>({getAttribute:()=>'1'});
  const button={dataset:{stttsPicAction:'zoom'},closest:()=>box};
  host.click({target:{closest:()=>button},preventDefault(){}});
  return {message,ctx,pics,hash,events,notices,edit:async value=>{answer=value;const result=await run();await turn();return result;}};
}

test('改提示词再画取消、清理后为空或首块损坏时不修改正文，不误用后一张图',async t=>{
  const {message,pics,hash,edit,events,notices}=rewriteFixture(t);
  const before=structuredClone(message),record=pics[hash];
  for(const value of [null,'   ','<img','<img></img>','场景：<broken>','场景：']){
    assert.equal(await edit(value),false);
    assert.deepEqual(message,before);
    assert.equal(pics[hash],record);
  }
  assert.equal(notices.length,4);assert.deepEqual(events,[]);
});

for(const legacy of [false,true])test(`改提示词再画合法编辑保存后才排队，保留选中版本和转义：${legacy?'旧标签':'结构化'}`,async t=>{
  const {message,pics,hash,edit,events}=rewriteFixture(t,legacy),record=pics[hash];
  const expected=legacy?`<img prompt="sunset, 'red'" />`:message.mes.replace('位置：P1\n场景：park','场景：sunset');
  await edit(legacy?'sunset, <"red">':'场景：sunset');
  assert.equal(message.mes,expected);
  assert.deepEqual(message.swipes,['其他版本',expected]);
  assert.equal(pics[hash],undefined);assert.equal(pics[parsePictures(expected)[0].hash],record);
  assert.equal(events.length,2);assert.equal(events[0],'save');assert.match(events[1],/sunset/);
});

test('改提示词再画保存失败还原原文、当前 swipe 和原版本引用，不重画',async t=>{
  const {ctx,message,pics,hash,edit,events,notices}=rewriteFixture(t);
  const before=structuredClone(message),record=pics[hash];
  ctx.saveChat=async()=>{throw Error('offline');};
  assert.equal(await edit('场景：sunset'),false);
  assert.deepEqual(message,before);assert.equal(pics[hash],record);
  assert.match(notices[0],/保存失败/);assert.deepEqual(events,[]);
});

test('改提示词再画弹窗期间切换同文 swipe，或等待保存时切换聊天，均不生成',async t=>{
  const {ctx,message,edit,events}=rewriteFixture(t);
  const input=deferred(),first=edit(input.promise);
  message.swipes[0]=message.mes;message.swipe_id=0;
  const before=structuredClone(message);
  input.resolve('场景：sunset');assert.equal(await first,false);
  assert.deepEqual(message,before);assert.deepEqual(events,[]);
  message.swipe_id=1;
  const save=deferred();ctx.saveChat=()=>save.promise;
  const second=edit('场景：sunset');await turn();assert.match(message.mes,/sunset/);
  ctx.chatId='other';save.resolve();
  assert.equal(await second,false);assert.deepEqual(events,[]);
});

function removeFixture(t) {
  const {host,ctx,placeholders}=pictureFixture(t), box=placeholders[0][0], hash=box.dataset.stttsHash;
  const message=ctx.chat[1], versions=['a','b','c'].map(url=>({url}));
  message.extra={sttts_pics:{[hash]:{versions,index:1}}};
  box.closest=()=>({getAttribute:()=>'1'});
  const button={dataset:{stttsPicAction:'delete'},closest:()=>box};
  const click=()=>host.click({target:{closest:()=>button},preventDefault(){}});
  const requests=[], saves=[];
  ctx.getRequestHeaders=()=>({});
  ctx.saveChat=async()=>saves.push(ctx.chatId);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'confirm');
  Object.defineProperty(globalThis,'confirm',{configurable:true,writable:true,value:()=>true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'confirm',previous);else delete globalThis.confirm;});
  t.mock.method(globalThis,'fetch',(endpoint,{body})=>{
    const gate=deferred();
    requests.push({endpoint,path:JSON.parse(body).path,finish:async(status=200)=>{
      gate.resolve({ok:status===200,status});await turn();
    }});
    return gate.promise;
  });
  return {ctx,message,click,requests,saves,record:()=>message.extra.sttts_pics[hash]};
}

test('删除这版按文件定位，并发删除前一版不误移后一版，保留新选中图',async t=>{
  const {click,requests,record,saves}=removeFixture(t);
  const [,b,c]=record().versions;
  click();click();
  record().index=0;click();
  assert.deepEqual(requests.map(r=>[r.endpoint,r.path]),[['/api/images/delete','b'],['/api/images/delete','a']]);
  record().index=2;
  await requests[1].finish();
  assert.deepEqual(record(),{versions:[b,c],index:1});
  await requests[0].finish();
  assert.deepEqual(record(),{versions:[c],index:0});
  assert.deepEqual(saves,['fixture','fixture']);
});

for(const change of ['chat','swipe'])test(`删除这版等待时切换 ${change} 不改记录或保存其他聊天`,async t=>{
  const {ctx,message,click,requests,saves}=removeFixture(t);
  click();
  if(change==='chat'){ctx.chatId='other';ctx.chat=structuredClone(ctx.chat);}
  else message.swipe_id=1;
  const before=structuredClone(message);
  await requests[0].finish();
  assert.deepEqual(message,before);
  assert.deepEqual(ctx.chat[1],before);
  assert.deepEqual(saves,[]);
});

test('删除这版保存失败可重试，不回滚并发写入的新版本',async t=>{
  const {ctx,click,requests,record}=removeFixture(t);
  const before=structuredClone(record());
  ctx.saveChat=async()=>{throw Error('offline');};
  click();await requests[0].finish();
  assert.deepEqual(record(),before);
  const latest={versions:[{url:'new'}],index:0};
  ctx.saveChat=async()=>{
    const pics=ctx.chat[1].extra.sttts_pics;
    pics[Object.keys(pics)[0]]=latest;
    throw Error('offline');
  };
  click();await requests[1].finish(404);
  assert.deepEqual(requests.map(r=>r.path),['b','b']);
  assert.equal(record(),latest);
});

test('删除这版取消或失败不丢记录，重试回退到前一版，最后一版保留手动重画标记',async t=>{
  const {click,requests,record,saves}=removeFixture(t);
  const before=structuredClone(record()), [a,,c]=before.versions;
  globalThis.confirm=()=>false;click();assert.equal(requests.length,0);
  globalThis.confirm=()=>true;click();await requests[0].finish(500);
  assert.deepEqual(record(),before);assert.deepEqual(saves,[]);
  click();await requests[1].finish(404);
  assert.deepEqual(record(),{versions:[a,c],index:0});
  click();await requests[2].finish();
  assert.deepEqual(record(),{versions:[c],index:0});
  click();await requests[3].finish();
  assert.equal(record().removed,true);assert.deepEqual(record().versions,[]);
  assert.deepEqual(requests.map(r=>r.path),['b','b','a','c']);
});

test('连续输出合并为一次后续刷新，旧结果失效且异步刷新不重叠',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const gate=deferred(),calls=[];let busy=0,peak=0;
  const queue=createRenderQueue(async(only,current)=>{
    busy++;peak=Math.max(peak,busy);calls.push({only,current});
    if(calls.length===1)await gate.promise;
    busy--;
  });t.after(()=>queue.dispose());
  queue.schedule([1]);queue.schedule([2]);t.mock.timers.tick(40);
  assert.deepEqual([...calls[0].only],[1,2]);assert.equal(calls[0].current(),true);
  queue.schedule([3]);queue.schedule([4]);
  assert.equal(calls[0].current(),false);
  t.mock.timers.tick(200);assert.equal(calls.length,1);
  gate.resolve();await turn();t.mock.timers.tick(40);await turn();
  assert.deepEqual([...calls[1].only],[1,2,3,4]);assert.equal(peak,1);
  queue.schedule([5]);queue.schedule();t.mock.timers.tick(40);await turn();
  assert.equal(calls[2].only,null);
});

test('禁用时丢弃等待任务并阻止旧刷新继续生效',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const gate=deferred();let count=0,current;
  const queue=createRenderQueue(async(_ids,valid)=>{count++;current=valid;await gate.promise;});
  queue.schedule([1]);t.mock.timers.tick(40);queue.schedule([2]);queue.dispose();
  assert.equal(current(),false);gate.resolve();await turn();
  queue.schedule([3]);t.mock.timers.runAll();await turn();assert.equal(count,1);
});

test('单次刷新失败被报告后，后续刷新仍可运行',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let calls=0;const errors=[];
  const queue=createRenderQueue(async()=>{if(++calls===1)throw Error('fixture failure');},{onError:e=>errors.push(e.message)});
  t.after(()=>queue.dispose());
  queue.schedule([1]);t.mock.timers.tick(40);await turn();assert.deepEqual(errors,['fixture failure']);
  queue.schedule([2]);t.mock.timers.tick(40);await turn();assert.equal(calls,2);
});

test('台词状态查询最多四项并发，过期时不再开始剩余台词',async()=>{
  const gate=deferred();let current=true,started=0,busy=0,peak=0;
  const jobs=Array.from({length:300},()=>async()=>{started++;busy++;peak=Math.max(peak,busy);await gate.promise;busy--;});
  const running=runRenderJobs(jobs,()=>current);assert.equal(started,4);
  current=false;gate.resolve();await running;assert.equal(started,4);assert.equal(peak,4);
  let finished=0;
  await runRenderJobs(Array.from({length:300},()=>async()=>{finished++;}),()=>true);
  assert.equal(finished,300);
});

test('一项状态查询失败时等待其他在途查询结束再释放这一轮',async()=>{
  const gate=deferred();let started=0,settled=false;
  const jobs=Array.from({length:20},(_,i)=>async()=>{started++;if(i===0)throw Error('read failed');await gate.promise;});
  const running=runRenderJobs(jobs,()=>true);
  const checked=assert.rejects(running,/read failed/).then(()=>{settled=true;});
  await turn();assert.equal(started,4);assert.equal(settled,false);
  gate.resolve();await checked;assert.equal(started,4);
});

test('视觉小说只合并自己的语音装饰刷新，保留舞台状态、独立楼层刷新和普通播放',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {player,state}=voiceFixture(), chat=[{mes:'旁白。'}], phases=[], passes=[];
  state.narration.vnVoices={card:'lin'};
  const text={nodeType:3,nodeValue:chat[0].mes};
  const box={nodeType:1,tagName:'DIV',dataset:{},childNodes:[text],matches:()=>false,
    closest:()=>({getAttribute:()=> '0'}),querySelector:()=>null,getAttribute:()=>null};
  text.parentElement=box;
  const doc=box.ownerDocument={querySelectorAll:()=>[box],querySelector:()=>box,getElementById:()=>null,
    defaultView:{getComputedStyle:()=>({opacity:'1',transform:'none'}),cancelAnimationFrame(){},clearTimeout(){}}};
  let stage, listener;
  const host=createVisualNovel({doc,context:()=>({chat}),messageLines:()=>[],marker:'test',
    backend:{player,cardState:()=>state,cardKey:()=> 'card',subscribe(fn){listener=fn;return ()=>{listener=null;};}},
    loadStage:async()=>({openVnStage(options){
      stage=options;
      return {status:phase=>phases.push(phase),close(){options.voice.stop();options.onClose(null);}};
    }})});
  const queue=createRenderQueue(only=>passes.push(only));
  t.after(()=>queue.dispose());
  const render=()=>queue.schedule();
  // As in TTSBackend, status runs before the stage receives its playback event.
  player.change=value=>{
    if(!host.deferPlaybackRender(render))render();
    listener?.({type:'playback',...value});
  };
  player.unlockAndRun=()=>{};
  const tick=async()=>{t.mock.timers.tick(50);await turn();};
  await host.open('first');
  const narration=stage.source.next().steps[0];
  for(const step of [narration,{id:0,audio:line,text:line.translation}]){
    stage.voice.play(step);await tick();
    player.emit('playing','模拟播放');await tick();
    player.complete();await tick();
  }
  assert.deepEqual(phases,['generating','playing','idle','generating','playing','idle']);
  assert.deepEqual(passes,[]);
  queue.schedule([0]);await tick();
  assert.deepEqual(passes,[new Set([0])]);
  stage.voice.play(narration);await tick();
  host.close();await tick();
  assert.equal(player.phase,'idle');
  assert.deepEqual(passes,[new Set([0]),null]);
  await host.open('first');
  stage.voice.play(stage.source.next().steps[0]);
  player.start([line]);await tick();
  assert.equal(passes.length,3);
  host.close();await tick();
  assert.equal(player.phase,'generating');
  const before=passes.length;
  player.complete();await tick();
  assert.deepEqual(passes.slice(before),[null]);
});
