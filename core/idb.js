// iPhone Safari (WebKit) drops IndexedDB connections, most often after the page sat in the background: the old
// connection then refuses every transaction ("Connection to Indexed Database server lost"). A fresh connection
// usually works again, so the stores reconnect once before giving up with this message.
export const LOST_MESSAGE = '浏览器断开了本地存储（iPhone 上页面在后台放久了常见），请刷新页面后再试';

/** Whether a failed transaction looks like a dropped connection rather than a full disk or a bad value. */
export function connectionLost(error) {
  if (!error) return false;
  if (['InvalidStateError', 'UnknownError', 'TransactionInactiveError'].includes(error.name)) return true;
  return /connection|closing|closed|server lost/i.test(String(error.message || ''));
}

export const lostError = cause => Object.assign(new Error(LOST_MESSAGE), {code: 'STORAGE_LOST', cause});

/** Try our schema first. A newer ST-iPhonie may have upgraded this shared DB. */
export async function openSharedDb(factory, name, version, stores, upgrade, blockedMessage) {
  const open = requested => new Promise((resolve, reject) => {
    const request = requested === undefined ? factory.open(name) : factory.open(name, requested);
    let blocked = false;
    request.onupgradeneeded = () => {
      // If the existing DB vanished during the retry, don't create an empty v1.
      if (blocked || requested === undefined) request.transaction.abort();
      else upgrade(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(Object.assign(new Error(blockedMessage), {code: 'STORAGE_BLOCKED'}));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      if (requested === undefined && stores.some(store => !db.objectStoreNames.contains(store))) {
        db.close();
        reject(Object.assign(new Error('当前本地资料库的表结构不兼容'), {code: 'STORAGE_SCHEMA'}));
        return;
      }
      resolve(db);
    };
  });
  try { return await open(version); }
  catch (error) {
    if (error?.name !== 'VersionError') throw error;
    return open();
  }
}
