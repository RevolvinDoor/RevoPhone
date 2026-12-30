import test from 'node:test';
import assert from 'node:assert/strict';
import {createPictureHost} from '../host-pictures.js';
import {createChatHost} from '../host-chat.js';
import {freshState} from '../core/state.js';
import {DEFAULT_FORMAT} from '../core/protocol.js';

function deferred() { let resolve; const promise=new Promise(done=>{resolve=done;}); return {promise,resolve}; }
const imageReply='<img>\n位置：P1\n场景：park, daylight\n</img>';

function pictureFixture({voice=false,phone=null,notice=()=>{},redrawMessage=()=>{},voiced=()=>{}}={}) {
  const s=freshState(), started=deferred(), answer=deferred(), writes=[];
  s.chat.presets.forEach(p=>{p.lore=false;}); s.draw.engine='gpt'; s.draw.enabled=!voice;
  s.draw.mode='separate'; s.draw.auto=false;
  const message={mes:'林走进公园。',swipe_id:0,swipes:['林走进公园。']};
  const ctx={chatId:'chat',chat:[{is_user:true,mes:'去散步'},message],name1:'玩家',saveChat:async()=>writes.push('save')};
  const backend={subscribe(){},async generateText(){started.resolve();return answer.promise;},drawReady:()=>true,drawQuote:()=>({free:true})};
  const host=createPictureHost({context:()=>ctx,settings:()=>s,backend,scheduleRender(){},redrawMessage,voiced,notice,phone,
    voice:voice?{wanted:()=>true,has:text=>text.includes('<tts>'),strip:text=>text.replace(/<tts>.*?<\/tts>/g,''),rules:()=>'',format:()=>DEFAULT_FORMAT}:null});
  return {s,ctx,message,backend,host,started,answer,writes};
}

async function autoPlan(reply) {
  const f=pictureFixture(), queued=[];
  f.s.draw.auto=true;
  f.message.mes=f.message.swipes[0]='第一段。\n第二段。\n第三段。';
  f.backend.generateImage=async input=>{
    queued.push(input);
    throw Object.assign(Error('模拟队列到此为止'),{cancelled:true});
  };
  f.answer.resolve(reply);
  await f.host.autoPictures(1);
  return {...f,queued};
}

test('自动配图不把规划回复中的 HTML 图片或推理示例写入正文和队列',async()=>{
  for(const reply of [
    '<img src="/old.png">\n场景：old photo\n',
    '<IMG alt="preview" SRC = "/old.png">\n场景：old photo\n</img>',
    '<analysis>'+imageReply+'</analysis>',
    '<think>'+imageReply+'</think><thought>'+imageReply+'</thought>',
    '<reasoning>'+imageReply
  ]){
    const {queued,message,writes}=await autoPlan(reply);
    assert.equal(queued.length,0,reply);
    assert.deepEqual(writes,[]);
    assert.equal(message.mes,'第一段。\n第二段。\n第三段。');
    assert.equal(message.swipes[0],message.mes);
  }
});

test('自动配图只排入真实计划，保留插入段落、角色词和末块截断恢复',async()=>{
  const noise='<analysis type="draft">'+imageReply+'</analysis><img src="/old.png">\n场景：old photo\n</img>';
  const plan='<img>\n位置：P2\n场景：garden\n角色：林｜red scarf｜hat｜B2\n';
  for(const end of ['</img>','角色：未写完']){
    const {queued,message,writes}=await autoPlan(noise+plan+end);
    assert.equal(queued.length,1);
    assert.match(queued[0].prompt,/garden/);
    assert.match(queued[0].characters[0].prompt,/red scarf/);
    assert.equal(queued[0].characters[0].negative,'hat');
    assert.equal(message.mes,'第一段。\n第二段。\n\n<img>\n场景：garden\n角色：林｜red scarf｜hat｜B2\n</img>\n\n第三段。');
    assert.equal(message.swipes[0],message.mes);
    assert.deepEqual(writes,['save']);
  }
});

