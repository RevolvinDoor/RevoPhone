import {DRAFT_SECTIONS} from '../core/companion-image.js';
import {COMPANION_IMAGES} from '../core/story-companion.js';
import {LIBRARY_LIMITS} from '../core/library.js';
import {englishPhotoTags} from '../core/photo-tags.js';
import {btn,esc,input,textArea} from './common.js';

export function companionImageSheet(ctx,{pictures,revision,control,valid,modified}) {
  const {api,win} = ctx, session = api.companionImageDraft(revision);
  const d = ctx.dialog('从图片起草档案',`
    <p class="hint">选择头像、立绘或临时参考图。选图只在本机预览，临时图片不会替换档案图片。</p>
    <fieldset class="companion-form">
      <div class="actions">${btn('avatar','用头像','secondary',pictures.avatar?'':'disabled')}
        ${btn('portrait','用立绘','secondary',pictures.portrait?'':'disabled')}
        <label class="secondary file-button">另选图片<input type="file" accept="${COMPANION_IMAGES.join(',')}" hidden></label></div>
      <div class="companion-picture" data-preview></div>
      <p class="hint">点击下方按钮只会把所选图片的压缩副本和字段要求发给「${esc(session.label)}」。需要模型支持识图，可能计费。请仅使用获准分享的图片。</p>
      <div class="actions">${btn('generate','发送此图并生成草稿','primary','disabled')}</div>
    </fieldset>
    <p data-status role="status" class="hint"></p>
    <button type="button" class="text-button" data-sheet-close>取消</button>`,{top:true});
  const find = selector => d.body.querySelector(selector);
  const controller = new win.AbortController();
  let chosen, source, url, busy = false;
  function release() {
    if (url) win.URL.revokeObjectURL(url);
    url = null;
  }
  // Only fixed stages and transport metadata. Never pass errors or model data to the log.
  let attempt, slow;
  function record(outcome, level = 'info') {
    if (!attempt) return;
    const {stage,dispatched,httpStatus,responseType,resultType,reason,start} = attempt;
    try {
      api.reportDiagnostic?.('伴侣识图 · '+outcome, {
        stage, dispatched, httpStatus, responseType, resultType, reason, elapsedMs:Date.now()-start
      },level);
    } catch { /* Logging must not affect delivery. */ }
  }
  function progress(stage, detail) {
    if (!attempt || !d.live) return;
    Object.assign(attempt,{stage},detail);
    if (detail?.dispatched) record('请求开始');
    status(stage+'… 关闭会放弃结果，已发出的请求仍可能计费。');
  }
  d.onClose(() => {
    win.clearTimeout(slow);
    record('已取消');
    attempt = null;
    controller.abort();
    release();
  });
  function check() {
    if (!d.live || !valid() || (source && pictures[source] !== chosen))
      throw Error('档案或参考图已变化，请重新选图');
  }
  function status(message) {
    const box = find('[data-status]');
    if (!box) return;
    box.textContent = message;
    box.scrollIntoView?.({block:'nearest'});
  }
  function choose(blob,key) {
    if (busy || !d.live || !blob) return;
    release();
    chosen = null;
    source = key;
    const preview = find('[data-preview]'), send = find('[data-action="generate"]');
    send.disabled = true;
    preview.replaceChildren();
    if (!COMPANION_IMAGES.includes(blob.type) || !blob.size || blob.size > LIBRARY_LIMITS.photo)
      return status('请选择不超过 12 MB 的 PNG、JPEG、WebP 或 AVIF 图片');
    const img = new win.Image();
    img.alt = '将发送的参考图';
    img.onload = () => {
      if (!d.live || preview.firstChild !== img) return;
      chosen = blob;
      send.disabled = false;
      find('[data-status]').textContent = '图片已就绪，尚未发送。请点击「发送此图并生成草稿」。';
    };
    img.onerror = () => { if (d.live && preview.firstChild === img) status('图片无法打开，请重新选择'); };
    preview.append(img);
    url = win.URL.createObjectURL(blob);
    img.src = url;
  }
  find('input[type=file]').onchange = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    choose(file,null);
  };

  function review(fields) {
    release();
    d.body.classList.add('operation-review');
    d.body.innerHTML = `<p class="hint">请核对并编辑候选值，再逐项勾选。姓名、年龄、身高、性格和经历等均为虚构设定，不代表图中人物。已有内容的字段不可覆盖。</p>
      <fieldset class="companion-form">${DRAFT_SECTIONS.map(([title,group]) =>
        '<details open><summary>' + title + '</summary><div>' + group.map(([key,label,rows]) => {
          const locked = !!control(key).value;
          const attrs = locked ? 'readonly' : '';
          const editor = rows ? textArea(label,fields[key],'rows="2" '+attrs) : input(label,fields[key],'text',attrs);
          return `<label class="setting-row"><span>${esc(label)}${locked?' · 已填，保留原值':''}</span>
            <input type="checkbox" class="switch" data-use="${key}" ${locked?'disabled':''}></label>
            <div class="field" data-candidate="${key}">${editor}</div>`;
        }).join('') + '</div></details>').join('')}</fieldset>
      <p class="hint" role="status" data-status>只填入勾选的空白字段。返回后还需手动保存档案。</p>
      <div class="actions"><button type="button" class="secondary" data-sheet-close>放弃</button>
        ${btn('apply','确认填入草稿','primary','disabled')}</div>`;
    find('fieldset').onchange = () => {
      const count = d.body.querySelectorAll('[data-use]:checked').length;
      const apply = find('[data-action="apply"]');
      apply.disabled = !count;
      apply.textContent = count ? '确认填入 ' + count + ' 项' : '确认填入草稿';
    };
    d.body.scrollTop = 0;
  }

  async function apply() {
    await session.verify(controller.signal);
    check();
    const patch = [];
    for (const [,group] of DRAFT_SECTIONS) for (const [key,label] of group) {
      if (!find(`[data-use="${key}"]`).checked) continue;
      const field = control(key), value = find(`[data-candidate="${key}"] [data-field]`).value.trim();
      if (!field || field.value) throw Error('原档案已变化，未填入任何字段');
      if (!value) throw Error('请填写或取消勾选「'+label+'」');
      if (key === 'tags' && !englishPhotoTags(value)) throw Error('请使用逗号分隔的英文绘图短标签');
      patch.push([field,value]);
    }
    if (!patch.length) throw Error('请先勾选要填入的字段');
    for (const [field,value] of patch) field.value = value;
    modified();
    d.close();
    ctx.notify('已填入 '+patch.length+' 项，请核对后手动保存档案');
  }

  d.body.addEventListener('click',async event => {
    const action = event.target?.closest?.('button')?.dataset.action;
    if (!d.live || busy || !action) return;
    if (action === 'avatar' || action === 'portrait') return choose(pictures[action],action);
    if (!chosen || !['generate','apply'].includes(action)) return;
    const form = find('fieldset');
    busy = form.disabled = true;
    try {
      if (action === 'apply') { check(); return await apply(); }
      attempt = {start:Date.now(),stage:'检查档案和选图',dispatched:false};
      record('点击生成');
      check();
      slow = win.setTimeout(() => {
        if (!attempt || !d.live) return;
        record('仍在等待','warn');
        status(attempt.stage+'，已等待 30 秒。不会自动重试，关闭会放弃结果，已发出的请求仍可能计费。');
      },30000);
      const fields = await session.generate(chosen,controller.signal,progress);
      check();
      progress('显示草稿预览');
      review(fields);
      record('已显示草稿');
    } catch (error) {
      if (!d.live) return;
      record('失败','error');
      const prefix = attempt ? '未完成 · '+attempt.stage+(attempt.httpStatus ? '（HTTP '+attempt.httpStatus+'）' : '')+'。' : '';
      status(prefix+(error?.message || '未能生成草稿，原档案未改动'));
      if (attempt) ctx.notify('伴侣识图未完成，请查看窗口提示或在「日志」搜索「伴侣识图」',{error:true});
    } finally {
      win.clearTimeout(slow);
      attempt = null;
      busy = form.disabled = false;
    }
  });
  return d;
}
