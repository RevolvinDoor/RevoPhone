import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDialogue, LEGACY_FORMATS} from '../core/protocol.js';
import {voiceEffect, lineEffect, withMarks} from '../core/voice-fx.js';
import {buildRequest} from '../core/providers.js';
import {TTSParameters} from '../core/parameters.js';

const fish = {access:'api', model:'drama-3', params:TTSParameters.defaults('fish')};
const request = line => buildRequest('fish', fish, {voice:'voice-a'}, line);
const words = '电话响了，我内心很紧张。';
const dialogue = emotion => parseDialogue(`“${words}”<tts>林遥|${emotion}|${words}</tts>`)[0];

test('普通台词及中英文表演指令里的心声、电话词语原样进入语音请求', () => {
  for (const emotion of ['平静','发自内心地笑','内心很紧张，表面镇定','听见电话铃声后停顿',
    '电话响了，压低声音','speak close to the microphone','answer the phone softly','as if on the phone']) {
    const line = dialogue(emotion);
    assert.equal(lineEffect(line),'',emotion);
    assert.equal(request(line).body.text,`[${emotion}] ${words}`);
  }
});

test('只去掉独立效果标签，保留后面的表演指令、数值参数和音色', () => {
  for (const [label,effect,emotion] of [
    ['心声·发自内心地笑','inner','发自内心地笑'],
    ['电话·内心很紧张','phone','内心很紧张'],
    ['（内心）轻声','inner','轻声'],
    ['【内心】低声','inner','低声'],
    ['[phone] [whisper]','phone','[whisper]'],
    ['电话 轻声','phone','轻声'],
    ['平静，电话','phone','平静'],
    ['Inner Voice: calm','inner','calm'],
    ['over the phone · tense','phone','tense']
  ]) {
    const line = dialogue(label);
    assert.equal(lineEffect(line),effect,label);
    assert.deepEqual(voiceEffect(label),{effect,emotion});
    assert.deepEqual(request(line),request(dialogue(emotion)),label);
    assert.equal(line.emotion,label);
  }
  const body = request(dialogue('电话·0.9,0.65')).body;
  assert.equal(body.text,words);
  assert.equal(body.prosody.speed,0.9);
  assert.equal(body.temperature,0.65);
  assert.equal(body.reference_id,'voice-a');
});

test('旧预设裸内心、独立别名、包裹标记和电话强制效果仍有效', () => {
  const [legacy] = parseDialogue('“你好”<tts role="林遥" emotion="内心">你好</tts>',LEGACY_FORMATS[0]);
  assert.equal(lineEffect(legacy),'inner');
  assert.equal(request(legacy).body.text,'[calm] 你好');
  for (const [effect,labels] of [
    ['inner',['心声','内心独白','内心','心里话','独白','inner thought','InnerThoughts']],
    ['phone',['电话里','电话','通话','听筒','对讲机','on the phone','phone call','telephone','PHONE']]
  ]) for (const label of labels) assert.deepEqual(voiceEffect(label),{effect,emotion:'calm'});
  const text='《“你好”<tts>林遥|发自内心地笑|你好</tts>》';
  const [marked] = withMarks(text,parseDialogue(text),{phone:['《…》']});
  assert.equal(lineEffect(marked),'phone');
  assert.equal(request(marked).body.text,'[发自内心地笑] 你好');
  assert.equal(lineEffect({...legacy,effect:'phone'}),'phone');
});
