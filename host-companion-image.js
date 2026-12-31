import {activeText} from './core/llm.js';
import {withProxyHeaders} from './core/proxy-url.js';
import {COMPANION_PROFILE_ID, companionPicture} from './core/story-companion.js';
import {imageDraftPrompt, parseImageDraft} from './core/companion-image.js';
import {pictureUrl} from './host-chat.js';
import {hasCompletionService, requestAssistantText} from './host-assistant.js';

function connection(owner, ctx) {
  const text = activeText(owner.settings.text);
  if (text.source === 'custom') return {text, label:'手机自定义接口 · ' + (text.model || '未选模型')};
  const settings = ctx?.chatCompletionSettings;
  const model = ctx?.getChatCompletionModel?.(settings);
  return {text, label:'酒馆聊天补全 · ' + (model || settings?.chat_completion_source || '未选模型'),
    source:settings?.chat_completion_source, proxy:settings?.reverse_proxy, url:settings?.custom_url};
}

export function companionImageDraft(owner, context, revision, seesPictures, check) {
  const store = owner.companionStore, selected = connection(owner,context());
  const {text,label} = selected;
  let busy = false;
  async function verify(signal) {
    check();
    const row = await store.get(COMPANION_PROFILE_ID);
    check();
    if (signal.aborted || owner.companionStore !== store || (row?.revision ?? null) !== revision)
      throw Error('档案已变化，请重新读取档案后再试');
  }

  async function generate(image, signal) {
    if (busy) throw Error('正在生成档案草稿');
    busy = true;
    const current = () => {
      check();
      if (signal.aborted || JSON.stringify(connection(owner,context())) !== JSON.stringify(selected))
        throw Error('已取消或文字模型已切换，请重新打开识图窗口');
    };
    try {
      current();
      if (!image) throw Error('请先选择一张图片');
      const blob = companionPicture(image);
      if (text.source === 'custom' && (!text.model || (!text.url && text.provider !== 'vertexai')))
        throw Error('请先在「引擎 → 文字模型」配置支持图片的接口和模型');
      if (!await seesPictures()) throw Error('当前连接不支持看图。请使用支持图片的文字模型，并在酒馆连接中开启发送内联图片。');
      current();
      const url = await pictureUrl(blob);
      if (!url.startsWith('data:image/jpeg;base64,')) throw Error('无法读取图片，请换一张图');
      await verify(signal);
      current();
      const ctx = context(), messages = imageDraftPrompt(url);
      // Only reuse the multimodal transport. No assistant session, tools, logs,
      // story input, image-less fallback or automatic second submission.
      let dispatched = false;
      const dispatch = () => {
        current();
        if (dispatched) throw Error('请手动重试');
        dispatched = true;
      };
      const transport = {
        textKeys:new Map([[text.id,owner.textKeys.get(text.id)]]),
        textFetch:withProxyHeaders((...args) => { dispatch(); return globalThis.fetch(...args); },owner.tavernHeaders)
      };
      const host = {getRequestHeaders:ctx.getRequestHeaders?.bind(ctx)};
      if (text.source === 'tavern') {
        if (!hasCompletionService(ctx) || ctx.onlineStatus === 'no_connection') throw Error('请先连接支持图片的酒馆聊天补全模型');
        const service = ctx.ChatCompletionService;
        host.mainApi = ctx.mainApi;
        host.chatCompletionSettings = ctx.chatCompletionSettings;
        host.getChatCompletionModel = ctx.getChatCompletionModel?.bind(ctx);
        host.ChatCompletionService = {
          presetToGeneratePayload:service.presetToGeneratePayload.bind(service),
          sendRequest(payload,...args) {
            const parts = payload?.messages?.at(-1)?.content;
            if (!Array.isArray(parts) || !parts.some(p => p.image_url?.url === url))
              throw Error('酒馆未保留所选图片');
            dispatch();
            return service.sendRequest({...payload,messages:structuredClone(messages)},...args);
          }
        };
      }
      let raw;
      try {
        raw = await requestAssistantText(host,transport,{text:{source:text.source,active:text.id,presets:[text]}},messages,{signal});
      } catch {
        current();
        throw Error('识图请求未完成，请检查文字模型的图片支持、连接及凭据。未自动重试。');
      }
      current();
      await verify(signal);
      current();
      if (!dispatched) throw Error('未能发送所选图片');
      return parseImageDraft(raw);
    } finally { busy = false; }
  }
  return Object.freeze({label,generate,verify});
}
