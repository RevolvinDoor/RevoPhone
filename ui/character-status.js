import {openItemEditor} from './xeno-item-editor.js';
import {createView, esc, heading, help} from './common.js';
import {icon} from './icons.js';
import {roleTypeOf} from '../core/routes.js';
import {effectiveEntityView,getEntity,itemOccupant,resolveWear,possessionBodies} from '../core/xeno.js';
import {STATUS_FIELDS, STATUS_OUTFIT_FIELDS, LOWER_BODY_FIELDS, lowerBodyStates, statusValue} from '../core/character-status.js';

function evidenceHint(evidence) {
  if (evidence) return '提及 · '+evidence;
  return evidence===null ? '有楼层尚未显示，暂未找到可核对的提及' : '当前可见内容中未找到可核对的提及';
}

export function characterStatusApp(ctx) {
  const {api} = ctx, v = createView(ctx, 'character-status');
  let selected = '__protagonist__', chat = api.statusChatKey?.(), reading = false, disposed = false;
  const entities = xeno => [xeno.protagonist, ...xeno.targets];
  const current = xeno => entities(xeno).find(entity => entity.id === selected) || xeno.protagonist;
  const unsubscribe = api.subscribe(event => {
    if (event?.type === 'xeno' || event?.type === 'settings') v.refresh();
  });
  const dispose = v.dispose.bind(v);
  v.dispose = () => {disposed = true; unsubscribe?.(); dispose();};
  v.edit = id => { selected = id; v.refresh(); v.root.scrollTop = 0; };
  v.refresh = () => {
    if (chat !== api.statusChatKey?.()) { chat = api.statusChatKey?.(); selected = '__protagonist__'; }
    const {xeno, routes = []} = api.getState(), entity = current(xeno), view = effectiveEntityView(xeno, entity);
    const role = routes.find(r => entity.id === '__protagonist__' ? roleTypeOf(r) === 'protagonist'
      : roleTypeOf(r) === 'normal' && r.name === entity.name);
    selected = entity.id;
    const lockCount = Object.keys(STATUS_FIELDS).filter(field => entity.statusLocks?.[field]).length;
    const recordedCount = Object.keys(STATUS_FIELDS).filter(field => String(STATUS_OUTFIT_FIELDS.includes(field) ? entity.outfit[field] || '' : view[field] || '').trim()).length;
    const syncing = Boolean(api.xenoBusy?.('sync'));
    const fieldIcons = {appearance: 'person', bodyBuild: 'expand', lowerBodyAppearance: 'person', lowerBodyState: 'person', outerwear: 'layers', underwear: 'layers', privacyCover: 'lock', accessories: 'wand'};
    const lowerState = () => {
      const locked = Boolean(entity.statusLocks?.lowerBodyState);
      const hint = view.lowerBodyStateDerived ? '已根据当前有效下体外观同步' : entity.lowerBodyState && !view.lowerBodyState ? '原状态不适用于当前形态，请重新设置' : '缩回仅限扶她 · 无仅限女性';
      return `<div class="status-lower-state"><div class="status-field-head"><h4>当前状态</h4><strong>${esc(view.lowerBodyState || '尚未记录')}</strong>${locked ? '<span class="status-state">已固定</span>' : '<button type="button" class="status-edit" data-edit="lowerBodyState" aria-label="编辑下体当前状态">编辑</button>'}</div><div class="status-field-footer"><span class="status-field-hint">${hint}</span><label class="status-lock"><input type="checkbox" role="switch" data-lock="lowerBodyState" aria-label="锁定下体当前状态" ${locked ? 'checked' : ''}><span class="status-lock-track" aria-hidden="true"></span><span>${locked ? '已锁定' : '锁定状态'}</span></label></div></div>`;
    };
    const row = field => {
      const locked = Boolean(entity.statusLocks?.[field]);
      const text = STATUS_OUTFIT_FIELDS.includes(field) ? entity.outfit[field] : view[field];
      const derived = !STATUS_OUTFIT_FIELDS.includes(field) && !LOWER_BODY_FIELDS.includes(field) && view[field] !== entity[field];
      return `<article class="status-field${locked ? ' is-locked' : ''}${text ? '' : ' is-empty'}">
        <div class="status-field-head"><span class="status-field-symbol" aria-hidden="true">${icon(fieldIcons[field])}</span><h3>${esc(STATUS_FIELDS[field])}</h3>
          ${!locked && !derived ? `<button type="button" class="status-edit" data-edit="${field}" aria-label="编辑${esc(STATUS_FIELDS[field])}">${icon('edit')}<span>编辑</span></button>` : `<span class="status-state">${locked ? '已固定' : '随形态'}</span>`}</div>
        <p class="status-value">${esc(text || '尚未记录')}</p>
        <div class="status-field-footer"><span class="status-field-hint">${locked ? '解锁后可更改' : derived ? '由当前穿戴或形态决定' : STATUS_OUTFIT_FIELDS.includes(field) ? '在衣柜穿脱或手动编辑' : '可随剧情更新'}</span>
        <label class="status-lock"><input type="checkbox" role="switch" data-lock="${field}" aria-label="锁定${esc(STATUS_FIELDS[field])}" ${locked ? 'checked' : ''}><span class="status-lock-track" aria-hidden="true"></span><span>${locked ? '已锁定' : '锁定'}</span></label></div>${field === 'lowerBodyAppearance' ? lowerState() : ''}</article>`;
    };
    v.draw(`${heading('角色状态', help('勾选锁定后，记录保持当前值，并向正文发送约束。先解锁再修改。模型仍可能出现不遵守约束的描写。由形态决定的外观，请到衣柜或异构终端修改来源。'), 'Character / Status')}
      <section class="status-profile" aria-label="人物概览"><div class="status-profile-top">
        <span class="status-monogram" aria-hidden="true">${esc(Array.from(entity.name || '角')[0])}</span>
        <div class="status-profile-copy"><span class="status-kicker">${entity.id === '__protagonist__' ? '主角档案' : '角色档案'}</span><h2>${esc(entity.name || '未命名主角')}</h2><p>${esc(entity.identity || '身份尚未记录')}</p></div></div>
        <div class="status-profile-meta"><span>${icon('file')}已记录 ${recordedCount} / ${Object.keys(STATUS_FIELDS).length} 项</span><span>${icon('lock')}${lockCount ? `${lockCount} 项已锁定` : '暂无锁定'}</span></div>
        <label class="status-person"><span>切换角色</span><select data-person aria-label="查看角色">${entities(xeno).map(person => `<option value="${esc(person.id)}" ${person.id === selected ? 'selected' : ''}>${esc(person.name || '主角')}${person.id === '__protagonist__' ? ' · 主角' : ''}</option>`).join('')}</select></label>
        ${role ? `<button type="button" class="status-role-link" data-action="role-settings" data-id="${esc(role.id)}"><span>角色资料与固定外貌 Tag</span><small>${role.persona?.trim() ? '已填资料' : '默认资料'} · ${role.appearance?.trim() ? '已填 Tag' : '未填 Tag'}</small>${icon('next')}</button>` : ''}
      </section>
      <nav class="status-toolbar" aria-label="状态操作"><button type="button" class="status-sync" data-action="sync" aria-busy="${syncing}" ${syncing ? 'disabled' : ''}>${icon('refresh')}<span>${syncing ? '同步中…' : '从剧情同步'}</span></button><button type="button" data-action="wardrobe">${icon('layers')}<span>衣柜</span></button><button type="button" data-action="xeno">${icon('sliders')}<span>终端</span></button></nav>
      ${view.fusionStatus ? '<p class="xeno-hint">'+esc(view.fusionStatus)+'。身体与个人原穿戴暂时只读，正常分离后可编辑。</p>' : ''}
      <section aria-label="当前外观"><div class="status-section-heading"><h2>当前外观</h2><span>APPEARANCE</span></div><div class="status-group">${row('appearance')}${row('bodyBuild')}${row('lowerBodyAppearance')}</div></section>
      <section aria-label="衣物穿戴"><div class="status-section-heading"><h2>衣物穿戴</h2><button type="button" class="status-edit" data-action="read-clothes" ${reading ? 'disabled' : ''}>${reading ? '正在读取…' : '读取当前装备'}</button></div><div class="status-group">${STATUS_OUTFIT_FIELDS.map(row).join('')}</div></section>
      <details class="status-sources" data-group="status-sources-${esc(entity.id)}"><summary><span class="status-source-icon" aria-hidden="true">${icon('layers')}</span><span><strong>来源与变化</strong><small>身体来源 · 穿戴层次 · 变化原因</small></span><span class="status-chevron" aria-hidden="true">${icon('down')}</span></summary>
        <dl>${[['原始身体', view.originalBody], ['当前身体', view.currentBody], ['身体来源', view.bodySource], ['头部来源', view.headSource], ['下体来源', view.organSource], ['生理特征', view.physiology], ['穿戴层次', view.layerText], ['变化原因', view.changeReason]].map(([label, text]) => `<div><dt>${esc(label)}</dt><dd>${esc(text || '未记录')}</dd></div>`).join('')}</dl>
        ${api.characterStorage?.().database ? '' : '<button type="button" class="secondary" data-action="history">查看剧情变化与撤销</button>'}</details>`);
    if (view.fusionStatus) {
      for (const el of v.root.querySelectorAll('[data-edit],[data-lock],[data-action="read-clothes"]')) el.disabled = true;
    }
  };
  v.on('change', '[data-person]', async el => {
    const xeno = api.getState().xeno;
    selected = el.value;
    const person = current(xeno);
    v.refresh();
    const key = person === xeno.protagonist ? person.id : person.name;
    await api.xenoAct('selectTarget', {name:key, chatKey:chat});
  });
  v.on('change', '[data-lock]', el => {
    const entity = current(api.getState().xeno);
    return api.xenoAct('editCharacterStatus', {targetKey: entity.id === '__protagonist__' ? entity.id : entity.name, field: el.dataset.lock, locked: el.checked});
  });
  v.on('click', '[data-edit]', el => {
    const xeno = api.getState().xeno, entity = current(xeno), field = el.dataset.edit;
    if (entity.statusLocks?.[field]) return;
    const view = effectiveEntityView(xeno, entity);
    const expectedOutfit = STATUS_OUTFIT_FIELDS.includes(field) ? statusValue(entity, field) : undefined;
    const value = expectedOutfit ? expectedOutfit.value : view[field];
    const chatKey = api.statusChatKey();
    // An unchanged build can now belong to a different body or be shared with another role.
    const buildSource = (state, person, effective) => {
      const bodies = possessionBodies(state,person.id);
      return JSON.stringify([api.statusVisit?.(), person.databaseCurrentBody, effective.currentBody,
        resolveWear(state,person).body?.itemId, bodies?.id || null]);
    };
    const sharedLook = ['appearance','bodyBuild'].includes(field);
    const originalBody = sharedLook && buildSource(xeno,entity,view);
    const d = ctx.dialog(`编辑${STATUS_FIELDS[field]}`, `<label class="status-editor">${esc(STATUS_FIELDS[field])}${field === 'lowerBodyState' ? `<select data-status-value aria-label="下体当前状态"><option value="">尚未记录</option>${lowerBodyStates(view.lowerBodyGender).map(state => `<option value="${esc(state)}" ${state === value ? 'selected' : ''}>${esc(state)}${state === '缩回' ? '（仅扶她）' : state === '无' ? '（仅女性）' : ''}</option>`).join('')}</select>` : `<textarea data-status-value rows="5" maxlength="${STATUS_OUTFIT_FIELDS.includes(field) ? 500 : 1000}">${esc(value || '')}</textarea>`}</label>
      ${STATUS_OUTFIT_FIELDS.includes(field) ? '<p class="status-note">编辑为文字记录会解除该栏的衣柜商品绑定；实际更换装备请到衣柜操作。</p>' : ''}
      <div class="actions"><button type="button" class="secondary" data-cancel>取消</button><button type="button" class="primary" data-save>保存</button></div>`);
    d.body.addEventListener('click', async event => {
      if (event.target.closest('[data-cancel]')) d.close();
      if (!event.target.closest('[data-save]')) return;
      try {
        const fresh = api.getState().xeno;
        const target = entities(fresh).find(person => person.id === entity.id);
        if (api.statusChatKey() !== chatKey || !target) throw Error('角色或聊天已切换，请重新打开编辑');
        if (sharedLook && originalBody !== buildSource(fresh,target,effectiveEntityView(fresh,target)))
          throw Error('聊天或当前身体已变化，未保存。请先复制草稿，再重新打开编辑。');
        await api.xenoAct('editCharacterStatus', {targetKey: target.id === '__protagonist__' ? target.id : target.name,
          chatKey, field, expectedOutfit, expectedLook: ['appearance','bodyBuild'].includes(field) ? value : undefined,
          value: d.body.querySelector('[data-status-value]').value});
        d.close(); ctx.notify('状态记录已保存');
      } catch (error) {ctx.notify(error.message, {error: true});}
    });
  });
  v.on('click', '[data-action]', async el => {
    if (el.dataset.action === 'role-settings') return ctx.open('roles', {profile:el.dataset.id});
    if (el.dataset.action === 'xeno' || el.dataset.action === 'wardrobe') {
      const xeno = api.getState().xeno, person = current(xeno), key = person.id === '__protagonist__' ? person.id : person.name;
      const app = el.dataset.action, scope = chat;
      if (app === 'xeno') {
        if (key !== xeno.bodyModTarget || key !== xeno.cogModTarget || (person !== xeno.protagonist && xeno.selectedTarget !== key)) {
          await api.xenoAct('selectTarget', {name:key, chatKey:scope});
        }
      } else if (key !== xeno.wardrobeTarget) {
        await api.xenoAct('selectWardrobeTarget', {key, chatKey:scope});
      }
      if (!disposed && scope === api.statusChatKey?.()) ctx.open(app);
      return;
    }
    if (el.dataset.action === 'history') {
      const rows = api.statusHistory(selected);
      const d = ctx.dialog('剧情变化',`<p class="hint">仅显示当前聊天保留的最近 25 楼记录。“提及”仅表示可见文字含相关词语，无法确认发言人或状态归属。撤销只恢复这一项，不改正文、购买记录和余额。</p>
        ${rows.map((row,i)=>`<section class="group pad"><strong>#${row.floor} · ${esc(row.label)}</strong>
          <p>${esc(row.old)} → ${esc(row.value)}</p>
          <p class="hint">${esc(evidenceHint(row.evidence))}</p>
          ${row.undo ? `<button type="button" class="secondary" data-undo="${i}">${row.partner ? '同步撤销双方这项变化' : '撤销这项变化'}</button>`
            : `<small>${esc(row.undoReason || '已有后续变更、锁定或来源限制')}</small>`}</section>`).join('') || '<p>当前角色暂无剧情变化记录。</p>'}`);
      d.body.addEventListener('click',async event=>{
        const button = event.target.closest('[data-undo]');
        if (!button) return;
        const row = rows[Number(button.dataset.undo)];
        try {
          const linked = row.partner ? '将同时恢复附身另一方「'+row.partner+'」的同一项。\n' : '';
          if (!await ctx.confirm('恢复'+row.label+'？',linked+row.value+' → '+row.old)) return;
          await api.xenoAct('undoStatus',row);
          d.close(true); v.refresh(); ctx.notify('已恢复'+row.label);
        } catch (error) {ctx.notify(error.message,{error:true});}
      });
      return;
    }
    if (el.dataset.action === 'read-clothes') {
      if (reading) return;
      const id = selected, chat = api.statusChatKey(), visit = api.statusVisit?.();
      const validateReview = (name, shortName) => {
        const xeno = api.getState().xeno;
        if (disposed || selected !== id || chat !== api.statusChatKey() || !entities(xeno).some(entity => entity.id === id)) throw Error('聊天或角色已切换，请重新读取');
        const names = [name, shortName].filter(Boolean).map(value => value.trim().toLowerCase());
        if (names.length && xeno.items.some(item => (item.owned || item.listed) && [item.name, item.shortName].some(alias => alias && names.includes(alias.trim().toLowerCase()))))
          throw Error('衣柜或商城里已有同名物品，请核对名称');
        return xeno;
      };
      reading = true; v.refresh();
      try {
        const drafts = await api.readWornClothes(id,{review:true});
        validateReview();
        if (!drafts.length) return ctx.notify('当前剧情里没有可确认的新装备或道具');
        function review(draft) {
          validateReview();
          openItemEditor(ctx, {destination:'mall', category:draft.category, slot:draft.slot, initialText:draft.text, validateReview,
            onSaved() {drafts.splice(drafts.indexOf(draft), 1); if (drafts.length) choose();}});
        }
        function choose() {
          const state = api.getState().xeno;
          const list = ctx.dialog('核对当前装备',drafts.map((item,i)=>{
            const similar = state.items.filter(old=>old.owned && old.category===item.category && old.slot===item.slot &&
              old.category!=='consumable' && !itemOccupant(state,old.id)).sort((a,b)=>
                Number(b.name===item.name)-Number(a.name===item.name));
            return `<section class="group pad"><strong>${esc(item.name)}</strong>
              <p class="hint">${esc(evidenceHint(item.evidence))}</p>
              ${item.known ? '<p>衣柜或商城已有同名物品，请核对后再操作。</p>' : ''}
              ${similar.length ? `<label>关联衣柜同类单品<select data-existing="${i}"><option value="">选择已有单品</option>${similar.map(old=>`<option value="${esc(old.id)}">${esc(old.name)}</option>`).join('')}</select></label>
                <button type="button" class="secondary" data-link="${i}">穿戴已有单品</button>` : ''}
              <button type="button" class="primary" data-draft="${i}">编辑文本进货</button></section>`;
          }).join(''));
          list.body.addEventListener('click',async event=>{
            const button = event.target.closest('[data-draft],[data-link]');
            if (!button) return;
            try {
              const fresh = validateReview();
              if (button.dataset.draft!==undefined) {
                list.close(true); review(drafts[Number(button.dataset.draft)]); return;
              }
              const i = Number(button.dataset.link);
              const itemId = list.body.querySelector(`[data-existing="${i}"]`).value;
              const old = state.items.find(item=>item.id===itemId);
              if (!old) throw Error('请先选择衣柜中的单品');
              const person = current(state);
              const targetKey = id==='__protagonist__' ? id : person.name;
              // Only the chosen piece, wearer, form and replaced slot belong to this confirmation.
              const signature = xeno => {
                const wearer = getEntity(xeno,targetKey);
                const piece = xeno.items.find(item=>item.id===itemId);
                if (wearer?.id!==id || !piece?.owned || itemOccupant(xeno,itemId) || api.statusVisit?.()!==visit)
                  throw Error('聊天、角色或单品已变化，请重新读取');
                const slot = piece.category==='apparel' ? (STATUS_OUTFIT_FIELDS.includes(piece.slot) ? piece.slot : 'outerwear') : null;
                return JSON.stringify([piece,wearer.name,wearer.databaseCurrentBody || wearer.currentBody,
                  wearer.livingMount.layers,slot && statusValue(wearer,slot),slot && wearer.statusLocks?.[slot]]);
              };
              const expected = signature(state);
              const checkEquip = xeno => {
                if (signature(xeno)!==expected) throw Error('装备、形态或衣物已变化，请重新读取');
              };
              checkEquip(fresh);
              if (!await ctx.confirm('穿戴已有单品？',`让${person.name || '主角'}穿戴「${old.name}」，按衣柜规则替换对应衣物或叠加穿戴，不新增物品。`)) return;
              checkEquip(validateReview());
              await api.xenoAct('equipItem',{targetKey,itemId,chatKey:chat});
              list.close(true);drafts.splice(i,1);if (drafts.length) choose();
            } catch (error) {ctx.notify(error.message,{error:true});}
          });
        }
        choose();
      } finally {reading = false; if (!disposed) v.refresh();}
      return;
    }
    if (el.dataset.action === 'sync') await v.busy(el, () => api.xenoSyncStory());
    else ctx.open(el.dataset.action);
  });
  v.refresh();
  return v;
}