test('没有版本变化时，原有后台配图仍正常写入正文和当前 swipe',async()=>{
  const f=pictureFixture(), job=f.host.planPictures(1); await f.started.promise;
  f.answer.resolve(imageReply); assert.equal(await job,true);
  assert.match(f.message.mes,/<img>/); assert.equal(f.message.swipes[0],f.message.mes); assert.equal(f.writes.length,1);
});

const voicedReply='你好 ⇒ “你好”<tts>林|平静|你好</tts>';
for(const mode of ['单独配图','合并配音配图','仅手机'])test(`${mode}保存失败还原原文和对应 swipe，再处理不使用残留标记`,async()=>{
  const sent=[],queued=[],notices=[];
  const phone={wanted:()=>true,rule:async()=>'手机',deliver:async id=>sent.push(id)};
  const f=pictureFixture({voice:mode!=='单独配图',phone,notice:m=>notices.push(m)});
  f.s.draw.enabled=mode!=='仅手机';f.s.draw.auto=true;
  f.message.mes='林说：“你好”';f.message.swipe_id=1;f.message.swipes=['旧版本','原始副本'];
  const original=structuredClone(f.message),attempts=[];
  f.ctx.saveChat=async()=>{attempts.push(f.message.mes);throw Error('模拟保存失败');};
  f.backend.generateImage=async input=>{queued.push(input);throw Object.assign(Error('模拟队列'),{cancelled:true});};
  f.answer.resolve((mode==='仅手机'?'无':voicedReply+'\n'+imageReply)+'\n【手机】\n林：下午好');
  if(mode==='单独配图')await assert.rejects(f.host.planLatest(),/模拟保存失败/);
  else {await f.host.autoPictures(1);assert.ok(notices.includes('模拟保存失败'));}
  assert.equal(attempts.length,1);
  if(mode!=='仅手机')assert.match(attempts[0],/<img>/);
  if(mode!=='单独配图')assert.match(attempts[0],/<phone>/);
  if(mode==='合并配音配图')assert.match(attempts[0],/<tts>/);
  assert.deepEqual(f.message,original);
  await f.host.autoPictures(1);
  assert.deepEqual(queued,[]);assert.deepEqual(sent,[]);assert.deepEqual(f.message,original);
});

test('规划保存失败只撤销未变化的字段，保留并行编辑及切换后的当前版本',async()=>{
  for(const edit of ['正文','副本','换版','重新配音','重新配音时编辑','空数组']){
    const voice=edit.startsWith('重新配音');
    const f=pictureFixture({voice}),started=deferred(),gate=deferred();
    f.message.mes=f.message.swipes[0]='林说：“你好”'+(voice?'<tts>林|开心|你好</tts>':'');
    if(edit==='空数组')f.message.swipes=[];
    const expected=structuredClone(f.message);
    f.ctx.saveChat=async()=>{started.resolve();await gate.promise;throw Error('模拟保存失败');};
    f.answer.resolve(voice?voicedReply:imageReply);
    const job=voice?f.host.voiceLatest():f.host.planLatest();
    await started.promise;
    if(voice)assert.match(f.message.mes,/<tts>林\|平静/);
    for(const m of [f.message,expected]){
      if(edit==='正文'||edit==='重新配音时编辑')m.mes='手动改写';
      if(edit==='副本')m.swipes[0]='另存版本';
      if(edit==='换版'){m.swipe_id=1;m.mes=m.swipes[1]='新版本';}
    }
    gate.resolve();await assert.rejects(job,/模拟保存失败/);
    assert.deepEqual(f.message,expected,edit);
  }
});

test('合并规划保存成功后才投递手机内容并排队绘图',async()=>{
  const events=[];
  const f=pictureFixture({voice:true,phone:{wanted:()=>true,rule:async()=>'手机',deliver:async()=>events.push('phone')},
    redrawMessage:()=>events.push('redraw'),voiced:()=>events.push('voice')});
  f.s.draw.enabled=f.s.draw.auto=true;
  f.message.mes=f.message.swipes[0]='林说：“你好”';
  f.ctx.saveChat=async()=>events.push('save');
  f.backend.generateImage=async()=>{events.push('draw');throw Object.assign(Error('模拟队列'),{cancelled:true});};
  f.answer.resolve(voicedReply+'\n'+imageReply+'\n【手机】\n林：下午好');
  await f.host.autoPictures(1);
  assert.deepEqual(events,['save','redraw','phone','voice','draw']);
  assert.match(f.message.mes,/<tts>[\s\S]*<img>[\s\S]*<phone>/);
  assert.equal(f.message.swipes[0],f.message.mes);
});

