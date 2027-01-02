import {englishPhotoTags} from './photo-tags.js';
export const facial = /(?:hair|eyes?|eyebrows?|eyelashes?|face|facial|head|ears?|horns?|bangs|braid|ponytail|pigtails|beard|lipstick|lips|makeup|mouth|teeth|fangs|头发|发色|瞳|眼睛|脸|面容|面貌|耳朵|[黑白红蓝绿金银紫粉棕灰长短]发)/i;

const fields = ['appearance', 'bodyBuild'];
const clean = s => typeof s === 'string' ? s.trim().slice(0, 1000) : '';
export function normalizeForm(raw) {
  const form = {};
  for (const key of fields) {
    const part = raw?.[key];
    const text = clean(part?.text), tags = englishPhotoTags(clean(part?.tags));
    if (text && tags && text !== '-' && !/[<>|｜]/.test(text + tags)) form[key] = {text, tags};
  }
  return form;
}

export function skinParts(item, layer) {
  const tags = (item.drawPrompt || '').split(',').map(t => t.trim()).filter(Boolean);
  return {
    appearance:{text:item.appearance, tags:tags.filter(t => facial.test(t)).join(', ')},
    bodyBuild:{text:item.bodyBuild, tags:tags.filter(t => !facial.test(t)).join(', ')},
    ...item.form, ...layer?.temporaryForm
  };
}

// Catalog fields remain the original design. Resolve overlays only on reads.
export function currentSkin(item, layer) {
  if (item?.category !== 'skin_suit' || (!item.form && !layer?.temporaryForm)) return item;
  const {appearance, bodyBuild} = skinParts(item, layer);
  return {...item, appearance:appearance.text, bodyBuild:bodyBuild.text,
    drawPrompt:[appearance.tags, bodyBuild.tags].filter(Boolean).join(', '),
    translatedBody: Boolean(item.form?.bodyBuild || layer?.temporaryForm?.bodyBuild)};
}

export function skinOwner(state, id) {
  for (const entity of [state.protagonist, ...state.targets]) {
    const layer = entity.livingMount.layers.find(l => l.kind === 'skin_suit' && l.itemId === id);
    if (layer) return {entity, layer};
  }
  return {};
}

export function changeSkin(state, {id, mode, patch, locks}, story = false) {
  const item = state.items.find(i => i.id === id && i.owned && i.category === 'skin_suit');
  const {entity, layer} = skinOwner(state, id);
  if (state.fusion?.conversions?.some(e => e.registered && e.itemId === id)) {
    if (story) return false;
    throw Error('融合转化装备保留原型，不能改写形态');
  }
  if (!item || ((story || mode === '临时') && !layer)) {
    if (story) return false;
    throw Error('皮躯或穿戴状态已变化，请重新打开衣柜');
  }
  if (!['持久','临时','还原','结束临时'].includes(mode)) return false;
  const before = JSON.stringify([item.form, layer?.temporaryForm, item.formLocks]);
  const parts = normalizeForm(patch);
  if (!story && fields.some(k => patch?.[k] && !parts[k])) throw Error('请填写形态描述和对应的英文短标签');
  if (!story && Array.isArray(locks)) item.formLocks = fields.filter(k => locks.includes(k));
  for (const key of fields) {
    if (story && (item.formLocks?.includes(key) || entity.statusLocks?.[key])) continue;
    if (mode === '还原') {
      if (item.form) delete item.form[key];
    } else if (mode !== '结束临时') {
      if (!parts[key]) continue;
      if (mode === '临时') {
        (layer.temporaryForm ||= {})[key] = parts[key];
        continue;
      }
      (item.form ||= {})[key] = parts[key];
    }
    if (layer?.temporaryForm) delete layer.temporaryForm[key];
  }
  if (!Object.keys(item.form || {}).length) delete item.form;
  if (layer && !Object.keys(layer.temporaryForm || {}).length) delete layer.temporaryForm;
  return before !== JSON.stringify([item.form, layer?.temporaryForm, item.formLocks]);
}

export function skinRule(state, ids) {
  const rows = [];
  for (const id of ids) {
    const item = state.items.find(i => i.id === id && i.owned && i.category === 'skin_suit');
    if (!item || state.fusion?.conversions?.some(e => e.registered && e.itemId === id)) continue;
    const {entity, layer} = skinOwner(state, id);
    if (!layer) continue;
    const {appearance, bodyBuild} = skinParts(item, layer);
    rows.push(JSON.stringify({id, 名称:item.name, 穿戴者:entity.name, 头部:appearance, 身材:bodyBuild,
      临时:Object.keys(layer.temporaryForm || {}), 锁定:item.formLocks || []}));
  }
  if (!rows.length) return '';
  return ['【皮躯当前形态，优先于原设计】', ...rows,
    '六列规则只用于人物。仅当剧情明确发生皮躯本身变形时，在同一 <xeno_update> 内另写七列形态行。仅皮躯变化也要输出闭合的状态块。不改穿戴者本体，不操作穿脱。每件一行：',
    '皮躯形态|物品id|持久或临时|头部完整描述|头部完整英文Tag|身材完整描述|身材完整英文Tag',
    '填实际id。默认持久，仅本次穿戴有效时填临时。未变化或锁定的部分两列都填 -。变化部分保留未变特征，用逗号分隔的英文短标签翻译全部新特征，删除过时词。只写该件，不含衣物或其他层。明确恢复原形时第三列填还原，临时变化结束填结束临时，剩余列填 -。'].join('\n');
}

export function readSkinRow(state, parts) {
  if (parts.length !== 7 || !state.enabled || !state.autoUpdateTag) return false;
  const [,id,mode,head,headTags,body,bodyTags] = parts;
  const patch = {};
  if (head !== '-' && headTags !== '-') patch.appearance = {text:head, tags:headTags};
  if (body !== '-' && bodyTags !== '-') patch.bodyBuild = {text:body, tags:bodyTags};
  if (['还原','结束临时'].includes(mode) && parts.slice(3).some(s => s !== '-')) return false;
  return changeSkin(state, {id, mode, patch}, true);
}
