import {companionScope} from './companion-scope.js';
import {memoryKey} from './companion-extract.js';

export const MEMORY_TYPES = Object.freeze({
  preference:'长期偏好', goal:'长期目标', shared:'共同经历', story:'剧情专属'
});
const valid = value => typeof value === 'string' && value.trim().length > 0;
const conflict = () => Error('这条记忆已被修改或删除。请先复制需要保留的内容，再返回列表重新读取。');

export const AUTO_ID = 'companion-auto-memory';
export function autoSetting(row) {
  if (!row) return {enabled:false,revision:null};
  if (row.kind !== AUTO_ID || typeof row.enabled !== 'boolean' ||
      !(valid(row.revision) || (row.revision === null && !row.enabled)))
    throw Error('无法读取自动记忆设置');
  return {enabled:row.enabled,revision:row.revision};
}

function book(story, source) {
  if (story && !source) throw Error('请先打开可识别的正文聊天');
  const scope = story ? source : 'personal';
  const id = 'companion-memory:' + scope;
  function entries(doc) {
    const seen = new Set();
    if (doc.id !== id || doc.kind !== 'companion-memory' || doc.version !== 1 || doc.source !== scope ||
      !Array.isArray(doc.entries) || doc.entries.some(row => {
        if (!valid(row?.id) || seen.has(row.id) || !valid(row.revision) || !valid(row.text) ||
            (row.origin !== 'manual' && !(row.origin === 'auto' && valid(row.turnId) &&
              valid(row.fingerprint) && (story ? Number.isSafeInteger(row.floor) && row.floor >= 0 : row.floor === null))) ||
            !valid(row.type) || !Object.hasOwn(MEMORY_TYPES,row.type) ||
            (row.type === 'story') !== story || (story && !valid(row.label)) ||
            !Number.isFinite(row.createdAt) || !Number.isFinite(row.updatedAt)) return true;
        seen.add(row.id);
        return false;
      })) throw Error('无法识别这份记忆，保留原记录，未做更改');
    return doc.entries;
  }
  return {id,scope,entries};
}

export const ATTACH_LIMIT = 3, ATTACH_LENGTH = 400;

// Private per-window choices. A caller can select an offered token, never supply
// arbitrary memory text, a document key or another story's identity.
export function memoryPicker(store,source,check) {
  const offered = new Map();
  const stale = () => Error('所选记忆已更改、删除或失效，请重新选择');
  async function choices() {
    check();
    offered.clear();
    const books = [book(true,source),book(false,source)];
    const docs = await store.getMany(books.map(b=>b.id));
    check();
    return books.flatMap(target => {
      const doc = docs.get(target.id);
      if (!doc) return [];
      return target.entries(doc).sort((a,b)=>b.updatedAt-a.updatedAt).map(row=>{
        const {type,origin,floor,updatedAt,text} = row;
        if (text.length > ATTACH_LENGTH) return {type,origin,floor,updatedAt};
        const token = crypto.randomUUID();
        offered.set(token,{target,row});
        return {token,type,origin,floor,updatedAt,text};
      });
    });
  }
  function take(tokens) {
    check();
    if (!Array.isArray(tokens) || tokens.length > ATTACH_LIMIT || new Set(tokens).size !== tokens.length)
      throw stale();
    const picks = Array.from(tokens,token=>offered.get(token));
    offered.clear();
    if (picks.some(item=>!item)) throw stale();
    const ids = [...new Set(picks.map(p=>p.target.id))];
    function resolve(docs) {
      return picks.map(({target,row})=>{
        const doc = docs.get(target.id);
        const live = doc && target.entries(doc).find(r=>r.id === row.id);
        if (!live || live.revision !== row.revision || live.type !== row.type || live.text !== row.text ||
            live.origin !== row.origin || live.floor !== row.floor || live.updatedAt !== row.updatedAt) throw stale();
        return {类别:MEMORY_TYPES[live.type],内容:live.text};
      });
    }
    return {ids,resolve};
  }
  return {choices,take};
}