for(const [mode,change] of [['合并规划','聊天'],['合并规划','swipe'],['最新回复配图','聊天'],['仅手机','swipe']]){
  test(`${mode}保存期间切换${change}，保存成功后保留原稿且不操作新楼层`,async()=>{
    const effects=[], started=deferred(), gate=deferred(), saved=[];
    const phone={wanted:()=>true,rule:async()=>'手机',deliver:async()=>effects.push('phone')};
    const f=pictureFixture({voice:mode!=='最新回复配图',phone,
      redrawMessage:()=>effects.push('redraw'),voiced:()=>effects.push('voice')});
    f.s.draw.enabled=mode!=='仅手机';f.s.draw.auto=true;
    f.message.mes=f.message.swipes[0]='林说：“你好”';
    f.ctx.saveChat=async()=>{saved.push([f.ctx.chatId,f.message.mes]);started.resolve();await gate.promise;};
    f.backend.saveRoute=r=>effects.push('register '+r.name);
    f.backend.generateImage=async()=>{effects.push('draw');throw Object.assign(Error('模拟队列'),{cancelled:true});};
    f.answer.resolve((mode==='仅手机'?'无':voicedReply+'\n'+imageReply)+'\n【手机】\n林：下午好');
    const job=mode==='最新回复配图'?f.host.planLatest():f.host.autoPictures(1);
    await started.promise;
    const other='<img>\n场景：forest\n角色：小雨｜wave\n新外貌：小雨｜green eyes\n</img>';
    if(change==='聊天'){
      f.ctx.chatId='B';f.ctx.chat=[{is_user:true,mes:'另一段对话'},{mes:other,swipe_id:0,swipes:[other]}];
    }else{
      f.message.swipe_id=1;f.message.mes=f.message.swipes[1]=other;
    }
    gate.resolve();await job;
    assert.deepEqual(saved,[['chat',f.message.swipes[0]]]);
    assert.match(f.message.swipes[0],mode==='仅手机'?/<phone>/:/<img>/);
    assert.equal(f.ctx.chat[1].mes,other);
    assert.deepEqual(effects,[]);
  });
}

for(const voice of [false,true])test(`单独配图等待世界书时切聊，不派发旧正文（${voice?'合并配音缺图补请求':'最新回复配图'}）`,async()=>{
  const f=pictureFixture({voice}), scans=[], calls=[];
  f.s.draw.enabled=true;
  f.s.chat.presets.forEach(p=>{p.lore=true;});
  f.ctx.getWorldInfoPrompt=async texts=>{
    scans.push(texts);
    if(voice && scans.length===1)return {};
    f.started.resolve();return f.answer.promise;
  };
  f.backend.generateText=async(ctx,{prompt})=>{
    calls.push([ctx.chatId,JSON.stringify(prompt).includes('林走进公园')]);
    return voice && calls.length===1?'无':imageReply;
  };
  const job=voice?f.host.autoPictures(1):f.host.planLatest();
  await f.started.promise;
  f.ctx.chatId='other';f.ctx.chat=[{is_user:true,mes:'新的提问'},{mes:'其他聊天'}];
  f.answer.resolve({worldInfoBefore:'公园资料'});await job;
  assert.deepEqual(calls,voice?[['chat',true]]:[]);
  assert.deepEqual(f.writes,[]);
});

test('单独配图切聊后旧请求失败时安静退出，仍在原聊天时正常报错',async()=>{
  for(const stale of [true,false]){
    const f=pictureFixture();
    f.backend.generateText=async()=>{f.started.resolve();await f.answer.promise;throw Error('模拟失败');};
    const job=f.host.planLatest();await f.started.promise;
    if(stale)f.ctx.chatId='other';
    f.answer.resolve();
    if(stale)assert.equal(await job,false);
    else await assert.rejects(job,/模拟失败/);
    assert.deepEqual(f.writes,[]);
  }
});

