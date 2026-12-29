import {esc} from './common.js';
import {skinOwner, skinParts} from '../core/skin-form.js';
import {englishPhotoTags} from '../core/photo-tags.js';

export function editSkinForm(ctx, state, item) {
  const {api} = ctx, chatKey = api.statusChatKey?.();
  const {layer, entity} = skinOwner(state, item.id);
  const initial = skinParts(item, layer);
  const fields = [['appearance','头部外貌'], ['bodyBuild','身材体型']];
  const d = ctx.dialog('当前形态 · ' + item.name, `
    <p class="hint">持久形态跟随这件皮躯。临时形态在脱下时结束。锁定后剧情不会改写该项。</p>
    ${fields.map(([key,label]) => `<div class="group pad">
      <label class="field"><span>${label}${layer?.temporaryForm?.[key] ? ' · 临时' : ''}</span>
        <textarea rows="2" maxlength="1000" data-look="${key}">${esc(initial[key].text)}</textarea></label>
      <label class="field"><span>英文绘图 Tag</span>
        <textarea rows="2" maxlength="1000" data-tags="${key}">${esc(initial[key].tags)}</textarea></label>
      <div class="actions"><label><input type="checkbox" data-lock="${key}" ${item.formLocks?.includes(key) ? 'checked' : ''}> 锁定${label}</label>
      <button type="button" class="xeno-mini-btn" data-translate="${key}">AI 转英文 Tag</button></div>
    </div>`).join('')}
    <div class="actions"><button type="button" class="primary" data-mode="持久">保存持久变化</button>
    ${layer ? '<button type="button" class="secondary" data-mode="临时">仅本次穿戴</button>' : ''}</div>
    <div class="actions">${layer?.temporaryForm ? '<button type="button" class="secondary" data-mode="结束临时">结束临时变化</button>' : ''}
    <button type="button" class="secondary" data-mode="还原">恢复原形</button></div>`);
  const field = (name,key) => d.body.querySelector(`[data-${name}="${key}"]`);
  d.body.addEventListener('click', async event => {
    const button = event.target.closest('button[data-mode],button[data-translate]');
    if (!button || button.disabled) return;
    const {mode, translate} = button.dataset;
    const buttons = d.body.querySelectorAll('button');
    buttons.forEach(b => b.disabled = true);
    try {
      if (translate) {
        const source = field('look',translate), target = field('tags',translate);
        const text = source.value.trim(), previous = target.value;
        if (!text) throw Error('请先填写形态描述');
        const tags = englishPhotoTags(await api.tagText(text, 'revise', '只输出所给特征对应的英文 Danbooru 短标签，用逗号分隔，不添加人物、服装、背景或动作。'));
        if (!tags) throw Error('未得到有效的英文标签，请重试或手动输入');
        if (source.value.trim() === text && target.value === previous) target.value = tags;
        return;
      }
      if (mode === '还原' && !await ctx.confirm('恢复原形？','清除这件皮躯的持久和临时变化，保留锁定设置。')) return;
      const patch = {}, locks = [];
      for (const [key,label] of fields) {
        if (field('lock',key).checked) locks.push(key);
        if (!['临时','持久'].includes(mode)) continue;
        const text = field('look',key).value.trim(), tags = field('tags',key).value.trim();
        if (text === initial[key].text && tags === initial[key].tags && !(mode === '持久' && layer?.temporaryForm?.[key])) continue;
        if (!text || !englishPhotoTags(tags)) throw Error('请补全' + label + '描述和英文标签');
        if (text !== initial[key].text && tags === initial[key].tags &&
          !await ctx.confirm('保留原来的英文标签？', label + '描述已修改。保留原标签时，绘图可能仍显示旧特征。')) return;
        patch[key] = {text,tags};
      }
      const live = api.getState().xeno, now = live.items.find(i => i.id === item.id);
      const owner = skinOwner(live, item.id);
      if (!now || owner.entity?.id !== entity?.id || chatKey !== api.statusChatKey?.()
        || JSON.stringify([now.formLocks,now.form,owner.layer?.temporaryForm,skinParts(now,owner.layer)]) !==
           JSON.stringify([item.formLocks,item.form,layer?.temporaryForm,initial])) throw Error('穿戴或形态已变化，请重新打开编辑');
      await api.xenoAct('skinForm', {id:item.id, mode, patch, locks, chatKey});
      d.close(true);
    } catch (error) { ctx.notify(error.message,{error:true}); }
    finally { buttons.forEach(b => b.disabled = false); }
  });
}
