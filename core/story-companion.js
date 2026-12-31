// A single, manually maintained profile in the account's private local store.
// No card, chat, assistant thread or character route participates in its identity.
import {LIBRARY_LIMITS} from './library.js';
import {voiceDescriptor} from './xeno-voice.js';

const ID = 'profile', KIND = 'story-companion', VERSION = 1;
export {ID as COMPANION_PROFILE_ID};
export const COMPANION_IMAGES = ['image/jpeg','image/png','image/webp','image/avif'];
export const COMPANION_GROUPS = [
  ['基本资料', [
    ['name','姓名'], ['nickname','称呼或昵称'], ['playerName','对玩家的称呼'], ['age','年龄'],
    ['species','种族'], ['identity','身份',3], ['relationship','与玩家的关系',3]
  ]],
  ['性格与相处', [
    ['personality','性格',4], ['values','价值观',3], ['interests','爱好',3],
    ['speech','说话习惯',3], ['habits','行为习惯',3], ['emotions','情绪与表达方式',3]
  ]],
  ['固定外貌', [
    ['appearance','外貌概述',4], ['height','身高'], ['build','体型'], ['hairStyle','发型'],
    ['hairColor','发色'], ['eyes','瞳色'], ['features','五官',3], ['clothing','服装风格',3],
    ['marks','特殊特征',3], ['tags','固定英文绘图 Tag',5]
  ]],
  ['经历与能力', [
    ['background','背景与来历',5], ['abilities','能力',4], ['limits','限制',4], ['meeting','与玩家相识的经历',5]
  ]]
];

export function companionPicture(blob) {
  if (blob === null) return null;
  if (!COMPANION_IMAGES.includes(blob?.type) || !blob.size || blob.size > LIBRARY_LIMITS.photo)
    throw Error('请选择不超过 12 MB 的 PNG、JPEG、WebP 或 AVIF 图片');
  // Files arrive from the phone iframe. Copy only their immutable bytes, without file metadata.
  return Blob.prototype.slice.call(blob,0,blob.size,blob.type);
}

function profile(value) {
  const fields = {};
  for (const [, group] of COMPANION_GROUPS) {
    for (const [key] of group) {
      if (typeof value?.fields?.[key] !== 'string') throw Error('档案字段不完整，请重新读取');
      fields[key] = value.fields[key];
    }
  }
  if (!fields.name.trim()) throw Error('请填写剧情伴侣的姓名');
  if (!Array.isArray(value.custom)) throw Error('自定义字段格式无效');
  const custom = value.custom.map(row => {
    if (typeof row?.label !== 'string' || !row.label.trim() || typeof row.value !== 'string')
      throw Error('请填写自定义字段名称，或移除空白字段');
    return {label:row.label, value:row.value};
  });
  const voice = voiceDescriptor(value.voice);
  if (value.voice !== null && (!voice || voice.voice !== value.voice.voice || voice.model !== value.voice.model))
    throw Error('请核对音色引擎、音色 ID（最多 2000 字符）和模型（最多 120 字符）');
  return {fields, custom, voice, avatar:companionPicture(value.avatar), portrait:companionPicture(value.portrait)};
}

function checkRecord(row) {
  if (row.id !== ID || row.kind !== KIND || row.version !== VERSION || typeof row.revision !== 'string' || !row.revision)
    throw Error('无法识别当前剧情伴侣档案，已保留原记录');
}

export async function readCompanion(store) {
  return companionFromRow(await store.get(ID));
}

export function companionFromRow(row) {
  if (!row) return null;
  checkRecord(row);
  return {revision:row.revision, ...profile(row.profile)};
}

const conflict = () => Error('档案已在其他窗口更改，未覆盖。请先复制要保留的内容，再重新读取。');
export async function saveCompanion(store, draft, expected) {
  const next = {revision:crypto.randomUUID(), at:Date.now(), profile:profile(draft)};
  if (expected === null) {
    // Two first-time editors can both have seen an empty store. Only the creator succeeds.
    const saved = await store.ensure({id:ID, kind:KIND, version:VERSION, ...next});
    if (saved.revision !== next.revision) throw conflict();
  } else {
    await store.change(ID, row => {
      checkRecord(row);
      if (row.revision !== expected) throw conflict();
      Object.assign(row, next);
    });
  }
  return next.revision;
}
