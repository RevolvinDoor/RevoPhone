import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeVnPortrait,pickVnPortrait,vnPortraitRequest,vnTagList} from '../core/vn-portraits.js';
import {buildImageRequest} from '../core/novelai.js';
import {extractVnAppearanceTags,vnAppearancePreview,vnTavernNames} from '../host-vn.js';

test('旧版立绘沿用相册引用，变体按可见台词匹配且未命中回落默认图', () => {
  const portrait = normalizeVnPortrait({card:'card',name:'林遥',photo:'old'});
  assert.equal(pickVnPortrait(portrait,'挥手'), 'old');
  portrait.variants = [{photo:'wave',triggers:'挥手、招手'},{photo:'right',triggers:'右手挥手'}];
  assert.equal(pickVnPortrait(portrait,'她右手挥手。'),'right');
  assert.equal(pickVnPortrait(portrait,'她平静地说。'),'old');
});

test('立绘版式与基础词、衣服、动作独立，种子只在对应模型的变体复用', () => {
  const input = {base:'1girl, red eyes',clothes:'blue jacket',style:{positive:'illustration'},
    portrait:{seed:19,engine:'nai',model:'v5'},engine:'nai',model:'v5'};
  const base = vnPortraitRequest(input);
  assert.match(base.characters[0].prompt,/arms at sides/);
  assert.equal(base.seed,-1);
  const variant = vnPortraitRequest({...input,variant:{id:'wave'},action:'waving'});
  assert.match(variant.prompt,/1girl, solo/);
  assert.doesNotMatch(variant.prompt,/red eyes|blue jacket|waving/);
  assert.equal(variant.characters[0].prompt,'girl, red eyes, blue jacket, waving');
  const {body} = buildImageRequest({...variant,params:{model:'nai-diffusion-5-curated',seed:variant.seed}});
  assert.equal(body.parameters.v4_prompt.caption.char_captions[0].char_caption,variant.characters[0].prompt);
  assert.equal(variant.seed,19);
  assert.equal(vnPortraitRequest({...input,variant:true,engine:'gpt'}).seed,-1);
  assert.equal(vnPortraitRequest({...input,variant:true,model:'v4'}).seed,-1);
  assert.equal(vnPortraitRequest({...input,variant:true,reuseSeed:false}).seed,-1);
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
