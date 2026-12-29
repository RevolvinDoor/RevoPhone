import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeXeno, xenoRegisterItem, xenoEquipItem, xenoUnequipSlot, resolveWear,
  applyXenoUpdateFromText, effectiveEntityView, xenoPromptPlan, extractXenoSession, mergeXenoSession} from '../core/xeno.js';
import {changeSkin} from '../core/skin-form.js';
import {drawingChoices} from '../core/draw.js';

function fixture() {
  const x = normalizeXeno({protagonist:{name:'旅人',appearance:'原始外貌'},targets:[{name:'林秋'}]});
  const stocked = xenoRegisterItem(x, {id:'skin', category:'skin_suit', name:'流云', appearance:'银发', bodyBuild:'纤细', drawPrompt:'silver hair, blue eyes, slim'});
  return xenoEquipItem(stocked,{itemId:'skin'});
}
const update = (x,row) => applyXenoUpdateFromText(x, '<xeno_update>皮躯形态|skin|' + row + '</xeno_update>');
const draw = xeno => drawingChoices({xeno,routes:[{name:'旅人',appearance:'black hair'}]})[0].appearance;
const body = '持久|-|-|健壮高挑|tall, athletic';
test('剧情只改变皮躯身材，保护原身和原设计，换人继承，手动恢复原形', () => {
  let x = fixture();
  assert.match(xenoPromptPlan(x).map(b=>b.text).join(''), /皮躯形态\|物品id/);
  x = update(x,body);
  assert.equal(x.protagonist.appearance,'原始外貌');
  assert.equal(x.items.find(i=>i.id==='skin').bodyBuild,'纤细');
  assert.equal(effectiveEntityView(x,x.protagonist).bodyBuild,'健壮高挑');
  assert.match(draw(x), /silver hair, blue eyes, tall, athletic/);
  assert.doesNotMatch(draw(x), /slim|健壮高挑/);
  x = xenoUnequipSlot(x,{slot:'all'});
  assert.equal(update(x,body),null);
  x = xenoEquipItem(x,{itemId:'skin',targetKey:'林秋'});
  assert.equal(resolveWear(x,x.targets[0]).body.item.bodyBuild,'健壮高挑');
  changeSkin(x,{id:'skin',mode:'还原'});
  assert.equal(resolveWear(x,x.targets[0]).body.item.bodyBuild,'纤细');
});
test('临时外貌保留到脱下，存档读回和分项锁定有效', () => {
  let x = update(fixture(),body);
  changeSkin(x,{id:'skin',mode:'持久',locks:['bodyBuild']});
  x = update(x,'临时|红发|red hair|矮小|short');
  x = mergeXenoSession(x,extractXenoSession(x));
  assert.match(draw(x), /red hair, tall, athletic/);
  assert.doesNotMatch(draw(x), /silver hair|short/);
  x = xenoEquipItem(xenoUnequipSlot(x,{slot:'all'}),{itemId:'skin'});
  assert.match(draw(x), /silver hair, blue eyes, tall, athletic/);
  assert.equal(update(x,'持久|-|-|矮小|short'),null);
  assert.equal(update(x,'持久|红发|红色头发|-|-'),null);
  assert.equal(update(x,'未知|红发|red hair|-|-'),null);
  assert.equal(update({...x,autoUpdateTag:false},body),null);
});
