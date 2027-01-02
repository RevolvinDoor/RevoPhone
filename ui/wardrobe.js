import {abilityControls, useAbility} from './abilities.js';
import {manageRoleConversion} from './xeno-possession.js';
import {fusionInvolves} from '../core/fusion-scope.js';
import {editSkinForm} from './skin-form.js';
import {currentSkin, skinOwner} from '../core/skin-form.js';
// App 2: 衣柜 (wardrobe)
// Top: 全身穿戴总览 (Full-body Wear Overview) with a dropdown to switch between Protagonist and any Target Character,
//      displaying all 6 slots vertically (活体皮躯槽, 活体肉躯槽, 外搭衣物槽, 内衣裤装槽, 隐私遮挡槽, 附加饰品槽) with instant controls.
// Bottom: 3 Wardrobe Library Tabs (皮躯库, 肉躯库, 服饰与饰品库) for owned items, with design viewer/editor & fusion restoration.

import {createView, esc, heading} from './common.js';
import {icon} from './icons.js';
import {getEntity, effectiveEntityView, formatVoiceRoleLabel, resolveWear, itemOccupant, wearLayers, itemVoiceRef, livingRestoreSignature} from '../core/xeno.js';
import {extensionEnabled} from '../core/xeno-wear.js';
import {clothingItems, OUTFIT_LABELS, wardrobePreview, wardrobeSlotSignature, wardrobeVoiceSignature, wardrobeDiscardSignature} from '../core/wardrobe-sets.js';
import {openItemEditor} from './xeno-item-editor.js';
import {recognizeWorn} from './wardrobe-recognition.js';
import {itemImageUpload, generateItemPreview, openVoicePoolPickerDialog, openItemVoiceListPicker, generateEntityPortrait, openEntityPortraitDialog} from './xeno-media.js';

const SLOT_NAMES = {
  skin_suit: '活体皮躯',
  flesh_ring: '活体肉躯',
  outerwear: '外搭衣物',
  underwear: '内衣裤装',
  privacyCover: '隐私遮挡',
  accessories: '附加饰品'
};

