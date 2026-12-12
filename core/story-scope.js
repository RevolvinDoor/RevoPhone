/** Stable storage identity, plus a visit number for work that must stop after A → B → A. */
export function storyKey(backend) {
  return JSON.stringify([backend.settings?.scope || '', backend.cardKey?.() || '', backend.activeChatKey || '']);
}
export function storyVisit(backend) {
  return JSON.stringify([storyKey(backend),backend.xenoChatEpoch || 0]);
}
export function sameVisit(backend, visit) {
  return !backend.closed && !backend.soulNavigating && !backend.deletedXenoChats?.has(backend.activeChatKey)
    && storyVisit(backend) === visit;
}
export function checkVisit(backend, visit) {
  if (!sameVisit(backend,visit)) throw Error('正文聊天已切换或删除，本次操作已取消');
}
