import test from 'node:test';
import assert from 'node:assert/strict';
import {findVnPortrait,normalizeVnPortrait,pickVnPortrait,vnPortraitBackground,vnPortraitChoices,vnPortraitRequest,vnPortraitSeed,vnTagList} from '../core/vn-portraits.js';
import {cutPortraitAt,cutPortraitBackground,portraitBackground,portraitBounds,restorePortraitStroke,transparentPortrait} from '../core/vn-cutout.js';
import {buildImageRequest,unzipFirstImage} from '../core/novelai.js';
import {createVisualNovel,extractVnAppearanceTags,visibleStoryPages,vnAppearancePreview,vnSteps,vnTavernNames,vnVoiceLine} from '../host-vn.js';
import {normalizeNarration} from '../core/narration.js';
import {normalizeRoute} from '../core/routes.js';
import {freshState} from '../core/state.js';
import {TTSBackend} from '../core/backend.js';
import {wardrobePreview} from '../core/wardrobe-sets.js';

test('旧版立绘沿用相册引用，变体按可见台词匹配且未命中回落默认图', () => {
  const portrait = normalizeVnPortrait({card:'card',name:'林遥',photo:'old'});
  assert.equal(pickVnPortrait(portrait,'挥手'), 'old');
  portrait.variants = [{photo:'wave',triggers:'挥手、招手'},{photo:'right',triggers:'右手挥手'}];
  assert.equal(pickVnPortrait(portrait,'她右手挥手。'),'right');
  assert.equal(pickVnPortrait(portrait,'她平静地说。'),'old');
});

test('动作匹配会参考角色旁边的可见叙述，忽略其他人的动作', () => {
  const portrait = normalizeVnPortrait({card:'card',name:'林遥',photo:'old'});
  portrait.variants = [{photo:'wave',triggers:'挥手'},{photo:'smile',triggers:'开心'}];
  const opts = {name:'林遥',names:['林遥','许舟']};
  assert.equal(pickVnPortrait(portrait,'我们走吧',{...opts,after:'林遥挥了挥手。'}),'wave');
  assert.equal(pickVnPortrait(portrait,'我们走吧',{...opts,after:'许舟挥了挥手。'}),'old');
  assert.equal(pickVnPortrait(portrait,'我们走吧',{...opts,emotion:'happy'}),'smile');
});

test('穿齐搭配单品后优先取更完整的搭配动作和默认图，通用立绘可兜底', () => {
  const card = 'card', name = '林遥';
  const vnSprites = [
    {card,name,photo:'base',base:'silver hair',variants:[{id:'wave',label:'招手',photo:'base-wave',triggers:'挥手'}]},
    {card,name,wardrobeId:'hat',photo:'hat'},
    {card,name,wardrobeId:'school',photo:'school',variants:[{id:'wave',label:'招手',photo:'school-wave',triggers:'挥手'}]},
    {card:'other',name,wardrobeId:'school',photo:'other-school'}
  ].map(normalizeVnPortrait);
  const wardrobeSets = [{id:'hat',pieces:{accessories:'cap'}},{id:'school',pieces:{outerwear:'uniform',accessories:'cap'}}];
  const xeno = {vnSprites,wardrobeSets}, outfit = {outerwearItemId:'uniform',accessoriesItemId:'cap',underwearItemId:'shirt'};
  const args = {card,name,outfit,line:'我们走吧。',after:'林遥挥了挥手。',names:[name]};
  assert.deepEqual(vnPortraitChoices(xeno,args),['school-wave','school','hat','base-wave','base']);
  assert.deepEqual(vnPortraitChoices(xeno,{...args,after:''}),['school','hat','base']);
  assert.deepEqual(vnPortraitChoices(xeno,{...args,outfit:{accessoriesItemId:'cap'}}),['hat','base-wave','base']);
  assert.deepEqual(vnPortraitChoices(xeno,{...args,outfit:{outerwearItemId:'uniform'}}),['base-wave','base']);
});

