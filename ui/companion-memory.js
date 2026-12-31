import {MEMORY_TYPES} from '../core/companion-memory.js';
import {btn,esc,field,select,textArea} from './common.js';

const time = at => esc(new Date(at).toLocaleString());
function byline(row) {
  return `<p class="hint">玩家手动记录 · ${esc(MEMORY_TYPES[row.type])} · ${row.type === 'story' ? esc(row.label) : '跨剧情共用'}<br>
    创建于 ${time(row.createdAt)}${row.updatedAt !== row.createdAt ? ' · 修改于 ' + time(row.updatedAt) : ''}</p>`;
}

export function companionMemorySheet(ctx) {
  const {api,win} = ctx;
  const controller = new win.AbortController();
  const memory = api.openCompanionMemory(controller.signal);
  const d = ctx.dialog('伴侣记忆','',{top:true});
  const body = d.body, find = selector => body.querySelector(selector);
  let story = !!memory.label, rows = [], selected = null, busy = false;
  function live() {
    if (!d.live) return false;
    try { memory.check(); } catch { d.close(); }
    return d.live;
  }
  const unsubscribe = api.subscribe(event => {
    if (['space','settings','chat'].includes(event.type)) live();
  });
  d.onClose(() => { controller.abort(); unsubscribe(); });

  const scope = () => story ? '仅本段剧情 · ' + memory.label : '个人记忆 · 所有剧情共用，请勿填入本段剧情的专属信息';
  const problem = '<p class="help-copy error-copy" role="alert"></p>';
  function show(html) {
    body.innerHTML = html;
    body.scrollTop = 0;
  }
  async function list() {
    busy = true;
    selected = null;
    show('<p class="hint">正在读取本机记忆…</p>');
    try {
      rows = await memory.read(story);
      if (!live()) return;
      show(`<p class="hint">目前仅供手动管理。不会自动提取、发给模型或写入正文。仅保存在本机当前浏览器，不随备份同步。</p>
        <div class="segmented">
          ${btn('story','当前剧情','',`aria-pressed="${story}" ${memory.label?'':'disabled'}`)}
          ${btn('personal','个人记忆','',`aria-pressed="${!story}"`)}
        </div>
        ${memory.label ? '' : '<p class="hint">未识别到正文会话，剧情专属记忆暂不可用。</p>'}
        <p class="help-copy">${esc(scope())}</p>
        <div class="actions">${btn('add',story?'新增剧情记忆':'新增个人记忆','primary')}${btn('list','重新读取')}</div>
        ${rows.map(row => `<section class="group pad" data-id="${esc(row.id)}">${byline(row)}
          <p class="help-copy">${esc(row.text)}</p>
          <div class="actions">${btn('edit','编辑','chip-button')}${btn('remove','删除','text-button')}</div>
        </section>`).join('') || '<p class="hint">这里还没有记忆。</p>'}`);
    } catch (err) {
      if (live()) show(`<p class="help-copy">${esc(err.message)}</p><div class="actions">${btn('list','重新读取')}
        ${story ? btn('personal','个人记忆') : memory.label ? btn('story','当前剧情') : ''}</div>`);
    } finally { busy = false; }
  }

  function editor() {
    const options = Object.entries(MEMORY_TYPES).filter(([key]) => key !== 'story');
    show(`<p class="help-copy">${esc(scope())}</p>
      <fieldset class="companion-form">
        ${selected ? byline(selected) : story ? '' : field('记忆类别',select('type','',[['','请选择类别'],...options]))}
        ${field('记忆内容',textArea('text',selected?.text || '','rows="6"'))}
      </fieldset>${problem}
      <div class="actions">${btn('list','取消')}${btn('save','保存记忆','primary')}</div>`);
  }

  body.addEventListener('click',async event => {
    const button = event.target.closest('button'), action = button?.dataset.action;
    if (!action || busy || !live()) return;
    if (action === 'story' || action === 'personal') {
      story = action === 'story';
      return list();
    }
    if (action === 'list') return list();
    if (action === 'add') return editor();
    if (action === 'edit' || action === 'remove') {
      selected = rows.find(r => r.id === button.closest('[data-id]')?.dataset.id);
      if (!selected) return list();
      if (action === 'edit') return editor();
      show(`<h3>确认删除这条记忆？</h3>${byline(selected)}
        <p class="help-copy">${esc(selected.text)}</p>
        <p class="hint">删除后无法撤销。原私聊记录和其他记忆会保留。</p>${problem}
        <div class="actions">${btn('list','取消')}${btn('confirm-delete','确认删除','danger')}</div>`);
      return;
    }
    if (action !== 'save' && action !== 'confirm-delete') return;
    busy = true;
    const form = find('fieldset');
    if (form) form.disabled = true;
    button.disabled = true;
    try {
      if (action === 'confirm-delete') await memory.remove(selected);
      else {
        const text = find('[data-field="text"]').value;
        if (selected) await memory.edit(selected,text);
        else await memory.add(story ? 'story' : find('[data-field="type"]').value,text);
      }
      if (live()) await list();
    } catch (err) {
      if (live()) find('[role="alert"]').textContent = err.message;
    } finally {
      if (form) form.disabled = false;
      button.disabled = busy = false;
    }
  });
  list();
  return d;
}
