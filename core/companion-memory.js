import {companionScope} from './companion-scope.js';

export const MEMORY_TYPES = Object.freeze({
  preference:'长期偏好', goal:'长期目标', shared:'共同经历', story:'剧情专属'
});
const valid = value => typeof value === 'string' && value.trim().length > 0;
const conflict = () => Error('这条记忆已被修改或删除。请先复制需要保留的内容，再返回列表重新读取。');

// Personal memories and each story have independent documents in the companion's
// account-local store. Callers can choose a category, never a different story ID.
export function openCompanionMemory(owner,checkHost) {
  const {store,source,label,check} = companionScope(owner,checkHost);
  function book(story) {
    check();
    if (story && !source) throw Error('请先打开可识别的正文聊天');
    const scope = story ? source : 'personal';
    const id = 'companion-memory:' + scope;
    function entries(doc) {
      const seen = new Set();
      if (doc.id !== id || doc.kind !== 'companion-memory' || doc.version !== 1 || doc.source !== scope ||
        !Array.isArray(doc.entries) || doc.entries.some(row => {
          if (!valid(row?.id) || seen.has(row.id) || !valid(row.revision) || !valid(row.text) ||
              row.origin !== 'manual' || !valid(row.type) || !Object.hasOwn(MEMORY_TYPES,row.type) ||
              (row.type === 'story') !== story || (story && !valid(row.label)) ||
              !Number.isFinite(row.createdAt) || !Number.isFinite(row.updatedAt)) return true;
          seen.add(row.id);
          return false;
        })) throw Error('无法识别这份记忆，保留原记录，未做更改');
      return doc.entries;
    }
    return {id,scope,entries};
  }

  async function read(story) {
    const {id,entries} = book(story);
    const doc = await store.get(id);
    check();
    return doc ? entries(doc).sort((a,b) => b.updatedAt - a.updatedAt) : [];
  }

  async function change(type, expected, value, remove = false) {
    if (!valid(type) || !Object.hasOwn(MEMORY_TYPES,type)) throw Error('请选择记忆来源');
    if (!remove && !valid(value)) throw Error('请填写记忆内容');
    const story = type === 'story', {id,scope,entries} = book(story);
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
      if (remove) rows.splice(index,1);
      else Object.assign(current,{text:value.trim(),revision:crypto.randomUUID(),updatedAt:now});
    });
  }
  return Object.freeze({label,read,check,
    add:(type,text) => change(type,null,text),
    edit:(row,text) => change(row.type,row,text),
    remove:row => change(row.type,row,null,true)
  });
}