function portraitLibrary(ids) {
  const photos = new Map(ids.map((id,i)=>[id,{id,name:`NovelAI-${i}.png`,size:1,blob:new Blob([id],{type:'image/png'})}]));
  const settings = freshState();
  settings.xeno.items.push({id:'uniform-item',owned:true,name:'校服',category:'apparel',slot:'outerwear'});
  settings.xeno.wardrobeSets = [{id:'uniform',name:'校服搭配',pieces:{outerwear:'uniform-item'}}];
  const backend = new TTSBackend({settings,library:{listPhotos:async()=>[...photos.values()],getPhoto:async id=>photos.get(id),
    deletePhoto:async id=>photos.delete(id),getPhone:async()=>({})}});
  backend.setSpace({key:'card',name:'卡片'},{syncRoles:false});
  backend.moments.list = backend.chats.list = backend.chats.photoThreads = backend.apps.list = async()=>[];
  return {backend,photos,api:backend.api(),scope:{cardKey:'card',chatKey:'',name:'林遥'}};
}

test('衣柜穿戴确实改变舞台搭配，删除搭配只解除该组绑定并保留照片', async () => {
  const {api,photos,scope} = portraitLibrary(['base','uniform-base','uniform-wave']);
  await api.xenoAct('addTarget',{name:scope.name});
  await api.xenoAct('setVnBase',{...scope,base:'silver hair'});
  await api.xenoAct('setVnSprite',{...scope,photo:'base'});
  const uniform = {...scope,wardrobeId:'uniform'};
  await api.xenoAct('setVnSprite',{...uniform,photo:'uniform-base',seed:44,engine:'nai',model:'nai-diffusion-5-full'});
  await api.xenoAct('setVnSprite',{...uniform,photo:'uniform-wave',variant:{id:'wave',label:'招手',triggers:'挥手'}});
  const choices = () => {
    const {xeno} = api.getState(), entity = xeno.targets.find(row=>row.name===scope.name);
    return vnPortraitChoices(xeno,{card:scope.cardKey,name:scope.name,outfit:entity.outfit,line:'挥手'});
  };
  assert.deepEqual(choices(),['base']);
  const pieces = {outerwear:'uniform-item'};
  const plan = wardrobePreview(api.getState().xeno,scope.name,pieces);
  await api.xenoAct('wearWardrobeSet',{targetKey:scope.name,chatKey:scope.chatKey,pieces,signature:plan.signature});
  assert.deepEqual(choices(),['uniform-wave','uniform-base','base']);
  assert.equal(findVnPortrait(api.getState().xeno.vnSprites,'card',scope.name).base,'silver hair');
  await api.xenoAct('deleteWardrobeSet',{id:'uniform'});
  assert.deepEqual(choices(),['base']);
  assert.equal(api.getState().xeno.targets.find(row=>row.name===scope.name).outfit.outerwearItemId,'uniform-item');
  assert.equal(photos.size,3);
  await assert.rejects(api.xenoAct('setVnSprite',{...uniform,photo:'uniform-base'}),/搭配已删除/);
});

test('照片清理跳过默认和搭配变体，单删按最新绑定确认', async () => {
  const {api,backend,photos,scope} = portraitLibrary(['base','wave','spare','other']);
  await api.xenoAct('setVnBase',{...scope,base:'silver hair'});
  await api.xenoAct('setVnSprite',{...scope,photo:'base'});
  await api.xenoAct('setVnSprite',{...scope,wardrobeId:'uniform',photo:'wave',variant:{id:'wave',label:'招手',triggers:'挥手'}});
  backend.setSpace({key:'other-card',name:'另一张卡'},{syncRoles:false});
  await api.xenoAct('setVnSprite',{...scope,cardKey:'other-card',photo:'other'});
  backend.setSpace({key:'card',name:'卡片'},{syncRoles:false});
  assert.equal((await api.generatedPhotos()).sources.draw.protectedCount,3);
  assert.equal(await api.deleteGeneratedPhotos(['draw']),1);
  assert.deepEqual([...photos.keys()],['base','wave','other']);
  assert.equal(await api.deletePhotos(['base','wave','other']),0);
  await assert.rejects(api.deletePhoto('wave'),/立绘绑定需要确认/);
  const usage = api.portraitPhotoUsage('wave');
  assert.deepEqual(usage.labels,['林遥 · 校服搭配 · 招手']);
  await api.xenoAct('setVnSprite',{...scope,wardrobeId:'uniform',photo:'wave'});
  await assert.rejects(api.deletePhoto('wave',usage.confirmation),/立绘绑定需要确认/);
  assert.equal(await api.deletePhoto('wave',api.portraitPhotoUsage('wave').confirmation),true);
  assert.equal(findVnPortrait(api.getState().xeno.vnSprites,'card',scope.name,'uniform'),undefined);
  assert.equal(findVnPortrait(api.getState().xeno.vnSprites,'card',scope.name).photo,'base');
  assert.deepEqual([...photos.keys()],['base','other']);
});

