import {storyVisit, checkVisit} from './story-scope.js';

// Capture the exact story session once. A file name alone may be reused.
export function companionScope(owner, checkHost) {
  const store = owner.companionStore, visit = storyVisit(owner);
  const card = owner.cardKey(), chat = owner.activeChatKey;
  const session = owner.xenoChatRecords?.get(chat)?.sessionId;
  const file = chat.startsWith(card + '|') ? chat.slice(card.length + 1) : '';
  const identified = card && typeof session === 'string' && session.trim() && ((file && file !== 'default') || /^tt:(char:[^:]+:|group:).+/.test(chat));
  const source = identified ? JSON.stringify([card,chat,session]) : null;
  const label = source ? [owner.space.name, file || chat].filter(Boolean).join(' · ') : '';
  function check() {
    checkHost();
    checkVisit(owner,visit);
    if (store !== owner.companionStore || session !== owner.xenoChatRecords?.get(chat)?.sessionId)
      throw Error('正文会话已变化，请重新打开');
  }
  return {store,source,label,check};
}
