import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {openAlbum} from '../ui/album-viewer.js';

function albumFixture({ids=[...'ABCDEF'],actions=[]}={}) {
  const node = () => Object.assign(new EventTarget(), {dataset:{},style:{},classList:{add(){},remove(){}},
    setAttribute(){},removeAttribute(key){delete this[key];},remove(){},focus(){}});
  const slots = [node(),node(),node()], track = node(), root = node();
  root.querySelectorAll = () => slots;
  root.querySelector = selector => selector === '.album-track' ? track : node();
  const doc = Object.assign(new EventTarget(),{createElement:()=>root});
  const live = new Set(), pending = [], made = [];
  const win = {setTimeout(){},clearTimeout(){},URL:{
    createObjectURL(blob){made.push(blob.id);live.add(blob.id);return blob.id;},
    revokeObjectURL(url){live.delete(url);}
  }};
  const album = openAlbum({ctx:{doc,win},host:{append(){}},ids,actions,
    load:id=>new Promise(resolve=>pending.push({id,resolve}))});
  const move = step => {album.go(step);track.dispatchEvent(new Event('transitionend'));};
  async function finish(id) {
    for (const p of pending) if (p.id===id) p.resolve({name:id,blob:{id}});
    await tick();
  }
  return {album,root,move,finish,current:slots[1],live,made};
}

test('相册翻页等待新图时不保留可放大的旧图，返回仍可使用缓存',async()=>{
  const {album,move,finish,current,made} = albumFixture();
  await finish('A');
  move(1);
  assert.equal(current.hidden,true);
  assert.equal(current.src,undefined);
  move(-1);
  await finish('B');
  assert.equal(current.src,'A');
  assert.equal(current.alt,'A');
  assert.deepEqual(made,['A','B']);
  album.close();
});

test('相册不缓存已离开附近的迟到图片，保留相邻图，关闭后不再创建 URL',async()=>{
  const {album,move,finish,current,live,made} = albumFixture();
  await finish('A');
  for (let i=0;i<4;i++) move(1);
  await finish('E');await finish('D');await finish('B');
  assert.equal(current.src,'E');
  assert.deepEqual(live,new Set(['D','E']));
  move(-1);
  assert.equal(current.src,'D');
  album.close();
  await finish('F');await finish('C');
  assert.equal(live.size,0);
  assert.deepEqual(made,['A','E','D']);
});

test('相册删除前一张的回调迟到时保留已翻到的照片',async()=>{
  const job = Promise.withResolvers(), removed = [];
  const {album,root,move,finish,current,live} = albumFixture({ids:['A','B','C'],
    actions:[{key:'delete',run(id){removed.push(id);return job.promise;}}]});
  await finish('A');await finish('B');
  root.closest = () => ({dataset:{avAction:'0'}});
  root.dispatchEvent(new Event('click'));
  move(1);
  await finish('C');
  assert.equal(album.id,'B');
  job.resolve('removed');
  await tick();
  assert.deepEqual(removed,['A']);
  assert.deepEqual(live,new Set(['B','C']));
  assert.equal(album.id,'B');
  assert.equal(album.index,0);
  assert.equal(current.src,'B');
  album.close();
});