test('绘图清理按照片去重保护头像和立绘，执行前新增的群头像也保留，单删仍可确认', async () => {
  const {api,backend,photos,scope} = portraitLibrary(['me','shared','late','free','import']);
  photos.get('import').name = 'local.png';
  const deleted = [];
  backend.library.deletePhotos = async ids => { deleted.push(...ids); return ids.filter(id=>photos.delete(id)); };
  const photo = photoId => ({kind:'photo',photoId});
  api.saveChatOptions({avatars:{me:photo('me'),林遥:photo('shared'),许舟:photo('shared')}});
  await api.xenoAct('setVnSprite',{...scope,photo:'shared'});
  const {sources:{draw}} = await api.generatedPhotos();
  assert.equal(draw.count,4);
  assert.equal(draw.protectedCount,2);
  api.saveChatOptions({avatars:{'g:one':photo('late')}});
  assert.equal(await api.deleteGeneratedPhotos(['draw']),1);
  assert.deepEqual(deleted,['free']);
  assert.deepEqual([...photos.keys()],['me','shared','late','import']);
  assert.equal(api.getState().chat.avatars['g:one'].photoId,'late');
  assert.equal((await api.generatedPhotos()).sources.draw.protectedCount,3);
  const usage = await api.photoUsage('me');
  assert.ok(usage.labels.includes('头像 · me'));
  assert.equal(await api.deletePhoto('me',usage.confirmation),true);
  assert.equal(api.getState().chat.avatars.me,undefined);
  assert.equal(photos.has('me'),false);
});

test('相册多选保留 Soul 公开头像和已认识的联系人，逐张删除时复查后续头像', async () => {
  const {api,backend,photos} = portraitLibrary(['profile','contact','first','late']);
  backend.soulSession = {...api.getSoul(),profile:{photoId:'profile'},candidates:[
    {name:'林遥',accepted:true,photoId:'contact'},{name:'许舟',accepted:false,photoId:'first'}
  ]};
  const ids = [...photos.keys()];
  assert.deepEqual(api.removablePhotoIds(ids),['first','late']);
  backend.library.deletePhoto = async id => {
    if (id==='first') api.saveChatOptions({avatars:{许舟:{kind:'photo',photoId:'late'}}});
    return photos.delete(id);
  };
  assert.equal(await api.deletePhotos(ids),1);
  assert.deepEqual([...photos.keys()],['profile','contact','late']);
  assert.equal(await api.deletePhotos([...photos.keys()]),0);
  api.saveChatOptions({avatars:{许舟:null}});
  assert.equal(await api.deletePhotos(['late']),1);
});

test('删除进行中不能把刚删的图片绑定成立绘', async () => {
  const {api,backend,photos,scope} = portraitLibrary(['remove']);
  let announce, release;
  const started = new Promise(resolve=>{announce=resolve;});
  const finish = new Promise(resolve=>{release=resolve;});
  backend.library.deletePhoto = async id=>{announce();await finish;return photos.delete(id);};
  const deletion = api.deletePhotos(['remove']);
  await started;
  const binding = assert.rejects(api.xenoAct('setVnSprite',{...scope,photo:'remove'}),/图片已不存在/);
  release();
  assert.equal(await deletion,1);
  await binding;
  assert.equal(findVnPortrait(api.getState().xeno.vnSprites,'card',scope.name),undefined);
});

function storyDom() {
  const doc = {baseURI:'https://example.test/',defaultView:{getComputedStyle:el=>({
    display:'block',visibility:'visible',opacity:'1',overflowX:'visible',overflowY:'visible',transform:'none',fontSize:'16px',...el.styles
  })}};
  const text = nodeValue => ({nodeType:3,nodeValue,textContent:nodeValue});
  const element = (tag,children=[],attrs={},styles={}) => {
    const node = {nodeType:1,tagName:tag,dataset:{stttsToken:attrs['data-sttts-token'],stttsLine:attrs['data-sttts-line']},
      ownerDocument:doc,baseURI:doc.baseURI,styles,childNodes:children,textContent:children.map(child=>child.textContent).join(''),
      getAttribute:key=>attrs[key] ?? null,hasAttribute:key=>Object.hasOwn(attrs,key),
      matches:()=>false,querySelector:()=>children.find(child=>child.hasAttribute?.('data-sttts-translation'))};
    for (const child of children) child.parentElement = node;
    return node;
  };
  return {element,text};
}

