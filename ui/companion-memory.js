import {MEMORY_TYPES} from '../core/companion-memory.js';
import {btn,esc,field,select,textArea} from './common.js';

const time = at => esc(new Date(at).toLocaleString());
function byline(row) {
  const origin = row.origin === 'manual' ? '玩家手动记录' : row.type === 'story' ? '自动记录 · 正文楼层 #'+row.floor : '自动记录 · 玩家私聊';
  return `<p class="hint">${origin} · ${esc(MEMORY_TYPES[row.type])} · ${row.type === 'story' ? esc(row.label) : '跨剧情共用'}<br>
    创建于 ${time(row.createdAt)}${row.updatedAt !== row.createdAt ? ' · 修改于 ' + time(row.updatedAt) : ''}</p>`;
}

export function companionMemorySheet(ctx) {
  const {api,win} = ctx;
  const controller = new win.AbortController();
  const memory = api.openCompanionMemory(controller.signal);
  const d = ctx.dialog('伴侣记忆','',{top:true});
  const body = d.body, find = selector => body.querySelector(selector);
  let story = !!memory.label, rows = [], selected = null, busy = false, setting;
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
      [rows,setting] = await Promise.all([memory.read(story),memory.setting()]);
      if (!live()) return;
      show(`<label class="setting-row"><span>私聊自动记忆（所有聊天）</span>
        <input type="checkbox" class="switch" data-auto ${setting.enabled?'checked':''}></label>
        <p class="hint">仅在你发送伴侣私聊时，沿用本次回复，最多记下两条原句，不额外请求模型。关闭不删除旧记忆。</p>
        <details><summary>哪些内容会被记录？</summary><div class="help-copy">个人记忆只选本条消息中的明确自述，例如「我本人喜欢…」「我的长期目标是…」「我和伴侣的共同经历是…」。这些内容跨剧情共用。勾选附带正文时，可见剧情中的原句只存入当前剧情。已有记忆仅在私聊中逐条勾选后随本次消息发送，不写入正文。仅存本机当前浏览器，不随备份同步。</div></details>
        ${problem}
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

  body.addEventListener('change',async event => {
    const toggle = event.target;
    if (!toggle.matches('[data-auto]') || busy || !live()) return;
    busy = toggle.disabled = true;
    try {
      setting = await memory.setAuto(toggle.checked,setting.revision);
      if (live()) find('[role="alert"]').textContent = '';
    } catch (err) {
      if (live()) {
        toggle.checked = setting.enabled;
        find('[role="alert"]').textContent = err.message;
      }
    } finally { busy = toggle.disabled = false; }
  });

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
        <p class="hint">删除后无法撤销。原私聊记录和其他记忆会保留。${selected.origin === 'auto' ? '会保留原句的去重摘要，防止再次自动记录。' : ''}</p>${problem}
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