for(const change of ['chat','swipe','floor'])test(`单独配图首轮空结果返回时已切换 ${change}，不发第二次请求`,async()=>{
  const f=pictureFixture(),calls=[],warnings=[];
  f.backend.reportDiagnostic=(...args)=>warnings.push(args);
  f.backend.generateText=async(ctx,{prompt})=>{
    calls.push([ctx.chatId,ctx.chat[1].swipe_id,JSON.stringify(prompt).includes('林走进公园')]);
    f.started.resolve();return f.answer.promise;
  };
  const job=f.host.drawMessage(1);await f.started.promise;
  if(change==='chat')f.ctx.chatId='other';
  if(change==='swipe')f.message.swipe_id=1;
  if(change==='floor')f.ctx.chat[1]=structuredClone(f.message);
  f.answer.resolve('无');await job;
  assert.deepEqual(calls,[['chat',0,true]]);
  assert.deepEqual(warnings,[]);assert.deepEqual(f.writes,[]);
});

test('单独配图仍限两次，合法重试与合并配音缺图后的补请求保留有效结果',async()=>{
  for(const mode of ['empty','retry','voice']){
    const voice=mode==='voice',f=pictureFixture({voice});let calls=0;
    f.s.draw.enabled=true;
    if(voice)f.message.mes=f.message.swipes[0]='林说：“你好”';
    f.backend.generateText=async()=>{
      if(++calls===1)return voice?'你好 ⇒ “你好”<tts>林|平静|你好</tts>':'无';
      return mode==='empty'?'无':imageReply;
    };
    if(mode==='empty')await assert.rejects(f.host.planLatest(),/试了两次/);
    else{
      if(voice)await f.host.autoPictures(1);
      else assert.equal(await f.host.planLatest(),true);
      assert.match(f.message.mes,/<img>/);
      if(voice)assert.match(f.message.mes,/<tts>林\|平静\|你好<\/tts>/);
      assert.equal(f.message.swipes[0],f.message.mes);
    }
    assert.equal(calls,2);assert.equal(f.writes.length,mode==='empty'?0:1);
  }
});

for(const change of ['swipe','edit','chat']) {
  test(`旧后台配图不会覆盖同一消息对象的新版本：${change}`,async()=>{
    const f=pictureFixture(), job=f.host.planPictures(1); await f.started.promise;
    if(change==='swipe'){f.message.swipe_id=1;f.message.mes='重写稿';}
    if(change==='edit')f.message.mes='手动编辑稿';
    if(change==='chat')f.ctx.chatId='other';
    const raw=f.message.mes; f.answer.resolve(imageReply);
    assert.equal(await job,false); assert.equal(f.message.mes,raw); assert.equal(f.writes.length,0);
  });
}

test('回复后单独配音的旧结果不会写到重写稿，也不触发后续自动出图',async()=>{
  const f=pictureFixture({voice:true}), job=f.host.autoPictures(1); await f.started.promise;
  f.message.swipe_id=1;f.message.mes='重写稿';f.answer.resolve('“你好”<tts>林|平静|你好</tts>');
  await job;assert.equal(f.message.mes,'重写稿');assert.equal(f.writes.length,0);
});

test('首稿配图仍在等待时，重写稿可独立配图；旧请求结束不清除新任务',async()=>{
  const f=pictureFixture(), old=deferred(), latest=deferred(), second=deferred();let calls=0;
  f.backend.generateText=async()=>{calls++;if(calls===1){f.started.resolve();return old.promise;}second.resolve();return latest.promise;};
  const first=f.host.planPictures(1);await f.started.promise;
  f.message.swipe_id=1;f.message.mes='重写稿';const next=f.host.planPictures(1);await second.promise;
  old.resolve(imageReply);assert.equal(await first,false);
  latest.resolve(imageReply);assert.equal(await next,true);
  assert.match(f.message.mes,/^重写稿/);assert.match(f.message.mes,/<img>/);assert.equal(f.writes.length,1);
});

