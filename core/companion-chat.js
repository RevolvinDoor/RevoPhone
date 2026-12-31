// One local conversation for the player. Its display history is never a model prompt.
import {storyVisit, checkVisit} from './story-scope.js';

const THREAD = 'private-chat', VERSION = 1;
const valid = value => typeof value === 'string' && value.trim().length > 0;
const changed = () => Error('草稿已在其他窗口更改，请先复制输入的内容，再重新打开私聊。');

function history(row) {
  if (!row) return [];
  if (row.id !== THREAD || row.kind !== THREAD || row.version !== VERSION || !Array.isArray(row.turns) ||
      row.turns.some(turn => !valid(turn?.id) || !valid(turn.source) || !valid(turn.label) ||
        !valid(turn.user) || !valid(turn.reply) || !Number.isFinite(turn.at)))
    throw Error('无法识别私聊记录，已保留原数据');
  return row.turns;
}

function draftOf(row, source) {
  if (!row) return {text:'', revision:null};
  if (row.kind !== 'private-draft' || row.version !== VERSION || row.source !== source ||
      typeof row.text !== 'string' || (row.revision !== null && !valid(row.revision)))
    throw Error('无法识别本段正文的草稿，已保留原数据');
  return {text:row.text, revision:row.revision};
}

export function openCompanionChat(owner, checkHost) {
  const store = owner.companionStore, visit = storyVisit(owner);
  const card = owner.cardKey(), chat = owner.activeChatKey;
  const session = owner.xenoChatRecords?.get(chat)?.sessionId;
  const file = chat.startsWith(card + '|') ? chat.slice(card.length + 1) : '';
  const identified = card && valid(session) && ((file && file !== 'default') || /^tt:(char:[^:]+:|group:).+/.test(chat));
  const source = identified ? JSON.stringify([card,chat,session]) : null;
  const draftId = 'private-draft:' + source;
  const label = source ? [owner.space.name, file || chat].filter(Boolean).join(' · ') : '';
  function check() {
    checkHost();
    checkVisit(owner,visit);
    if (store !== owner.companionStore || session !== owner.xenoChatRecords?.get(chat)?.sessionId)
      throw Error('正文会话已变化，请重新打开私聊');
  }
  function writable() {
    check();
    if (!source) throw Error('请先打开有明确编号的正文聊天');
  }
  async function read() {
    check();
    const docs = await store.getMany(source ? [THREAD,draftId] : [THREAD]);
    check();
    const turns = history(docs.get(THREAD));
    const draft = source ? draftOf(docs.get(draftId),source) : null;
    return {source, label, draft, turns:turns.map(({source:key,...turn})=>({...turn, here:key===source}))};
  }
  async function saveDraft(text, expected) {
    writable();
    if (typeof text !== 'string') throw Error('草稿内容无效');
    if (expected === null) await store.ensure({id:draftId,kind:'private-draft',version:VERSION,source,text:'',revision:null});
    const row = await store.change(draftId, current => {
      writable();
      if (draftOf(current,source).revision !== expected) throw changed();
      Object.assign(current,{text,revision:crypto.randomUUID(),at:Date.now()});
    });
    check();
    return draftOf(row,source);
  }

  // Host-only handoff for a later explicit reply. The saved draft revision identifies
  // one turn. A stale or repeated completion cannot append twice or erase newer input.
  async function prepare(expected) {
    writable();
    const docs = await store.getMany([THREAD,draftId]);
    const draft = draftOf(docs.get(draftId),source);
    if (!valid(expected) || draft.revision !== expected || !valid(draft.text)) throw changed();
    const messages = history(docs.get(THREAD)).filter(turn=>turn.source===source).flatMap(turn=>[
      {role:'user',content:turn.user}, {role:'assistant',content:turn.reply}
    ]);
    messages.push({role:'user',content:draft.text});
    writable();
    return {messages, async commit(reply) {
      writable();
      if (!valid(reply)) throw Error('回复为空，未写入私聊');
      await store.ensure({id:THREAD,kind:THREAD,version:VERSION,turns:[]});
      const result = await store.changeRelated(THREAD,[draftId],(thread,related)=>{
        writable();
        const current = related.get(draftId), turns = history(thread);
        if (draftOf(current,source).revision !== expected || current.text !== draft.text ||
            turns.some(turn=>turn.id===expected)) throw changed();
        const at = Date.now();
        turns.push({id:expected,source,label,at,user:draft.text,reply});
        thread.at = at;
        Object.assign(current,{text:'',revision:crypto.randomUUID(),at});
        return draftOf(current,source);
      });
      check();
      return result;
    }};
  }
  return {read,saveDraft,prepare};
}
