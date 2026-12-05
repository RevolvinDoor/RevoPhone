export const hasModelDirectory = engine => engine === 'fish' || engine === 'eleven';
export const validModelId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(id) && !id.includes('..');
export function selectableModel(engine, id, presets) {
  if (presets.includes(id)) return true;
  // This model requires a distinct dialogue WebSocket transport.
  return hasModelDirectory(engine) && validModelId(id) && !(engine === 'eleven' && id === 'eleven_v4_turbo');
}

export function directoryModels(engine, json) {
  const rows = engine === 'eleven' ? json : json?.data;
  if (!Array.isArray(rows)) throw Error('服务没有返回模型目录');
  return rows.flatMap(row => {
    if (engine === 'eleven' && row?.can_do_text_to_speech !== true) return [];
    const id = engine === 'eleven' ? row?.model_id : row?.id?.replace?.(/^fish-audio\//, '');
    return selectableModel(engine, id, []) ? [id] : [];
  });
}
