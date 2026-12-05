import test from 'node:test';
import assert from 'node:assert/strict';
import {freshState, normalizeSettings} from '../core/state.js';
import {parsePictures, storyPictureInputs, planRequest} from '../core/draw.js';
import {Providers, buildRequest} from '../core/providers.js';
import {MCP_MODEL} from '../core/fish-mcp.js';

const picture = change => '<img>\n场景：1girl\n角色：阿青｜smile\n' + (change ? '外貌变化：阿青｜发长｜' + change : '') + '\n</img>';
function fixture() {
  const state = freshState();
  state.routes = [{name:'阿青', appearance:'long black hair, red coat', storyAppearance:true}];
  state.xeno.enabled = false;
  return state;
}
function draw(state, chat, index = 0) {
  const id = chat.length - 1;
  return storyPictureInputs(state, chat, id, parsePictures(chat[id].mes)[index]).characters[0].prompt;
}
test('配图沿用当前聊天此前的变化，保留发色及衣物，恢复、切换和禁用生效', () => {
  const state = fixture(), chat = [{mes:picture('short hair')}, {mes:picture('')}];
  const prompt = draw(state, chat);
  for (const tag of ['short hair','black hair','red coat']) assert.ok(prompt.includes(tag));
  assert.ok(!prompt.includes('long'));
  assert.ok(state.routes[0].appearance.startsWith('long'));
  assert.match(draw(state, [{mes:picture('') + picture('short hair')}]), /long black hair/);
  assert.match(draw(state, [...chat, {mes:picture('恢复')}]), /long black hair/);
  chat[0].mes = picture('');
  assert.match(draw(state, chat), /long black hair/);
  state.routes[0].storyAppearance = false;
  assert.match(draw(state, [{mes:picture('short hair')}]), /long black hair/);
});
test('字段锁约束出图；引导仅出现在开启后的请求', () => {
  const state = fixture();
  state.xeno.enabled = true;
  Object.assign(state.xeno.protagonist, {name:'阿青', statusLocks:{appearance:{value:'long black hair'}}});
  assert.match(draw(state, [{mes:picture('short hair')}]), /long black hair/);
  const prompt = () => JSON.stringify(planRequest(state, {message:'她剪了头发。'}));
  assert.match(prompt(), /外貌变化：角色名/);
  delete state.routes[0].storyAppearance;
  assert.doesNotMatch(prompt(), /外貌变化：角色名/);
});
test('换发型时沿用 Xeno 衣柜里当前装备的绘图标签', () => {
  const state = fixture();
  state.routes[0].appearance = 'long black hair';
  state.xeno.enabled = true;
  const actor = state.xeno.protagonist;
  actor.name = '阿青';
  state.xeno.items.push({id:'coat', name:'红外套', drawPrompt:'red coat'});
  actor.outfit.outerwearItemId = 'coat';
  const prompt = draw(state, [{mes:picture('short hair')}]);
  for (const tag of ['short hair', 'black hair', 'red coat']) assert.ok(prompt.includes(tag), prompt);
});

test('模型发现只读目录，订阅不走 API；过滤非语音或未适配协议', async () => {
  const urls = [];
  const p = new Providers(async (url, init) => {
    urls.push([String(url), init]);
    const rows = String(url).includes('elevenlabs') ? [
      {model_id:'new_voice', can_do_text_to_speech:true},
      {model_id:'eleven_v4_turbo', can_do_text_to_speech:true},
      {model_id:'transcribe', can_do_text_to_speech:false}
    ] : {data:[{id:'fish-audio/new-fish'}]};
    return Response.json(rows);
  });
  p.keys.set('eleven','fixture');
  assert.deepEqual(await p.voiceModels('eleven',{}), ['new_voice']);
  assert.deepEqual(await p.voiceModels('fish',{relay:'https://fixture.invalid'}), ['new-fish']);
  p.fish = {information:async () => ({text_to_speech:{inputSchema:{properties:{model_id:{enum:['new-mcp']}}}}})};
  assert.deepEqual(await p.voiceModels('fish',{access:'subscription'}), [MCP_MODEL,'new-mcp']);
  await assert.rejects(p.voiceModels('fish',{relay:'https://fixture.invalid',relayApi:'openai'}));
  assert.equal(urls.length, 2);
  assert.equal(urls[0][1].headers['xi-api-key'],'fixture');
  assert.deepEqual(urls[1][1].headers,{});
});
test('手填模型、角色跟随及覆盖共同进入实际请求；经设置归一化仍保留', () => {
  const state = freshState();
  state.connections.eleven.model = 'new-engine';
  const c = normalizeSettings(state).connections.eleven;
  const req = model => buildRequest('eleven', c, {voice:'role',model}, {text:'hello'});
  assert.equal(req('').body.model_id,'new-engine');
  assert.equal(req('new-role').body.model_id,'new-role');
  assert.throws(() => req('bad\nmodel'));
  const fish = buildRequest('fish',{...state.connections.fish,access:'subscription'}, {voice:'role',model:'new-mcp'}, {text:'hello'});
  assert.equal(fish.transport,'mcp');
  assert.equal(fish.body.model,'new-mcp');
});
