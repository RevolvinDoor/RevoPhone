import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeVnPortrait,pickVnPortrait,vnPortraitRequest,vnPortraitSeed,vnTagList} from '../core/vn-portraits.js';
import {buildImageRequest} from '../core/novelai.js';
import {createVisualNovel,extractVnAppearanceTags,visibleStoryPages,vnAppearancePreview,vnSteps,vnTavernNames,vnVoiceLine} from '../host-vn.js';
import {normalizeNarration} from '../core/narration.js';
import {normalizeRoute} from '../core/routes.js';
import {freshState} from '../core/state.js';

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

test('视觉小说只分镜已渲染文字和图，部分隐藏的台词无法交给配音', () => {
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
