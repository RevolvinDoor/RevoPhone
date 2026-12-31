// One complete history per caller-selected scope. Use a stable settlement ID, not a click ID.
// Only commit the returned history and its associated reward/item together, when applied is true.
const validKey = key => typeof key === 'string' && key.length > 0 && key.trim() === key;

function transaction(input) {
  const {scope, id, kind, amount, reverses} = input || {};
  if (!validKey(scope) || !validKey(id)) throw Error('点数归属和结算编号不能为空或带首尾空格');
  if (kind === 'reverse') {
    if (!validKey(reverses) || amount !== undefined) throw Error('冲正须引用原交易，不能指定金额');
    return {scope, id, kind, reverses};
  }
  if (!['credit', 'debit'].includes(kind) || reverses !== undefined) throw Error('点数交易类型无效');
  if (!Number.isSafeInteger(amount) || amount <= 0) throw Error('点数必须是安全范围内的正整数');
  return {scope, id, kind, amount};
}

export function settlePoints(history, input) {
  if (!Array.isArray(history)) throw Error('缺少点数交易记录');
  const next = transaction(input), receipts = new Map(), reversed = new Set();
  let balance = 0;
  function apply(row) {
    if (row.scope !== next.scope) throw Error('点数归属不一致');
    if (receipts.has(row.id)) throw Error('点数记录中有重复结算编号');
    let delta;
    if (row.kind === 'reverse') {
      const original = receipts.get(row.reverses);
      if (!original || original.kind === 'reverse' || reversed.has(row.reverses)) throw Error('找不到可冲正的原交易');
      reversed.add(row.reverses);
      delta = original.kind === 'credit' ? -original.amount : original.amount;
    } else {
      delta = row.kind === 'credit' ? row.amount : -row.amount;
    }
    if (balance + delta < 0) throw Error('点数不足');
    if (!Number.isSafeInteger(balance + delta)) throw Error('点数余额超出安全范围');
    balance += delta;
    receipts.set(row.id, row);
  }
  for (const row of history) apply(transaction(row));
  const prior = receipts.get(next.id);
  if (prior) {
    if (prior.kind !== next.kind || prior.amount !== next.amount || prior.reverses !== next.reverses) {
      throw Error('同一结算编号的交易内容不一致');
    }
    return {history, balance, applied: false};
  }
  apply(next);
  return {history: [...history, next], balance, applied: true};
}