// Personal memories and each story have independent documents in the companion's
// account-local store. Callers can choose a category, never a different story ID.
export function openCompanionMemory(owner,checkHost) {
  const {store,source,label,check} = companionScope(owner,checkHost);
  async function read(story) {
    check();
    const {id,entries} = book(story,source);
    const doc = await store.get(id);
    check();
    return doc ? entries(doc).sort((a,b) => b.updatedAt - a.updatedAt) : [];
  }

  async function change(type, expected, value, remove = false) {
    if (!valid(type) || !Object.hasOwn(MEMORY_TYPES,type)) throw Error('请选择记忆来源');
    if (!remove && !valid(value)) throw Error('请填写记忆内容');
    check();
    const story = type === 'story', {id,scope,entries} = book(story,source);
    const create = !remove && expected === null;
    const target = expected?.id, revision = expected?.revision;
    if (!create && (!valid(target) || !valid(revision))) throw conflict();
    if (create) await store.ensure({id,kind:'companion-memory',version:1,source:scope,entries:[]});
    await store.change(id,doc => {
      check();
      const rows = entries(doc), now = Date.now();
      if (create) {
        rows.push({id:crypto.randomUUID(),revision:crypto.randomUUID(),origin:'manual',type,
          label:story ? label : '',text:value.trim(),createdAt:now,updatedAt:now});
        return;
      }
      const index = rows.findIndex(row => row.id === target);
      const current = rows[index];
      if (!current || current.revision !== revision || current.type !== type) throw conflict();
      if (remove) {
        if (current.origin === 'auto') (doc.dismissed ??= []).push(current.fingerprint);
        rows.splice(index,1);
      } else Object.assign(current,{text:value.trim(),revision:crypto.randomUUID(),updatedAt:now});
    });
  }
  async function setting() {
    check();
    const row = await store.get(AUTO_ID);
    check();
    return autoSetting(row);
  }
  async function setAuto(enabled,revision) {
    check();
    if (revision === null) await store.ensure({id:AUTO_ID,kind:AUTO_ID,enabled:false,revision:null});
    const row = await store.change(AUTO_ID,current => {
      check();
      if (autoSetting(current).revision !== revision) throw Error('自动记忆设置已变化，请重新读取');
      Object.assign(current,{enabled:enabled === true,revision:crypto.randomUUID()});
    });
    return autoSetting(row);
  }
  return Object.freeze({label,read,check,setting,setAuto,
    add:(type,text) => change(type,null,text),
    edit:(row,text) => change(row.type,row,text),
    remove:row => change(row.type,row,null,true)
  });
}

// Keep the original comparison key across edits. After deletion retain only a
// digest so re-attaching a floor cannot silently recreate a dismissed memory.
async function fingerprint(text) {
  const bytes = new TextEncoder().encode(memoryKey(text));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('');
}

// Host-only, after the chat transaction succeeds. An optional memory failure
// must not roll back the reply or prompt another paid request.
export async function rememberTurn(owner,guard,revision,turnId,chosen) {
  guard();
  const {store,source,label,check} = companionScope(owner,guard);
  if (!source || !valid(revision) || !chosen.length || chosen.length > 2) return 0;
  const additions = await Promise.all(chosen.map(async item => ({
    item, target:book(item.type === 'story',source), hash:await fingerprint(item.text)
  })));
  return store.changeRelated(AUTO_ID,additions.map(a=>a.target.id),(setting,docs)=>{
    check();
    if (!autoSetting(setting).enabled || setting.revision !== revision) return 0;
    let count = 0;
    const now = Date.now();
    for (const {item,target,hash} of additions) {
      const {id,scope,entries} = target;
      const doc = docs.get(id) || {id,kind:'companion-memory',version:1,source:scope,entries:[]};
      const rows = entries(doc);
      if (doc.dismissed?.includes(hash) || rows.some(r => r.fingerprint === hash ||
          memoryKey(r.text) === memoryKey(item.text))) continue;
      rows.push({...item,id:crypto.randomUUID(),revision:crypto.randomUUID(),origin:'auto',turnId,
        label:item.type === 'story' ? label : '',fingerprint:hash,createdAt:now,updatedAt:now});
      docs.set(id,doc);
      count++;
    }
    return count;
  });
}
