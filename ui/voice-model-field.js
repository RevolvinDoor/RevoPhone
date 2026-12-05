import {btn, esc, input} from './common.js';

export function voiceModelField(schema, selected, role = false) {
  const choices = schema.models.filter(row => row.supported).map(row => row.id);
  if (selected && !choices.includes(selected)) choices.push(selected);
  const hint = role ? '留空跟随引擎 · ' + schema.connection.model : '输入或选择模型 ID';
  return `<div data-voice-model>${input('model', selected, 'text', `list="voice-model-options" placeholder="${esc(hint)}" autocomplete="off"`)}
    ${btn('read-voice-models', '读取模型', 'secondary small')}
    <datalist id="voice-model-options">${choices.map(id => `<option value="${esc(id)}"></option>`).join('')}</datalist></div>`;
}

export async function readVoiceModels(button, api, engine, connection, notify) {
  const panel = button.closest('[data-voice-model]');
  button.disabled = true;
  try {
    const ids = await api.voiceModels(engine, connection);
    if (!panel.isConnected) return;
    const list = panel.querySelector('datalist');
    for (const id of ids) {
      if (![...list.options].some(option => option.value === id)) list.append(new Option(id, id));
    }
    const input = panel.querySelector('input');
    input.focus();
    try { input.showPicker?.(); } catch {}
    notify('读到 ' + ids.length + ' 个模型，可从输入框选择或手填');
  } catch (error) { if (panel.isConnected) notify(error.message, {error:true}); }
  finally { button.disabled = false; }
}