test('视觉小说只分镜已渲染文字和图，部分隐藏的台词无法交给配音', () => {
  const {element,text} = storyDom();
  const hidden = element('SPAN',[text('秘密')],{},{display:'none'});
  const translation = element('SPAN',[text('外面'),hidden],{'data-sttts-translation':''});
  const wave = element('SPAN',[translation],{'data-sttts-token':'own','data-sttts-line':'0'});
  const picture = element('IMG',[],{src:'/visible.png'});
  const hiddenPicture = element('IMG',[],{src:'/hidden.png'},{clipPath:'inset(50% 0%)'});
  const box = element('DIV',[element('P',[text('旁白。')]),wave,picture,hiddenPicture]);
  const rows = visibleStoryPages(box,{marker:'own',id:2,lines:[{role:'林遥',translation:'外面秘密',text:'原始语音秘密'}]});
  assert.deepEqual(rows.map(row=>row.text || row.image),['旁白。','外面','https://example.test/visible.png']);
  assert.equal(rows[1].audio,null);
  const steps = vnSteps(rows);
  assert.equal(steps[1].audio,null);
  assert.deepEqual(steps.map(({kind})=>kind),['narrate','say','bg','narrate']);
  assert.doesNotMatch(JSON.stringify(steps),/秘密|hidden\.png/);
});

test('视觉小说不穿透正文图片按钮内的折叠区或隐藏容器，展开后按原顺序显示', () => {
  const {element,text} = storyDom();
  const image = src=>element('IMG',[],{src});
  const folded = element('DETAILS',[text('展开图片'),image('/folded.png')]);
  const hidden = element('SPAN',[image('/hidden.png')],{},{opacity:'0'});
  const zoom = element('BUTTON',[folded,hidden]);
  const box = element('SPAN',[zoom],{'data-sttts-token':'own','data-sttts-pic':'0'});
  zoom.matches = selector=>selector==='button.sttts-pic-zoom' || selector.split(',').includes('button');
  zoom.closest = selector=>selector==='[data-sttts-pic]' ? box : null;
  zoom.querySelectorAll = selector=>selector==='img' ? [folded.childNodes[1],hidden.childNodes[0]] : [];
  const pages = ()=>visibleStoryPages(box,{marker:'own',id:1});
  assert.deepEqual(pages(),[]);
  folded.open = true;
  assert.deepEqual(pages(),[{id:1,image:'https://example.test/folded.png'}]);
  hidden.styles.opacity = '1';
  assert.deepEqual(pages().map(row=>row.image),['https://example.test/folded.png','https://example.test/hidden.png']);
});

test('立绘向绘图工作台提供构图和角色词，旧种子只在同引擎和模型复用', () => {
  const input = {base:'1girl, red eyes',clothes:'blue jacket'};
  const base = vnPortraitRequest(input);
  assert.match(base.characters[0].prompt,/arms at sides/);
  const variant = vnPortraitRequest({...input,variant:{id:'wave'},action:'waving'});
  assert.match(variant.prompt,/1girl, solo/);
  assert.doesNotMatch(variant.prompt,/red eyes|blue jacket|waving/);
  assert.equal(variant.characters[0].prompt,'girl, red eyes, blue jacket, waving');
  const model = 'nai-diffusion-5-curated';
  const portrait = {seed:19,engine:'nai',model};
  const seed = vnPortraitSeed(portrait,{engine:'nai',params:{model}});
  const {body} = buildImageRequest({...variant,params:{model,seed}});
  assert.equal(body.parameters.v4_prompt.caption.char_captions[0].char_caption,variant.characters[0].prompt);
  assert.equal(seed,19);
  assert.equal(vnPortraitSeed(portrait,{engine:'gpt',params:{model}}),-1);
  assert.equal(vnPortraitSeed(portrait,{engine:'nai',params:{model:'nai-diffusion-4-5-full'}}),-1);
  assert.equal(vnPortraitSeed(null,{engine:'nai',params:{model}}),-1);
});

