import {checkVisit, sameVisit, storyVisit} from './story-scope.js';
import {instanceKey, setSoulWear, validInstance} from './soul-wear.js';
import {settlePoints} from './soul-points.js';
import {databaseOn} from './character-database.js';

const kind = 'soul-commissions';
const validId = id => typeof id === 'string' && id.length > 0 && id.trim() === id;
const text = value => typeof value === 'string' ? value.trim() : '';

// The catalog is shared across chats. Include archived receipts, but never
// expose another chat's ledger to the page that requested a catalog change.
export async function redeemedSkinKeys(backend) {
  const keys = new Set();
  for (const doc of await backend.apps.list(kind)) {
    for (const r of doc.history) {
      if (r.kind === 'debit' && validInstance(r.instanceId)) keys.add(instanceKey(r.itemId, r.instanceId));
    }
  }
  return keys;
}

// Block new checkouts during the read and the actual change. The IndexedDB
// read queues behind any debit transaction already writing its receipt.
const catalogBusy = new WeakSet();
export async function guardSoulCatalog(backend, apply) {
  if (catalogBusy.has(backend)) throw Error('正在恢复设置或核对商品，请稍后重试');
  catalogBusy.add(backend);
  try {
    const keys = backend.settings.xeno.items.some(i => validInstance(i.instanceId))
      ? await redeemedSkinKeys(backend) : new Set();
    return await apply(keys);
  } finally {
    catalogBusy.delete(backend);
  }
}

export function restoreSoulCatalog(backend, apply) {
  return guardSoulCatalog(backend, keys => {
    if (backend.settings.xeno.items.some(i => keys.has(instanceKey(i.id, i.instanceId))))
      throw Error('恢复设置会移除本机已兑换皮躯的商品编号。请取消勾选「设置、预设和角色音色」后再恢复其他内容。');
    return apply();
  });
}

// Never copy the balance to a renamed file, or let the local story fallback
// authenticate a new file with the same name. Preserve the conflict across saves.
export async function soulFileOrigin(apps, chatKey, file, fallback) {
  if (file?.sessionId) return file.soulOrigin ?? file.chatKey ?? '';
  if (fallback.soulOrigin !== undefined) return fallback.soulOrigin;
  const ledger = await apps.get(kind + ':' + chatKey).catch(() => true);
  return ledger ? '' : chatKey;
}

// Keep all receipts on explicit file deletion, but do not automatically reactivate
// them if a copy of the deleted file (including its metadata) is later imported.
export async function archiveSoulLedger(apps, chatKey, record) {
  if (!record?.sessionId || record.chatKey !== chatKey || record.soulOrigin !== undefined) return;
  const id = kind + ':' + chatKey;
  if (await apps.get(id)) await apps.change(id, doc => {
    if (doc.kind === kind && doc.chatKey === chatKey && doc.sessionId === record.sessionId) doc.archived = true;
  });
}

function terms({id, title, description, publisher, reward} = {}) {
  if (!validId(id) || !text(title)) throw Error('委托需要固定编号和名称');
  if (!Number.isSafeInteger(reward) || reward <= 0) throw Error('委托奖励必须是安全范围内的正整数');
  return {id, title:text(title), description:text(description), publisher:text(publisher), reward};
}

