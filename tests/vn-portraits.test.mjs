import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeVnPortrait,pickVnPortrait,vnPortraitRequest} from '../core/vn-portraits.js';

test('旧版立绘沿用相册引用，变体按可见台词匹配且未命中回落默认图', () => {
  const portrait = normalizeVnPortrait({card:'card',name:'林遥',photo:'old'});
  assert.equal(pickVnPortrait(portrait,'挥手'), 'old');
  portrait.variants = [{photo:'wave',triggers:'挥手、招手'},{photo:'right',triggers:'右手挥手'}];
  assert.equal(pickVnPortrait(portrait,'她右手挥手。'),'right');
  assert.equal(pickVnPortrait(portrait,'她平静地说。'),'old');
});

test('立绘版式与基础词、衣服、动作独立，种子只在对应模型的变体复用', () => {
  const input = {base:'red eyes',clothes:'blue jacket',style:{positive:'illustration'},
    portrait:{seed:19,engine:'nai',model:'v5'},engine:'nai',model:'v5'};
  const base = vnPortraitRequest(input);
  assert.match(base.prompt,/arms at sides/);
  assert.equal(base.seed,-1);
  const variant = vnPortraitRequest({...input,variant:{id:'wave'},action:'waving'});
  assert.match(variant.prompt,/red eyes, blue jacket, .*waving/);
  assert.doesNotMatch(variant.prompt,/arms at sides/);
  assert.equal(variant.seed,19);
  assert.equal(vnPortraitRequest({...input,variant:true,engine:'gpt'}).seed,-1);
  assert.equal(vnPortraitRequest({...input,variant:true,model:'v4'}).seed,-1);
  assert.equal(vnPortraitRequest({...input,variant:true,reuseSeed:false}).seed,-1);
});