test('自动图片请求结束时如果已换 swipe，即使正文标签相同也不上传或存入新版本',async t=>{
  const f=pictureFixture(), started=deferred(), image=deferred();let uploads=0;
  f.s.draw.mode='inline';f.s.draw.auto=true;f.message.mes+=imageReply;
  f.backend.generateImage=async()=>{started.resolve();return image.promise;};
  t.mock.method(globalThis,'fetch',async()=>{uploads++;throw Error('unexpected upload');});
  const job=f.host.autoPictures(1);await started.promise;f.message.swipe_id=1;
  image.resolve({blob:new Blob(['mock image']),params:{}});await job;
  assert.equal(uploads,0);assert.equal(f.message.extra?.sttts_pics,undefined);
});

test('正文插图转换 Base64 期间切聊天或 swipe 不再发起上传',async t=>{
  const uploads=[];
  t.mock.method(globalThis,'fetch',async path=>{uploads.push(path);return {ok:true,json:async()=>({path:'/new.png'})};});
  for(const change of ['chat','swipe']){
    const f=pictureFixture(),started=deferred(),converted=deferred();
    f.s.draw.mode='inline';f.s.draw.auto=true;f.message.mes+=imageReply;
    f.ctx.getRequestHeaders=()=>({});
    f.backend.generateImage=async()=>({blob:new Blob(['mock']),params:{}});
    f.backend.base64=async()=>{started.resolve();return converted.promise;};
    const job=f.host.autoPictures(1);await started.promise;
    if(change==='chat'){f.ctx.chatId='other';f.ctx.chat=structuredClone(f.ctx.chat);}
    else f.message.swipe_id=1;
    converted.resolve('bW9jaw==');await job;
    assert.deepEqual(f.writes,[]);assert.equal(f.message.extra,undefined);assert.equal(f.ctx.chat[1].extra,undefined);
  }
  assert.deepEqual(uploads,[]);
});

function cleanupFixture(t) {
  const f=pictureFixture(), paths=[], failures=new Set();
  f.ctx.getRequestHeaders=()=>({});
  f.message.mes+=imageReply;
  const versions=['a','b','c','d'].map((url,seed)=>({url,seed,prompt:'park'}));
  f.message.extra={other:'keep',sttts_pics:{main:{versions,index:2},legacy:{url:'old',seed:44}}};
  t.mock.method(globalThis,'fetch',async (endpoint,{body})=>{
    assert.equal(endpoint,'/api/images/delete');
    const {path}=JSON.parse(body);paths.push(path);
    if(failures.has(path))throw Error('offline');
    return {ok:path!=='gone',status:path==='gone'?404:200};
  });
  return {...f,paths,failures,versions};
}

test('清理正文图片仅移除成功的版本，保留选中图及旧格式，重试只处理余图',async t=>{
  const {host,message,paths,failures,versions,writes}=cleanupFixture(t);
  const raw=message.mes;
  for(const url of ['c','d','old'])failures.add(url);
  assert.deepEqual(await host.clearPictures(),{count:2,failed:3});
  assert.deepEqual(message.extra.sttts_pics,{main:{versions:versions.slice(2),index:0},legacy:{url:'old',seed:44}});
  assert.equal(host.pictureStats().count,3);
  paths.length=0;failures.clear();
  assert.deepEqual(await host.clearPictures(),{count:3,failed:0});
  assert.deepEqual(paths,['c','d','old']);
  assert.deepEqual(message.extra,{other:'keep'});
  assert.equal(message.mes,raw);
  assert.deepEqual(writes,['save','save']);
});

test('正文图片全部删除失败时保留原记录且不保存空结果',async t=>{
  const {host,message,failures,writes}=cleanupFixture(t), original=structuredClone(message);
  for(const url of ['a','b','c','d','old'])failures.add(url);
  assert.deepEqual(await host.clearPictures(),{count:0,failed:5});
  assert.deepEqual(message,original);
  assert.deepEqual(writes,[]);
});

test('清理正文图片选中版本已删时回退到上一张，已不存在的文件按成功处理',async t=>{
  const {host,message,failures,versions}=cleanupFixture(t);
  versions[2].url='gone';
  failures.add('b');failures.add('d');
  assert.deepEqual(await host.clearPictures(),{count:3,failed:2});
  assert.deepEqual(message.extra.sttts_pics,{main:{versions:[versions[1],versions[3]],index:0}});
});

