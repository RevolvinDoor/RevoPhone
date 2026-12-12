export class MemoryStore {
  rows = new Map();
  async list(kind) { return structuredClone([...this.rows.values()].filter(row => !kind || row.kind === kind)); }
  async get(id) { return structuredClone(this.rows.get(id) || null); }
  async put(rows) { for (const row of rows) this.rows.set(row.id, structuredClone(row)); return structuredClone(rows); }
  async ensure(doc) { if (!this.rows.has(doc.id)) this.rows.set(doc.id, structuredClone(doc)); return this.get(doc.id); }
  async change(id, fn) {
    const row = structuredClone(this.rows.get(id));
    if (!row) throw Error('这条内容已经不在了');
    fn(row); this.rows.set(id, row); return structuredClone(row);
  }
  async remove(id) { this.rows.delete(id); return true; }
  async removeMany(ids) { ids.forEach(id => this.rows.delete(id)); return true; }
}

// A small asynchronous IndexedDB surface: exercise the real ChatStore serializer and transactions.
export function memoryIDB() {
  const rows = new Map();
  const db = {close() {}, createObjectStore: () => ({createIndex() {}}), transaction() {
    let pending = 0, ended = false;
    const tx = {abort() {ended = true; queueMicrotask(() => tx.onabort?.());}};
    const complete = () => {if (!pending && !ended) {ended = true; tx.oncomplete?.();}};
    const request = action => {
      const req = {}; pending++;
      queueMicrotask(() => {
        try {req.result = structuredClone(action()); req.onsuccess?.();}
        catch (error) {tx.error = error; tx.abort();}
        pending--; queueMicrotask(complete);
      });
      return req;
    };
    const store = {
      get: key => request(() => rows.get(JSON.stringify(key))),
      put: row => request(() => {rows.set(JSON.stringify([row.scope, row.id]), structuredClone(row)); return row.id;}),
      delete: key => request(() => rows.delete(JSON.stringify(key))),
      clear: () => request(() => rows.clear()),
      index: () => ({getAll: scope => request(() => [...rows.values()].filter(r => r.scope === scope))})
    };
    tx.objectStore = () => store; queueMicrotask(complete); return tx;
  }};
  return {open() {const req = {}; queueMicrotask(() => {req.result = db; req.onupgradeneeded?.(); req.onsuccess?.();}); return req;}};
}
