import test from 'node:test';
import assert from 'node:assert/strict';
import {TTSBackend} from '../core/backend.js';
import {writeBackup} from '../core/backup.js';
import {freshState} from '../core/state.js';

const fields = {artist:'画师串', positive:'固定正面', negative:'固定负面'};
// A cut at 4000 would split the final surrogate pair in the 4001-unit case.
const sample = length => 'a'.repeat(length - 2) + '🙂';
const style = length => ({id:'default',name:'边界画风',artist:sample(length),positive:sample(length),negative:sample(length)});

test('画风保存和恢复分别按 UTF-16 长度计数，3999 和 4000 均完整保留',async()=>{
  const api = new TTSBackend({settings:freshState()}).api();
  for (const length of [3999,4000]) {
    const input = style(length);
    const saved = api.saveStyle(input);
    for (const key of Object.keys(fields)) assert.equal(saved[key],input[key]);
    const settings = freshState();
    settings.draw.styles = [{...input,name:'备份画风'}];
    await api.importBackup(await writeBackup({settings}),{parts:['settings']});
    const restored = api.getState().draw.styles[0];
    assert.equal(restored.name,'备份画风');
    for (const key of Object.keys(fields)) assert.equal(restored[key],input[key]);
  }
});

test('任一画风字段达到 4001 时整次保存或恢复失败，其他字段、画风和备忘录均不写入',async()=>{
  let saves = 0, imports = 0;
  const backend = new TTSBackend({settings:freshState(),persist:()=>saves++,
    library:{importRows:async()=>{imports++;return {notes:1};}}});
  const api = backend.api(), before = backend.getSnapshot();
  for (const [key,label] of Object.entries(fields)) {
    const input = {...style(12),[key]:sample(4001)};
    const error = new RegExp('边界画风.*'+label+'.*4001.*本地.*4000.*UTF-16');
    assert.throws(()=>api.saveStyle(input),error);
    assert.equal(input[key],sample(4001));
    const settings = freshState();
    settings.draw.styles = [{...style(10),name:'另一画风'},{...input,id:'second'}];
    const file = await writeBackup({settings,library:{notes:[{id:'note',text:'测试'}]}});
    await assert.rejects(api.importBackup(file,{parts:['notes','settings'],replace:true}),error);
  }
  assert.deepEqual(backend.getSnapshot(),before);
  assert.equal(saves,0);
  assert.equal(imports,0);
});
