import test from 'node:test';
import assert from 'node:assert/strict';
import {drawingChoices, refreshDrawingCast, pictureRoles} from '../core/draw.js';
import {normalizeXeno, xenoRegisterItem, xenoEquipItem, xenoUnequipSlot} from '../core/xeno.js';

test('绘图角色随穿戴层变化，手改、位置、导入提示词和固定资料保持独立', () => {
  const route = {id:'a', name:'旅人', appearance:'black hair, slim'};
  const settings = {routes:[route], xeno:normalizeXeno({protagonist:{name:'旅人', appearance:'black hair'}})};
  const cast = [{routeId:'a', follow:true, name:'旅人', prompt:route.appearance, position:8},
    {routeId:'a', follow:false, prompt:'custom'}, {name:'旅人', prompt:'from png'}];
  for (const [id, bodyBuild] of [['first','athletic'], ['second','tall']]) {
    settings.xeno = xenoRegisterItem(settings.xeno, {id, name:id, category:'skin_suit', bodyBuild, drawPrompt:'silver hair, freckles'});
    settings.xeno = xenoEquipItem(settings.xeno, {itemId:id});
    assert.equal(refreshDrawingCast(settings, cast), true);
    assert.equal(cast[0].prompt, drawingChoices(settings)[0].appearance);
    assert.equal(cast[0].prompt, pictureRoles(settings, {characters:['旅人']})[0].appearance);
    assert.ok(cast[0].prompt.includes(bodyBuild));
    assert.doesNotMatch(cast[0].prompt, /slim/);
    assert.equal(cast[0].position, 8);
    assert.equal(cast[1].prompt, 'custom');
    assert.equal(cast[2].prompt, 'from png');
    assert.equal(refreshDrawingCast(settings, cast), false);
  }
  assert.doesNotMatch(cast[0].prompt, /athletic/);
  settings.xeno = xenoUnequipSlot(settings.xeno, {slot:'outermost'});
  cast[1].follow = true;
  refreshDrawingCast(settings, cast);
  assert.match(cast[1].prompt, /athletic/);
  settings.xeno.enabled = false;
  assert.equal(drawingChoices(settings)[0].appearance, 'black hair, slim');
  settings.xeno.enabled = true;
  settings.xeno = xenoUnequipSlot(settings.xeno, {slot:'all'});
  refreshDrawingCast(settings, cast);
  assert.equal(cast[0].prompt, 'black hair, slim');
  assert.equal(route.appearance, 'black hair, slim');
});

test('收起头部时保留固定发色，不把原身身材带回绘图', () => {
  const route = {id:'b', name:'旅人', appearance:'black hair, slim'};
  const base = normalizeXeno({protagonist:{name:'旅人'}});
  const registered = xenoRegisterItem(base, {id:'skin', name:'测试', category:'skin_suit', bodyBuild:'athletic', drawPrompt:'silver hair, freckles'});
  const xeno = xenoEquipItem(registered, {itemId:'skin', mode:'neck'});
  const [{appearance}] = drawingChoices({routes:[route], xeno});
  assert.match(appearance, /black hair/);
  assert.match(appearance, /athletic/);
  assert.doesNotMatch(appearance, /silver hair|slim/);
});
