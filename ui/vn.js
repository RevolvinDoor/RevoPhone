import {createView, esc, heading} from './common.js';
import {getEntity} from '../core/xeno.js';
import {STATUS_OUTFIT_FIELDS} from '../core/character-status.js';
import {findVnPortrait,matchingVnWardrobeSets,vnGenerationSnapshot,vnPortraitRequest,vnTagList,VN_DEFAULT_POSE} from '../core/vn-portraits.js';
import {reviewPortraitBackground} from './vn-cutout.js';

export function visualNovelApp(ctx) {
  const {api} = ctx, v = createView(ctx,'vn');
  let selected = '', selectedWardrobe = '', selectedLook = '', uploadScope = null, displayedScope = null;
  const state = () => api.getState();
  const cast = s => [...new Set([s.xeno.protagonist.name || '主角',...s.xeno.targets.map(row=>row.name),
    ...api.vnTavernNames(),...s.routes.filter(row=>row.roleType!=='narrator').map(row=>row.name)].filter(Boolean))];
  const portraitOf = (s,scope) => findVnPortrait(s.xeno.vnSprites,scope.cardKey,scope.name,scope.wardrobeId);
  const wearer = (s,name) => getEntity(s.xeno,name) || (name==='主角' ? s.xeno.protagonist : null);
  const wardrobeOf = (s,id) => s.xeno.wardrobeSets?.find(set=>set.id===id);
  function selectCast(name) {
    selected = name;
    selectedWardrobe = '';
    selectedLook = '';
  }
  function binding(s, action) {
    const scope = {name:selected,cardKey:api.vnCardKey(),chatKey:api.statusChatKey(),wardrobeId:selectedWardrobe};
    const portrait = portraitOf(s,scope);
    const variant = portrait?.variants?.find(row=>row.id===selectedLook);
    if (selectedLook && !variant && ['draw','upload','album','bound'].includes(action)) throw Error('立绘版本已删除，请重新选择');
    if (action==='upload' || action==='album' || action==='bound') {
      scope.photoEdit = {visit:api.statusVisit(), wearerId:getEntity(s.xeno,scope.name)?.id};
      scope.previousPhoto = (variant || portrait)?.photo || '';
      if (variant) scope.variant = action==='bound' ? variant : {id:variant.id};
      return scope;
    }
    return variant ? {...scope,variant} : scope;
  }
  function checkScope(scope) {
    if (v.disposed || api.statusChatKey?.()!==scope.chatKey || api.vnCardKey()!==scope.cardKey) {
      throw Error('聊天或角色卡已切换，请重新操作');
    }
    const s = (scope.wardrobeId || scope.photoEdit || scope.generation) && state();
    if (scope.wardrobeId && !wardrobeOf(s,scope.wardrobeId)) throw Error('这套衣柜搭配已删除，请重新选择');
    if (scope.generation) {
      const {visit,wearerId,look,before} = scope.generation;
      if (api.statusVisit()!==visit || selected!==scope.name || selectedWardrobe!==scope.wardrobeId ||
          selectedLook!==look || !cast(s).includes(scope.name) || getEntity(s.xeno,scope.name)?.id!==wearerId ||
          vnGenerationSnapshot(portraitOf(s,scope),scope.variant?.id)!==before)
        throw Error('立绘目标或版本已变化，请重新选择。已生成的图片可从相册选取。');
    }
    if (scope.photoEdit) {
      const portrait = portraitOf(s,scope);
      const sprite = scope.variant ? portrait?.variants?.find(row=>row.id===scope.variant.id) : portrait;
      if (api.statusVisit()!==scope.photoEdit.visit || selected!==scope.name || selectedWardrobe!==scope.wardrobeId ||
          selectedLook!==(scope.variant?.id || '') || !cast(s).includes(scope.name) ||
          getEntity(s.xeno,scope.name)?.id!==scope.photoEdit.wearerId || (sprite?.photo || '')!==scope.previousPhoto)
        throw Error('立绘目标或图片已变化，请重新选图');
    }
  }
  async function bind(scope,photo,details={}) {
    checkScope(scope);
    await api.xenoAct('setVnSprite',{...scope,photo,...details});
    v.refresh();
  }
  async function bindPicture(scope,source,{details={},recut=false}={}) {
    const verify = ()=>checkScope(scope);
    verify();
    if (!source?.blob) throw Error('相册中的图片已不存在，请重新选图');
    const blob = await reviewPortraitBackground(ctx,source.blob,{verify,always:recut});
    if (!blob || (recut && blob===source.blob)) return false;
    verify();
    const changed = blob!==source.blob;
    const sourceName = source.name || '立绘-'+scope.name;
    const name = changed ? sourceName.replace(/\.[^.]+$/,'').slice(0,500)+'-透明.png' : sourceName;
    const photo = changed || !source.id ? await api.addPhoto({name,blob,info:source.info}) : source;
    await bind(scope,photo.id,recut ? {recut:true} : details);
    return true;
  }
  v.refresh = () => {
    const s = state(), names = cast(s);
    if (!names.includes(selected)) selectCast(names[0]);
    const sets = s.xeno.wardrobeSets || [];
    if (!sets.some(set=>set.id===selectedWardrobe)) selectedWardrobe = '';
    const matching = new Set(matchingVnWardrobeSets(sets,wearer(s,selected)?.outfit).map(set=>set.id));
    const portrait = portraitOf(s,{cardKey:api.vnCardKey(),name:selected,wardrobeId:selectedWardrobe});
    const variants = portrait?.variants || [];
    if (!variants.some(row=>row.id===selectedLook)) selectedLook = '';
    const ref = selectedLook ? variants.find(row=>row.id===selectedLook) : portrait;
    // Unbind and recut must target the displayed photo, never a fallback resolved at click time.
    displayedScope = ref?.photo ? binding(s,'bound') : null;
    const floors = api.vnChoices();
    const narrators = api.vnNarrators();
    v.draw(`${heading('视觉小说','')}
      <section class="xeno-module-card">
        <div class="xeno-row-controls"><button class="xeno-btn primary" data-vn="latest" ${floors.length?'':'disabled'}>从最新一楼播放</button>
        <button class="xeno-btn" data-vn="first" ${floors.length?'':'disabled'}>从首个已加载楼层播放</button></div>
        <label class="field"><span>指定楼层</span><select class="xeno-select" data-vn-floor ${floors.length?'':'disabled'}>
          ${floors.map(row=>`<option value="${row.id}">第 ${row.id} 楼 · ${esc(row.name)}</option>`).join('')}
        </select></label>
        <button class="xeno-mini-btn" data-vn="floor" ${floors.length?'':'disabled'}>播放选中楼层</button>
        <label class="field"><span>旁白角色</span><select class="xeno-select" data-vn-narrator>
          <option value="">${narrators.selected && !narrators.roles.some(role=>role.id===narrators.selected) ? '原角色音色不可用，请重新选择' : '选择旁白角色'}</option>
          ${narrators.roles.map(role=>`<option value="${esc(role.id)}" ${role.id===narrators.selected?'selected':''}>${esc(role.name)}</option>`).join('')}
        </select></label>
        ${narrators.roles.length?'':'<p class="hint">先在「角色」里给一个角色设置音色。</p>'}
        ${floors.length?'<p class="hint">舞台里点文字继续。可单独开随页语音和旁白。</p>':''}
        ${floors.length?'':'<p class="hint">先在酒馆打开并显示要播放的正文。</p>'}
      </section>
      <section class="xeno-module-card">
        <label class="field"><span>角色立绘</span><select class="xeno-select" data-vn-cast>
          ${names.map(name=>`<option value="${esc(name)}" ${name===selected?'selected':''}>${esc(name)}</option>`).join('')}
        </select></label>
        ${sets.length ? `<label class="field"><span>立绘搭配</span><select class="xeno-select" data-vn-wardrobe>
          <option value="">通用立绘</option>
          ${sets.map(set=>`<option value="${esc(set.id)}" ${selectedWardrobe===set.id?'selected':''}>${esc(set.name)}${matching.has(set.id)?' · 当前穿着':''}</option>`).join('')}
        </select></label>` : ''}
        <label class="field"><span>立绘版本</span><select class="xeno-select" data-vn-look>
          <option value="">默认立绘</option>
          ${variants.map(row=>`<option value="${esc(row.id)}" ${selectedLook===row.id?'selected':''}>${esc(row.label)}</option>`).join('')}
        </select></label>
        <div class="xeno-row-controls">
          <button class="xeno-mini-btn" data-vn="base">编辑基础外貌词</button>
          <button class="xeno-mini-btn" data-vn="new-look">生成新动作或表情</button>
          ${selectedLook ? '<button class="xeno-mini-btn" data-vn="look-label">编辑名称和触发词</button>' : ''}
        </div>
        <div class="xeno-row-controls"><button class="xeno-mini-btn" data-vn="upload">上传立绘</button>
        <button class="xeno-mini-btn" data-vn="album">从相册选</button>
        <button class="xeno-mini-btn" data-vn="draw">生成立绘</button>
        ${ref?.photo ? '<button class="xeno-mini-btn" data-vn="view">查看立绘</button><button class="xeno-mini-btn" data-vn="cutout">去背景</button><button class="xeno-mini-btn" data-vn="clear">解除绑定</button>' : ''}</div>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" data-vn-file hidden>
        <p class="hint">${selectedWardrobe ? '穿齐这套搭配里的单品时，舞台会优先选用这组图。' : sets.length ? '没有匹配的搭配立绘时使用通用立绘。' : '在衣柜存一套搭配后，可以给它单独绑定立绘。'}</p>
      </section>`);
  };
  function outfitFor(s,scope) {
    const entity = wearer(s,scope.name), set = wardrobeOf(s,scope.wardrobeId);
    return STATUS_OUTFIT_FIELDS.map(slot=>{
      const worn = entity?.outfit?.[slot+'ItemId'];
      const id = set ? set.pieces[slot] : worn;
      const item = s.xeno.items.find(row=>row.id===id);
      if (slot==='outerwear' && id===worn && entity?.outfit?.coatPose==='open' && item?.drawPromptOpen) return item.drawPromptOpen;
      if (set) return item?.drawPrompt || item?.appearance || item?.name || '';
      const current = entity?.outfit?.[slot] || '';
      return item?.drawPrompt || (['无', '真空（无内衣）', '真空（未穿内衣裤）'].includes(current) ? '' : current);
    }).filter(Boolean).join(', ');
  }
  const textField = (label,key,value,max) => `<label class="field"><span>${label}</span>
    <textarea class="xeno-textarea" data-portrait="${key}" maxlength="${max}" rows="2">${esc(value)}</textarea></label>`;
  const baseField = ({base,source}) => `
    ${textField('基础外貌 Tag','base',base,1800)}
    ${source ? `<p class="hint">资料来源 · ${esc(source)}</p>` : ''}
    <button class="xeno-mini-btn" type="button" data-extract title="使用设置中的文字模型">从角色资料提取英文 Tag</button>`;

  function bindTagExtraction(d,scope) {
    const button = d.body.querySelector('[data-extract]'), input = d.body.querySelector('[data-portrait="base"]');
    const submit = d.body.querySelector('[data-apply]');
    let pending;
    d.onClose(()=>pending?.abort());
    button.onclick = async () => {
      if (submit.disabled) return;
      const controller = new AbortController();
      pending = controller;
      button.disabled = submit.disabled = input.readOnly = true;
      button.textContent = '正在提取…';
      try {
        checkScope(scope);
        const tags = await api.vnAppearanceTags(scope.name,input.value,controller.signal);
        if (!d.live) return;
        checkScope(scope);
        input.value = tags;
        input.dispatchEvent(new Event('input',{bubbles:true}));
      } catch(error) {
        if (!controller.signal.aborted && d.live) ctx.notify(error.message,{error:true});
      } finally {
        if (pending===controller) pending = null;
        button.disabled = submit.disabled = input.readOnly = false;
        button.textContent = '从角色资料提取英文 Tag';
      }
    };
  }

  function editBase(scope) {
    const d = ctx.dialog('基础外貌词 · '+scope.name,
      `<p class="hint">记录稳定的脸、发型、瞳色和体态。服装与动作在生成时单独填写。</p>
      ${baseField(api.vnAppearance(scope.name))}
      <div class="actions"><button type="button" class="primary" data-apply>保存基础词</button></div>`);
    bindTagExtraction(d,scope);
    const save = d.body.querySelector('[data-apply]');
    save.onclick = async () => {
      save.disabled = true;
      try {
        checkScope(scope);
        const value = d.body.querySelector('[data-portrait="base"]').value.trim(), base = vnTagList(value);
        if (value && !base) throw Error('请先提取或手动填写英文外貌 Tag');
        await api.xenoAct('setVnBase',{...scope,base});
        d.close(true); v.refresh(); ctx.notify('已保存基础外貌词');
      } catch(error) {save.disabled=false;ctx.notify(error.message,{error:true});}
    };
  }

  function editLookLabel(scope) {
    const {variant, ...target} = scope;
    const visit = api.statusVisit(), wearerId = getEntity(state().xeno, scope.name)?.id;
    const before = {label:variant.label, triggers:variant.triggers};
    const d = ctx.dialog('编辑立绘版本',`<label class="field"><span>版本名称</span>
      <input class="xeno-input" data-label maxlength="60" value="${esc(variant.label)}"></label>
      <label class="field"><span>可见台词触发词</span>
      <input class="xeno-input" data-triggers maxlength="300" value="${esc(variant.triggers)}"></label>
      <div class="actions"><button class="primary" type="button" data-apply>保存</button></div>`);
    const save = d.body.querySelector('[data-apply]');
    save.onclick = async () => {
      save.disabled = true;
      try {
        const label = d.body.querySelector('[data-label]').value.trim();
        if (!label) throw Error('请填写版本名称');
        const triggers = d.body.querySelector('[data-triggers]').value.trim();
        checkScope(scope);
        if (selected !== scope.name || selectedWardrobe !== scope.wardrobeId || selectedLook !== variant.id ||
            !cast(state()).includes(scope.name)) throw Error('立绘角色或版本已切换，请重新选择');
        await api.xenoAct('setVnSprite', {...target, variantEdit:{visit, wearerId, id:variant.id, before, label, triggers}});
        d.close(true);
        v.refresh();
      } catch(error) {save.disabled=false;ctx.notify(error.message,{error:true});}
    };
  }

  function draw(scope) {
    const s = state(), variant = scope.variant, portrait = portraitOf(s,scope);
    scope = {...scope,generation:{visit:api.statusVisit(),wearerId:getEntity(s.xeno,scope.name)?.id,
      look:selectedLook,before:vnGenerationSnapshot(portrait,variant?.id)}};
    const appearance = api.vnAppearance(scope.name);
    const wardrobe = wardrobeOf(s,scope.wardrobeId);
    const d = ctx.dialog(['生成立绘',scope.name,wardrobe?.name].filter(Boolean).join(' · '),
      `${variant ? `<label class="field"><span>版本名称</span><input class="xeno-input" data-portrait="label" maxlength="60" value="${esc(variant.label || '')}"></label>
      <label class="field"><span>触发词（在该角色可见台词中匹配，逗号分隔）</span><input class="xeno-input" data-portrait="triggers" maxlength="300" value="${esc(variant.triggers || '')}"></label>` : ''}
      ${baseField(appearance)}
      ${textField('本次穿搭','clothes',variant?.clothes ?? outfitFor(s,scope),1000)}
      ${textField('本次动作或表情','action',variant?.action || (variant ? '' : VN_DEFAULT_POSE),600)}
      ${variant && portrait?.seed>=0 ? '<label class="field"><input type="checkbox" data-portrait-seed checked> 同引擎和模型时复用默认立绘种子</label>' : ''}
      <div class="actions"><button class="primary" type="button" data-apply>在绘图中打开</button></div>`);
    const read = key => d.body.querySelector('[data-portrait="'+key+'"]')?.value.trim() || '';
    bindTagExtraction(d,scope);
    const submit = d.body.querySelector('[data-apply]');
    submit.onclick = () => {
      try {
        checkScope(scope);
        const base = vnTagList(read('base')), label = read('label'), triggers = read('triggers');
        const clothes = read('clothes'), action = read('action');
        if (!base) throw Error('请先提取或手动填写角色的英文外貌 Tag');
        if (variant && (!label || !action)) throw Error('请填写变体名称和动作或表情');
        const request = vnPortraitRequest({base,clothes,action,variant});
        const target = variant ? {...scope,variant:{id:variant.id,label,triggers,clothes,action}} : scope;
        const seedFrom = d.body.querySelector('[data-portrait-seed]')?.checked
          ? {engine:portrait.engine,model:portrait.model,seed:portrait.seed} : null;
        ctx.openDraw({...request,characters:request.characters.map(row=>({...row,name:scope.name})),portrait:{
          name:scope.name,label:[wardrobe?.name,label || '默认立绘'].filter(Boolean).join(' · '),seedFrom,verify:()=>checkScope(target),
          use:async(result,style)=>{
            const photo = await api.getPhoto(result.photoId);
            const details = {seed:result.seed,engine:result.engine,model:result.params?.model,style};
            if (!await bindPicture(target,photo,{details})) return false;
            selected = target.name;
            selectedWardrobe = target.wardrobeId;
            selectedLook = target.variant?.id || '';
            ctx.notify('已绑定立绘');
          }
        }});
      } catch(error) {ctx.notify(error.message,{error:true});}
    };
  }

  v.on('change','[data-vn-cast]',el=>{selectCast(el.value);v.refresh();});
  v.on('change','[data-vn-wardrobe]',el=>{selectedWardrobe=el.value;selectedLook='';v.refresh();});
  v.on('change','[data-vn-narrator]',el=>{api.selectVnNarrator(el.value);v.refresh();});
  v.on('change','[data-vn-look]',el=>{selectedLook=el.value;v.refresh();});
  v.on('change','[data-vn-file]',async el=>{
    const file = el.files?.[0], scope = uploadScope;
    uploadScope = null;
    if (!file) return;
    el.value = '';
    if (!scope) throw Error('请重新选择立绘上传目标');
    if (await bindPicture(scope,{name:file.name,blob:file})) ctx.notify('已绑定立绘');
  });
  v.on('click','[data-vn]',async el=>{
    const action = el.dataset.vn;
    if (['first','latest','floor'].includes(action)) {
      await api.openVn(action==='floor' ? Number(v.root.querySelector('[data-vn-floor]').value) : action);
      return;
    }
    if (action==='clear' || action==='cutout') {
      const scope = displayedScope;
      if (!scope?.previousPhoto) throw Error('请重新选择立绘');
      if (action==='clear') { await bind(scope,''); return; }
      checkScope(scope);
      const photo = await api.getPhoto(scope.previousPhoto);
      if (v.disposed) return;
      if (photo?.id !== scope.previousPhoto) throw Error('原图已变化，请重新选择立绘');
      if (await bindPicture(scope,photo,{recut:true})) ctx.notify('已换成透明立绘');
      return;
    }
    const current = state(), scope = binding(current,action);
    if (action==='base') { editBase(scope); return; }
    if (action==='look-label' && scope.variant) { editLookLabel(scope); return; }
    if (action==='new-look') { draw({...scope,variant:{id:crypto.randomUUID()}}); return; }
    if (action==='draw') { draw(scope); return; }
    if (action==='upload') { uploadScope=scope;v.root.querySelector('[data-vn-file]').click(); return; }
    if (action==='view') {
      const id = (scope.variant || portraitOf(current,scope))?.photo;
      const photo = id && await api.getPhoto(id);
      if (!photo?.blob) throw Error('相册中的图片已不存在，请重新绑定');
      if (v.disposed) return;
      const url = ctx.win.URL.createObjectURL(photo.blob);
      const d = ctx.dialog('立绘 · '+scope.name,`<img src="${esc(url)}" alt="${esc(scope.name)}" style="max-width:100%;max-height:65vh;object-fit:contain">`);
      d.onClose(()=>ctx.win.URL.revokeObjectURL(url));
      return;
    }
    if (action==='album') {
      const photos = await api.listPhotos();
      if (!photos.length) throw Error('相册还没有图片，请先上传');
      if (v.disposed) return;
      checkScope(scope);
      const wardrobe = wardrobeOf(current,scope.wardrobeId);
      const d = ctx.dialog(['选择立绘',scope.name,wardrobe?.name].filter(Boolean).join(' · '),
        `<label class="field"><span>图片</span><select class="xeno-select">${photos.map(photo=>`<option value="${esc(photo.id)}">${esc(photo.name)}</option>`).join('')}</select></label>
         <div class="actions"><button class="primary" type="button" data-apply>用作立绘</button></div>`);
      d.body.querySelector('[data-apply]').onclick = async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const photo = await api.getPhoto(d.body.querySelector('select').value);
          if (!d.live) return;
          d.close(true);
          if (await bindPicture(scope,photo)) ctx.notify('已绑定立绘');
        } catch(error) {ctx.notify(error.message,{error:true});}
        finally {button.disabled=false;}
      };
      return;
    }
  });
  v.refresh();
  return v;
}