// Capture the visit when opening the task list, never when a delayed confirmation resolves.
// This local document is independent of floor snapshots and the ordinary wallet.
function openLedger(backend, loading = false) {
  const {apps, activeChatKey:chatKey} = backend, visit = storyVisit(backend);
  const card = backend.cardKey(), sessionId = backend.xenoChatRecords?.get(chatKey)?.sessionId;
  const local = chatKey?.startsWith(card + '|') && chatKey.slice(card.length + 1);
  if (!card || !validId(chatKey) || !validId(sessionId) ||
      ((!local || local === 'default') && !/^tt:(char:[^:]+:|group:).+/.test(chatKey))) {
    throw Error('请先打开有明确编号的正文聊天');
  }
  const id = kind + ':' + chatKey;
  const empty = {id, kind, chatKey, sessionId, at:0, tasks:[], history:[], balance:0};
  const current = () => (loading
    ? !backend.closed && !backend.deletedXenoChats?.has(chatKey) && storyVisit(backend) === visit
    : sameVisit(backend, visit)) && backend.apps === apps &&
    backend.xenoChatRecords?.get(chatKey)?.sessionId === sessionId;
  function check() {
    if (!loading) checkVisit(backend, visit);
    if (!current()) throw Error('原聊天记录已变化，请重新打开委托');
    const origin = backend.xenoChatRecords.get(chatKey).soulOrigin;
    if (origin !== undefined && origin !== chatKey)
      throw Error('聊天文件与原委托记录不一致，可能已改名、复制或缺少标识。请打开原聊天，原账本已保留。');
  }
  check();

  // A reused filename or restored session must not silently adopt or reset another ledger.
  function validate(doc) {
    if (doc.id !== id || doc.kind !== kind || doc.chatKey !== chatKey || doc.sessionId !== sessionId)
      throw Error('委托记录与当前聊天不一致，请核对原存档');
    if (doc.archived) throw Error('原聊天已删除，委托和点数已封存，不能通过副本恢复。');
    const tasks = new Map(doc.tasks.map(t => [t.id, t]));
    if (tasks.size !== doc.tasks.length || !Array.isArray(doc.history)) throw Error('委托记录异常');
    const completed = new Map(), entitlements = new Map(), ids = new Set();
    let total = 0;
    for (const receipt of doc.history) {
      if (!validId(receipt.id) || ids.has(receipt.id) || receipt.scope !== chatKey ||
          !Number.isSafeInteger(receipt.amount) || receipt.amount <= 0) throw Error('点数收据异常');
      ids.add(receipt.id);
      if (receipt.kind === 'credit') {
        const task = tasks.get(receipt.id);
        if (!task || task.acceptedAt === null || task.reward !== receipt.amount) throw Error('委托收据异常');
        completed.set(receipt.id, receipt.completedAt);
        total += receipt.amount;
      } else if (receipt.kind === 'debit') {
        const key = instanceKey(receipt.itemId, receipt.instanceId);
        if (!validId(receipt.itemId) || !validInstance(receipt.id) || entitlements.has(key) || tasks.has(receipt.id) ||
            (receipt.instanceId !== undefined && !validInstance(receipt.instanceId)) ||
            !Number.isSafeInteger(receipt.redeemedAt)) throw Error('兑换收据异常');
        // The debit receipt itself grants the item in this chat. No second ownership flag.
        entitlements.set(key, receipt);
        total -= receipt.amount;
      } else throw Error('点数收据类型异常');
      if (!Number.isSafeInteger(total) || total < 0) throw Error('点数流水异常');
    }
    if (doc.balance !== total) throw Error('委托点数与收据不一致');
    return {tasks, completed, entitlements};
  }

  async function change(update) {
    check();
    let applied;
    const saved = await apps.change(id, doc => {
      check();
      applied = update(doc, validate(doc));
      if (applied) doc.at = Date.now();
    });
    // The transaction may have committed to A while the user moved to B.
    if (!current()) throw Error('聊天已变化，请回到原聊天核对委托记录');
    return {chatKey, applied, balance:saved.balance};
  }

  async function read() {
    check();
    const doc = await apps.get(id) ?? empty;
    check();
    return {doc, ...validate(doc)};
  }
  if (loading) return {current, read};
  return {chatKey, current, check, read, change, ensure:()=>apps.ensure(empty)};
}

export function openSoulCommissions(backend) {
  const {chatKey, current, check, read, change, ensure} = openLedger(backend);
  async function insert(input, pending, guard) {
    check();
    guard?.();
    const task = terms(input);
    await ensure();
    return change((doc, {tasks}) => {
      guard?.();
      const old = tasks.get(task.id);
      if (old) {
        if (Object.keys(task).some(k => old[k] !== task[k])) throw Error('同一编号的委托内容已变化');
        return false;
      }
      if (doc.history.some(r => r.id === task.id)) throw Error('委托编号与已有收据冲突');
      doc.tasks.push({...task, acceptedAt:pending ? null : Date.now()});
      return true;
    });
  }
  return {
    current,
    async read() {
      const {doc, completed, entitlements} = await read();
      const available = [], active = [], history = [];
      for (const task of doc.tasks) {
        if (completed.has(task.id)) history.push({...task, completedAt:completed.get(task.id)});
        else if (task.acceptedAt === null) available.push(task);
        else active.push(task);
      }
      const missing = [...entitlements.values()].filter(r => !validInstance(r.instanceId) ||
        !backend.settings.xeno.items.some(i => i.id === r.itemId && i.instanceId === r.instanceId && i.category === 'skin_suit'));
      return {chatKey, balance:doc.balance, available, active, history, missingSkins:missing.length};
    },
    accept:input => insert(input, false),
    addAvailable:(input, guard) => insert(input, true, guard),
    take(taskId) {
      return change((doc, {tasks}) => {
        const task = tasks.get(taskId);
        if (!task) throw Error('该委托已不存在');
        if (task.acceptedAt !== null) return false;
        task.acceptedAt = Date.now();
        return true;
      });
    },
    // A single explicit player action. Never take a reward amount from the claim request.
    confirmAndClaim(taskId) {
      return change((doc, {tasks}) => {
        const task = tasks.get(taskId);
        if (!task || task.acceptedAt === null) throw Error('请先接取该委托');
        const result = settlePoints(doc.history, {scope:chatKey, id:taskId, kind:'credit', amount:task.reward});
        if (!result.applied) return false;
        doc.history.push({...result.history.at(-1), completedAt:Date.now()});
        doc.balance = result.balance;
        return true;
      });
    }
  };
}