test('正文图片清理中切换聊天会停止后续删除，不保存新聊天',async t=>{
  const {host,ctx,writes}=cleanupFixture(t), other=structuredClone(ctx.chat);
  const gate=deferred();
  const request=t.mock.method(globalThis,'fetch',()=>gate.promise);
  const job=host.clearPictures();
  ctx.chatId='other';ctx.chat=other;
  gate.resolve({ok:true});
  await assert.rejects(job,/聊天已切换/);
  assert.equal(request.mock.callCount(),1);
  assert.deepEqual(writes,[]);
  assert.equal(host.pictureStats().count,5);
});

function phoneFixture(t) {
  const rows=new Map(), previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const storage={getItem:k=>rows.get(k)||null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
  Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;});
  const s=freshState(), posts=[], events=[];
  s.chat.proactive.on=true;
  const message={mes:'正文\n<phone>\n林：首稿消息\n林：[朋友圈] 首稿动态\n</phone>',swipe_id:0};
  const ctx={characterId:0,chatId:'chat',getCurrentChatId(){return this.chatId;},name1:'玩家',name2:'林',chat:[{is_user:true},message]};
  const thread={id:'dm',type:'dm',members:['林'],space:'card',messages:[]};
  const backend={subscribe(){},cardKey:()=> 'card',activeChatKey:'card|chat',here:()=>null,
    contacts:()=>[{name:'林',source:'role',voice:false}],threads:async()=>[structuredClone(thread)],
    emit:(...args)=>events.push(args),chatMutate:async(_id,fn)=>fn(),momentsMutate:async fn=>fn(),moments:{add:async items=>posts.push(...items)},
    chats:{list:async()=>[structuredClone(thread)],get:async()=>structuredClone(thread),
      async append(_id,items){thread.messages.push(...items.map(item=>({...item,id:crypto.randomUUID()})));return structuredClone(thread);},
      async removeMessages(_id,ids){thread.messages=thread.messages.filter(m=>!ids.includes(m.id));}}
  };
  const host=createChatHost({context:()=>ctx,settings:()=>s,backend,storage,notice(){}});
  return {host,ctx,message,thread,posts,events,backend};
}

test('手机消息随原稿／重写稿来回恢复，独立朋友圈保留且不重复发送',async t=>{
  const f=phoneFixture(t), original=f.message.mes;
  assert.equal(await f.host.deliver(1),1);assert.equal(f.posts.length,1);
  f.message.mes='<phone>林：重写消息</phone>';f.message.swipe_id=1;
  assert.equal(await f.host.deliver(1),1);assert.deepEqual(f.thread.messages.map(m=>m.text),['重写消息']);
  f.message.mes=original;f.message.swipe_id=0;
  assert.equal(await f.host.deliver(1,{restore:true}),1);
  assert.deepEqual(f.thread.messages.map(m=>m.text),['首稿消息']);assert.equal(f.posts.length,1);
  assert.equal(await f.host.deliver(1,{restore:true}),0);
  assert.equal(f.thread.messages.length,1);assert.equal(f.events.filter(e=>e[1]?.incoming).length,2);
});

test('玩家已回复的手机对话不会因切换正文版本而被撤回',async t=>{
  const f=phoneFixture(t);await f.host.deliver(1);
  f.thread.messages.push({id:'answer',from:'me',kind:'text',text:'我的回复'});
  f.message.mes='<phone>林：重写消息</phone>';f.message.swipe_id=1;
  await f.host.deliver(1);assert.ok(f.thread.messages.some(m=>m.text==='首稿消息'));
  assert.ok(f.thread.messages.some(m=>m.id==='answer'));
});

test('快速切换 swipe 时排队中的旧手机交付会被丢弃',async t=>{
  const f=phoneFixture(t), first=f.host.deliver(1);
  f.message.mes='<phone>林：最终消息</phone>';f.message.swipe_id=2;
  const last=f.host.deliver(1,{restore:true});
  assert.equal(await first,0);assert.equal(await last,1);
  assert.deepEqual(f.thread.messages.map(m=>m.text),['最终消息']);assert.equal(f.posts.length,0);
});