export function wardrobeApp(ctx) {
  const {api} = ctx, v = createView(ctx, 'wardrobe');
  let activeTab = 'skin_suit'; // 'skin_suit' | 'flesh_ring' | 'apparel'
  let apparelFilter = 'all'; // 'all' | 'outerwear' | 'underwear' | 'privacyCover' | 'accessories'
  let search = '', tag = '';
  const upload = itemImageUpload(ctx, v, 'wardrobe');
  const drawingIds = new Set();

  const xenoState = () => api.getState().xeno;
  const unsubscribe = api.subscribe(e => {
    upload.observe(e);
    if (e?.type === 'xeno' || e?.type === 'settings') v.refresh();
  });
  const origDispose = v.dispose.bind(v);
  v.dispose = () => { unsubscribe?.(); origDispose(); };

  function renderOverview(xeno, entity, targetKey) {
    const nicknames = new Map(api.soulWardrobeNames?.() || []);
    const allPeople = [
      ['__protagonist__', `👤 主角${xeno.protagonist.name ? '：' + xeno.protagonist.name : ''}${xeno.protagonist.gender ? `（${xeno.protagonist.gender}）` : ''}`],
      ...xeno.targets.map(t => {
        const nickname = nicknames.get(t.name);
        if (nicknames.has(t.name)) return [t.name, nickname && nickname !== t.name ? `${nickname}（${t.name}）` : t.name];
        const details = [t.identity, t.gender].filter(Boolean).join(' · ');
        return [t.name, `🎯 目标：${t.name}${details ? `（${details}）` : ''}`];
      })
    ];
    const layers = resolveWear(xeno, entity).layers;
    const converted = xeno.fusion?.conversions?.find(e => e.pair.target.ref.id === entity.id);
    const state = api.getState();
    const voicePool = state.voicePool || [];
    const view = effectiveEntityView(xeno, entity);
    const hasCoat = /风衣/.test(entity.outfit.outerwear);

    return `
      <section class="xeno-status-card wardrobe-overview">
        <header class="xeno-status-head">
          <div class="xeno-status-title">
            <span class="xeno-badge prot">OVERVIEW</span>
            <strong>全身穿戴总览</strong>
          </div>
          <div class="xeno-status-actions">
            ${entity.portraitData ? `<button type="button" class="xeno-mini-btn" data-action="view-wearer-portrait" title="查看当前穿戴形态图">🖼️ 看形态图</button>` : ''}
            <button type="button" class="xeno-mini-btn" data-action="draw-wearer-portrait" title="按当前全身穿戴与躯体一键生成形态图">📸 生成形态图</button>
            <button type="button" class="xeno-mini-btn primary" data-action="go-mall">🛒 去商城买新装</button>
          </div>
        </header>
        <div class="xeno-target-bar">
          <select class="xeno-select" data-change="select-wardrobe-person" aria-label="选择穿戴总览角色">
            ${allPeople.map(([k, label]) => `<option value="${esc(k)}" ${targetKey === k ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select>
          ${api.openWornReview ? `<button type="button" class="xeno-mini-btn primary" data-action="recognize-worn"
            data-wearer="${esc(entity.id)}" data-visit="${esc(api.statusVisit())}">识别当前穿戴</button>` : ''}
        </div>
        <p class="xeno-hint">当前显性外貌：<b>${esc(view.gender || '未定')}</b> ｜ 🎙️ 声带音色：<b>${esc(view.voiceStateText)}</b></p>
        <p class="xeno-hint">身体来源：${esc(view.bodySource)}<br>头部：${esc(view.headSource)} · ${esc(view.headAppearance || '未记录')}<br>下体外观：${esc(view.lowerBodyAppearance || '尚未记录')}<br>当前状态：${esc(view.lowerBodyState || '尚未记录')} · 来源：${esc(view.organSource)}</p>
        ${view.equipmentAbilities ? `<p class="xeno-hint">装备能力及条件：<br>${esc(view.equipmentAbilities).replace(/\n/g, '<br>')}</p>` : ''}
        ${converted ? '<p class="xeno-hint">已转化为装备，请在下方'+(converted.branch === '皮躯化' ? '皮躯库' : '肉躯库')+'还原角色后再换装。</p>' : view.fusionStatus ? '<p class="xeno-hint">'+esc(view.fusionStatus)+'。这里只显示个人原穿戴，正常分离后可换装。</p>' : abilityControls(view,targetKey)}
        ${view.extensionText ? `<p class="xeno-hint">有效延展设定：${esc(view.extensionText)}</p>` : ''}
        <div class="xeno-row-controls">
          <span class="xeno-hint">穿戴层次从内到外排列；脱下内层会先脱去它外面的各层。</span>
          ${layers.length ? '<button type="button" class="xeno-mini-btn danger" data-action="unequip-slot" data-slot="outermost">脱最外层</button><button type="button" class="xeno-mini-btn danger" data-action="unequip-slot" data-slot="all">脱全部叠层</button>' : ''}
        </div>
        <div class="wardrobe-slot-list">
          ${layers.length ? layers.map(layer => {
            const item = layer.item, isSkin = layer.kind === 'skin_suit', id = esc(item.id);
            const voice = itemVoiceRef(xeno, item, layer);
            const receipt = xeno.fusion?.conversions?.find(e => e.registered && e.itemId === item.id);
            return `<div class="wardrobe-slot-row equipped" data-layer-id="${id}">
              <div class="slot-head"><span class="slot-tag">第 ${layer.index + 1} 层 · ${isSkin ? '皮躯' : '肉躯'}${layer.index === layers.length - 1 ? ' · 最外层' : ''}</span>
                <strong>${esc(item.name)}</strong><button type="button" class="xeno-mini-btn danger" data-action="unequip-slot" data-id="${id}">${layer.index === layers.length - 1 ? '脱下' : '脱至此层（含外层）'}</button></div>
              <p class="slot-desc">${esc(item.summary || item.bodyBuild)}</p>
              <p class="xeno-hint">绑定音色：${esc(formatVoiceRoleLabel(voice, voicePool) || '未绑定，成为有效头部时使用本体音色')}</p>
              ${receipt ? `<p class="xeno-hint">本聊天转化装备 · 剧情所有者：${esc(receipt.ownerRef.name)}</p>`
                : item.owned ? `<div class="xeno-row-controls">
                <button type="button" class="xeno-mini-btn" data-action="view-design" data-id="${id}">编辑设定与能力</button>
                <button type="button" class="xeno-mini-btn" data-action="pick-item-list-voice" data-id="${id}">从列表选</button>
                <button type="button" class="xeno-mini-btn" data-action="pick-item-fav-voice" data-id="${id}">♡ 从收藏夹选</button>
              </div>
              <p class="xeno-hint">音色随这件装备永久保存，换聊天或移除收藏后仍保留。</p>` : '<p class="xeno-hint">Soul · 仅本聊天可用</p>'}
              ${!isSkin ? `<div class="xeno-row-controls">${[['idle','静息'],['forward','前方延展'],['backward','后方延展']].map(([mode,label]) => `<button type="button" class="xeno-mini-btn ${(mode === 'idle' ? layer.extendMode === 'idle' : extensionEnabled(layer.extendMode, mode)) ? 'primary' : ''}" aria-pressed="${mode === 'idle' ? layer.extendMode === 'idle' : extensionEnabled(layer.extendMode, mode)}" data-action="ring-mode" data-id="${id}" data-mode="${mode}">${label}</button>`).join('')}</div><p class="xeno-hint">前、后方延展可同时开启；再次点击只关闭对应方向，静息会收起两个方向。</p>` : ''}
              <div class="xeno-row-controls">
                ${[['full','全脸覆面'],['neck','收起本层头部']].map(([mode,label]) => `<button type="button" class="xeno-mini-btn ${layer.faceMode === mode ? 'primary' : ''}" data-action="${isSkin ? 'skin-face' : 'ring-face'}" data-id="${id}" data-mode="${mode}">${label}</button>`).join('')}
                <button type="button" class="xeno-mini-btn ${layer.organOut ? 'accent' : ''}" data-action="layer-organ" data-id="${id}" ${item.lowerBodyMode === 'preserve' ? 'disabled' : ''}>${item.lowerBodyMode === 'preserve' ? '本件设定：保留内层' : layer.organOut ? '本层下体：启用' : '本层下体：保留内层'}</button>
              </div>
              ${!isSkin ? '<p class="xeno-hint">头部覆盖需后方延展开启；本层下体需前方延展开启，并按装备设定的类型处理。关闭延展会保留覆盖设置，再次开启时恢复。</p>' : ''}
            </div>`;
          }).join('') : '<p class="xeno-hint">尚未穿戴皮躯或肉躯，可从下方库存叠加穿戴。</p>'}
          ${['outerwear', 'underwear', 'privacyCover', 'accessories'].map((slot, idx) => `
            <div class="wardrobe-slot-row">
              <div class="slot-head">
                <span class="slot-tag">${idx + 3}. ${esc(SLOT_NAMES[slot])}槽</span>
                <strong>${esc(entity.outfit[slot] || '无')}</strong>
                <div class="slot-btns">
                  <button type="button" class="xeno-mini-btn primary" data-action="pick-slot" data-slot="${esc(slot)}">换装</button>
                  <button type="button" class="xeno-mini-btn" data-action="edit-slot-text" data-slot="${esc(slot)}">改写</button>
                  <button type="button" class="xeno-mini-btn danger" data-action="unequip-slot" data-slot="${esc(slot)}">脱下</button>
                </div>
              </div>
              ${slot === 'outerwear' && hasCoat ? `
                <div class="xeno-row-controls">
                  <button type="button" class="xeno-mini-btn ${entity.outfit.coatPose === 'cover' ? 'primary' : ''}" data-action="coat-pose" data-pose="cover">风衣：遮蔽形态</button>
                  <button type="button" class="xeno-mini-btn ${entity.outfit.coatPose === 'open' ? 'primary' : ''}" data-action="coat-pose" data-pose="open">风衣：双手敞开展露</button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </section>
    `;
  }

  function conversionKeys(entry) {
    return `data-visit="${esc(api.statusVisit())}" data-id="${esc(entry.itemId)}"
      data-relation="${esc(entry.pair.id)}" data-target="${esc(entry.pair.target.ref.id)}"`;
  }

  function conversionCard(entry,item,entity,occupied) {
    const keys = conversionKeys(entry);
    const ring = item.category === 'flesh_ring';
    const equip = `data-action="equip-item" data-wearer="${esc(entity.id)}" ${keys}`;
    return `<article class="tb-card"><div class="tb-info">
      <strong class="tb-title">${esc(item.name)}</strong>
      <p class="tb-spec">仅本聊天 · 剧情所有者：${esc(entry.ownerRef.name)}（不限制穿戴者）</p>
      <p class="tb-desc">${occupied ? '请先由「'+esc(occupied.entity.name || '主角')+'」手动脱下，再还原或换人穿戴。'
        : '还原后这件装备将移出衣柜。若有相关状态锁，请先手动解锁。'}</p>
      ${!occupied ? `<div class="tb-buy-group">
        ${ring ? `<button type="button" class="tb-btn-cart" ${equip} data-mode="forward">前方延展</button>
          <button type="button" class="tb-btn-buy" ${equip} data-mode="backward">后方延展</button>`
          : `<button type="button" class="tb-btn-buy" ${equip}>立即穿戴</button>`}
        ${wearLayers(entity).length ? `<button type="button" class="tb-btn-cart" ${equip} data-replace="true" data-mode="${ring ? 'backward' : ''}">换最外层</button>` : ''}
      </div>` : ''}
      <button type="button" class="xeno-btn secondary full" data-action="restore-role-item" ${keys}
        ${occupied ? 'disabled' : ''}>还原角色 · ${esc(entry.pair.target.ref.name)}</button>
    </div></article>`;
  }

  function renderLibrary(xeno, entity) {
    const conversions = xeno.fusion?.conversions || [];
    const pending = conversions.filter(e => !e.registered && activeTab === (e.branch === '皮躯化' ? 'skin_suit' : 'flesh_ring'));
    const category = (xeno.items || []).filter(i => i.category === activeTab && (i.owned || api.soulCanWear?.(i.id,i.instanceId)));
    const labels = [...new Set(category.flatMap(item=>item.wardrobeTags || []))].sort();
    const query = search.trim().toLowerCase();
    const owned = category.filter(item =>
      (activeTab !== 'apparel' || apparelFilter === 'all' || item.slot === apparelFilter)
      && (!tag || !labels.includes(tag) || item.wardrobeTags?.includes(tag))
      && (!query || [item.name,item.shortName,item.summary,...(item.wardrobeTags || [])].join(' ').toLowerCase().includes(query)));
    return `
      <section class="xeno-module-card">
        <div class="xeno-sec-title">
          <strong>我的衣柜库存（仅显示已拥有单品）</strong>
          <small>共 ${owned.length} 件</small>
        </div>
        <div class="xeno-row-controls"><button type="button" class="xeno-btn primary" data-action="register-crafted">＋ 登记自制装备</button><span class="xeno-hint">已制作或已获得的装备可直接入柜。</span></div>
        <div class="xeno-row-controls">
          <input type="search" class="xeno-input" data-field="wardrobe-search" aria-label="搜索衣柜" placeholder="搜索名称、描述或标签" value="${esc(search)}">
          <select class="xeno-select" data-change="wardrobe-tag" aria-label="风格标签"><option value="">全部标签</option>
            ${labels.map(label=>`<option value="${esc(label)}" ${label===tag?'selected':''}>${esc(label)}</option>`).join('')}
          </select>
        </div>
        ${activeTab === 'apparel' ? `
          <div class="xeno-chip-group">
            ${[['all', '全部服饰'], ['outerwear', '外搭衣物'], ['underwear', '内衣裤装'], ['privacyCover', '隐私遮挡'], ['accessories', '附加饰品']].map(([k, label]) => `
              <button type="button" class="xeno-chip ${apparelFilter === k ? 'active' : ''}" data-action="filter-apparel" data-filter="${esc(k)}">${esc(label)}</button>
            `).join('')}
          </div>
        ` : ''}
        ${pending.map(entry => `<div class="xeno-active-banner">
          <p>${esc(entry.pair.target.ref.name)} · ${esc(entry.branch)}待登记到本聊天衣柜</p>
          <button type="button" class="xeno-btn secondary" data-action="register-role-item" ${conversionKeys(entry)}>补登记</button>
        </div>`).join('')}
        ${owned.length ? `
          <input type="file" accept="image/*" id="wardrobe-item-file" data-change="wardrobe-item-file" hidden>
          <div class="tb-product-list">
            ${owned.map(item => {
              const occupied = itemOccupant(xeno, item.id);
              const receipt = conversions.find(e => e.registered && e.itemId === item.id);
              if (receipt) return conversionCard(receipt,item,entity,occupied);
              if (!item.owned) return `<article class="tb-card">
                <div class="tb-info">
                  <strong class="tb-title">${esc(item.name)}</strong>
                  <p class="tb-desc">${esc(item.summary)}</p>
                  <p class="tb-spec">Soul · 仅本聊天可用</p>
                  <button type="button" class="tb-btn-buy" data-action="equip-item" data-id="${esc(item.id)}"
                    data-instance="${esc(item.instanceId)}" data-visit="${esc(api.statusVisit())}" ${occupied ? 'disabled' : ''}>
                    ${occupied ? '使用中，请先脱下' : '立即穿戴'}</button>
                </div>
              </article>`;
              const isEquipped = occupied?.entity.name === entity.name;
              const layer = item.category === 'skin_suit' && skinOwner(xeno, item.id).layer;
              const current = currentSkin(item, layer);
              const isDrawing = drawingIds.has(item.id);
              return `
                <article class="tb-card ${isEquipped ? 'equipped' : ''}" data-action="view-design" data-id="${esc(item.id)}">
                  <div class="tb-img-box">
                    ${item.imageData
                      ? `<img src="${esc(item.imageData)}" alt="${esc(item.shortName)}" data-action="preview-item-img" data-id="${esc(item.id)}">`
                      : `<div class="tb-img-empty">
                           <span class="tb-img-cat">${esc(SLOT_NAMES[item.slot] || item.category)}</span>
                           <small>${isDrawing ? 'AI 绘图中…' : '暂无配图'}</small>
                         </div>`}
                    <div class="tb-img-actions">
                      <button type="button" class="tb-img-btn" data-action="upload-item-img" data-id="${esc(item.id)}" title="上传本地图片">📷 上传</button>
                      <button type="button" class="tb-img-btn" data-action="draw-item-img" data-id="${esc(item.id)}" ${isDrawing ? 'disabled' : ''} title="AI 生成商品图">${isDrawing ? '绘图中' : '🎨 生图'}</button>
                    </div>
                  </div>
                  <div class="tb-info">
                    <div class="tb-title-row">
                      <strong class="tb-title">${esc(item.name)}</strong>
                      <button type="button" class="tb-del-btn" data-action="delete-wardrobe-item" data-id="${esc(item.id)}" title="删除单品" aria-label="删除 ${esc(item.name)}">×</button>
                    </div>
                    <p class="tb-desc">${esc(item.summary)}</p>
                    <button type="button" class="xeno-mini-btn" data-action="item-tags" data-id="${esc(item.id)}">${item.wardrobeTags?.length ? esc(item.wardrobeTags.join('、')) : '添加标签'}</button>
                    ${occupied ? `<p class="tb-spec">使用中：${esc(occupied.entity.name || '主角')}${occupied.layer ? ` · 第 ${occupied.layer} 层` : ''}</p>` : ''}
                    ${item.category === 'skin_suit' ? `<button type="button" class="xeno-mini-btn" data-action="skin-form" data-id="${esc(item.id)}">当前形态 · ${layer?.temporaryForm ? '临时' : item.form ? '已变化' : '原形'}</button>` : ''}
                    ${current.bodyBuild ? `<p class="tb-spec"><b>体态：</b>${esc(current.bodyBuild)}</p>` : ''}
                    ${item.gender ? `<p class="tb-spec"><b>身体类型：</b>${esc(item.gender)}${item.source === 'crafted' ? ' · 自制／已获得' : ''}</p>` : ''}
                    ${item.abilities ? `<p class="tb-spec"><b>特殊能力：</b>${esc(item.abilities)}</p>` : ''}
                    <div class="tb-bottom-row">
                      <div class="tb-buy-group">
                        ${occupied ? '<button type="button" class="tb-btn-buy" disabled>已占用，请先脱下</button>' : item.category === 'flesh_ring' ? `
                          <button type="button" class="tb-btn-cart" data-action="equip-item" data-id="${esc(item.id)}" data-mode="forward">前方延展</button>
                          <button type="button" class="tb-btn-buy" data-action="equip-item" data-id="${esc(item.id)}" data-mode="backward">后方延展</button>
                        ` : `
                          ${item.source === 'fusion' ? `<button type="button" class="tb-btn-cart" data-action="restore-fusion-item" data-id="${esc(item.id)}">还原角色</button>` : ''}
                          <button type="button" class="tb-btn-buy" data-action="equip-item" data-id="${esc(item.id)}">立即穿戴</button>
                        `}
                        ${!occupied && item.category !== 'apparel' && wearLayers(entity).length ? `<button type="button" class="tb-btn-cart" data-action="equip-item" data-id="${esc(item.id)}" data-replace="true" ${item.category === 'flesh_ring' ? 'data-mode="backward"' : ''}>换最外层</button>` : ''}
                      </div>
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="xeno-reserved-box">
            <p>${category.length ? '没有符合筛选条件的单品' : `衣柜的「${activeTab === 'skin_suit' ? '皮躯库' : activeTab === 'flesh_ring' ? '肉躯库' : '服饰与饰品库'}」目前为空`}</p>
            <p class="sub">可以直接登记自制装备，也可前往商城购买，或通过异构终端的转化功能获得。</p>
            <div class="xeno-row-controls" style="justify-content:center;margin-top:10px">
              <button type="button" class="xeno-btn primary" data-action="go-mall">🛒 前往购物商城选购</button>
            </div>
          </div>
        `}
      </section>
    `;
  }

  function renderSets(xeno) {
    const sets = xeno.wardrobeSets || [];
    return `<section class="xeno-module-card"><div class="xeno-sec-title"><strong>常用搭配</strong>
      <button class="xeno-mini-btn primary" data-action="save-current-set">存一套</button></div>
      ${sets.map(set=>`<div class="xeno-row-controls">
        <button class="xeno-mini-btn" data-action="apply-set" data-id="${esc(set.id)}">${esc(set.name)} · 预览穿戴</button>
        <button class="xeno-mini-btn" data-action="delete-set" data-id="${esc(set.id)}" aria-label="删除搭配 ${esc(set.name)}">删除</button>
      </div>`).join('')}
    </section>`;
  }

  function outfitSheet(targetKey,{slot, set, save = false}) {
    const xeno = xenoState(), wearer = getEntity(xeno,targetKey);
    const chatKey = api.statusChatKey?.();
    const items = clothingItems(xeno);
    const slots = slot ? [slot] : Object.keys(OUTFIT_LABELS);
    const fields = set ? '' : slots.map(field=>{
      const linked = save ? wearer.outfit[field+'ItemId'] : '';
      return `<label class="field"><span>${OUTFIT_LABELS[field]}</span><select class="xeno-select" data-wardrobe-piece="${field}">
        <option value="">${save ? '不加入搭配' : '请选择衣柜单品'}</option>
        ${items.filter(item=>item.slot===field).map(item=>`<option value="${esc(item.id)}" ${item.id===linked?'selected':''}>${esc(item.name)}</option>`).join('')}
      </select></label>`;
    }).join('');
    const d = ctx.dialog(save ? '保存搭配' : set ? set.name : '更换'+OUTFIT_LABELS[slot],
      `${save ? '<label class="field"><span>搭配名称</span><input class="xeno-input" data-set-name maxlength="60"></label>' : ''}
      ${fields}<div data-outfit-preview aria-live="polite"></div>
      <div class="actions"><button class="primary" type="button" data-outfit-confirm>${save?'保存':'确认穿戴'}</button></div>`);
    const submit = d.body.querySelector('[data-outfit-confirm]');
    const pieces = () => set?.pieces || Object.fromEntries([...d.body.querySelectorAll('[data-wardrobe-piece]')]
      .map(node=>[node.dataset.wardrobePiece,node.value]).filter(([,id])=>id));
    let plan;
    function preview() {
      if (save) return;
      plan = wardrobePreview(xenoState(),targetKey,pieces());
      submit.disabled = !!plan.errors.length || !plan.changes.length;
      d.body.querySelector('[data-outfit-preview]').textContent = [
        plan.wearer,...plan.changes.map(change=>OUTFIT_LABELS[change.slot]+'：'+change.before+' → '+change.after),
        ...plan.errors, ...(!plan.changes.length && !plan.errors.length ? ['当前无穿戴变化'] : [])
      ].join('\n');
    }
    preview();
    d.body.addEventListener('change',preview);
    submit.addEventListener('click',async()=>{
      submit.disabled = true;
      try {
        if (chatKey !== api.statusChatKey?.()) throw Error('聊天已切换，请重新打开衣柜');
        if (save) await api.xenoAct('saveWardrobeSet',{name:d.body.querySelector('[data-set-name]').value,pieces:pieces()});
        else await api.xenoAct('wearWardrobeSet',{targetKey,chatKey,pieces:pieces(),signature:plan.signature});
        d.close(true);
        ctx.notify(save?'已保存搭配':'已更新穿戴');
      } catch (error) {
        submit.disabled = false;
        ctx.notify(error.message,{error:true});
      }
    });
  }

  function openDesignSheet(item) {
    return openItemEditor(ctx, {item});
  }

  v.refresh = () => {
    const xeno = xenoState();
    const targetKey = xeno.wardrobeTarget || '__protagonist__';
    const entity = getEntity(xeno, targetKey) || xeno.protagonist;

    v.draw(`
      ${heading(
        '衣柜',
        `<button type="button" class="round-button" data-action="go-xeno" title="打开异构终端">${icon('wand')}</button>
         <button type="button" class="round-button" data-action="go-mall" title="打开购物商城">${icon('shop')}</button>`,
        'Living Wardrobe'
      )}
      ${renderOverview(xeno, entity, targetKey)}
      ${renderSets(xeno)}
      <nav class="xeno-module-tabs cols-3" aria-label="衣柜分类">
        <button type="button" class="xeno-tab ${activeTab === 'skin_suit' ? 'active' : ''}" data-action="wardrobe-tab" data-tab="skin_suit">皮躯库</button>
        <button type="button" class="xeno-tab ${activeTab === 'flesh_ring' ? 'active' : ''}" data-action="wardrobe-tab" data-tab="flesh_ring">肉躯库</button>
        <button type="button" class="xeno-tab ${activeTab === 'apparel' ? 'active' : ''}" data-action="wardrobe-tab" data-tab="apparel">服饰与饰品库</button>
      </nav>
      ${renderLibrary(xeno, entity)}
    `);
    if (fusionInvolves(xeno,entity)) {
      const locked = ['recognize-worn','pick-slot','edit-slot-text','unequip-slot','coat-pose','equip-item','apply-set','use-ability'];
      for (const button of v.root.querySelectorAll('button[data-action]'))
        if (locked.includes(button.dataset.action)) button.disabled = true;
    }
  };

  v.on('click', '[data-action]', async el => {
    const act = el.dataset.action;
    const xeno = xenoState();
    const targetKey = xeno.wardrobeTarget || '__protagonist__';
    const entity = getEntity(xeno, targetKey) || xeno.protagonist;

    if (act === 'recognize-worn') {
      if (el.dataset.visit !== api.statusVisit() || el.dataset.wearer !== entity.id ||
          v.root.querySelector('[data-change="select-wardrobe-person"]')?.value !== targetKey)
        throw Error('聊天或穿戴角色已变化，请重新选择');
      return recognizeWorn(ctx, entity.id);
    }
    if (act === 'use-ability') return useAbility(ctx,el);
    if (act === 'go-xeno') { ctx.open('xeno'); return; }
    if (act === 'go-mall') { ctx.open('mall'); return; }
    if (act === 'pick-slot') { outfitSheet(targetKey,{slot:el.dataset.slot}); return; }
    if (act === 'save-current-set') { outfitSheet(targetKey,{save:true}); return; }
    if (act === 'apply-set' || act === 'delete-set') {
      const set = xeno.wardrobeSets?.find(row=>row.id===el.dataset.id);
      if (!set) return;
      if (act === 'apply-set') outfitSheet(targetKey,{set});
      else {
        const bound = xeno.vnSprites?.some(row=>row.wardrobeId===set.id);
        const note = bound ? '删除后，视觉小说会解除这套搭配的立绘绑定，图片保留在相册。' : '';
        if (await ctx.confirm('删除「'+set.name+'」搭配？',note)) await api.xenoAct('deleteWardrobeSet',{id:set.id});
      }
      return;
    }
    if (act === 'skin-form') {
      const item = xeno.items.find(i => i.id === el.dataset.id && i.owned && i.category === 'skin_suit');
      if (item) editSkinForm(ctx, xeno, item);
      return;
    }
    if (act === 'item-tags') {
      const item = xeno.items.find(row=>row.id===el.dataset.id && row.owned);
      if (!item) return;
      const d = ctx.dialog('编辑标签',`<label class="field"><span>标签（用逗号或顿号分隔）</span>
        <input class="xeno-input" aria-label="标签" value="${esc((item.wardrobeTags || []).join('、'))}"></label>
        <div class="actions"><button class="primary" type="button" data-save-tags>保存</button></div>`);
      const save = d.body.querySelector('[data-save-tags]');
      save.addEventListener('click',async()=>{
        save.disabled = true;
        try {
          await api.xenoAct('tagWardrobeItem',{id:item.id,tags:d.body.querySelector('input').value});
          d.close(true);
        } catch (error) {save.disabled = false; ctx.notify(error.message,{error:true});}
      });
      return;
    }
    if (act === 'delete-wardrobe-item') {
      const item = xeno.items.find(i => i.id === el.dataset.id);
      const discardConfirm = {visit:api.statusVisit(), signature:wardrobeDiscardSignature(xeno,item)};
      if (await ctx.confirm(`删除「${item.name}」？`, item.listed === false ? '将删除这件衣柜单品，并解除对应穿戴。' : '将从衣柜移除并解除穿戴。商城保留此商品，可重新购买。购买费用不退还。')) {
        if (v.disposed) return;
        await api.xenoAct('discardWardrobeItem', {itemId: item.id, discardConfirm});
        ctx.notify('单品已删除');
      }
      return;
    }
    if (act === 'register-crafted') { openItemEditor(ctx, {category: activeTab}); return; }
    if (act === 'view-wearer-portrait') {
      openEntityPortraitDialog(ctx, targetKey);
      return;
    }
    if (act === 'draw-wearer-portrait') {
      if (!api.drawReady?.()) {
        openEntityPortraitDialog(ctx, targetKey);
        return;
      }
      await v.busy(el, async () => {
        const url = await generateEntityPortrait(ctx, targetKey);
        if (url) openEntityPortraitDialog(ctx, targetKey);
      });
      return;
    }
    if (act === 'wardrobe-tab') { activeTab = el.dataset.tab; tag = ''; v.refresh(); return; }
    if (act === 'filter-apparel') { apparelFilter = el.dataset.filter; v.refresh(); return; }
    if (act === 'skin-face') {
      await api.xenoAct('updateMountOption', {targetKey, itemId: el.dataset.id, patch: {skinFaceMode: el.dataset.mode}});
      return;
    }
    if (act === 'layer-organ') {
      const layer = wearLayers(entity).find(layer => layer.itemId === el.dataset.id);
      if (!layer) return;
      await api.xenoAct('updateMountOption', {targetKey, itemId: layer.itemId, patch: {[layer.kind === 'skin_suit' ? 'skinOrganOut' : 'organOut']: !layer.organOut}});
      return;
    }
    if (act === 'ring-mode') {
      const layer = wearLayers(entity).find(layer => layer.itemId === el.dataset.id);
      if (!layer) return;
      const mode = el.dataset.mode;
      const patch = mode === 'idle' ? {fleshExtendMode: 'idle'}
        : {[mode === 'forward' ? 'fleshForwardEnabled' : 'fleshBackwardEnabled']: !extensionEnabled(layer.extendMode, mode)};
      await api.xenoAct('updateMountOption', {targetKey, itemId: layer.itemId, patch});
      return;
    }
    if (act === 'ring-face') {
      await api.xenoAct('updateMountOption', {targetKey, itemId: el.dataset.id, patch: {fleshFaceMode: el.dataset.mode}});
      return;
    }
    if (act === 'coat-pose') {
      await api.xenoAct('updateMountOption', {targetKey, patch: {coatPose: el.dataset.pose}});
      return;
    }
    if (act === 'pick-item-fav-voice' || act === 'pick-item-list-voice') {
      const item = xeno.items.find(i => i.id === el.dataset.id);
      if (!item) return;
      const voiceEdit = {visit:api.statusVisit(), signature:wardrobeVoiceSignature(xeno, item)};
      const picker = act === 'pick-item-list-voice' ? openItemVoiceListPicker : openVoicePoolPickerDialog;
      picker(ctx, {
        currentValue: itemVoiceRef(xeno, item),
        onSelect: async (ref, label) => {
          if (v.disposed) return;
          try {
            await api.xenoAct('saveItem', {id: item.id, voiceRole: ref, voiceEdit});
            ctx.notify(ref ? `已为「${item.shortName || item.name}」绑定${label}` : '已清除该装备的音色绑定');
          } catch (error) { ctx.notify(error.message, {error:true}); }
        }
      });
      return;
    }
    if (act === 'unequip-slot') {
      await api.xenoAct('unequipSlot', {targetKey, slot: el.dataset.slot, itemId: el.dataset.id || ''});
      ctx.notify('已按从外到内的顺序脱下');
      return;
    }
    if (act === 'edit-slot-text') {
      const slot = el.dataset.slot;
      const slotEdit = {visit: api.statusVisit(), signature: wardrobeSlotSignature(xeno, targetKey, slot)};
      const d = ctx.dialog(`改写${SLOT_NAMES[slot] || '着装'}`, `
        <div class="xeno-sheet-form">
          <label class="xeno-field-inline">
            <span>当前${esc(SLOT_NAMES[slot])}描述</span>
            <textarea class="xeno-textarea" rows="3" data-slot-val>${esc(entity.outfit[slot] || '')}</textarea>
          </label>
          <div class="actions">
            <button type="button" class="secondary" data-sheet-cancel>取消</button>
            <button type="button" class="primary" data-sheet-save>保存</button>
          </div>
        </div>
      `);
      d.body.addEventListener('click', async e => {
        if (!d.live || v.disposed) return;
        if (e.target.closest('[data-sheet-cancel]')) return d.close(null);
        if (e.target.closest('[data-sheet-save]')) {
          const val = d.body.querySelector('[data-slot-val]')?.value?.trim() || '无';
          try {await api.xenoAct('updateMountOption', {targetKey, slotEdit, patch: {[slot]: val}});} catch (error) {return ctx.notify(error.message,{error:true});}
          d.close(true);
        }
      });
      return;
    }
    if (act === 'register-role-item' || act === 'restore-role-item') return manageRoleConversion(ctx,el.dataset);
    if (act === 'equip-item') {
      if (el.dataset.relation && (el.dataset.wearer !== entity.id || el.dataset.visit !== api.statusVisit() ||
          v.root.querySelector('[data-change="select-wardrobe-person"]')?.value !== targetKey ||
          !xeno.fusion.conversions?.some(e => e.registered && e.itemId === el.dataset.id &&
            e.pair.id === el.dataset.relation && e.pair.target.ref.id === el.dataset.target)))
        throw Error('转化装备或穿戴角色已变化，请重新打开衣柜');
      await api.xenoAct('equipItem', {targetKey, itemId: el.dataset.id, instanceId:el.dataset.instance, visit:el.dataset.visit, mode: el.dataset.mode || '', replace: el.dataset.replace === 'true'});
      ctx.notify(`已为「${entity.name}」穿戴单品`);
      return;
    }
    if (act === 'view-design') {
      const item = xeno.items.find(i => i.id === el.dataset.id);
      if (item) openDesignSheet(item);
      return;
    }
    if (act === 'preview-item-img') {
      const item = xeno.items.find(i => i.id === el.dataset.id);
      if (item?.imageData) {
        ctx.dialog(item.shortName || item.name, `<img class="wardrobe-sheet-img" style="max-height:65vh;object-fit:contain" src="${esc(item.imageData)}" alt="">`);
      }
      return;
    }
    if (act === 'upload-item-img') return upload.choose(xeno, el.dataset.id);
    if (act === 'draw-item-img') {
      const item = xeno.items.find(i => i.id === el.dataset.id);
      if (!item || drawingIds.has(item.id)) return;
      drawingIds.add(item.id);
      v.refresh();
      try {
        const url = await generateItemPreview(ctx, currentSkin(item, skinOwner(xeno,item.id).layer));
        if (url) ctx.notify(`已生成「${item.shortName}」的配图并同步至商城与衣柜`);
      } finally {
        drawingIds.delete(item.id);
        v.refresh();
      }
      return;
    }
    if (act === 'restore-fusion-item') {
      const item = xeno.items.find(i => i.id === el.dataset.id);
      if (!item) return;
      const restoreConfirm = {visit:api.statusVisit(), signature:livingRestoreSignature(xeno, item.id)};
      if (await ctx.confirm(`还原「${item.name}」？`, '将通过再次肉体融合并正常分离，把该活体装备重新还原为鲜活的目标角色。')) {
        if (v.disposed) return;
        await api.xenoAct('restoreLivingItem', {itemId: item.id, restoreConfirm});
        ctx.notify('已成功还原为独立角色！');
      }
    }
  });

  const searchChanged = (el,event) => {
    if (event.isComposing || search === el.value) return;
    const start = el.selectionStart, end = el.selectionEnd;
    search = el.value;
    v.refresh();
    v.root.querySelector('[data-field="wardrobe-search"]')?.setSelectionRange(start,end);
  };
  v.on('input', '[data-field="wardrobe-search"]', searchChanged);
  v.on('compositionend', '[data-field="wardrobe-search"]', searchChanged);

  v.on('change', '[data-change]', async el => {
    if (el.dataset.change === 'wardrobe-tag') { tag = el.value; v.refresh(); return; }
    if (el.dataset.change === 'select-wardrobe-person') {
      await api.xenoAct('selectWardrobeTarget', {key: el.value});
      return;
    }
    if (el.dataset.change === 'wardrobe-item-file') return upload.change(el);
  });

  v.refresh();
  return v;
}