// Resolve before merging the incoming session. Unknown sessions and unreadable
// ledgers keep the ordinary shop usable but confer no local access.
export async function loadSoulWear(backend, xeno, record) {
  setSoulWear(backend);
  setSoulWear(xeno);
  if (!record || record.chatKey !== backend.activeChatKey || !record.sessionId ||
      backend.xenoChatRecords?.get(record.chatKey)?.sessionId !== record.sessionId ||
      !xeno.items.some(item => validInstance(item.instanceId))) return;
  try {
    const ledger = openLedger(backend, true);
    const {entitlements} = await ledger.read();
    if (ledger.current()) {
      setSoulWear(backend, ledger.current, entitlements);
      setSoulWear(xeno, ledger.current, entitlements);
    }
  } catch (error) {
    backend.reportDiagnostic?.('Soul 兑换记录', error);
  }
}

// Only the backend chooses the offer. Keep the confirmation bound to the original
// visit, item instance and catalog price, including while waiting for IndexedDB.
export async function quoteSoulRedemption(backend, itemId, instanceId) {
  const shop = openSoulRedemptions(backend, offer);
  const catalog = backend.soulCatalog;
  function offer() {
    if (catalogBusy.has(backend)) throw Error('正在恢复设置或核对商品，请稍后重新报价');
    catalog?.check();
    if (databaseOn(backend)) throw Error('请在本地角色存储模式下兑换');
    const matches = backend.settings.xeno.items.filter(i => i.id === itemId || (instanceId && i.instanceId === instanceId));
    const item = matches[0];
    if (!validId(itemId) || (instanceId !== undefined && !validInstance(instanceId)) || matches.length !== 1 ||
        item.id !== itemId || item.instanceId !== instanceId || item.category !== 'skin_suit' ||
        item.listed !== true || item.owned !== false) throw Error('请重新选择已上架且未持有的皮躯');
    if (item.price === 0) throw Error('零价商品请直接在商城免费购买');
    if (!Number.isSafeInteger(item.price) || item.price < 0 || item.price > 999999) throw Error('商品标价异常');
    return {id:itemId, instanceId, owned:false, points:item.price, name:item.name};
  }
  const {points, name} = offer();
  const legacy = instanceId === undefined;
  if (legacy) {
    if (!catalog) throw Error('无法确认商品编号已保存，请重新打开商城');
    // Assign once, on demand. Never reconstruct an old grant from a name or catalog ID.
    const next = backend.getState();
    instanceId = crypto.randomUUID();
    next.xeno.items.find(i => i.id === itemId).instanceId = instanceId;
    backend.save(next);
  }
  // A failed write may leave the candidate UUID in memory. Verify on retries too.
  if (catalog) await catalog.verify(itemId, instanceId, legacy);
  const {chatKey, balance, entitlements} = await shop.read();
  const latest = offer();
  if (latest.points !== points || latest.name !== name) throw Error('商品已变化，请重新报价');
  if (entitlements.some(r => r.itemId === itemId && r.instanceId === instanceId)) throw Error('本聊天已兑换该皮躯');
  return Object.freeze({chatKey, itemId, instanceId, name, points, balance,
    confirm:() => shop.redeem({itemId, instanceId, points, name})});
}

// Internal transaction primitive. The UI receives only the bound confirmation above.
export function openSoulRedemptions(backend, offerFor) {
  const {chatKey, read, change, check, current} = openLedger(backend);
  return {
    async read() {
      const {doc, entitlements} = await read();
      return {chatKey, balance:doc.balance, entitlements:[...entitlements.values()]};
    },
    async redeem({itemId, instanceId, points, name} = {}) {
      check();
      if (!validId(itemId) || !validInstance(instanceId)) throw Error('请指定固定的单品编号和实例');
      if (!Number.isSafeInteger(points) || points <= 0) throw Error('兑换点数必须是安全范围内的正整数');
      try {
        let grants;
        const saved = await change((doc, {tasks, entitlements}) => {
          grants = entitlements;
          if (entitlements.has(instanceKey(itemId, instanceId))) return false;
          const offer = offerFor?.(itemId);
          if (offer?.id !== itemId || offer.instanceId !== instanceId || offer.points !== points || offer.name !== name || offer.owned !== false)
            throw Error('兑换条件已变化或已全局持有，请核对单品并重新报价');
          check();
          const result = settlePoints(doc.history, {scope:chatKey, id:crypto.randomUUID(), kind:'debit', amount:points});
          const receipt = result.history.at(-1);
          if (!result.applied || tasks.has(receipt.id)) throw Error('兑换收据编号冲突');
          const grant = {...receipt, itemId, instanceId, redeemedAt:Date.now()};
          doc.history.push(grant);
          entitlements.set(instanceKey(itemId, instanceId), grant);
          doc.balance = result.balance;
          return true;
        });
        // Publish the validated receipt view only after transaction completion.
        if (current()) {
          setSoulWear(backend, current, grants);
          setSoulWear(backend.settings.xeno, current, grants);
        }
        return saved;
      } catch (error) {
        if (error.code === 'MISSING') throw Error('当前聊天尚无点数记录，点数不足');
        throw error;
      }
    }
  };
}
