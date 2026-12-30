import {chatContacts} from './chat.js';

// Legacy posts have no audience. A malformed restriction must never become public.
export const publicMoment = post => !!post && !Object.hasOwn(post,'audience');
const valid = s => typeof s === 'string' && s.length > 0 && s === s.trim();
const modes = ['only','except','self'];

export function cleanAudience(value) {
  const {mode,chatKey,sessionId,members} = value || {};
  if (!modes.includes(mode) || !valid(chatKey) || !valid(sessionId) || !Array.isArray(members) ||
      (mode === 'self' ? members.length !== 0 : !members.length)) throw Error('请核对朋友圈可见范围');
  return {mode,chatKey,sessionId,members:members.map(({key,name})=>{
    if (!valid(name) || !valid(key) || !/^(role|manual):.+/.test(key)) throw Error('朋友圈可见范围中的联系人无效');
    return {key,name};
  })};
}

function session(backend) {
  const key = backend.activeChatKey;
  if (!key || key === backend.cardKey()+'|default' || backend.soulNavigating || backend.deletedXenoChats?.has(key)) return '';
  return backend.xenoChatRecords?.get(key)?.sessionId || '';
}

export function inMomentChat(backend,post) {
  if (publicMoment(post)) return true;
  const a = post?.audience;
  return !!a && post.author === 'me' && post.space === backend.cardKey() &&
    a.chatKey === backend.activeChatKey && !!a.sessionId && a.sessionId === session(backend);
}

// Accepted Soul contacts are normal routes. Never resolve by alias, nickname or voice similarity.
export function momentReaders(backend) {
  if (!session(backend)) return [];
  const state = backend.cardState(), {routes,chat} = state, crowd = chatContacts(state,backend.here());
  const readers = [];
  for (const {name,source,id,persona} of crowd) {
    if (!valid(name) || name === 'me' || name.length > 40) continue;
    const roles = routes.filter(r=>r.name===name), manual = chat.contacts.filter(c=>c.name===name);
    if (roles.length + manual.length !== 1) continue;
    const key = source === 'role' ? roles[0]?.id : manual[0]?.id;
    if (!valid(key) || (source === 'manual' && key!==id)) continue;
    readers.push({key:source+':'+key,name,persona});
  }
  return readers.filter(r=>readers.filter(other=>other.key===r.key).length===1);
}

export function audienceOptions(backend) {
  return {available:!!session(backend), members:momentReaders(backend).map(({key,name})=>({key,name}))};
}

export function makeAudience(backend, choice) {
  const value = cleanAudience({...choice,chatKey:backend.activeChatKey,sessionId:session(backend)});
  const current = momentReaders(backend);
  if (value.members.some(m=>!current.some(c=>m.key===c.key && m.name===c.name)))
    throw Error('联系人已变化，请重新选择可见范围');
  return value;
}

export function allowsReader(audience, reader) {
  if (!reader?.key || !Array.isArray(audience?.members) || !audience.members.length) return false;
  const {key,name} = reader;
  if (audience.mode === 'only') return audience.members.some(m=>m.key===key && m.name===name);
  // A renamed excluded role and a replacement with the same name both stay excluded.
  return audience.mode === 'except' && !audience.members.some(m=>m.key===key || m.name===name);
}