test('生成立绘时 V5 请求透明底，其他模型选和人物区分的底色', () => {
  const request = vnPortraitRequest({base:'1girl, green hair',clothes:'blue jacket'});
  const params = {model:'nai-diffusion-5-curated'};
  const draw = {engine:'nai',params};
  const alpha = vnPortraitBackground(draw,request.prompt,request.characters);
  assert.match(alpha.tag,/transparent background/);
  const {body} = buildImageRequest({...request,prompt:`${request.prompt}, ${alpha.tag}`,params:{...params,transparent:alpha.transparent}});
  assert.equal(body.parameters.straight_alpha,true);
  assert.equal(body.parameters.tag_hint_transparent_background,true);
  const fallback = vnPortraitBackground(draw,request.prompt,request.characters,{inpaint:true});
  assert.deepEqual(fallback,{tag:'simple background, solid color background, magenta background',transparent:false});
  assert.deepEqual(vnPortraitBackground({engine:'gpt'},request.prompt,request.characters),fallback);
  assert.deepEqual(vnPortraitBackground(draw,'white background',request.characters),{tag:'',transparent:false});
});

test('立绘去底保留与边缘隔开的同色区域，可以手动点掉残留', () => {
  const width = 10, height = 9;
  const data = new Uint8ClampedArray(width*height*4);
  const pixel = (x,y) => (y*width+x)*4;
  const alpha = (x,y) => data[pixel(x,y)+3];
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const subject = x>=2 && x<=7 && y>=2 && !(x===4 && y===4);
    data.set(subject ? [70,50,120,255] : [234+x%3,235,237,255],pixel(x,y));
  }
  assert.equal(transparentPortrait(data),false);
  assert.ok(cutPortraitBackground(data,width,height,36)>0);
  assert.equal(alpha(0,0),0);
  assert.equal(alpha(3,4),255);
  assert.equal(alpha(4,4),255);
  assert.equal(cutPortraitAt(data,width,height,4,4,36),1);
  assert.equal(alpha(4,4),0);
  assert.equal(alpha(3,4),255);
  assert.equal(transparentPortrait(data),true);
});

test('高置信度彩底能去掉发缝、减轻色边，也能切回只清相连底色', () => {
  const width = 12, height = 10, index = (x,y) => (y*width+x)*4;
  const cases = [
    {name:'绿',background:[34,196,54],fringe:[94,164,105],channel:1},
    {name:'蓝',background:[34,54,196],fringe:[94,105,164],channel:2},
    {name:'品红',background:[201,32,174],fringe:[160,100,157],channel:0}
  ];
  for (const {name,background,fringe,channel} of cases) {
    const source = new Uint8ClampedArray(width*height*4);
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      const body = x>=2 && x<=9 && y>=2 && !(x===6 && y===4);
      source.set([...(body ? [228,216,203] : background),255],index(x,y));
    }
    source.set([...fringe,255],index(2,4));
    const auto = source.slice();
    assert.ok(portraitBackground(source,width,height).key,name);
    assert.ok(cutPortraitBackground(auto,width,height,36)>0,name);
    assert.equal(auto[index(6,4)+3],0,name);
    assert.equal(auto[index(6,5)+3],255,name);
    assert.ok(auto[index(2,4)+3]>0 && auto[index(2,4)+3]<255,name);
    assert.ok(auto[index(2,4)+channel]<source[index(2,4)+channel],name);
    const conservative = source.slice();
    cutPortraitBackground(conservative,width,height,36,{edgeOnly:true});
    assert.equal(conservative[index(0,0)+3],0,name);
    assert.equal(conservative[index(6,4)+3],255,name);
  }
});

test('补回笔刷恢复原图颜色和透明度，裁边保留像素范围和留白', () => {
  const width = 16, height = 16, index = (x,y) => (y*width+x)*4;
  const original = new Uint8ClampedArray(width*height*4), data = original.slice();
  for (let x=3;x<=12;x++) original.set([150,120,67,200],index(x,8));
  assert.equal(portraitBounds(data,width,height),null);
  assert.ok(restorePortraitStroke(data,original,width,height,{x:4,y:8},{x:11,y:8},1)>0);
  assert.deepEqual(data.slice(index(8,8),index(8,8)+4),original.slice(index(8,8),index(8,8)+4));
  assert.equal(data[index(4,7)+3],0);
  assert.deepEqual(portraitBounds(data,width,height,2),{x:1,y:6,width:14,height:5});
});

