import test from 'node:test';
import assert from 'node:assert/strict';
import {settlePoints} from '../core/soul-points.js';

const reward = {scope: 'A', id: 'task:1', kind: 'credit', amount: 10};
const spend = {scope: 'A', id: 'order:1', kind: 'debit', amount: 7};
const undo = {scope: 'A', id: 'fix:1', kind: 'reverse', reverses: spend.id};

test('显式归属互不串账，同一结算重放无副作用，同号异值拒绝', () => {
  const a = settlePoints([], reward);
  assert.equal(a.applied, true);
  assert.equal(a.balance, 10);
  const other = {...reward, scope: 'B'};
  assert.equal(settlePoints([], other).balance, 10);
  assert.throws(() => settlePoints(a.history, other), /归属/);
  for (const patch of [{scope: ''}, {id: ' '}, {id: 'task:1 '}, {scope: undefined}, {id: 1}]) {
    assert.throws(() => settlePoints([], {...reward, ...patch}), /编号/);
  }
  const b = settlePoints(a.history, spend);
  assert.equal(b.balance, 3);
  assert.deepEqual(a.history, [reward]);
  for (const row of [reward, spend]) assert.deepEqual(settlePoints(b.history, row), {...b, applied: false});
  assert.throws(() => settlePoints(b.history, {...spend, amount: 1}), /内容不一致/);
  assert.throws(() => settlePoints(b.history, {...spend, kind: 'credit'}), /内容不一致/);
});

test('只接受安全正整数，拒绝透支、溢出和无效流水，失败不改入参', () => {
  const max = Number.MAX_SAFE_INTEGER;
  for (const amount of [0, -1, 0.5, '10', NaN, Infinity, max + 1]) {
    assert.throws(() => settlePoints([], {...reward, amount}), /正整数/);
  }
  const history = Object.freeze([Object.freeze({...reward, amount: max})]);
  assert.equal(settlePoints(history, {...spend, amount: max}).balance, 0);
  assert.throws(() => settlePoints(history, {...reward, id: 'extra'}), /超出/);
  assert.throws(() => settlePoints([reward], {...spend, amount: 11}), /不足/);
  assert.throws(() => settlePoints([reward, reward], spend), /重复/);
  assert.throws(() => settlePoints([spend], reward), /不足/);
  assert.throws(() => settlePoints([], {...reward, kind: 'other'}), /类型/);
});

test('冲正按原交易反向记账，保留原结算防重，不能重复退款或造成负余额', () => {
  const history = [reward, spend];
  const corrected = settlePoints(history, undo);
  assert.equal(corrected.balance, 10);
  assert.deepEqual(corrected.history, [reward, spend, undo]);
  for (const row of [spend, undo]) assert.equal(settlePoints(corrected.history, row).applied, false);
  assert.throws(() => settlePoints(corrected.history, {...undo, id: 'again'}), /原交易/);
  assert.throws(() => settlePoints(history, {...undo, amount: 77}), /不能指定/);
  assert.throws(() => settlePoints(history, {...undo, reverses: 'missing'}), /原交易/);
  const revoke = {...undo, id: 'fix:2', reverses: reward.id};
  assert.throws(() => settlePoints(history, revoke), /不足/);
  assert.equal(settlePoints(corrected.history, revoke).balance, 0);
  assert.deepEqual(history, [reward, spend]);
});

test('超过零钱明细的 300 条上限后，早期结算仍可识别', () => {
  const history = Array.from({length: 301}, (_, i) => ({...reward, id: 'event:' + i}));
  const replay = settlePoints(history, history[0]);
  assert.equal(replay.applied, false);
  assert.equal(replay.balance, 3010);
});