test('NovelAI 连接直接返回 JPEG 或 WebP 时保留图片格式', async () => {
  const jpeg = Uint8Array.of(255,216,255,224);
  const webp = new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBP');
  assert.equal((await unzipFirstImage(jpeg.buffer)).type,'image/jpeg');
  assert.equal((await unzipFirstImage(webp.buffer)).type,'image/webp');
});

test('视觉小说按卡选择旁白音色，完整台词仍用原角色，隐藏文本不补进请求', () => {
  const state = freshState();
  state.routes = [
    normalizeRoute({id:'lin',name:'林遥',engine:'fish',voice:'voice-lin'}),
    normalizeRoute({id:'xu',name:'许舟',engine:'fish',voice:'voice-xu'}),
    normalizeRoute({id:'bei',name:'贝贝',engine:'fish',voice:''})
  ];
  let card = 'card:one';
  const host = createVisualNovel({doc:{},backend:{
    cardState:()=>state,cardKey:()=>card,
    saveNarration:patch=>{state.narration=normalizeNarration({...state.narration,...patch});}
  }});
  assert.deepEqual(host.narrators().roles.map(role=>role.id),['lin','xu']);
  assert.throws(()=>host.selectNarrator('bei'),/配置音色/);
  const narration = {text:'只看得到这一句。',audio:{role:'旁白',narration:true,text:'隐藏原句。'}};
  assert.throws(()=>vnVoiceLine(state,card,narration),/选择.*旁白/);
  host.selectNarrator('lin');
  assert.equal(state.narration.voice,'system');
  assert.equal(vnVoiceLine(state,card,narration).role,'林遥');
  assert.equal(vnVoiceLine(state,card,narration).text,narration.text);
  const line = {role:'许舟',text:'完整原句'};
  assert.equal(vnVoiceLine(state,card,{text:'完整译文',audio:line}),line);
  assert.equal(vnVoiceLine(state,card,{text:'部分可见',audio:null}),null);
  card = 'card:two';
  assert.equal(host.narrators().selected,'');
  host.selectNarrator('xu');
  card = 'card:one';
  assert.equal(host.narrators().selected,'lin');
  state.routes[0].name = '林遥改名';
  assert.equal(vnVoiceLine(state,card,narration).role,'林遥改名');
  host.selectNarrator('');
  assert.equal(host.narrators().selected,'');
  assert.equal(state.narration.vnVoices['card:two'],'xu');
});

test('角色卡可供提取英文外貌 Tag，已经保存的基础词优先', async () => {
  const card = {name:'林遥',avatar:'lin.png',data:{description:'她有银色短发、绿色眼睛和雀斑。'}};
  const ctx = {characterId:1,characters:[{...card,data:{description:'棕色长发'}},card]};
  const state = {routes:[],xeno:{protagonist:{name:'玩家'},targets:[],vnSprites:[]}};
  assert.deepEqual(vnTavernNames(ctx),['林遥']);
  assert.deepEqual(vnAppearancePreview(ctx,state,'card','林遥'),{base:'',source:'酒馆角色卡'});
  const backend = {cardKey:()=> 'card',cardState:()=>state,generateText:async(context,request)=>{
    assert.equal(context,ctx);
    assert.match(request.prompt[1].content,/银色短发/);
    assert.doesNotMatch(request.prompt[1].content,/棕色长发/);
    return '```text\nsilver bob，green eyes, freckles\n```';
  }};
  assert.equal(await extractVnAppearanceTags(ctx,backend,'林遥'),'silver bob, green eyes, freckles');
  assert.equal(vnTagList('银色短发, green eyes'),'');
  state.xeno.vnSprites = [{card:'card',name:'林遥',base:'silver bob'}];
  state.routes = [{name:'林遥',appearance:'long brown hair'}];
  assert.deepEqual(vnAppearancePreview(ctx,state,'card','林遥'),{base:'silver bob',source:'已保存的基础外貌词'});
});
