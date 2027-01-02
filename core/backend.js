import {toggleAbility} from './abilities.js';
import {indexPossessions, multiplePossessions, replayPossessions, rolePairs} from './possession-groups.js';
import {preserveRoleFusion} from './xeno-control.js';
import {fusionInvolves, fusionReplay, requireSeparateBody} from './fusion-scope.js';
import {changeSkin} from './skin-form.js';
import {findVnPortrait, normalizeVnPortrait, vnGenerationSnapshot, vnPhotoBindings} from './vn-portraits.js';
import {databaseOn, databaseView, switchCharacterDatabase, changeCharacterDatabase, queueCharacterChange, stripCurrentCharacterFacts} from './character-database.js';
import {selectableModel} from './voice-models.js';
import {withProxyHeaders} from './proxy-url.js';
import {forgetSoulPhotos} from './soul.js';
import {catalogImportPlan} from './catalog-import.js';
import {editCharacterStatus, manualChanges, restoreStatusField} from './character-status.js';
import {clothingItems, wardrobePreview, wardrobeSlotSignature, wardrobeVoiceSignature, wardrobeDiscardSignature} from './wardrobe-sets.js';
import {recoverWornSession} from './wardrobe-binding.js';
import {getEntity, itemOccupant, effectiveEntityView, normalizeWardrobeSet, normalizeWardrobeTags} from './xeno.js';
import { normalizeNarration, NARRATOR } from './narration.js';
import {RequestLog} from './request-log.js';
import {PROMPT_BLOCKS, normalizePromptRules, withXiaoci, isXiaociRequest} from './prompt-rules.js';
import {momentActions} from './backend-moments.js';
import {inMomentChat} from './moment-audience.js';
import { MomentStore } from './moments-store.js';
import { AppStore } from './app-store.js';
import {readCompanion, saveCompanion} from './story-companion.js';
import { ASSISTANT_LIMITS, normalizeAssistant, validateAssistantPatch, assistantId, assistantMessage, assertAssistantThread, assistantSummary } from './assistant.js';
import {assistantOperations} from './assistant-tools.js';
import { FORUM_LIMITS, buildForumRequest, cleanPost as cleanForumPost, cleanReply as cleanForumReply, startingHeat } from './forum.js';
import { buildPeekRequest, cleanPeek, peekId } from './peek.js';
import { languageCode } from './languages.js';
import { normalizeMoments, buildMomentsRequest } from './moments.js';
import { normalizeCalls, buildCallRequest } from './call.js';
import { normalizeText, activeText, customRequest, listModels, streamText, asMessages, tavernTextRequest, answerRoom, assertOrderedChatSupport, TEXT_PRESET_ID } from './llm.js';
import {vertexSettings} from './vertex.js';
import {statusHistory,undoStatus} from './status-history.js';
import {storyBlocks,describeStory} from './story-context.js';
import {storyVisit,sameVisit,checkVisit} from './story-scope.js';
import {beginOperation,mergeOperation,previewOperations,explicitRoleRow} from './operation-draft.js';
import {validateConversionWardrobe} from './fusion-wardrobe.js';
import {captureItemVoice, detachConversionWardrobe, freezeItemVoices} from './xeno.js';
import {hasComicPage, compileComicPage} from './comic.js';
import { normalizeEmbed, embedReady, embedTexts } from './embed.js';
import { bookId, emptyBook, cleanBook, removeNode, pruneBook } from './memory.js';
import { normalizeMemoryBooks, normalizeAssistantThreads } from './data-transfer.js';
import { normalizeSync, runSync, removeSync, syncMarkers, SYNC_PARTS } from './sync.js';
import { normalizePool } from './auto-voice.js';
import { normalizeSounds, soundRow, readPack, missingKey, soundName, packRows, PACK_FORMAT, SOUND_LIMITS, SOUND_KINDS } from './sounds.js';
import { decodeMono, encodeWav } from './audio-join.js';
import { BACKUP_PARTS, PART_STORES, writeBackup, readBackup, sealKeys, openKeys } from './backup.js';
import { WALLET_LIMITS, PREMIUM, DECOR_KINDS, SHOP_GIFTS, LEDGER_KINDS, premiumOf, decorKey, cents, yuan, shopGifts, normalizeGift, validateGift } from './wallet.js';
import { gptModels, DRAW_ENGINES, DRAW_ENGINE_NAMES, GPT_IMAGE_MODELS, GPT_QUALITIES, normalizeGpt, gptBase, gptSize, gptPrompt, gptGenerate, normalizeComfy, comfyUrl, checkWorkflow, workflowPlaceholders, COMFY_LIMITS, comfySize, comfyPrompt, comfyValues, fillWorkflow, comfyGenerate, comfyCatalog, comfyLoras, comfyClips, defaultWorkflow, tavernWorkflows, tavernWorkflow, orientationOf, DEFAULT_COMFY_WORKFLOW, COMFY_PARAM_KEYS, applyComfyWorkflow } from './image-engines.js';
import {activeLoraWorkflow, normalizeDisabledLoras, inspectLoras, editLoras, pickLoraSource} from './comfy-loras.js';
import { normalizeSettings, validateSettings, modelRules, freshState } from './state.js';
import { normalizeRoute, switchRouteEngine, removeRoute, withRoles, findRoute, cleanAliases, cardRoutes, roleTypeOf, routeForCard, routeCard, isValidRoleName } from './routes.js';
import { DEFAULT_PROMPT, DEFAULT_FORMAT, promptPlan, validatePreset, parseDialogue, isPlaceholderRole, knownFormats } from './protocol.js';
import { normalizeMarks, withMarks } from './voice-fx.js';
import { TTSParameters, FISH_API, tauriTavern } from './parameters.js';
import { KeyStore, keyTail, validateKey, parseTextKeys, joinTextKeys } from './keys.js';
import { Providers, buildRequest } from './providers.js';
import { AudioCache } from './cache.js';
import {FishOAuth, FishTokenStore} from './fish-oauth.js';
import {FishMCP, fishSubscription, MCP_MODEL} from './fish-mcp.js';
import { installDrawSettings } from './backend-draw.js';
import {archiveSoulLedger, guardSoulCatalog, redeemedSkinKeys, loadSoulWear, openSoulCommissions, quoteSoulRedemption, restoreSoulCatalog, soulFileOrigin} from './soul-commissions.js';
import {copySoulWear, hasSoulWear, instanceKey, soulWearId, validInstance} from './soul-wear.js';
import {installSoulBackend} from './backend-soul.js';
import { createStorageBudget } from './storage-budget.js';
import { DialoguePlayer } from './player.js';
import { LocalLibrary, PHONE_APPS, PHONE_WALLPAPERS, PHONE_GLYPHS, PHONE_SKINS } from './library.js';
import { NovelAIClient, relayUrl, FISH_PATHS, NAI_MODELS, NAI_MODEL_NAMES, NAI_SAMPLERS, NAI_SCHEDULES, buildImageRequest, guardParams, isFree, isV5, normalizeDrawParams, augmentBody, upscaleBy, UPSCALE_MAX, DIRECTOR_TOOLS } from './novelai.js';
import { PIC_TAG_FORMAT, DEFAULT_DRAW_RULE, DRAW_COUNT_MAX, PRESET_REV as DRAW_PRESET_REV, drawPromptPlan, planRequest, drawCast, validateDrawPreset, validateStyleLengths, normalizeDraw, defaultDraw, normalizeVibeSettings, applyImageConnection } from './draw.js';
import { normalizeStickers, defaultChat, normalizeChatPreset, normalizeContact, validateChatPreset, validateContact, chatContacts, inSpace, activeSpace, buildChatRequest, activeChatPreset, normalizeVoiceText, normalizeProfile , normalizeAvatars, normalizeNames, normalizeProactive } from './chat.js';
import { ChatStore, money, currentDm } from './chats.js';
import { DrawQueue } from './draw-queue.js';
import { CloudQueue, KeyHashQueue, newRoomCode, validRoom, sha256Hex } from './cloud-queue.js';
import { vibeKey, readVibeFile, imageVibe, mergeVibe, encodingFor, withEncoding, vibeSummary, vibeParameters, singleFile, bundleFile, chatu8File, strength as vibeStrength, MAX_FREE_VIBES, VIBE_ANLAS } from './vibes.js';
import {
    normalizeXeno, normalizeCatalogItem, ensureTarget, syncXenoWithRoutes, validatePossessions, extractXenoSession, mergeXenoSession,
    applyXenoUpdateFromText,
    defaultXenoPreset, normalizeXenoPreset, activeXenoPreset,
    xenoStartPossession, xenoSetPossessionMode, xenoToggleOrganSync, xenoReleasePossession, xenoBodySwap,
    xenoStartFusion, xenoSetFusionMode, xenoToggleFusionController, xenoReleaseFusion, xenoRestoreFromLivingItem, livingRestoreSignature,
    xenoStartParasite, xenoUpdateParasite, xenoReleaseParasite,
    xenoStartVore, xenoUpdateVore, xenoRemoveVore,
    xenoResetProtagonist, xenoApplyBodyMod, xenoApplyCognitionMod, writeBodyLook, renameXenoTarget,
    xenoStockItem, xenoRegisterItem, xenoEquipItem, xenoUpdateMountOption, xenoUnequipSlot, xenoUseConsumable
} from './xeno.js';
import {buildMallRestockRequest, formatMallRestockRequest} from './xeno-restock.js';
import {
    getChatStoreJson,
    getExtStoreJson, setExtStoreJson, deleteExtStoreJson, listExtStoreKeys
} from '../host-tt.js';

export const BACKEND_API_VERSION = '1.0.0';
const loadingChatSession = Symbol('loadingChatSession');
const ENGINES = ['fish', 'mini', 'eleven', 'mimo', 'doubao', 'custom'];
/** A small JPEG data URI of a base64 picture, for the vibe list; '' where pictures cannot be drawn (no canvas). */
async function vibeThumbnail(base64) {
    try {
        if (typeof createImageBitmap !== 'function' || !globalThis.document?.createElement) return '';
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]));
        const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
        return canvas.toDataURL('image/jpeg', 0.82);
    } catch { return ''; }
}
/**
 * A vibe's picture kept small: the long side at most 1024px, as JPEG. The picture is only sent again to encode it for
 * another model or 提取信息量 (encodings already made are kept as they are), and a full-size PNG kept as base64 took
 * 1–2 MB a vibe. Returns the base64 unchanged when it is small already, when this one is not smaller, or without a canvas.
 */
async function smallVibeImage(base64) {
    try {
        if (!base64 || base64.length < 300 * 1024 || typeof createImageBitmap !== 'function' || !globalThis.document?.createElement) return base64;
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]));
        const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const g = canvas.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
        const small = canvas.toDataURL('image/jpeg', 0.92).replace(/^data:[^,]*,/, '');
        return small && small.length < base64.length * 0.8 ? small : base64;
    } catch { return base64; }
}
const clone = value => structuredClone(value);
// Persist the ordinary catalog and ordinary wear only. The active chat has its own session.
function sharedSettings(settings) {
    const stored = clone(settings);
    if (detachConversionWardrobe(stored.xeno) || hasSoulWear(settings.xeno)) stored.xeno = normalizeXeno(stored.xeno);
    // Conversion inputs and story ownership belong to the source chat only.
    if (stored.xeno?.fusion?.conversions) {
        // A legacy settings fallback has no receipt. Do not strand a converted
        // body or an item-specific lock in that copy. Keep the live chat intact.
        const {protagonist,targets,targetPool,fusion} = stored.xeno;
        const retired = new Set(fusion.conversions.map(e => 'item:'+e.itemId));
        for (const person of [protagonist,...targets,...targetPool]) {
            const entry = fusion.conversions.find(e => e.pair.target.ref.id === person.id &&
                e.pair.target.ref.name === person.name && person.currentBody === e.after.currentBody);
            if (entry) Object.assign(person,entry.pair.target.before);
            for (const [field,lock] of Object.entries(person.statusLocks))
                if (retired.has(lock.source)) delete person.statusLocks[field];
        }
        delete fusion.conversions;
    }
    return stored;
}
const assistantTransferRows = docs => normalizeAssistantThreads(docs.filter(row => row.kind === 'assistant').map(thread => ({...thread,
    memory: docs.find(row => row.id === bookId(thread.id) && row.memoryRevision === (thread.memoryRevision || 0)) || null,
})));
const engineCheck = engine => { if (!ENGINES.includes(engine)) throw Error('引擎无效'); };
// Keys cover the voice engines, NovelAI for drawing, and llm (the phone's own text model).
const keyCheck = engine => { if (engine !== 'nai' && engine !== 'llm' && engine !== 'gpt' && engine !== 'embed') engineCheck(engine); };
const modelCheck = (engine, model) => { engineCheck(engine); if (model && !selectableModel(engine, model, TTSParameters.catalogs[engine].models)) throw Error('请选择列表中的模型'); };
const message = error => error instanceof TypeError ? '设置格式无效，请检查字段和条目' : error.message;

/** Framework-independent operations. Host callbacks own SillyTavern persistence and rendering. */
// Audio files are named after who said what: 诺亚 - 午安，格林小姐.
const audioName = (role, said) => [String(role || '').trim(), String(said || '').replace(/\s+/g, ' ').trim().slice(0, 30)].filter(Boolean).join(' - ') || 'ST-iPhonie 语音';
const pictureExtension = blob => ({'image/jpeg':'jpg','image/webp':'webp'})[blob.type] || 'png';

// Where the phone drew an album photo, by the name it gave it: the drawing app (named after the engine), in-text
// pictures, 查手机 and 朋友圈. Each name ends in the seed (or the time) and the file type.
const DRAWN_SOURCES = [
    ['draw', '绘图 App', /^(?:NovelAI|GPT ?生图|ComfyUI)-\d+\.(?:png|jpe?g|webp)$/],
    ['chat', '正文图片', /^chat-\d+\.(?:png|jpe?g|webp)$/],
    ['peek', '查手机', /^查手机-.+-\d+\.(?:png|jpe?g|webp)$/],
    ['moments', '朋友圈', /^朋友圈-.+-\d+\.(?:png|jpe?g|webp)$/],
    ['assistant', '助手生图', /^assistant-\d+\.(?:png|jpe?g|webp)$/],
    ['chatapp', '聊天图片', /^聊天-.+-\d+\.(?:png|jpe?g|webp)$/],
];
export class TTSBackend {
    constructor({ settings, persist = () => {}, notify = () => {}, change = () => {}, unknown = () => {},
        providers = new Providers(), cache, library, keyStore, sink, novelai, chats, indexedDB = globalThis.indexedDB, syncStorage = () => globalThis.localStorage,
        imageFetch = (...args) => globalThis.fetch(...args), soundPack = '', speech = null, tavernHeaders = () => globalThis.SillyTavern?.getContext?.()?.getRequestHeaders?.() || {} } = {}) {
        this.settings = normalizeSettings(settings);
        freezeItemVoices(this.settings);
        validateSettings(this.settings);
        this.persist = persist;
        this.notify = notify;
        this.providers = providers;
        // 自己的接口 that does not let web pages ask it: asked through the tavern's own proxy, with the tavern's login.
        if (!this.providers.proxy) this.providers.proxy = (url, init, signal) => this.proxyFetch('/proxy/' + encodeURIComponent(url), { ...init, credentials: 'same-origin', redirect: 'error', signal });
        // Voice balances (ElevenLabs, Fish) read for the engine cards; a new audio marks them out of date.
        this.balances = new Map();
        const fishChanged = () => {
            if (this.closed) return;
            const identity = this.providers.fish?.oauth.record?.account;
            if (this.fishIdentity !== identity) { this.player?.stop('Fish 账户状态已变化'); this.fishIdentity = identity; }
            this.balances.delete('fish');
            this.emit('balance', {engine: 'fish', stale: true});
        };
        if (!providers.fish) providers.fish = new FishMCP(new FishOAuth({scope: this.settings.scope,
            store: new FishTokenStore(this.settings.scope, indexedDB), changed: fishChanged}));
        providers.fish.onSpend = () => providers.onSpend?.('fish');
        // Several Fish keys: when one gives way to the next, the balance shown belongs to the old key.
        providers.onKeySwitch = engine => { this.balances.delete(engine); this.emit('balance', { engine, stale: true, switched: true }); };
        providers.onSpend = engine => { const b = this.balances.get(engine); if (b) b.checkedAt = 0; this.emit('balance', { engine, stale: true }); };
        // How much this browser lets the phone keep (a share of what it gives the site, core/storage-budget.js).
        this.budget = createStorageBudget();
        this.cache = cache || new AudioCache(this.settings.scope, notify, indexedDB, { limit: this.budget.voice, keep: this.budget.keep });
        this.library = library || new LocalLibrary(this.settings.scope, { indexedDB, limit: this.budget.library, keep: this.budget.keep });
        this.keyStore = keyStore || new KeyStore(this.settings.scope, { indexedDB, onError: message => this.notify(message) });
        this.novelai = novelai || new NovelAIClient();
        this.requestLog = new RequestLog({change: () => this.emit('logs', {}), secrets: () => [
            this.providers.fish?.oauth.record?.access_token, this.providers.fish?.oauth.record?.refresh_token,
            ...this.keyStore.load().values(), ...(this.textKeys?.values() || []), this.gptKey, this.embedKey, this.novelai.key,
            ...(this.imageKeys?.nai?.values() || []), ...(this.imageKeys?.gpt?.values() || []),
            ...(this.providers.keys?.values() || [])].flatMap(x => typeof x === 'string' ? x.split('\n').filter(Boolean) : [])});
        if (typeof this.providers.fetcher === 'function') this.providers.fetcher = this.requestLog.fetch(withProxyHeaders(this.providers.fetcher.bind(this.providers), tavernHeaders), '语音模型');
        if (typeof this.novelai.fetch === 'function') this.novelai.fetch = this.requestLog.fetch(withProxyHeaders(this.novelai.fetch.bind(this.novelai), tavernHeaders), 'NovelAI');
        this.textKeys = new Map();
        this.imageKeys = {nai: new Map(), gpt: new Map()};
        this.imageConnectionRevision = 0;
        // Saved vibes by id: their summaries (core/vibes.js vibeSummary); the files themselves stay in the library.
        this.vibes = new Map();
        this.chats = chats || new ChatStore(this.settings.scope, { indexedDB });
        this.moments = new MomentStore(this.settings.scope, { indexedDB });
        // 论坛 and 查手机 (core/forum.js, core/peek.js).
        this.apps = new AppStore(this.settings.scope, { indexedDB });
        // Separate from assistant exports, generic app IDs, gallery cleanup and story snapshots.
        this.companionStore = new AppStore(this.settings.scope, { indexedDB, database: 'revophone-story-companion-v1' });
        // 记忆 (core/memory.js): one book per chat, and the vectors of its older messages. A database of its own: big.
        this.memoryStore = new AppStore(this.settings.scope, { indexedDB, database: 'st-iphonie-memory-v1' });
        // 音效 (core/sounds.js): the sound library and the names the story asked for that it has none of. Its own database: big.
        this.sounds = new AppStore(this.settings.scope, { indexedDB, database: 'st-iphonie-sounds-v1' });
        // 自带音效包: the folder of the plugin's sounds (sounds/pack.json lists them); '' when there is none (tests).
        this.soundPack = soundPack;
        this.packLoad = null;
        // 向量模型's key (core/embed.js).
        this.embedKey = '';
        // 分区: the tavern's open character card (or group), told by the tavern page (index.js).
        this.space = { key: '', name: '', members: [] };
        this.subscription = null;
        // GPT 生图 and ComfyUI: the key of the GPT image engine; requests go out with these (tests pass their own).
        this.gptKey = '';
        this.assetFetch = imageFetch;
        this.imageFetch = this.requestLog.fetch(withProxyHeaders(imageFetch, tavernHeaders), '绘图接口');
        this.proxyFetch = this.requestLog.fetch(withProxyHeaders(imageFetch, tavernHeaders), '酒馆转发');
        this.textFetch = this.requestLog.fetch(withProxyHeaders((...args) => globalThis.fetch(...args), tavernHeaders), '文字模型接口');
        this.embedFetch = this.requestLog.fetch(withProxyHeaders((...args) => globalThis.fetch(...args), tavernHeaders), '向量模型');
        this.tavernHeaders = tavernHeaders;
        // 保存到酒馆: the tavern's file access (set by the tavern side), what this device last saw there, and the state shown in the phone.
        this.syncFiles = null;
        this.syncStorage = syncStorage;
        this.syncState = { busy: false, error: '', lastAt: 0, remote: null, pending: false };
        this.syncTimer = 0;
        this.syncApplying = false;
        this.drawQueue = new DrawQueue({ gap: () => this.settings.draw.queue.gap * 1000, retries: () => this.settings.draw.queue.retries,
            remote: () => this.settings.draw.engine === 'nai' ? this.cloudQueue() : null, onChange: (queue, { remoteError }) => this.emit('draw', { queue, cloud: remoteError }) });
        this.listeners = new Set();
        this.revision = 0;
        this.closed = false;
        this.prepared = null;
        // Separate store for Mall/Wardrobe item images and entity state portraits so settings.json stays tiny and fast on Android.
        this.xenoImages = new Map();
        this.pendingLegacyXenoImages = new Map();
        this.activeChatKey = '';
        this.operationDraft = [];
        this.operationRevision = 0;
        this.xenoSwipeEpoch = 0;
        this.xenoSessions = new Map();
        this.xenoFloors = new Map();
        this.xenoChatRecords = new Map();
        this.xenoChatStores = new Map();
        this.xenoChatWrites = new Map();
        this.deletedXenoChats = new Set();
        this.xenoSaveWarnings = new Set();
        this.stripAndCaptureXenoImages(this.settings.xeno, { persist: false, legacyQueue: this.pendingLegacyXenoImages });
        this.player = new DialoguePlayer({
            settings: () => this.cardState(), providers, cache: this.cache, ...(sink ? { sink } : {}), unknown, speech,
            change: state => { if (state.phase === 'error') this.reportDiagnostic('语音播放', {message: state.message}); change(state); this.emit('playback', state); },
            prepared: audio => { this.prepared = audio; this.emit('audio-ready', this.audioInfo(audio)); },
        });
    }
    async initialize() {
        this.assertOpen();
        try { await this.providers.fish.oauth.open(); } catch (error) { this.notify(error.message); }
        try { await this.keyStore.open?.(); for (const [engine, key] of this.keyStore.load()) { if (engine === 'nai' || engine === 'gpt') this.imageKeys[engine] = parseTextKeys(key); else if (engine === 'llm') this.textKeys = parseTextKeys(key); else if (engine === 'embed') this.embedKey = String(key).trim(); else this.providers.setKey(engine, key); } this.activateImageKeys(); }
        catch (error) { this.notify(error.message); }
        try {
            const phone = await this.library.getPhone();
            if (!this.closed) this.player.setVolume(phone.volume);
            await this.loadReferences();
            await this.loadVibes();
            await this.loadXenoImages();
        } catch (error) { this.notify(error.message); }
        return this;
    }
    portraitImageKey(targetKey = '__protagonist__', chatKey = this.activeChatKey || this.cardKey() || 'global') {
        const who = !targetKey || targetKey === '__protagonist__' ? '__protagonist__' : String(targetKey).trim();
        return `portrait:${chatKey}:${who}`;
    }
    stripAndCaptureXenoImages(xeno, { persist = true, legacyQueue = null } = {}) {
        if (!xeno || typeof xeno !== 'object') return xeno;
        const recordImage = (key, data) => {
            if (!key || !data) return;
            const prev = this.xenoImages.get(key);
            this.xenoImages.set(key, data);
            if (legacyQueue) legacyQueue.set(key, data);
            if (persist && prev !== data) this.persistXenoImage(key, data).catch(() => {});
        };
        for (const item of Array.isArray(xeno.items) ? xeno.items : []) {
            if (item?.id && item.imageData) {
                recordImage(`item:${item.id}`, item.imageData);
                item.imageData = '';
            }
        }
        const entities = [
            ['__protagonist__', xeno.protagonist],
            ...(Array.isArray(xeno.targets) ? xeno.targets.map(t => [t?.name, t]) : []),
            ...(Array.isArray(xeno.targetPool) ? xeno.targetPool.map(t => [t?.name, t]) : [])
        ];
        for (const [k, ent] of entities) {
            if (ent && ent.portraitData) {
                recordImage(this.portraitImageKey(k), ent.portraitData);
                ent.portraitData = '';
            }
        }
        if (xeno.cardProtagonists && typeof xeno.cardProtagonists === 'object') {
            for (const ent of Object.values(xeno.cardProtagonists)) {
                if (ent && ent.portraitData) ent.portraitData = '';
            }
        }
        return xeno;
    }
    hydrateXenoImages(xeno) {
        if (!xeno || typeof xeno !== 'object') return xeno;
        for (const item of Array.isArray(xeno.items) ? xeno.items : []) {
            if (item?.id && !item.imageData) {
                const img = this.xenoImages.get(`item:${item.id}`);
                if (img) item.imageData = img;
            }
        }
        if (xeno.protagonist && !xeno.protagonist.portraitData) {
            const pImg = this.xenoImages.get(this.portraitImageKey('__protagonist__'));
            if (pImg) xeno.protagonist.portraitData = pImg;
        }
        for (const t of Array.isArray(xeno.targets) ? xeno.targets : []) {
            if (t?.name && !t.portraitData) {
                const tImg = this.xenoImages.get(this.portraitImageKey(t.name));
                if (tImg) t.portraitData = tImg;
            }
        }
        return xeno;
    }
    async persistXenoImage(key, imageData) {
        if (this.closed || !key) return;
        const id = `xeno-img:${key}`;
        if (!imageData) {
            this.xenoImages.delete(key);
            await this.apps.remove(id).catch(() => {});
            await deleteExtStoreJson(key, { table: 'xeno-images' }).catch(() => {});
            return;
        }
        await this.apps.put([{ id, kind: 'xeno-image', key, imageData, at: Date.now() }]).catch(() => {});
        await setExtStoreJson(key, { key, imageData, at: Date.now() }, { table: 'xeno-images' }).catch(() => {});
    }
    async loadXenoImages() {
        if (this.closed) return;
        let migrated = false;
        if (this.pendingLegacyXenoImages.size > 0) {
            for (const [key, data] of this.pendingLegacyXenoImages.entries()) {
                await this.persistXenoImage(key, data);
            }
            this.pendingLegacyXenoImages.clear();
            migrated = true;
        }
        try {
            const rows = await this.apps.list('xeno-image');
            for (const row of rows) {
                const k = row?.key || String(row?.id || '').replace(/^xeno-img:/, '');
                if (k && row?.imageData && !this.xenoImages.has(k)) {
                    this.xenoImages.set(k, row.imageData);
                }
            }
        } catch {}
        try {
            const keys = await listExtStoreKeys({ table: 'xeno-images' });
            for (const safeKey of keys) {
                const rec = await getExtStoreJson(safeKey, { table: 'xeno-images' });
                if (rec?.key && rec?.imageData && !this.xenoImages.has(rec.key)) {
                    this.xenoImages.set(rec.key, rec.imageData);
                }
            }
        } catch {}
        if (migrated) {
            try { this.persist(sharedSettings(this.settings)); } catch {}
        }
        if (this.xenoImages.size > 0 && !this.closed) {
            this.emit('xeno', { xeno: clone(this.cardState().xeno) });
        }
    }
    /** Reads the Fish reference audio and the MiMo clone samples the settings use into memory, for requests. */
    async loadReferences() {
        for (const reference of [...this.settings.connections.fish.params.references, ...(this.settings.connections.mimo?.params.samples || [])]) {
            const record = await this.library.getReference(reference.audio);
            if (record && !this.closed) { const audio = await this.base64(record.blob); if (!this.closed) this.providers.references.set(record.id, audio); }
        }
    }
    /** A backup file of the chosen parts (core/backup.js BACKUP_PARTS). Keys and the account scope are never written. */
    async exportBackup(parts = Object.keys(BACKUP_PARTS), version = '', { password = '' } = {}) {
        this.assertOpen();
        const want = [...new Set(parts)].filter(part => BACKUP_PARTS[part]);
        if (!want.length) throw Error('请至少选一项要备份的内容');
        const stores = want.flatMap(part => PART_STORES[part]);
        const library = stores.length ? await this.library.exportRows(stores) : {};
        let settings = null;
        if (want.includes('settings')) {
            settings = sharedSettings(this.settings);
            settings.xeno = this.hydrateXenoImages(settings.xeno);
            for (const item of settings.xeno.items) delete item.instanceId;
            delete settings.scope; delete settings.floating;
        }
        const chats = want.includes('chats') ? await this.chats.exportThreads() : null, moments = want.includes('moments') ? await this.moments.exportPosts() : null;
        // Keys only with a password: sealed here, never written as they are.
        let keys = null;
        if (want.includes('keys')) { const all = Object.fromEntries(this.keyStore.load()); if (!Object.keys(all).length) throw Error('这台浏览器里还没有保存密钥，备份里不用带'); keys = await sealKeys(all, password); }
        // Vibe groups live in the settings; they travel with the vibes too, so a backup of only the vibes keeps them.
        const vibeGroups = want.includes('vibes') ? clone(this.settings.draw.vibe.groups) : null;
        const memories = want.includes('memories') ? await this.exportChatMemories() : null;
        const assistant = want.includes('assistant') ? await this.exportAssistantThreads() : null;
        const blob = await writeBackup({ version, settings, library, chats, moments, keys, vibeGroups, memories, assistant });
        const day = new Date(), pad = n => String(n).padStart(2, '0');
        return { blob, name: `RevoPhone 备份 ${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}` };
    }
    /** What a backup file holds, to show before restoring. */
    async inspectBackup(file) {
        this.assertOpen();
        const backup = await readBackup(file);
        const pictures = new Set((backup.library.photos || []).map(row=>row.id));
        const bindings = vnPhotoBindings(backup.settings?.xeno || this.settings.xeno);
        const available = new Set(bindings.size ? (await this.library.listPhotos()).map(row=>row.id) : []);
        const portraits = [...bindings].filter(([id])=>!available.has(id)).map(([id,rows])=>({
            inAlbum:pictures.has(id), labels:rows.map(r=>[r.name,r.wardrobe,r.label].filter(Boolean).join(' · '))
        }));
        const chats = [...new Set((backup.chats || []).map(t=>t.storyChatKey || t.space || '旧版未分组'))];
        return {version:backup.version,createdAt:backup.createdAt,summary:backup.summary,chats,portraits};
    }
    /**
     * Restores the chosen parts of a backup. replace: those kinds of data are emptied first; otherwise rows with the
     * same id are overwritten and the rest kept. Settings are taken whole from the backup; keys, the account scope and
     * the floating ball's place stay. Everything is checked before anything is written.
     */
    async importBackup(file, { parts = [], replace = false, password = '' } = {}) {
        this.assertOpen();
        const backup = await readBackup(file), want = new Set(parts.filter(part => BACKUP_PARTS[part]));
        if (!want.size) throw Error('请至少选一项要恢复的内容');
        // Keys first: a wrong password stops the restore before anything else changes.
        let keys = null;
        if (want.has('keys') && backup.keys) keys = await openKeys(backup.keys, password);
        let settings = null;
        if (want.has('settings') && backup.settings) {
            validateStyleLengths(backup.settings.draw?.styles);
            settings = normalizeSettings({ ...backup.settings, scope: this.settings.scope, floating: this.settings.floating });
            for (const item of settings.xeno.items) delete item.instanceId;
            validateSettings(settings);
        }
        const apply = () => this.#applyBackupParts(backup, want, settings, keys, replace);
        return settings ? restoreSoulCatalog(this, apply) : apply();
    }
    async #applyBackupParts(backup, want, settings, keys, replace) {
        const done = {}, rows = {};
        for (const part of want) for (const store of PART_STORES[part]) if (backup.library[store]) rows[store] = backup.library[store];
        // One transaction for the library: photos land before the phone's look that uses them, references before the
        // settings that point at them.
        if (Object.keys(rows).length) {
            const retained = new Set(vnPhotoBindings(settings?.xeno || this.settings.xeno).keys());
            const imported = new Set(rows.photos?.map(row=>row.id));
            const merge = (current,name) => name === 'photos'
                ? [...rows.photos, ...current.filter(r=>retained.has(r.id) && !imported.has(r.id))] : rows[name];
            const removed = replace && rows.photos ? (await this.library.listPhotos()).filter(r=>!retained.has(r.id) && !imported.has(r.id)) : [];
            Object.assign(done, await this.library.importRows(rows, {replace,merge}));
            for (const part of ['photos','notes']) if (rows[part]) this.reviveSync(part,rows[part].map(r=>r.id));
            if (removed.length) {
                const ids = removed.map(r=>r.id);
                this.noteGone('photos',ids);
                await this.#forgetPhotos(new Set(ids));
            }
        }
        if (settings) { this.save(settings); done.settings = true; await this.loadReferences(); }
        if (want.has('vibes') && backup.library.vibes) {
            // The groups: replace takes the backup's; merge keeps the current ones and adds or overwrites by id.
            const now = this.settings.draw.vibe, incoming = backup.vibeGroups || [];
            const groups = replace ? incoming : [...now.groups.filter(g => !incoming.some(x => x?.id === g.id)), ...incoming];
            this.saveDraw({ vibe: { groups } });
            await this.loadVibes();
            const use = this.settings.draw.vibe.use;
            if (use.kind === 'vibe' && !this.vibes.has(use.id)) this.saveDraw({ vibe: { use: { kind: '', id: '' } } });
            this.emit('draw', { vibes: true });
            done.vibeGroups = this.settings.draw.vibe.groups.length;
        }
        if (want.has('chats') && backup.chats) { done.chats = await this.chats.importThreads(backup.chats, { replace });
            this.reviveSync('chats',backup.chats.flatMap(t=>[t.id,...(t.messages || []).map(m=>t.id+'/'+m.id)]));
            this.emit('chat', { threadId: '' }); }
        if (want.has('moments') && backup.moments) { done.moments = await this.moments.importPosts(backup.moments, { replace });
            this.reviveSync('moments',backup.moments.flatMap(t=>[t.id,...(t.comments || []).map(m=>t.id+'/'+m.id)]));
            this.emit('moments', {}); }
        if (want.has('memories') && backup.memories) done.memories = await this.importChatMemories(backup.memories, {replace, restoring: true});
        if (want.has('assistant') && backup.assistant) done.assistant = await this.importAssistantThreads(backup.assistant, {replace, restoring: true});
        if (keys) { let count = 0; for (const [engine, key] of Object.entries(keys)) { try { this.setKey(engine, key); count++; } catch { /* an engine this version does not know */ } } done.keys = count; }
        for (const collection of ['favorites', 'photos', 'notes']) if (collection in done) this.emit('library', { collection });
        if ('phone' in done || 'photos' in done) this.emit('phone', { preferences: await this.getPhone() });
        return done;
    }
    assertOpen() { if (this.closed) throw Error('插件已关闭，请重新打开设置'); }
    emit(type, data = {}) {
        if (this.closed) return;
        const event = { type, revision: this.revision, ...clone(data) };
        if (!this.syncApplying && (type === 'chat' || type === 'moments' || (['memory', 'assistant'].includes(type) && data.persisted) || (type === 'library' && ['notes', 'photos'].includes(data.collection)))) this.scheduleSync();
        for (const listener of this.listeners) { try { listener(clone(event)); } catch { /* One view cannot stop the other subscribers. */ } }
    }
    subscribe(listener) {
        this.assertOpen();
        if (typeof listener !== 'function') throw Error('状态订阅需要回调函数');
        this.listeners.add(listener);
        try { listener({ type: 'playback', revision: this.revision, ...this.player.snapshot() }); } catch { this.listeners.delete(listener); throw Error('界面无法接收播放状态'); }
        return () => this.listeners.delete(listener);
    }
    getState() {
        this.assertOpen();
        const state = clone(this.settings);
        copySoulWear(this, state.xeno);
        return state;
    }
    routesHere(key = this.cardKey()) { return clone(cardRoutes(this.settings.routes, key)); }
    cardState() {
        const state = this.getState(), routes = this.routesHere();
        const soul = this.getSoul(), avatars = {...state.chat.avatars};
        if (soul.profile.photoId) avatars.me = {kind: 'photo', photoId: soul.profile.photoId};
        for (const person of soul.candidates) if (person.accepted && person.photoId && !avatars[person.name]) avatars[person.name] = {kind: 'photo', photoId: person.photoId};
        return { ...state, routes, chat: {...state.chat,
            contacts: state.chat.contacts.filter(c => c.storyChatKey === this.activeChatKey || !this.activeChatKey && !c.storyChatKey),
            profile: {...state.chat.profile, ...(soul.profile.nickname ? {name: soul.profile.nickname} : {}), signature: soul.profile.signature}, avatars},
            xeno: databaseView(this, this.hydrateXenoImages(syncXenoWithRoutes(state.xeno, routes, this.cardKey()))) };
    }
    getSnapshot() { return { state: this.getState(), revision: this.revision }; }
    save(next, expectedRevision, source) {
        this.assertOpen();
        if (expectedRevision !== undefined && expectedRevision !== this.revision) throw Error('配置已在别处修改，请重新读取后保存');
        let copy;
        try {
            if (!next || typeof next !== 'object' || !Array.isArray(next.routes) || !Array.isArray(next.presets)) throw Error('设置缺少角色或预设列表');
            validateStyleLengths(next.draw?.styles);
            copy = normalizeSettings(next);
            // normalizeSettings clones its input. Revalidate any local wear against this backend's
            // current view, never a grant supplied by a settings file or another chat.
            if (hasSoulWear(this)) copy.xeno = normalizeXeno(copySoulWear(this, {...next.xeno}));
            freezeItemVoices(copy);
            copy.scope = this.settings.scope;
            copy.routes = copy.routes.filter(route => isValidRoleName(route?.name)).map(route => ({ ...route, id: route.id || crypto.randomUUID(), name: String(route.name || '').trim() }));
            if (new Set(copy.routes.map(route => route.id)).size !== copy.routes.length) throw Error('角色 ID 不可重复');
            if (new Set(copy.presets.map(preset => preset.id)).size !== copy.presets.length) throw Error('预设 ID 不可重复');
            for (const route of copy.routes) {
                modelCheck(route.engine, route.model);
                for (const [engine, binding] of Object.entries(route.bindings || {})) modelCheck(engine, binding.model);
            }
            for (const [engine, connection] of Object.entries(copy.connections)) modelCheck(engine, connection.model);
            validateSettings(copy);
            if (source !== loadingChatSession && (this.settings.xeno?.fusion?.pair || copy.xeno.fusion.pair))
                preserveRoleFusion(this.settings.xeno,copy,this.activeChatKey,this.xenoChatRecords.get(this.activeChatKey)?.sessionId);
            if (source !== loadingChatSession &&
                JSON.stringify(this.settings.xeno?.fusion?.conversions) !== JSON.stringify(copy.xeno.fusion.conversions))
                throw Error('不能通过通用设置改写聊天中的融合转化记录');
            // A callback opened in a different chat must not turn a missing
            // projection into a new shared item through saveItem or import.
            if (copy.xeno.items.some(i => i.id.startsWith('role_fusion_') && validInstance(i.id.slice('role_fusion_'.length)) &&
                !copy.xeno.fusion.conversions?.some(e => e.registered && e.itemId === i.id) &&
                !this.settings.xeno.items.some(old => old.id === i.id)))
                throw Error('转化装备只能在原聊天中登记');
            if (copy.xeno.fusion.conversions?.length) {
                validateConversionWardrobe(copy,{chatKey:this.activeChatKey,cardKey:this.cardKey(),
                    sessionId:this.xenoChatRecords.get(this.activeChatKey)?.sessionId});
            }
            // A generic role-list save must not invalidate a group only after persist().
            if (multiplePossessions(copy.xeno.possession)) {
                const routes = cardRoutes(copy.routes, this.cardKey());
                if (copy.xeno.possession.active && !this.soulNavigating && multiplePossessions(this.settings.xeno.possession)) {
                    const playerRoute = list => list.find(r => roleTypeOf(r) === 'protagonist')?.id;
                    if (playerRoute(routes) !== playerRoute(this.routesHere()))
                        throw Error('请先解除主角附身，再更换主角');
                }
                validatePossessions(syncXenoWithRoutes(copy.xeno, routes, this.cardKey()), routes);
            }
            this.stripAndCaptureXenoImages(copy.xeno, { persist: true });
        } catch (error) { throw Error(message(error)); }
        const imageChanged = JSON.stringify([copy.draw.connections, copy.draw.engine]) !== JSON.stringify([this.settings.draw.connections, this.settings.draw.engine]);
        const fishRouting = value => JSON.stringify([value.access, value.relay, value.relayApi]);
        const fishChanged = fishRouting(copy.connections.fish) !== fishRouting(this.settings.connections.fish);
        if (imageChanged) this.assertImageIdle();
        // The host callback completes before the service acknowledges a new settings revision.
        this.persist(sharedSettings(copy));
        this.settings = copy;
        if (fishChanged) { this.player.stop('Fish 接入方式已变化'); this.balances.delete('fish'); }
        if (imageChanged) this.activateImageKeys();
        this.revision++;
        this.emit('settings', { state: this.cardState() });
        if (fishChanged) this.emit('balance', {engine: 'fish', stale: true});
        return this.getState();
    }
    /** 整篇朗读: on or off, the 旁白's voice (系统朗读 or the 旁白 role), the system voice and speed, the tags not read. */
    saveNarration(patch) {
        if (!patch || typeof patch !== 'object') throw Error('设置格式无效');
        const next = this.getState();
        next.narration = normalizeNarration({ ...next.narration, ...clone(patch) });
        return clone(this.save(next).narration);
    }
    updateGeneral(patch) {
        if (!patch || typeof patch !== 'object') throw Error('设置格式无效');
        const next = this.getState();
        for (const key of ['voiceEnabled', 'hideStoryWaves', 'storyTools', 'cacheEnabled', 'floatingEnabled', 'waveformEnabled', 'wallpaperMotion', 'stripVoice', 'voiceExample', 'autoVoice', 'autoRoleInit', 'voiceIsland', 'pregenerate']) if (key in patch) {
            if (typeof patch[key] !== 'boolean') throw Error('开关设置无效'); next.general[key] = patch[key];
        }
        // 配音方式: the story model writes the voice tags itself ('inline'), or they are added after the reply ('separate').
        if ('voiceMode' in patch) {
            if (!['inline', 'separate'].includes(patch.voiceMode)) throw Error('配音方式无效');
            next.general.voiceMode = patch.voiceMode;
        }
        if ('defaultLanguage' in patch) {
            if (typeof patch.defaultLanguage !== 'string' || !patch.defaultLanguage.trim() || patch.defaultLanguage.length > 40) throw Error('默认语言无效');
            next.general.defaultLanguage = patch.defaultLanguage.trim();
        }
        this.save(next);
        if (patch.autoRoleInit === true && this.roleInitContext?.key === this.cardKey()) {
            if (this.initializeCardRoles(this.roleInitContext.userName, this.roleInitContext.narratorName)) {
                this.persistActiveChatXeno().catch(() => {});
            }
        }
        return this.getState();
    }
    saveRoute(value) {
        const next = this.getState();
        if (!value || typeof value.name !== 'string' || !value.name.trim() || isPlaceholderRole(value.name)) throw Error('请填写实际角色名');
        const name = value.name.trim(), card = name === NARRATOR ? '' : String(value.card ?? this.cardKey() ?? '').trim();
        const index = value.id ? next.routes.findIndex(route => route.id === value.id) : next.routes.findIndex(route => route.name === name && (route.card || '') === card);
        const id = index >= 0 ? next.routes[index].id : (value.id || crypto.randomUUID());
        const route = normalizeRoute({ ...(index >= 0 ? next.routes[index] : { engine: 'fish', voice: '', model: '', language: '' }), ...clone(value), id, name, card, cards: card ? [card] : [] });
        // 角色资料: who they are, for the phone's apps when the tavern has no card for them.
        if (typeof route.persona === 'string') { route.persona = route.persona.slice(0, 4000); if (!route.persona.trim()) delete route.persona; } else delete route.persona;
        const previous = next.routes[index];
        if (previous && previous.name !== name && card === this.cardKey() && !databaseOn(this)) {
            if (cardRoutes(next.routes, card).some(r => r.id !== id && r.name === name)) throw Error('已有同名角色，请换一个名字');
            if (roleTypeOf(previous) === 'normal' && roleTypeOf(route) === 'normal') {
                renameXenoTarget(next.xeno, previous.name, name);
            }
        }
        if (roleTypeOf(route) === 'protagonist') {
            for (const other of next.routes) {
                if (other.id !== id && routeForCard(other, card) && roleTypeOf(other) === 'protagonist') {
                    other.roleType = 'normal';
                }
            }
            // Rebinding a protagonist is explicit. A voice or drawing edit must leave the live body alone.
            if ((!card || card === this.cardKey()) && (!previous || roleTypeOf(previous) !== 'protagonist' || previous.name !== route.name)) {
                next.xeno.protagonistCleared = false;
            }
        }
        if (index >= 0) next.routes[index] = route; else next.routes.push(route);
        next.selected = id;
        next.xeno = syncXenoWithRoutes(next.xeno, cardRoutes(next.routes, this.cardKey()), this.cardKey());
        this.save(next);
        this.persistActiveChatXeno().catch(() => {});
        this.emit('xeno', { xeno: clone(this.cardState().xeno) });
        return clone(this.settings.routes.find(row => row.id === id));
    }
    /** 候选音色池: the voices 自动挑音色 picks from first. */
    saveVoicePool(list) {
        const next = this.getState();
        next.voicePool = normalizePool(list);
        return clone(this.save(next).voicePool);
    }
    deleteRoute(id) {
        const route = this.settings.routes.find(row => row.id === id);
        if (route && (this.player.pending === route.name || this.player.queue.some(line => line.role === route.name))) this.player.stop('角色配音已删除');
        const next = removeRoute(this.settings, id);
        next.xeno = syncXenoWithRoutes(next.xeno, cardRoutes(next.routes, this.cardKey()), this.cardKey());
        const saved = this.save(next);
        this.persistActiveChatXeno().catch(() => {});
        this.emit('xeno', { xeno: clone(this.cardState().xeno) });
        return saved;
    }
    saveConnection(engine, patch) {
        engineCheck(engine);
        if (!patch || typeof patch !== 'object' || Array.isArray(patch) || ('params' in patch && (!patch.params || typeof patch.params !== 'object' || Array.isArray(patch.params)))) throw Error('引擎设置格式无效');
        patch = clone(patch);
        if (engine === 'fish') {
            if ('access' in patch && !['api', 'subscription'].includes(patch.access)) throw Error('Fish 接入方式无效');
            if ('mcpArguments' in patch) {
                if (typeof patch.mcpArguments !== 'string' || patch.mcpArguments.length > 32000) throw Error('MCP 附加参数过长或格式无效');
                let args; try { args = JSON.parse(patch.mcpArguments || '{}'); } catch { throw Error('MCP 附加参数不是有效 JSON'); }
                if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('MCP 附加参数必须是 JSON 对象');
            }
            if ('access' in patch && patch.access !== this.settings.connections.fish.access) {
                if (!patch.model) patch.model = patch.access === 'subscription' ? MCP_MODEL : (this.settings.connections.fish.apiModel || 's2.1-pro');
                if (patch.access === 'subscription') patch.apiModel = this.settings.connections.fish.model;
            }
        }
        // Fish relay: an address checked like the NovelAI one ('' = straight to Fish). A new address: the balance is read again.
        if (engine === 'fish' && 'relay' in patch) { patch.relay = relayUrl(patch.relay, undefined, FISH_PATHS); if (patch.relay !== this.settings.connections.fish.relay) this.balances.delete('fish'); }
        else delete patch.relay;
        if (engine === 'fish' && 'relayApi' in patch) { if (!['fish', 'openai'].includes(patch.relayApi)) throw Error('中转接口格式无效'); this.balances.delete('fish'); }
        else if (engine !== 'fish') delete patch.relayApi;
        const next = this.getState();
        next.connections[engine] = { ...next.connections[engine], ...patch, params: { ...next.connections[engine].params, ...clone(patch.params || {}) } };
        this.save(next);
        return clone(this.settings.connections[engine]);
    }
    savePreset(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('预设格式无效');
        const next = this.getState(), preset = clone(value);
        preset.id ||= crypto.randomUUID();
        preset.marks = normalizeMarks(preset.marks);
        validatePreset(preset);
        const index = next.presets.findIndex(item => item.id === preset.id);
        if (index < 0) next.presets.push(preset); else next.presets[index] = preset;
        this.save(next);
        return clone(preset);
    }
    deletePreset(id) {
        const next = this.getState();
        if (!next.presets.some(preset => preset.id === id)) return next;
        if (next.presets.length === 1) throw Error('请至少保留一个提示词预设');
        next.presets = next.presets.filter(preset => preset.id !== id);
        return this.save(next);
    }
    selectPreset(id) {
        const next = this.getState();
        if (!next.presets.some(preset => preset.id === id)) throw Error('预设不存在');
        next.activePreset = id;
        return this.save(next);
    }
    previewPrompt(preset) {
        const base = this.cardState(), state = preset ? { ...base, activePreset: preset.id, presets: [clone(preset)] } : base;
        const rules = promptPlan(state, modelRules(state)).map(entry => entry.text).join('\n\n');
        return withXiaoci(state.promptRules, 'voice', [{role: 'system', content: rules}])
            .map(entry => `【${entry.role}】\n${entry.content}`).join('\n\n')
            + '\n\n（以上为小此与本插件配音规则；实际正文请求还包含酒馆预设、角色设定和聊天。）';
    }
    parse(text) {
        // 心声 and 电话 written the story's own way (*…* and the like, as the 配音预设 says) play as such.
        const state = this.cardState(), formats = knownFormats(state), marks = state.presets.find(p => p.id === state.activePreset)?.marks;
        for (const format of formats) { const lines = parseDialogue(text, format); if (lines.length) return { format, lines: withRoles(state.routes, withMarks(text, lines, marks)) }; }
        return { format: formats[0], lines: [] };
    }
    setKey(engine, key) {
        keyCheck(engine); if (!String(key).trim()) throw Error('请填写密钥，或使用清除密钥');
        // The text model: a stored list (from a backup) replaces every preset's key; a plain key is the active preset's.
        if (engine === 'llm') { if (String(key).includes('\t')) this.storeTextKeys(parseTextKeys(key)); else this.setTextKey(this.settings.text.active, key); return; }
        if (engine === 'embed') { const value = String(key).replace(/[\u200b-\u200d\ufeff]/g, '').replace(/^\s*Bearer\s+/i, '').trim(); this.keyStore.save('embed', value); this.embedKey = value; this.emit('keys', { engine, configured: true }); return; }
        if (engine === 'nai' || engine === 'gpt') {
            this.assertImageIdle();
            const map = String(key).includes('\t') ? parseTextKeys(key) : new Map(this.imageKeys[engine]).set(this.settings.draw.connections[engine].active, validateKey(engine, key));
            this.storeImageKeys(engine, map); return;
        }
        const saved = this.keyStore.save(engine, key);
        this.providers.setKey(engine, saved); this.balances.delete(engine);
        this.emit('keys', { engine, configured: true });
    }
    /** Voice engines keep several keys: new ones are added after those saved (repeats once). Returns how many were new. */
    addKeys(engine, value) {
        engineCheck(engine);
        const fresh = validateKey(engine, value).split('\n').filter(Boolean);
        if (!fresh.length) throw Error('请填写密钥');
        const saved = this.savedKeys(engine), added = fresh.filter(key => !saved.includes(key));
        if (!added.length) throw Error(fresh.length > 1 ? '这些密钥都已经保存过了' : '这个密钥已经保存过了');
        this.setKey(engine, [...saved, ...added].join('\n'));
        return added.length;
    }
    /** Deletes one saved key by its place in the list (0-based); the last one deleted clears the engine's key. */
    removeKey(engine, index) {
        engineCheck(engine);
        const saved = this.savedKeys(engine);
        if (!Number.isInteger(index) || !saved[index]) throw Error('这个密钥已经不在了');
        saved.splice(index, 1);
        if (saved.length) this.setKey(engine, saved.join('\n')); else this.clearKey(engine);
    }
    /**
     * The user picks the key to use: it is used at once and moved to the front of the list, so it is still the one used
     * after the page is opened again. The others keep their order and still take over when it is refused.
     */
    useKey(engine, index) {
        engineCheck(engine);
        const saved = this.savedKeys(engine), key = saved[index];
        if (!Number.isInteger(index) || !key) throw Error('这个密钥已经不在了');
        if (index > 0) this.setKey(engine, [key, ...saved.filter((_, i) => i !== index)].join('\n'));
        this.providers.useKey(engine, key); this.balances.delete(engine);
        this.emit('keys', { engine, configured: true });
    }
    savedKeys(engine) { return (this.providers.keys.get(engine) || '').split('\n').filter(Boolean); }
    /** The saved keys of a voice engine as the phone shows them: last characters, in use, refused this time. Never the keys. */
    keyList(engine) { engineCheck(engine); return this.providers.keyList(engine); }
    /** The text model's keys, one per connection preset. */
    setTextKey(id, key) {
        if (!TEXT_PRESET_ID.test(String(id))) throw Error('文字模型预设无效');
        const value = [...parseTextKeys(String(key ?? '').replace(/\t/g, ' ')).values()][0];
        if (!value) throw Error('请填写密钥，或使用清除密钥');
        this.storeTextKeys(new Map(this.textKeys).set(id, value));
    }
    clearTextKey(id) { const map = new Map(this.textKeys); map.delete(id); this.storeTextKeys(map); }
    /** The last characters of a preset's key ('••••' for a key too short to show any), '' without one. */
    textKeyHint(id) { const key = this.textKeys.get(id); return key ? keyTail(key) || '••••' : ''; }
    storeTextKeys(map) { this.keyStore.save('llm', joinTextKeys(map)); this.textKeys = map; this.emit('keys', { engine: 'llm', configured: map.has(this.settings.text.active) }); }
    clearKey(engine) {
        keyCheck(engine);
        if (engine === 'llm') { this.clearTextKey(this.settings.text.active); return; }
        if (engine === 'embed') { this.keyStore.save('embed', ''); this.embedKey = ''; this.emit('keys', { engine, configured: false }); return; }
        if (engine === 'nai' || engine === 'gpt') { this.assertImageIdle(); const map = new Map(this.imageKeys[engine]); map.delete(this.settings.draw.connections[engine].active); this.storeImageKeys(engine, map); return; }
        this.keyStore.save(engine, '');
        this.providers.setKey(engine, ''); this.balances.delete(engine);
        this.emit('keys', { engine, configured: false });
    }
    /** What is left on a voice account (ElevenLabs credits, Fish API balance); null without a key. Cached for a minute. */
    async voiceBalance(engine, refresh = false) {
        keyCheck(engine);
        if (!['eleven', 'fish'].includes(engine)) throw Error('这家引擎没有提供余额查询');
        if (!this.keyStatus(engine)) return null;
        const cached = this.balances.get(engine);
        if (!refresh && cached && Date.now() - cached.checkedAt < 60 * 1000) return clone(cached.value);
        const identity = () => JSON.stringify([this.settings.connections[engine], engine === 'fish' && fishSubscription(this.settings.connections.fish) ? this.providers.fish.oauth.record?.account : this.providers.currentKey(engine)]);
        const before = identity();
        const value = await this.providers.balance(engine, this.settings.connections[engine]);
        if (this.closed || identity() !== before) throw Error('语音账户或接入方式已变化，请重新刷新额度');
        this.balances.set(engine, { value, checkedAt: Date.now() });
        this.emit('balance', { engine, balance: clone(value) });
        return clone(value);
    }
    /** The last 4 characters of the saved key ('' without one), so the user can tell which key is in use. */
    keyHint(engine) { keyCheck(engine); if (engine === 'nai' || engine === 'gpt') return keyTail(this.imageKeys[engine].get(this.settings.draw.connections[engine].active)); if (engine === 'llm') return this.textKeyHint(this.settings.text.active); if (engine === 'embed') return this.embedKey ? keyTail(this.embedKey) || '••••' : ''; return keyTail(this.providers.currentKey(engine)); }
    /** For a voice engine with keys: how many, which one is in use (1-based) and how many were refused while this page is open. */
    keyPool(engine) { engineCheck(engine); return this.providers.keyPool(engine); }
    keyStatus(engine) { keyCheck(engine); return engine === 'fish' && fishSubscription(this.settings.connections.fish) ? this.providers.fish.oauth.configured : engine === 'nai' ? this.novelai.configured : engine === 'gpt' ? !!this.gptKey : engine === 'llm' ? this.textKeys.has(this.settings.text.active) : engine === 'embed' ? !!this.embedKey : this.providers.keys.has(engine); }

    // ---------- 钱包 and 商城 ----------
    wallet() { return clone(this.settings.chat.wallet); }
    /** Money in (+) or out (-) of the wallet, with a line in its 明细. Out with too little left: code 'BROKE'. */
    walletMove(amount, { kind = 'topup', note = '', who = '', receipt = '' } = {}) {
        const value = cents(amount);
        if (!Number.isFinite(value) || value === 0) throw Error('金额无效');
        const next = this.getState(), w = next.chat.wallet;
        if (value < 0 && w.balance + value < -0.001) throw Object.assign(Error(`零钱不够了：还剩 ¥${yuan(w.balance)}，要 ¥${yuan(-value)}`), { code: 'BROKE' });
        w.balance = cents(w.balance + value);
        w.ledger.unshift({ id: receipt || crypto.randomUUID(), at: Date.now(), amount: value, kind: String(kind).slice(0, 20), note: String(note).slice(0, 60), who: String(who).slice(0, 40) });
        w.ledger.length = Math.min(w.ledger.length, WALLET_LIMITS.ledger);
        this.save(next);
        this.emit('wallet', { balance: this.settings.chat.wallet.balance });
        return this.wallet();
    }
    /** Buys a decoration once; it can then be put on in 个性装扮. */
    buyDecoration(kind, key) {
        const item = premiumOf(kind, key);
        if (!item) throw Error('商城里没有这件装扮');
        if (this.settings.chat.wallet.owned.includes(decorKey(kind, key))) return this.wallet();
        this.walletMove(-item[1], { kind: 'shop', note: DECOR_KINDS[kind] + ' · ' + item[0] });
        const next = this.getState();
        next.chat.wallet.owned.push(decorKey(kind, key));
        this.save(next);
        this.emit('wallet', {});
        return this.wallet();
    }
    /** A gift of the user's own in the shop (new, or changed by id). */
    saveGift(value) {
        const next = this.getState(), list = next.chat.wallet.gifts, gift = validateGift(normalizeGift(clone(value || {})));
        if (list.some(g => g.name === gift.name && g.id !== gift.id)) throw Error('已经有叫「' + gift.name + '」的礼物了');
        const index = list.findIndex(g => g.id === gift.id);
        if (index < 0) { if (list.length >= WALLET_LIMITS.gifts) throw Error('自定义礼物最多 ' + WALLET_LIMITS.gifts + ' 件'); list.push(gift); } else list[index] = gift;
        this.save(next);
        this.emit('wallet', {});
        return clone(gift);
    }
    deleteGift(id) {
        const next = this.getState();
        next.chat.wallet.gifts = next.chat.wallet.gifts.filter(g => g.id !== id);
        this.save(next);
        this.emit('wallet', {});
        return this.wallet();
    }
    // ---------- 异构终端 / 衣柜 / 购物商城 ----------
    operationCount() {
        return this.activeChatKey && sameVisit(this,storyVisit(this)) ? this.operationDraft.length : 0;
    }
    reviewOperations() {
        const visit = storyVisit(this);
        checkVisit(this,visit);
        if (!this.activeChatKey) throw Error('请先打开一段正文聊天');
        return {visit,revision:this.operationRevision,rows:previewOperations(this.operationDraft,this.settings.xeno,this.settings.routes)};
    }
    // A different reply can leave the exact same gear equipped. Invalidate the wording, not the changes.
    #invalidateOperationPreview() {
        // A pending actor selection can precede the first operation draft.
        this.xenoSwipeEpoch++;
        if (!this.operationDraft.length) return;
        this.operationRevision++;
        this.emit('operations',{});
    }
    finishOperations({visit,revision,rows}, {remove,write} = {}) {
        checkVisit(this,visit);
        if (revision !== this.operationRevision || !this.operationCount() || this.writingOperations) {
            throw Error('待输出内容已变化，请重新预览');
        }
        const draft = this.operationDraft;
        if (write) {
            if (draft.some(explicitRoleRow)) {
                const live = this.reviewOperations().rows;
                if (draft.some(row => explicitRoleRow(row) && rows?.some(r => r.key === row.key) &&
                    !live.some(r => r.key === row.key))) throw Error('操作角色已变化，请重新预览');
            }
            // One synchronous handoff. Unavailable or read-only input must not consume the draft.
            this.writingOperations = true;
            try { write(); } finally { this.writingOperations = false; }
            if (!sameVisit(this,visit)) return;
        }
        const consumed = new Set(remove ? draft.filter(r=>r.key===remove) : draft);
        this.operationDraft = this.operationDraft.filter(row=>!consumed.has(row));
        this.operationRevision++;
        this.persistActiveChatXeno().catch(()=>{});
        this.emit('operations',{});
        return this.operationRevision;
    }
    saveXeno(patchOrFn, options) {
        const key = this.cardKey();
        if (options?.action && this.soulNavigating) throw Error('正文聊天切换中，请稍后重试');
        const prepare = cur => {
            const next = this.getState();
            const routesBefore = next.routes.slice(), walletBefore = clone(next.chat.wallet);
            const operation = this.activeChatKey
                ? beginOperation(cur,options?.action,options?.payload) : null;
            const updated = typeof patchOrFn === 'function' ? patchOrFn(cur, next, key) || cur
                : {...cur, ...clone(patchOrFn || {})};
            return {xeno:updated, next, routesBefore, walletBefore, operation};
        };
        const local = () => {
            const change = prepare(syncXenoWithRoutes(this.settings.xeno, this.routesHere(), key));
            return this.commitXeno(change.xeno,change.next,key,change.operation);
        };
        if (!databaseOn(this)) return local();
        if (options?.localOnly) return queueCharacterChange(this,local);
        return changeCharacterDatabase(this,prepare,(updated, change)=>{
            const fresh = this.getState();
            if (JSON.stringify(change.walletBefore) !== JSON.stringify(change.next.chat.wallet)) {
                // Preserve independent wallet activity while the database saves.
                fresh.chat.wallet.balance = cents(fresh.chat.wallet.balance + change.next.chat.wallet.balance - change.walletBefore.balance);
                if (fresh.chat.wallet.balance < 0) throw Error('余额已变化，请重新购买');
                const oldIds = new Set(change.walletBefore.ledger.map(r=>r.id));
                fresh.chat.wallet.ledger = [...change.next.chat.wallet.ledger.filter(r=>!oldIds.has(r.id)), ...fresh.chat.wallet.ledger].slice(0,WALLET_LIMITS.ledger);
            }
            const removed = change.routesBefore.filter(r=>!change.next.routes.some(v=>v.id===r.id));
            fresh.routes = fresh.routes.filter(r=>!removed.some(v=>v.id===r.id));
            fresh.routes.push(...change.next.routes.filter(r=>!change.routesBefore.some(v=>v.id===r.id) && !fresh.routes.some(v=>v.id===r.id)));
            return this.commitXeno(updated,fresh,key,change.operation);
        },options);
    }
    commitXeno(updated,next,key,operation) {
        // Ensure any target in `updated.targets` is also registered as a 'normal' role in `next.routes` for the current card
        for (const t of Array.isArray(updated.targets) ? updated.targets : []) {
            const tName = String(t?.name || '').trim();
            if (!tName || isPlaceholderRole(tName) || tName === NARRATOR) continue;
            const existing = findRoute(cardRoutes(next.routes, key), tName);
            if (!existing) {
                next.routes.push(normalizeRoute({
                    id: crypto.randomUUID(),
                    name: tName,
                    roleType: 'normal',
                    engine: 'fish',
                    voice: '',
                    model: '',
                    language: '',
                    card: key,
                    cards: key ? [key] : []
                }));
            }
        }
        // A role owns its long-form persona and drawing tags. Status changes only bind the name.
        const pName = String(updated.protagonist?.name || '').trim();
        const protRoute = cardRoutes(next.routes, key).find(r => roleTypeOf(r) === 'protagonist');
        if (protRoute && pName && pName !== '主角' && !isPlaceholderRole(pName)) protRoute.name = pName;
        next.xeno = syncXenoWithRoutes(updated, cardRoutes(next.routes, key), key);
        const draft = mergeOperation(this.operationDraft,operation,next.xeno);
        this.save(next);
        if (draft!==this.operationDraft) {
            this.operationDraft = draft;
            this.operationRevision++;
        }
        this.persistActiveChatXeno().catch(() => {});
        const outXeno = clone(this.cardState().xeno);
        this.emit('xeno', { xeno: outXeno });
        return outXeno;
    }
    async persistCharacterStorage() {
        this.persist?.(sharedSettings(this.settings));
        await this.persistActiveChatXeno();
    }
    getChatFloors(chatKey = this.activeChatKey) {
        const key = String(chatKey || 'default');
        if (!this.xenoFloors.has(key)) this.xenoFloors.set(key, {});
        return this.xenoFloors.get(key);
    }
    pruneChatFloors(floors) {
        if (!floors || typeof floors !== 'object') return {};
        const keys = Object.keys(floors).map(Number).filter(Number.isInteger).sort((a, b) => a - b);
        while (keys.length > 25) {
            const oldest = keys.shift();
            delete floors[oldest];
        }
        return floors;
    }
    async persistActiveChatXeno(chatKey = this.activeChatKey, { writeTtMeta = true } = {}) {
        const key = String(chatKey || '').trim();
        if (!key || this.closed || this.deletedXenoChats?.has(key)) return;
        this.xenoChatRecords ||= new Map();
        this.xenoChatWrites ||= new Map();
        const previous = this.xenoChatRecords.get(key);
        if (key !== this.activeChatKey && !previous) return;
        if (key === this.activeChatKey && this.settings.xeno.fusion?.conversions?.some(e =>
            e.pair.chatKey !== key || e.pair.sessionId !== previous?.sessionId || e.pair.cardKey !== this.cardKey()))
            throw Error('转化装备与当前聊天不一致，已停止保存');
        const payload = key === this.activeChatKey ? {
            version: 2, sessionId: previous?.sessionId || crypto.randomUUID(), chatKey: key,
            ...(previous?.soulOrigin !== undefined && {soulOrigin:previous.soulOrigin}),
            ref: this.xenoChatStores?.get(key)?.ref || previous?.ref || null,
            session: databaseOn(this) ? stripCurrentCharacterFacts(extractXenoSession(this.settings.xeno),this) : extractXenoSession(this.settings.xeno, true),
            operationDraft: clone(this.operationDraft),
            soul: this.getSoul(),
            soulContacts: clone(this.settings.chat.contacts.filter(c => c.storyChatKey === key)),
            roles: this.routesHere().filter(route => routeCard(route) === this.cardKey()),
            floors: clone(this.pruneChatFloors(this.getChatFloors(key))), updatedAt: Date.now()
        } : clone(previous);
        this.xenoSessions.set(key, payload.session);
        this.xenoChatRecords.set(key, payload);
        const store = writeTtMeta ? this.xenoChatStores?.get(key) : null;
        const pending = (this.xenoChatWrites.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
            if (this.closed || this.deletedXenoChats?.has(key)) return;
            const peeks = await this.apps.list('peek').catch(() => null);
            await this.soulSnapshot(payload);
            if (peeks) payload.peeks = peeks.filter(doc => doc.chatKey === key);
            else if (Array.isArray(previous?.peeks)) payload.peeks = clone(previous.peeks);
            this.xenoChatRecords.set(key, clone(payload));
            const local = await this.apps.put([{id: `xeno-chat:${key}`, kind: 'xeno-chat', ...payload, at: payload.updatedAt}]).then(() => true, () => false);
            if (this.closed || this.deletedXenoChats?.has(key)) return;
            const remote = store ? await store.write(payload).catch(() => false) : false;
            if ((!peeks || !local || store && !remote) && !this.deletedXenoChats?.has(key)) {
                this.xenoSaveWarnings ||= new Set();
                if (!this.xenoSaveWarnings.has(key)) {
                    this.xenoSaveWarnings.add(key);
                    this.notify(local || remote
                        ? !peeks ? '异构状态已保存，但查手机记录读取失败，暂保留上次快照，请稍后重试'
                            : local ? '异构状态已保存在本机，但写入聊天文件失败，请稍后重试' : '异构状态已保存到聊天文件，但本机副本保存失败'
                        : '异构状态未能保存，请检查存储空间或权限');
                }
            } else this.xenoSaveWarnings?.delete(key);
        });
        this.xenoChatWrites.set(key, pending);
        return pending;
    }
    /** Switches active chat session for Xeno so starting a new chat or changing chats never leaks state. */
    switchChatXeno(chatKey, options = {}) {
        const nextKey = String(chatKey || '').trim();
        if (this.closed) return Promise.resolve(null);
        const hadLocalWear = hasSoulWear(this);
        const outgoing = this.activeChatKey && this.activeChatKey !== nextKey ? this.persistActiveChatXeno() : Promise.resolve();
        const epoch = (this.xenoChatEpoch || 0) + 1;
        this.xenoChatEpoch = epoch;
        this.soulNavigating = true;
        this.lastStory = null;
        const pending = (this.xenoChatNavigation || Promise.resolve()).catch(() => {}).then(async () => {
            await outgoing;
            if (this.closed || epoch !== this.xenoChatEpoch) return null;
            if (!nextKey) {
                this.activeChatKey = '';
                this.operationDraft = [];
                this.soulSession = null;
                this.setSpace(options.space || {key: '', name: '', members: []}, {syncRoles: false});
                this.emit('peek', {});
                return null;
            }
            this.xenoChatLoads ||= new Map();
            this.xenoChatLoads.set(nextKey, {chatKey: nextKey, session: {cardKey: options.space?.key || this.cardKey()}, ref: options.storage?.ref});
            try { return await this.loadChatXeno(nextKey, options, epoch); }
            finally { this.xenoChatLoads.delete(nextKey); }
        });
        this.xenoChatNavigation = pending;
        return pending.finally(() => {
            if (epoch === this.xenoChatEpoch) {
                this.soulNavigating = false;
                this.emit('soul', {});
                // During navigation the store and wardrobe deliberately hide local access.
                if (!this.closed && (hadLocalWear || hasSoulWear(this))) this.emit('xeno', {xeno:clone(this.cardState().xeno)});
            }
        });
    }
    async loadChatXeno(nextKey, {hasHistory = false, space = null, userName = '', narratorName = '', storage = null} = {}, epoch = this.xenoChatEpoch) {
        this.xenoChatRecords ||= new Map();
        this.xenoChatStores ||= new Map();
        if (storage) this.xenoChatStores.set(nextKey, storage);
        const [ttRec, idbRec] = await Promise.all([
            storage?.read().catch(() => null),
            nextKey === this.activeChatKey ? null : this.apps.get(`xeno-chat:${nextKey}`).catch(() => null)
        ]);
        if (this.closed || epoch !== this.xenoChatEpoch || this.deletedXenoChats?.has(nextKey)) return null;
        const cardKey = space?.key || this.cardKey();
        const validTt = ttRec?.session && (!ttRec.session.cardKey || !cardKey || ttRec.session.cardKey === cardKey) ? ttRec : null;
        const active = this.xenoChatRecords.get(nextKey);
        if (nextKey === this.activeChatKey && active && (!storage ||
            (validTt?.sessionId && validTt.sessionId === active.sessionId && validTt.chatKey === nextKey && validTt.soulOrigin === active.soulOrigin))) {
            if (!databaseOn(this)) await loadSoulWear(this, this.settings.xeno, active);
            return {fresh: false};
        }
        const validIdb = idbRec?.session && (!idbRec.session.cardKey || !cardKey || idbRec.session.cardKey === cardKey) ? idbRec : null;
        let record = validTt || validIdb;
        if (validTt && validIdb && validTt.sessionId === validIdb.sessionId && Number(validIdb.updatedAt) > Number(validTt.updatedAt))
            record = validIdb;
        if (!record || record.version !== 2) {
            const legacy = storage ? await storage.readLegacy().catch(() => null) : await getChatStoreJson('xeno-state').catch(() => null);
            if (legacy?.session && legacy.chatKey === nextKey && (!legacy.session.cardKey || !cardKey || legacy.session.cardKey === cardKey)
                && (!record || Number(legacy.updatedAt) > Number(record.updatedAt))) record = legacy;
        }
        if (!record) {
            record = this.xenoChatRecords.get(nextKey) || null;
        }
        if (!record && this.xenoSessions.has(nextKey)) {
            const session = this.xenoSessions.get(nextKey);
            if (session && (!session.cardKey || !cardKey || session.cardKey === cardKey)) record = {session, floors: this.getChatFloors(nextKey)};
        }
        if (!record && hasHistory) {
            const existingRecords = await this.apps.list('xeno-chat').catch(() => []);
            const sameCardOnUpgrade = !this.settings.xeno?.cardKey || !cardKey || this.settings.xeno.cardKey === cardKey;
            if (existingRecords.length === 0 && sameCardOnUpgrade && (this.settings.xeno?.protagonist?.name || this.settings.xeno?.targets?.length)) {
                record = {session: extractXenoSession(this.settings.xeno), roles: this.routesHere()};
            }
        }
        if (this.closed || epoch !== this.xenoChatEpoch || this.deletedXenoChats?.has(nextKey)) return null;
        if (storage && record?.sessionId) {
            const origin = await soulFileOrigin(this.apps, nextKey, validTt, record);
            record = {...record, soulOrigin:origin === nextKey ? undefined : origin};
            if (this.closed || epoch !== this.xenoChatEpoch || this.deletedXenoChats?.has(nextKey)) return null;
        }
        const sessionToApply = record?.session || null;
        const incomingPair = sessionToApply?.fusion?.pair;
        const conversions = sessionToApply?.fusion?.conversions;
        const conversionScope = {chatKey:nextKey,sessionId:record?.sessionId,cardKey};
        if (conversions != null && (!Array.isArray(conversions) || conversions.some(row =>
            !row?.pair || row.pair.chatKey !== nextKey || row.pair.sessionId !== record.sessionId ||
            row.pair.cardKey !== cardKey || record.chatKey !== nextKey)))
            throw Error('融合转化记录与当前聊天不一致，已停止载入');
        if (incomingPair && (incomingPair.chatKey !== nextKey || incomingPair.sessionId !== record.sessionId ||
            incomingPair.cardKey !== cardKey || record.chatKey !== nextKey))
            throw Error('融合存档与当前聊天不一致，已停止载入');
        // Check incoming projections before changing the active chat. A full
        // or conflicting shared catalog must not evict an item or strip wear.
        if (conversions?.length) {
            if (databaseOn(this) || record.version !== 2 || !Array.isArray(record.roles))
                throw Error('融合转化记录需要原聊天的本地角色资料');
            const xeno = mergeXenoSession(this.settings.xeno,sessionToApply,cardKey,conversionScope);
            validateConversionWardrobe({xeno,routes:record.roles},conversionScope);
        }
        let restoredIds = [];
        if (Array.isArray(record?.peeks)) {
            const restored = record.peeks.map(doc => cleanPeek({...doc, chatKey: nextKey, space: cardKey}, doc.at || Date.now()));
            restoredIds = restored.map(doc => doc.id);
            const stale = (await this.apps.list('peek')).filter(doc => doc.chatKey === nextKey && !restoredIds.includes(doc.id));
            await this.apps.removeMany(stale.map(doc => doc.id));
            await this.apps.put(restored);
        } else if (record && hasHistory) {
            // One-time migration for an existing chat only. New chats never inherit a card/shared snapshot.
            const legacy = (await this.apps.list('peek')).filter(doc => !doc.chatKey && doc.space === cardKey);
            if (legacy.length) {
                const restored = legacy.map(doc => cleanPeek({...doc, chatKey: nextKey, space: cardKey}, doc.at));
                restoredIds = restored.map(doc => doc.id);
                await this.apps.put(restored);
                await this.apps.removeMany(legacy.map(doc => doc.id));
            }
        }
        if (this.deletedXenoChats?.has(nextKey)) {
            await this.apps.removeMany(restoredIds);
            return null;
        }
        if (this.closed || epoch !== this.xenoChatEpoch) return null;
        this.activeChatKey = nextKey;
        this.operationDraft = [];
        if (space) this.setSpace(space, {syncRoles: false});
        this.xenoFloors.set(nextKey, record?.floors && typeof record.floors === 'object' ? clone(record.floors) : {});
        this.xenoSessions.set(nextKey, sessionToApply);
        if (record) this.xenoChatRecords.set(nextKey, clone(record));
        const next = this.getState();
        const currentRoles = cardRoutes(next.routes, cardKey).filter(route => routeCard(route) === cardKey);
        const names = new Set([sessionToApply?.protagonist?.name, ...(sessionToApply?.targets || []).map(target => target.name), narratorName].filter(Boolean));
        const roles = Array.isArray(record?.roles) ? record.roles.filter(route => routeForCard(route, cardKey) && routeCard(route) === cardKey).map(normalizeRoute)
            : record ? currentRoles.filter(route => names.has(route.name) || roleTypeOf(route) === 'narrator')
                : currentRoles.filter(route => [userName, narratorName].includes(route.name)).map(route => normalizeRoute({...route, appearance: '', persona: ''}));
        if (record && !Array.isArray(record.roles)) {
            for (const entity of [sessionToApply?.protagonist, ...(sessionToApply?.targets || [])]) {
                if (!isValidRoleName(entity?.name)) continue;
                const roleType = entity === sessionToApply.protagonist ? 'protagonist' : 'normal';
                const existing = roles.find(route => route.name === entity.name);
                if (existing) existing.roleType = roleType;
                else roles.push(normalizeRoute({id: crypto.randomUUID(), name: entity.name, card: cardKey,
                    roleType, engine: 'fish', voice: '', model: ''}));
            }
        }
        next.routes = [...next.routes.filter(route => !routeForCard(route, cardKey) || routeCard(route) !== cardKey), ...roles];
        if (Array.isArray(record?.soulContacts)) {
            next.chat.contacts = [...next.chat.contacts.filter(c => c.storyChatKey !== nextKey),
                ...record.soulContacts.filter(c => c.storyChatKey === nextKey)];
        } else if (!record?.soul && hasHistory) {
            for (const contact of next.chat.contacts) if (!contact.storyChatKey && (!contact.space || contact.space === cardKey)) contact.storyChatKey = nextKey;
        }
        next.xeno.cardProtagonists = {...next.xeno.cardProtagonists};
        delete next.xeno.cardProtagonists[cardKey];
        if (!databaseOn(this)) await loadSoulWear(this, next.xeno, record);
        if (this.closed || epoch !== this.xenoChatEpoch || this.deletedXenoChats?.has(nextKey)) return null;
        const restored = sessionToApply && record.chatKey === nextKey && sessionToApply.cardKey === cardKey && !databaseOn(this)
            ? recoverWornSession(next.xeno, sessionToApply, next.routes) : sessionToApply;
        next.xeno = syncXenoWithRoutes(mergeXenoSession(next.xeno, restored, cardKey, conversionScope), cardRoutes(next.routes, cardKey), cardKey);
        await this.loadSoulSnapshot(record, nextKey, {hasHistory, current: () => !this.closed && epoch === this.xenoChatEpoch && !this.deletedXenoChats?.has(nextKey)});
        if (this.closed || epoch !== this.xenoChatEpoch || this.deletedXenoChats?.has(nextKey)) return null;
        // Validate role identities against the incoming chat, not the one we just left.
        if (record?.chatKey===nextKey && Array.isArray(record.operationDraft)) {
            // Ignore malformed rows from imported or older chats without blocking the chat itself.
            this.operationDraft = record.operationDraft.filter(row=>{
                try { return typeof row?.key==='string' && previewOperations([row],next.xeno,next.routes).length; }
                catch { return false; }
            }).map(clone);
        }
        this.save(next,undefined,loadingChatSession);
        this.roleInitContext = {key: cardKey, userName, narratorName};
        if (restored !== sessionToApply) this.notify(incomingPair
            ? '部分单品与衣柜或原栏位不符，已解除失效绑定并保留穿戴文字。融合双方可在正常分离后重新核对穿戴'
            : '部分识别衣物未能核对衣柜单品，已保留原穿戴文字，请重新识别');
        if (!record) this.initializeCardRoles(userName, narratorName, {force: true});
        await this.persistActiveChatXeno(nextKey);
        this.emit('xeno', { xeno: clone(this.cardState().xeno) });
        this.emit('peek', {});
        this.emit('soul', {chatKey: nextKey}); this.emit('chat', {});
        return {fresh: !record};
    }
    async deleteChatXenoFile(fileName, {cardKey = this.cardKey(), group = false} = {}) {
        const name = String(fileName || '').replace(/\.jsonl$/i, '');
        if (!name) return;
        this.deletedXenoChats ||= new Set();
        this.xenoChatRecords ||= new Map();
        const matches = record => record?.session?.cardKey === cardKey && (record.ref
            ? group ? record.ref.kind === 'group' && record.ref.chatId === name : record.ref.kind === 'character' && record.ref.fileName === name
            : group ? record.chatKey === `tt:group:${name}` || record.chatKey === `${cardKey}|${name}`
                : record.chatKey?.endsWith(`:${name}`) || record.chatKey === `${cardKey}|${name}`);
        for (const [key, record] of this.xenoChatRecords) if (matches(record)) this.deletedXenoChats.add(key);
        for (const [key, record] of this.xenoChatLoads || []) if (matches(record)) this.deletedXenoChats.add(key);
        const records = await this.apps.list('xeno-chat');
        const keys = new Set(records.filter(matches).map(record => record.chatKey));
        for (const [key, record] of this.xenoChatRecords) if (matches(record)) keys.add(key);
        for (const [key, record] of this.xenoChatLoads || []) if (matches(record)) keys.add(key);
        const peeks = await this.apps.list('peek');
        for (const doc of peeks) if (doc.space === cardKey && doc.chatKey &&
            (doc.chatKey.endsWith(`:${name}`) || doc.chatKey === `${cardKey}|${name}`)) keys.add(doc.chatKey);
        for (const key of keys) {
            this.deletedXenoChats.add(key);
            await this.xenoChatWrites?.get(key)?.catch(() => {});
            await archiveSoulLedger(this.apps, key, this.xenoChatRecords.get(key) || records.find(r => r.chatKey === key));
            await this.apps.remove(`xeno-chat:${key}`);
            this.xenoChatRecords.delete(key);
            this.xenoChatStores?.delete(key);
            this.xenoChatWrites?.delete(key);
            this.xenoSessions.delete(key);
            this.xenoFloors.delete(key);
            await this.apps.removeMany(peeks.filter(doc => doc.chatKey === key).map(doc => doc.id));
            for (const thread of await this.chats?.list?.() || []) if (thread.storyChatKey === key) await this.chats.remove(thread.id);
            this.settings.chat.contacts = this.settings.chat.contacts.filter(c => c.storyChatKey !== key);
            const images = await this.apps.list('xeno-image');
            const imageKeys = new Set([...images.map(image => image.key), ...(this.xenoImages?.keys() || [])]);
            for (const imageKey of imageKeys) if (imageKey?.startsWith(`portrait:${key}:`)) await this.persistXenoImage(imageKey, '');
        }
        if (keys.size) {
            if (keys.has(this.activeChatKey)) { this.soulSession = null; this.operationDraft = []; }
            this.save(this.getState()); this.emit('soul', {}); this.emit('chat', {});
        }
        this.emit('peek', {});
    }
    /** Snapshots the pre-floor Xeno session right before a reply is generated or applied. */
    snapshotXenoBeforeFloor(floorId) {
        if (!Number.isInteger(Number(floorId)) || Number(floorId) < 0) return;
        const floors = this.getChatFloors();
        const fid = String(Number(floorId));
        floors[fid] ||= { before: extractXenoSession(databaseOn(this) ? this.cardState().xeno : this.settings.xeno), swipes: {} };
        if (!floors[fid].before) floors[fid].before = extractXenoSession(databaseOn(this) ? this.cardState().xeno : this.settings.xeno);
    }
    prepareXenoStory(session, skipParticipant) {
        // The story can only rewind fields it can sync. Start from live gear and
        // manual transformations, so old snapshots never equip, trade or undo them.
        const db = databaseOn(this);
        const global = db ? this.cardState().xeno : this.settings.xeno;
        const source = extractXenoSession(global, true);
        if (session) {
            const prior = [session.protagonist,...(session.targets || [])].filter(Boolean);
            const skipBaseline = db ? null : replayPossessions(source,session,true).skip;
            const fused = db ? null : fusionReplay(source,session);
            const playerLinked = !db && source.possession.active && !skipBaseline?.(source.protagonist);
            const groups = (source.possession.pair || playerLinked) && indexPossessions(source);
            for (const entity of [source.protagonist,...source.targets]) {
                if (skipParticipant?.(entity) || skipBaseline?.(entity) || fused?.skip(entity)) continue;
                const bodies = groups && groups.byMember.get(entity.id);
                const matches = bodies ? prior.filter(e=>e.id===entity.id) : null;
                const old = bodies ? (matches.length===1 && matches[0]) :
                    prior.find(e=>e.id===entity.id) || prior.find(e=>e.name && e.name===entity.name);
                if (!old) continue;
                const transformed = entity.baseSnapshot || old.baseSnapshot ||
                    entity.databaseHomeBody!==old.databaseHomeBody || entity.currentBody!==old.currentBody;
                const fields = ['identity','lowerBodyAppearance','lowerBodyState','lowerBodyRecords','organs'];
                if (!transformed) fields.push('gender','appearance','bodyBuild','physiology');
                for (const key of fields) {
                    // A swipe can rewind the host's appearance, never the actor's
                    // return snapshot or the manually selected possession.
                    const borrowed = entity === bodies?.target && (['appearance','bodyBuild'].includes(key) ||
                        (bodies.pair && ['gender','physiology'].includes(key)));
                    if (borrowed && bodies.actor.statusLocks[key]) continue;
                    if (old[key]!==undefined) entity[key] = clone(old[key]);
                    if (borrowed) bodies.actor[key] = entity[key];
                    if (old.statusLocks?.[key]) entity.statusLocks[key] = clone(old.statusLocks[key]);
                    else delete entity.statusLocks[key];
                }
            }
        }
        const routes = this.routesHere();
        // A database editor may have added a person before the phone has ever
        // saved a corresponding local voice route.
        if (db) for (const e of source.targets) {
            if (e.name && !findRoute(routes,e.name)) routes.push({name:e.name,roleType:'normal'});
        }
        const scope = {chatKey:this.activeChatKey,sessionId:this.xenoChatRecords?.get(this.activeChatKey)?.sessionId};
        return {xeno: syncXenoWithRoutes(mergeXenoSession(global, source, this.cardKey(), scope), routes, this.cardKey())};
    }
    saveXenoStory(desired, restore = false) {
        return this.saveXeno(() => desired, {restore});
    }
    /** Records and applies `<xeno_update>` for a received story floor + swipe. */
    applyXenoFloorReply(floorId, swipeId = 0, messageText = '', options = {}) {
        const fid = String(Number.isInteger(Number(floorId)) ? Number(floorId) : 0);
        const sid = String(Number.isInteger(Number(swipeId)) ? Number(swipeId) : 0);
        const floors = this.getChatFloors();
        const floor = floors[fid] ||= { before: extractXenoSession(databaseOn(this) ? this.cardState().xeno : this.settings.xeno), swipes: {} };
        if (!options.replay && !options.following && floor.activeSwipe === sid && floor.texts?.[sid] === messageText) return this.cardState().xeno;
        if (floor.activeSwipe != null && floor.activeSwipe !== sid) this.#invalidateOperationPreview();
        const baseSession = floor.before || extractXenoSession(databaseOn(this) ? this.cardState().xeno : this.settings.xeno);
        const local = !databaseOn(this);
        const fresh = local && !options.replay && !options.following && floor.activeSwipe == null;
        // Later floors must build on the preceding replayed result. Their old
        // snapshots identify the speakers, not the new starting values.
        const live = fresh || options.following ? extractXenoSession(this.settings.xeno) : baseSession;
        const changed = fresh ? manualChanges(baseSession,live) : new Map();
        const prior = floor.swipes?.[sid];
        const verified = !prior ? fresh : floor.texts?.[sid] === messageText ||
            (options.edit && floor.activeSwipe === sid);
        const history = local ? replayPossessions(this.settings.xeno, prior || baseSession, verified) : null;
        const fused = local ? fusionReplay(this.settings.xeno,baseSession,prior) : null;
        const skipParticipant = fused ? (e,name) => fused.skip(e,name) || history?.skip?.(e,name) : history?.skip;
        const {xeno:baseXeno} = this.prepareXenoStory(live, skipParticipant);
        const syncOptions = {skipAbilities: !!options.replay, skipParticipant,
            routes: this.routesHere(), protagonistName: options.protagonistName, cardMembers: this.space?.members || []};
        const syncStatus = databaseOn(this) || (baseXeno.enabled && baseXeno.autoUpdateTag);
        const finalXeno = syncStatus && messageText
            ? applyXenoUpdateFromText(baseXeno, messageText, syncOptions) || baseXeno
            : baseXeno;
        for (const entity of [finalXeno.protagonist, ...finalXeno.targets]) {
            const fields = changed.get(entity.id);
            if (!fields) continue;
            const original = [live.protagonist, ...live.targets].find(e=>e.id===entity.id);
            for (const field of fields) restoreStatusField(entity,original,field);
        }
        // Historical gear may differ from the live player choice on replay.
        // Compare against the actual starting loadout, never offer to undo it as a model change.
        const before = fresh ? live : extractXenoSession(baseXeno);
        const result = this.saveXenoStory(finalXeno, Boolean(floor.activeSwipe != null || options.replay));
        const finish = saved => {
            floor.before = before;
            floor.swipes ||= {};
            const snapshot = extractXenoSession(saved || finalXeno);
            if (history?.origin) snapshot.possessionOrigin = history.origin;
            if (fused) snapshot.fusionOrigin = fused.origin;
            floor.swipes[sid] = snapshot;
            floor.texts ||= {};
            floor.texts[sid] = messageText;
            floor.activeSwipe = sid;
            this.pruneChatFloors(floors);
            this.persistActiveChatXeno().catch(() => {});
        };
        if (result?.then) return result.then(value=>{finish(value); return value;});
        finish(result); return result;
    }
    /** Restores or recomputes Xeno state when the user swipes/rerolls a story floor. */
    rollbackXenoOnSwipe(floorId, swipeId = 0, messageText = '', options = {}) {
        this.#invalidateOperationPreview();
        if (!this.getChatFloors()[String(floorId)]) return null;
        return this.replayXenoStory(floorId, swipeId, messageText, options);
    }
    /** Recomputes Xeno state when a story floor is edited. */
    rollbackXenoOnEdit(floorId, swipeId = 0, messageText = '', options = {}) {
        if (!this.getChatFloors()[String(floorId)]) return null;
        return this.replayXenoStory(floorId, swipeId, messageText, {...options,edit:true});
    }
    replayXenoStory(floorId, swipeId, messageText, options = {}) {
        const floors = this.getChatFloors();
        const entry = floors[String(floorId)];
        if (!entry?.before) return null;
        const local = !databaseOn(this);
        if (!local) entry.activeSwipe = null;
        let result = this.applyXenoFloorReply(floorId, swipeId, messageText, {...options,replay:true});
        const chat = options.chat || [];
        // Local replay reads each original swipe in place, including inactive
        // alternatives. Only the external storage path uses its legacy rebuild.
        const following = local ? [] : Object.keys(floors).map(Number).filter(key=>key>Number(floorId));
        const clear = () => { for (const key of following) delete floors[key]; };
        if (result?.then) result = result.then(value=>{clear(); return value;}); else clear();
        for (let index = Number(floorId) + 1; index < chat.length; index++) {
            const message = chat[index];
            if (!message || message.is_user || message.is_system) continue;
            const apply = () => this.applyXenoFloorReply(index,message.swipe_id || 0,message.mes || '',
                local ? {...options,following:true,edit:false} : options);
            result = result?.then ? result.then(apply) : apply();
        }
        return result;
    }
    characterStoryEntries(xeno) {
        if (!databaseOn(this)) return [];
        const entities = [xeno.protagonist,...xeno.targets];
        const text = entities.map(e => {
            const view = effectiveEntityView(xeno,e);
            const original = entities.find(owner=>'body-'+owner.id===e.databaseCurrentBody);
            const bodyName = original && original !== e ? (original.name || '主角')+'的肉体' : view.currentBody;
            return [e.name || '主角',e.identity,e.databaseRelation,bodyName,view.gender,view.appearance,
                view.bodyBuild,view.outfitText].filter(Boolean).join(' ｜ ');
        }).join('\n');
        return [{key:'sttts.entry.characterDatabase',text:'【当前聊天的角色现状】\n'+text,position:1,depth:1,role:0}];
    }
    xenoGenerationState(type, chat = []) {
        const last = chat.length - 1;
        const before = ['regenerate', 'swipe'].includes(type) && !chat[last]?.is_user
            ? this.getChatFloors()[String(last)]?.before : null;
        return before ? this.prepareXenoStory(before) : {xeno: this.cardState().xeno};
    }
    /** Restores Xeno state when one or more story floors at the tail are deleted. */
    rollbackXenoOnDelete(newChatLength = 0) {
        const lastFloor = Number(newChatLength) - 1;
        const floors = this.getChatFloors();
        const deleted = Object.keys(floors).map(Number).filter(k=>Number.isInteger(k) && k>lastFloor).sort((a,b)=>a-b);
        const baseline = deleted.map(k=>floors[k]?.before).find(Boolean);
        const clear = () => {
            for (const k of deleted) delete floors[k];
            this.persistActiveChatXeno().catch(()=>{});
        };
        if (!baseline && lastFloor >= 0) { clear(); return null; }
        const result = this.saveXenoStory(this.prepareXenoStory(baseline || null).xeno,true);
        if (result?.then) return result.then(value=>{clear();return value;});
        clear(); return result;
    }
    lookHistoryVersion() {
        return JSON.stringify([this.revision,this.xenoSwipeEpoch,this.xenoChatRecords.get(this.activeChatKey)?.sessionId]);
    }
    statusHistory(id,visible,chat) {
        if (databaseOn(this)) return [];
        const visit = storyVisit(this);
        return statusHistory(this.settings.xeno,this.getChatFloors(),id,visible,chat).map(row=>({
            ...row,visit,...(row.lookScope && {lookVersion:this.lookHistoryVersion()})
        }));
    }
    xenoAct(action, payload = {}) {
        if (multiplePossessions(this.settings.xeno.possession) &&
            ['startPossession','releasePossession','setPossessionMode','toggleOrganSync','bodySwap','resetProtagonist'].includes(action))
            throw Error('多组附身需要按关系选择，本入口暂不支持');
        const p = payload && typeof payload === 'object' ? clone(payload) : {};
        if (p.abilityKey && p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新选择能力');
        if (action==='undoStatus' && (databaseOn(this) || !sameVisit(this,p.visit))) throw Error('请在原本地聊天中重新打开历史记录');
        if (action==='undoStatus' && ['appearance','bodyBuild'].includes(p.field)) {
            if (this.switchingCharacterStorage || p.lookVersion!==this.lookHistoryVersion())
                throw Error('这项状态已变化、被锁定或已切换回复，请重新打开历史记录');
            if (p.partnerId) validatePossessions(this.settings.xeno,this.routesHere());
        }
        if (action==='equipItem' && p.chatKey!==undefined && p.chatKey!==this.activeChatKey) throw Error('请在原聊天中重新读取装备');
        const removal = action === 'deleteItem' || action === 'discardWardrobeItem';
        const recategorizing = action === 'saveItem' && 'category' in p && p.category !== 'skin_suit';
        const original = (removal || recategorizing) && this.settings.xeno.items.find(i => i.id === (removal ? p.itemId : p.id));
        const apply = redeemed => this.saveXeno((xeno, nextState, cardKey) => {
            switch (action) {
                case 'undoStatus': return undoStatus(xeno,this.getChatFloors(),p);
                case 'editCharacterStatus': {
                    if (p.chatKey !== undefined && p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新打开编辑');
                    const entity = getEntity(xeno, p.targetKey || '__protagonist__');
                    if (!entity) throw Error('该角色已不存在');
                    requireSeparateBody(xeno,entity);
                    if (p.locked && rolePairs(xeno.possession).some(pair=>pair.actor.id===entity.id) && ['appearance','bodyBuild'].includes(p.field))
                        throw Error('附身期间请在目标角色上锁定当前身体的外貌或体型');
                    editCharacterStatus(entity, p, effectiveEntityView(xeno, entity));
                    if (typeof p.locked !== 'boolean' && ['appearance','bodyBuild'].includes(p.field)) {
                        writeBodyLook(xeno, entity, {[p.field]:entity[p.field]});
                    }
                    return xeno;
                }
                case 'wearWardrobeSet': {
                    if (p.chatKey !== undefined && p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新预览');
                    const plan = wardrobePreview(xeno,p.targetKey,p.pieces);
                    if (plan.errors.length) throw Error(plan.errors.join('；'));
                    if (p.signature !== plan.signature || !plan.changes.length) throw Error('穿戴状态已变化，请重新预览');
                    return plan.next;
                }
                case 'saveWardrobeSet': {
                    const set = normalizeWardrobeSet({...p,id:crypto.randomUUID()});
                    if (!set) throw Error('请填写搭配名称并选择衣柜单品');
                    const items = clothingItems(xeno);
                    if (Object.entries(set.pieces).some(([slot,id])=>!items.some(item=>item.id===id && item.slot===slot))) {
                        throw Error('有单品已移出衣柜或更换了槽位');
                    }
                    if ((xeno.wardrobeSets || []).length >= 100) throw Error('搭配已满，请先删除一套');
                    xeno.wardrobeSets = [set,...(xeno.wardrobeSets || [])];
                    return xeno;
                }
                case 'tagWardrobeItem': {
                    const item = xeno.items.find(row=>row.id===p.id && row.owned);
                    if (!item) throw Error('单品已移出衣柜');
                    item.wardrobeTags = normalizeWardrobeTags(p.tags);
                    return xeno;
                }
                case 'deleteWardrobeSet':
                    if (p.id) {
                        xeno.wardrobeSets = (xeno.wardrobeSets || []).filter(set=>set.id!==p.id);
                        xeno.vnSprites = (xeno.vnSprites || []).filter(row=>row.wardrobeId!==p.id);
                    }
                    return xeno;
                case 'setVnBase':
                case 'setVnSprite': {
                    if (p.cardKey !== cardKey || p.chatKey !== (this.activeChatKey || '')) throw Error('聊天或角色卡已切换');
                    const name = String(p.name || '').trim().slice(0,80);
                    if (!name) throw Error('请选择立绘角色');
                    const wardrobeId = action==='setVnSprite' ? String(p.wardrobeId || '').trim() : '';
                    if (wardrobeId && !xeno.wardrobeSets?.some(set=>set.id===wardrobeId)) throw Error('这套衣柜搭配已删除，请重新选择');
                    const current = findVnPortrait(xeno.vnSprites,cardKey,name,wardrobeId);
                    if (action==='setVnSprite' && p.generation) {
                        checkVisit(this,p.generation.visit);
                        if (getEntity(xeno,name)?.id!==p.generation.wearerId ||
                            vnGenerationSnapshot(current,p.variant?.id)!==p.generation.before)
                            throw Error('立绘目标或版本已变化，未绑定生成结果。可从相册重新选取。');
                    }
                    const draft = {card:cardKey,name,wardrobeId,...current};
                    if (action==='setVnBase') draft.base = p.base;
                    else if (p.variantEdit) {
                        const edit = p.variantEdit;
                        checkVisit(this, edit.visit);
                        const sprite = current?.variants?.find(row => row.id === edit.id);
                        if (!sprite || getEntity(xeno, name)?.id !== edit.wearerId)
                            throw Error('立绘角色或版本已变化，请重新选择');
                        if (typeof edit.label !== 'string' || !edit.label.trim() || typeof edit.triggers !== 'string')
                            throw Error('请核对立绘版本名称和触发词');
                        // Merge only edited fields into the current variant, keeping its picture and priority.
                        const updated = {...sprite};
                        for (const field of ['label','triggers']) {
                            if (edit[field] === edit.before[field]) continue;
                            if (sprite[field] !== edit.before[field] && sprite[field] !== edit[field])
                                throw Error('版本名称或触发词已有新修改，未保存。请复制草稿后重新打开核对。');
                            updated[field] = edit[field];
                        }
                        draft.variants = current.variants.map(row => row === sprite ? updated : row);
                    } else if (p.previousPhoto!==undefined) {
                        const sprite = p.variant?.id ? draft.variants?.find(row=>row.id===p.variant.id) : draft;
                        if (p.photoEdit) {
                            checkVisit(this, p.photoEdit.visit);
                            if (getEntity(xeno,name)?.id !== p.photoEdit.wearerId || !sprite || (sprite.photo || '') !== p.previousPhoto)
                                throw Error('立绘目标或图片已变化，请重新选图');
                        } else if (!sprite || sprite.photo!==p.previousPhoto) throw Error('这张立绘已更换，请重新打开去背景');
                        if (sprite===draft) {
                            draft.photo = p.photo;
                            // A manual replacement has no generation metadata. A recut keeps the original's.
                            if (p.photoEdit && !p.recut) Object.assign(draft,{seed:-1,engine:'',model:'',style:null});
                        } else if (p.photoEdit && p.photo === '') {
                            if (['label','triggers','clothes','action'].some(field => sprite[field] !== p.variant[field]))
                                throw Error('立绘版本已变化，请重新选择要解除绑定的版本');
                            draft.variants = draft.variants.filter(row => row !== sprite);
                        } else draft.variants = draft.variants.map(row=>row===sprite ? {...row,photo:p.photo} : row);
                    } else if (p.variant?.id) {
                        const variants = (draft.variants || []).filter(row=>row.id!==p.variant.id);
                        if (p.photo && variants.length>=24) throw Error('该角色最多保存 24 个立绘变体');
                        draft.variants = p.photo ? [{...p.variant,photo:p.photo},...variants] : variants;
                    } else {
                        Object.assign(draft,{photo:p.photo,seed:p.seed,engine:p.engine,model:p.model,style:p.style});
                    }
                    const portrait = normalizeVnPortrait(draft);
                    const others = (xeno.vnSprites || []).filter(row=>row!==current);
                    if (portrait && others.length>=150) throw Error('立绘搭配组已满，请先解除一组绑定');
                    xeno.vnSprites = portrait ? [portrait,...others] : others;
                    return xeno;
                }
                case 'startPossession': return xenoStartPossession(xeno, p);
                case 'setPossessionMode': return xenoSetPossessionMode(xeno, p.mode);
                case 'toggleOrganSync': return xenoToggleOrganSync(xeno, p.force);
                case 'releasePossession': return xenoReleasePossession(xeno, p.fakeMemory);
                case 'bodySwap': return xenoBodySwap(xeno, p.swapType);
                case 'startFusion': return xenoStartFusion(xeno, p);
                case 'setFusionMode': return xenoSetFusionMode(xeno, p.mode);
                case 'toggleFusionController': return xenoToggleFusionController(xeno);
                case 'releaseFusion': return xenoReleaseFusion(xeno, p.branch);
                case 'restoreLivingItem':
                    if (p.restoreConfirm) {
                        if (!sameVisit(this, p.restoreConfirm.visit)) throw Error('正文聊天已切换或删除，请重新确认还原');
                        if (p.restoreConfirm.signature !== livingRestoreSignature(xeno, p.itemId)) {
                            throw Error('角色、形态或装备已变化，请重新确认还原');
                        }
                    }
                    return xenoRestoreFromLivingItem(xeno, p.itemId);
                case 'startParasite': return xenoStartParasite(xeno, p);
                case 'updateParasite': return xenoUpdateParasite(xeno, p);
                case 'releaseParasite': return xenoReleaseParasite(xeno, p);
                case 'startVore': return xenoStartVore(xeno, p);
                case 'updateVore': return xenoUpdateVore(xeno, p);
                case 'removeVore': return xenoRemoveVore(xeno, p);
                case 'resetProtagonist': return xenoResetProtagonist(xeno, p);
                case 'applyBodyMod': {
                    if (p.chatKey !== undefined && p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新打开编辑');
                    if (p.patch?.name !== undefined && !databaseOn(this)) {
                        const entity = getEntity(xeno, p.targetKey);
                        const name = String(p.patch.name || '').trim();
                        if (entity && name !== entity.name) {
                            const routes = cardRoutes(nextState.routes, cardKey);
                            if (routes.some(r => r.name === name)) throw Error('已有同名角色，请换一个名字');
                            const route = routes.find(r => r.name === entity.name && roleTypeOf(r) === 'normal');
                            if (route) route.name = name;
                        }
                    }
                    return xenoApplyBodyMod(xeno, p);
                }
                case 'applyCognitionMod':
                    if (p.edit && (!sameVisit(this,p.edit.visit) || this.switchingCharacterStorage ||
                        p.edit.swipe !== this.xenoSwipeEpoch)) throw Error('聊天或回复已变化，请重新打开认知修改');
                    return xenoApplyCognitionMod(xeno, p);
                case 'equipItem': {
                    if (p.visit !== undefined) checkVisit(this,p.visit);
                    if (p.instanceId && !xeno.items.some(i=>i.id===p.itemId && i.instanceId===p.instanceId))
                        throw Error('单品已变化，请重新选择');
                    return xenoEquipItem(xeno, p);
                }
                case 'updateMountOption': {
                    if (p.slotEdit) {
                        checkVisit(this, p.slotEdit.visit);
                        const slots = Object.keys(p.patch || {});
                        if (slots.length !== 1 || p.slotEdit.signature !== wardrobeSlotSignature(xeno, p.targetKey, slots[0])) {
                            throw Error('穿戴状态已变化，请重新打开衣柜改写');
                        }
                    }
                    return xenoUpdateMountOption(xeno, p);
                }
                case 'unequipSlot': return xenoUnequipSlot(xeno, p);
                case 'useConsumable': return xenoUseConsumable(xeno, p);
                case 'addTarget': {
                    const t = ensureTarget(xeno, p.name, p);
                    xeno.selectedTarget = t.name;
                    return xeno;
                }
                case 'deleteTarget': {
                    const targetName = String(p.name || '').trim();
                    if (fusionInvolves(xeno,null,targetName)) throw Error('请先正常分离或在衣柜还原，再删除角色');
                    if (rolePairs(xeno.possession).some(pair=>[pair.actor.name,pair.target.name].includes(targetName)) ||
                        (xeno.possession.active && xeno.possession.targetName===targetName))
                        throw Error('请先解除附身，再删除角色');
                    if (targetName && nextState?.routes) {
                        nextState.routes = nextState.routes.filter(r => !(routeForCard(r, cardKey) && r.name === targetName && roleTypeOf(r) === 'normal'));
                    }
                    xeno.targets = xeno.targets.filter(t => t.name !== p.name);
                    xeno.targetPool = (xeno.targetPool || []).filter(t => t.name !== p.name);
                    if (xeno.selectedTarget === p.name) xeno.selectedTarget = xeno.targets[0]?.name || '';
                    if (xeno.wardrobeTarget === p.name) xeno.wardrobeTarget = '__protagonist__';
                    if (xeno.bodyModTarget === p.name) xeno.bodyModTarget = '__protagonist__';
                    if (xeno.cogModTarget === p.name) xeno.cogModTarget = xeno.selectedTarget || '__protagonist__';
                    return xeno;
                }
                case 'selectTarget':
                case 'selectWardrobeTarget': {
                    if (p.chatKey !== undefined && p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新选择角色');
                    const key = action === 'selectWardrobeTarget' ? p.key : p.name;
                    const person = getEntity(xeno, key);
                    if (!person) throw Error('该角色已不存在，请重新选择');
                    if (action === 'selectWardrobeTarget') xeno.wardrobeTarget = key || '__protagonist__';
                    else {
                        if (person !== xeno.protagonist) xeno.selectedTarget = person.name;
                        xeno.cogModTarget = xeno.bodyModTarget = key || '__protagonist__';
                    }
                    return xeno;
                }
                case 'selectBodyModTarget':
                case 'selectModTarget': xeno.bodyModTarget = String(p.key || '__protagonist__'); return xeno;
                case 'selectCogModTarget': xeno.cogModTarget = String(p.key || '__protagonist__'); return xeno;
                case 'deleteAnchor': xeno.possession.anchors = xeno.possession.anchors.filter(a => a.name !== p.name); return xeno;
                case 'stockItem': return xenoStockItem(xeno, {...p, ...('voiceRole' in p
                    ? {voiceRole: captureItemVoice(p.voiceRole, {...this.settings, routes: this.routesHere()}), voiceRoleExplicit: true} : {})});
                case 'registerItem': return xenoRegisterItem(xeno, {...p, ...('voiceRole' in p
                    ? {voiceRole: captureItemVoice(p.voiceRole, {...this.settings, routes: this.routesHere()}), voiceRoleExplicit: true} : {})});
                case 'toggleAbility': {
                    if (p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新选择能力');
                    const entity = getEntity(xeno,p.targetKey);
                    if (!entity || !toggleAbility(xeno,entity,p.key,p.enabled)) throw Error('能力状态已变化，请重新选择');
                    return xeno;
                }
                case 'skinForm': {
                    if (p.chatKey !== undefined && p.chatKey !== (this.activeChatKey || '')) throw Error('聊天已切换，请重新打开衣柜');
                    changeSkin(xeno, p);
                    return xeno;
                }
                case 'saveItem': {
                    const idx = xeno.items.findIndex(i => i.id === p?.id);
                    if (p.imageEdit) {
                        const edit = p.imageEdit, item = xeno.items[idx];
                        const eligible = item && (edit.scope === 'mall' ? item.listed !== false :
                            item.owned && xeno.wardrobeTarget === edit.targetKey &&
                            getEntity(xeno,edit.targetKey)?.id === edit.wearerId);
                        if (!sameVisit(this, edit.visit) || !eligible || item.category !== edit.category ||
                            item.source !== edit.source ||
                            (item.imageData || this.xenoImages.get('item:' + item.id) || '') !== edit.previous)
                            throw Error('聊天、单品或图片已变化，请重新选择图片');
                        delete p.imageEdit;
                    }
                    if (p.voiceEdit) {
                        if (!sameVisit(this, p.voiceEdit.visit) || idx < 0 ||
                            p.voiceEdit.signature !== wardrobeVoiceSignature(xeno, xeno.items[idx], p.voiceEdit.scope))
                            throw Error('聊天、装备或绑定已变化，请重新选择音色');
                        delete p.voiceEdit;
                    }
                    const merged = idx >= 0 ? { ...xeno.items[idx], ...p } : p;
                    if ('voiceRole' in p) {
                        merged.voiceRole = captureItemVoice(p.voiceRole, {...this.settings, routes: this.routesHere()});
                        merged.voiceRoleExplicit = true;
                    }
                    merged.instanceId = idx >= 0 ? xeno.items[idx].instanceId : crypto.randomUUID();
                    const item = normalizeCatalogItem(merged);
                    if (recategorizing && xeno.items[idx]?.instanceId !== original?.instanceId)
                        throw Error('商品已变化，请重新选择');
                    if (recategorizing && redeemed?.has(instanceKey(original.id, original.instanceId)))
                        throw Error('不能更改已用 Soul 点数兑换的皮躯类别');
                    if (idx >= 0) xeno.items[idx] = item;
                    else xeno.items.unshift(item);
                    xeno.itemVoiceBindings ||= {};
                    if ('voiceRole' in p) {
                        if (item.voiceRole) xeno.itemVoiceBindings[item.id] = item.voiceRole;
                        else delete xeno.itemVoiceBindings[item.id];
                    } else if (item.voiceRole) {
                        xeno.itemVoiceBindings[item.id] = item.voiceRole;
                    }
                    for (const ent of [xeno.protagonist, ...(xeno.targets || []), ...(xeno.targetPool || [])]) {
                        if (!ent?.livingMount) continue;
                        for (const layer of ent.livingMount.layers || []) {
                            if (layer.itemId === item.id) layer.voiceRole = item.voiceRole || '';
                        }
                        if (ent.livingMount.skinSuitId === item.id) ent.livingMount.skinVoiceRole = item.voiceRole || '';
                        if (ent.livingMount.fleshRingId === item.id) ent.livingMount.fleshVoiceRole = item.voiceRole || '';
                    }
                    return xeno;
                }
                case 'discardWardrobeItem':
                case 'deleteItem': {
                    const item = xeno.items.find(i => i.id === p.itemId);
                    const discard = action === 'discardWardrobeItem';
                    const confirmation = discard ? p.discardConfirm : p.deleteConfirm;
                    if (confirmation && (!sameVisit(this, confirmation.visit)
                        || confirmation.signature !== wardrobeDiscardSignature(xeno, item, {permanent:!discard})
                        || (!discard && confirmation.imageData !== (item.imageData || this.xenoImages.get('item:' + item.id) || '')))) {
                        throw Error('正文聊天、单品或穿戴状态已变化，请重新确认删除');
                    }
                    if (!item) throw Error('找不到该单品');
                    if (item.instanceId !== original?.instanceId) throw Error('商品已变化，请重新确认删除');
                    if (!discard && p.delistOnly === true) {
                        item.listed = false;
                        return xeno;
                    }
                    if (discard && !item.owned) return xeno;
                    requireSeparateBody(xeno,itemOccupant(xeno,item.id)?.entity);
                    const keepListing = discard && item.listed !== false;
                    if (keepListing) {
                        item.owned = false;
                        item.storyPurchaseId = '';
                    } else {
                        if (redeemed?.has(instanceKey(item.id, item.instanceId)))
                            throw Error('该皮躯已用 Soul 点数兑换，只能下架，不能永久删除。');
                        xeno.deletedItemIds = [...new Set([...(xeno.deletedItemIds || []), item.id])];
                        xeno.items = xeno.items.filter(i => i.id !== item.id);
                    }
                    for (const ent of [xeno.protagonist, ...(xeno.targets || []), ...(xeno.targetPool || []), ...Object.values(xeno.cardProtagonists || {})]) {
                        if (ent?.livingMount) {
                            ent.livingMount.layers = ent.livingMount.layers.filter(layer => layer.itemId !== item.id);
                            if (ent.livingMount.skinSuitId === item.id) ent.livingMount.skinSuitId = '';
                            if (ent.livingMount.fleshRingId === item.id) ent.livingMount.fleshRingId = '';
                        }
                        for (const slot of ['outerwear', 'underwear', 'privacyCover', 'accessories']) {
                            if (ent?.outfit?.[slot + 'ItemId'] !== item.id) continue;
                            ent.outfit[slot + 'ItemId'] = '';
                            ent.outfit[slot] = '无';
                        }
                    }
                    if (keepListing) return xeno;
                    if (xeno.itemVoiceBindings && p.itemId) delete xeno.itemVoiceBindings[p.itemId];
                    if (p.itemId) this.persistXenoImage(`item:${p.itemId}`, '').catch(() => {});
                    return xeno;
                }
                case 'importItems': {
                    if (p.importConfirm) checkVisit(this, p.importConfirm.visit);
                    const plan = catalogImportPlan(xeno, p.items, p.replaceRestock === true);
                    if (p.importConfirm && p.importConfirm.signature !== plan.signature)
                        throw Error('商品状态已变化，请重新预检并确认导入');
                    if (redeemed?.size && xeno.items.some(i => redeemed.has(instanceKey(i.id, i.instanceId)) &&
                        !plan.list.some(n => n.id === i.id && n.instanceId === i.instanceId)))
                        throw Error('不能移除或替换已用 Soul 点数兑换的皮躯，整批未导入。');
                    xeno.items = plan.list;
                    return xeno;
                }
                default: throw Error('未知的异构终端指令：' + action);
            }
        }, {action,payload:p,localOnly:['saveWardrobeSet','deleteWardrobeSet','tagWardrobeItem','setVnBase','setVnSprite','stockItem','registerItem','importItems','saveItem','selectTarget','selectWardrobeTarget',
            'selectBodyModTarget','selectModTarget','selectCogModTarget','deleteAnchor'].includes(action)});
        const destructive = recategorizing || (action === 'deleteItem' && p.delistOnly !== true) ||
            (action === 'discardWardrobeItem' && original?.listed === false);
        const needsCheck = action === 'importItems'
            ? this.settings.xeno.items.some(i => validInstance(i.instanceId))
            : destructive && validInstance(original?.instanceId);
        if (!needsCheck) return apply();
        const visit = storyVisit(this);
        return guardSoulCatalog(this, redeemed => {
            checkVisit(this, visit);
            return apply(redeemed);
        });
    }
    buyXenoItem(itemId, { equipTargetKey = '', equipMode = '' } = {}) {
        const result = this.saveXeno((xeno, next) => {
            const found = xeno.items.find(i => i.id === itemId);
            if (!found) throw Error('商城里没有这件商品');
            if (!found.owned && found.listed === false) throw Error('这件装备不在商店出售');
            const cost = !found.owned && !xeno.freeShop ? found.price : 0;
            found.owned = true;
            let equipped = xeno;
            if (equipTargetKey) {
                equipped = found.category === 'consumable' ? xenoUseConsumable(xeno, { targetKey: equipTargetKey, itemId })
                    : xenoEquipItem(xeno, { targetKey: equipTargetKey, itemId, mode: equipMode });
            }
            if (next.chat.wallet.balance < cost) throw Error('余额不足，未购买或穿戴');
            if (cost > 0) {
                next.chat.wallet.balance = cents(next.chat.wallet.balance - cost);
                next.chat.wallet.ledger.unshift({id: crypto.randomUUID(), at: Date.now(), amount: -cost, kind: 'shop', note: '异构商城 · ' + found.shortName, who: ''});
                next.chat.wallet.ledger.length = Math.min(next.chat.wallet.ledger.length, WALLET_LIMITS.ledger);
            }
            return equipped;
        },{action:'buyXenoItem',payload:{itemId,equipTargetKey},localOnly:!equipTargetKey});
        const notifyWallet = value => {
            this.emit('wallet', {balance:this.settings.chat.wallet.balance});
            return value;
        };
        return result?.then ? result.then(notifyWallet) : notifyWallet(result);
    }
    saveXenoPreset(rawPreset) {
        const preset = normalizeXenoPreset({ ...clone(rawPreset || {}), id: rawPreset?.id || ('xeno-' + crypto.randomUUID()) });
        const saved = this.saveXeno(xeno => {
            const list = Array.isArray(xeno.presets) ? xeno.presets.slice() : [defaultXenoPreset()];
            const idx = list.findIndex(p => p.id === preset.id);
            if (idx >= 0) list[idx] = preset;
            else list.push(preset);
            xeno.presets = list;
            if (!xeno.activePreset || !list.some(p => p.id === xeno.activePreset)) {
                xeno.activePreset = preset.id;
            }
            return xeno;
        },{localOnly:true});
        return saved?.then ? saved.then(()=>clone(preset)) : clone(preset);
    }
    deleteXenoPreset(id) {
        return this.saveXeno(xeno => {
            const list = Array.isArray(xeno.presets) ? xeno.presets : [defaultXenoPreset()];
            if (!list.some(p => p.id === id)) return xeno;
            if (list.length <= 1) throw Error('请至少保留一个异构提示词预设');
            xeno.presets = list.filter(p => p.id !== id);
            if (xeno.activePreset === id) xeno.activePreset = xeno.presets[0].id;
            return xeno;
        },{localOnly:true});
    }
    selectXenoPreset(id) {
        return this.saveXeno(xeno => {
            const list = Array.isArray(xeno.presets) ? xeno.presets : [defaultXenoPreset()];
            if (!list.some(p => p.id === id)) throw Error('预设不存在');
            xeno.activePreset = id;
            return xeno;
        },{localOnly:true});
    }
    recordStory(entries, type, dryRun) {
        if (!type || dryRun || ['quiet','impersonate'].includes(type) || this.soulNavigating) return;
        const parts = describeStory(entries);
        this.lastStory = {visit:storyVisit(this),chat:this.activeChatKey,at:Date.now(),parts,
            mode:databaseOn(this) ? '外部角色资料' : this.settings.xeno.compactContext ? '本地精简' : '本地完整',
            total:parts.reduce((n,row)=>n+row.chars,0)};
    }
    storyReport() {
        return this.lastStory && sameVisit(this,this.lastStory.visit) ? clone(this.lastStory) : null;
    }
    previewXenoPrompt(preset, triggerContext = {}) {
        const state = this.cardState();
        const xeno = { ...clone(state.xeno), enabled: true };
        const blocks = storyBlocks(xeno,preset || activeXenoPreset(xeno),{...triggerContext,local:!databaseOn(this),
            routes:state.routes});
        const p = preset ? normalizeXenoPreset(preset) : activeXenoPreset(xeno);
        const getEntry = id => (p.entries || []).find(e => e.id === id);
        const mallCategory = ['skin_suit', 'flesh_ring', 'apparel', 'consumable'].includes(triggerContext.mallCategory) ? triggerContext.mallCategory : 'skin_suit';
        const mallTitle = {skin_suit: '皮躯', flesh_ring: '肉躯', apparel: '服饰', consumable: '道具'}[mallCategory];
        const mallRequest = buildMallRestockRequest({...xeno, presets: [p], activePreset: p.id}, {
            category: mallCategory, slot: mallCategory === 'apparel' ? 'outerwear' : mallCategory,
            text: '（本次进货要求；商城「查看本次请求」会显示当前实际输入）'
        });
        const scenes = [
            ['━━ 正文注入预览（当前状态实际发送内容） ━━', blocks.map(b => `【${b.key} · 深度 ${b.depth}】\n${b.text}`).join('\n\n') || '（当前没有启用的正文注入内容）'],
            ['━━ 洞察推荐扫描（点击扫描评估报告时发送） ━━', getEntry('insightPrompt')?.text || ''],
            ['━━ 从剧情同步状态栏（点击从剧情同步时发送） ━━', getEntry('syncPrompt')?.text || ''],
            [`━━ 商城进货示例 · ${mallTitle}（仅发送本次分类；使用当前预设草稿） ━━`, formatMallRestockRequest(mallRequest)]
        ];
        return scenes.map(([title, body]) => `${title}\n\n${body}`).join('\n\n');
    }
    walletTopup(amount, note = '商城零钱充值') {
        const n = Number(amount);
        if (!Number.isFinite(n) || n === 0) throw Error('请输入有效金额');
        return this.walletMove(n, { kind: 'topup', note });
    }
    /** The user sends a red packet, a transfer or a gift: paid from the wallet first, given back if it cannot be sent. */
    async sendPaid(threadId, message) {
        const thread = await this.chats.get(threadId);
        if (!thread) throw Error('这段聊天已不存在');
        let item = clone(message || {}), cost = 0, note = '';
        if (item.kind === 'gift') {
            const gift = shopGifts(this.settings.chat.wallet).find(g => g.id === item.giftId);
            if (!gift) throw Error('商城里没有这件礼物了');
            if (thread.type !== 'dm') throw Error('礼物只能在私聊里送');
            item = { from: 'me', kind: 'gift', gift: { name: gift.name, emoji: gift.emoji, price: gift.price }, text: String(item.text || '').slice(0, 60), state: 'sent' };
            cost = gift.price; note = gift.name;
        } else if (item.kind === 'redpacket' || item.kind === 'transfer') {
            const amount = money(item.amount);
            if (!amount) throw Error('金额无效');
            item = { from: 'me', kind: item.kind, amount, text: String(item.text || '').slice(0, 40), state: 'sent' };
            cost = Number(amount); note = item.text;
        } else throw Error('这条消息不用付钱');
        const kind = item.kind, who = thread.name;
        if (cost > 0) this.walletMove(-cost, { kind, note, who });
        try { return await this.chatMutate(threadId, () => this.chats.append(threadId, [item], { read: true })); }
        catch (error) { if (cost > 0) this.walletMove(cost, { kind: 'refund', note: (note || LEDGER_KINDS[kind]) + '（没发出去）', who }); throw error; }
    }
    /**
     * The user takes or turns down what a contact sent: a red packet (opened), a transfer (accepted or returned), a
     * gift (accepted or returned). Money taken goes into the wallet, a gift into 收到的礼物; a notice is left in the chat.
     */
    async takeSent(threadId, messageId, accept = true) {
        const thread = await this.chats.get(threadId), m = thread?.messages.find(x => x.id === messageId);
        if (!m || m.from === 'me' || !['redpacket', 'transfer', 'gift'].includes(m.kind)) throw Error('这条消息已不存在');
        if (m.state !== 'sent') return thread;
        const state = m.kind === 'redpacket' ? 'opened' : accept ? 'accepted' : 'returned';
        if (m.kind === 'redpacket' && !accept) throw Error('红包不能退还');
        await this.soulThread(threadId);
        // Compare-and-set in the same IndexedDB write transaction, including across tabs.
        const expected = {state:'sent',from:m.from,kind:m.kind,amount:m.amount};
        try {
            await this.chats.updateMessage(threadId,messageId,{state,openedBy:'me'},expected);
        } catch (error) {
            if (error.code === 'ALREADY_TAKEN') return this.chats.get(threadId);
            throw error;
        }
        const receipt = 'take:' + messageId;
        try {
            if (accept && m.kind !== 'gift' && !this.settings.chat.wallet.ledger.some(row=>row.id===receipt)) {
                this.walletMove(Number(m.amount), {kind:m.kind,note:m.text,who:m.from,receipt});
            }
            if (accept && m.kind === 'gift' && !this.settings.chat.wallet.received.some(row=>row.id===receipt)) {
                const next = this.getState(), list = next.chat.wallet.received;
                list.unshift({id:receipt, at:Date.now(), from:m.from, name:m.gift.name, emoji:m.gift.emoji, note:m.text || ''});
                list.length = Math.min(list.length, WALLET_LIMITS.received);
                this.save(next);
                this.emit('wallet', {});
            }
        } catch (error) {
            await this.chats.updateMessage(threadId,messageId,{state:'sent',openedBy:''},{state,openedBy:'me'});
            throw error;
        }
        const text = { opened: '领取了{对方}的红包', accepted: m.kind === 'gift' ? '收下了{对方}的礼物' : '收下了{对方}的转账', returned: m.kind === 'gift' ? '退还了{对方}的礼物' : '退还了{对方}的转账' }[state];
        return this.chatMutate(threadId, () => this.chats.append(threadId, [{ from: 'me', kind: 'notice', target: m.from, text }], { read: true }), {allowOtherChat:true});
    }

    // ---------- 保存到酒馆 ----------
    /** The tavern's user files: {read(name, {blob}), write(name, data), remove(name)}. Without it, syncing is off. */
    setSyncFiles(files) { this.syncFiles = files; }
    #syncMemory(value) {
        const key = 'st-iphonie-sync:' + this.settings.scope;
        // Keep deletion/restore intent for this visit even when browser storage is temporarily unavailable.
        if (value !== undefined) this.syncFallback = {key,value};
        const fallback = this.syncFallback?.key === key ? this.syncFallback.value : {};
        try {
            const storage = this.syncStorage();
            if (value === undefined) {
                if (this.syncFallback?.dirty && this.syncFallback.key === key) return fallback;
                return JSON.parse(storage?.getItem(key) || 'null') || fallback;
            }
            storage?.setItem(key,JSON.stringify(value));
        } catch {
            if (value !== undefined) this.syncFallback.dirty = true;
        }
        return fallback;
    }
    #device() {
        try {
            const storage = this.syncStorage();
            let id = storage?.getItem('st-iphonie-device');
            if (!id) { id = crypto.randomUUID(); storage?.setItem('st-iphonie-device', id); }
            return id;
        } catch { return 'unknown'; }
    }
    /** Remembers deleted items (keys as in joinGone) so a sync does not bring them back from another device's copy. */
    noteGone(part, keys, after = 0) {
        const list = [...new Set((keys || []).map(String).filter(Boolean))];
        if (!list.length) return;
        const memory = this.#syncMemory(), now = Math.max(Date.now(), after + 1);
        const gone = {[part]:Object.fromEntries(list.map(id=>[id,Math.max(now,(memory.revived?.[part]?.[id] || 0)+1)]))};
        this.#syncMemory({...memory,...syncMarkers([memory,{gone}])});
    }
    reviveSync(part, ids) {
        if (!ids.length) return;
        const memory = this.#syncMemory(), now = Date.now();
        const revived = {[part]:Object.fromEntries(ids.map(id=>[id,Math.max(now,(memory.gone?.[part]?.[id] || 0)+1)]))};
        this.#syncMemory({...memory,...syncMarkers([memory,{revived}])});
    }
    syncDeletions() { return this.syncStorage && this.#syncMemory().gone || {}; }
    /** Runs a deletion of a part's items and remembers which went. */
    async dropping(part, list, task) {
        const before = new Set((await list()).map(x => String(x.id))), result = await task();
        for (const x of await list()) before.delete(String(x.id));
        this.noteGone(part, [...before]);
        return result;
    }
    syncStatus() {
        const { running, ...state } = this.syncState;
        return clone({ enabled: this.settings.sync.enabled, available: !!this.syncFiles, parts: SYNC_PARTS, ...state, memoryAt: this.#syncMemory().savedAt || 0 });
    }
    saveSync(patch) {
        const next = this.getState();
        next.sync = normalizeSync({ ...next.sync, ...(patch || {}) });
        const saved = this.save(next).sync;
        if (saved.enabled) this.scheduleSync(200);
        return saved;
    }
    /** Syncs soon (changes come in bursts: a chat reply is several writes). */
    scheduleSync(delay = 4000) {
        if (!this.settings.sync.enabled || !this.syncFiles || this.closed) return;
        clearTimeout(this.syncTimer);
        this.syncState.pending = true;
        if (this.syncState.busy) return;
        this.syncTimer = setTimeout(() => { this.syncNow().catch(() => {}); }, delay);
    }
    /** Deletes the phone's copy in the tavern (this device keeps everything); the next sync starts from scratch. */
    async clearSyncFiles() {
        this.assertOpen();
        if (!this.syncFiles) throw Error('在酒馆里打开小手机时才能删除酒馆里的那份');
        if (this.syncState.running) await this.syncState.running.catch(() => {});
        clearTimeout(this.syncTimer);
        const removed = await removeSync(this.syncFiles);
        this.#syncMemory({});
        this.syncState = { ...this.syncState, pending: false, error: '', lastAt: 0, remote: null, lastResult: null };
        this.emit('sync', this.syncStatus());
        return removed;
    }
    /** One sync with the tavern: takes what changed there, writes what changed here. */
    async syncNow({ deviceName = '' } = {}) {
        this.assertOpen();
        if (!this.syncFiles) throw Error('在酒馆里打开小手机时才能保存到酒馆');
        if (this.syncState.busy) return this.syncState.running;
        clearTimeout(this.syncTimer);
        const stores = {
            read: async part => part === 'chats' ? this.chats.exportThreads() : part === 'moments' ? this.moments.exportPosts() : part === 'memories' ? this.exportChatMemories() : part === 'assistant' ? this.exportAssistantThreads() : (await this.library.exportRows([part]))[part],
            write: async (part, items, options) => {
                if (part === 'chats') await this.chats.importThreads(items, options);
                else if (part === 'moments') await this.moments.importPosts(items, options);
                else if (part === 'memories') await this.importChatMemories(items, {...options, notifySync: false});
                else if (part === 'assistant') await this.importAssistantThreads(items, {...options, notifySync: false});
                else await this.library.importRows({ [part]: items }, options);
            },
            photoBlob: row => row.blob,
        };
        this.syncState = { ...this.syncState, busy: true, pending: false, error: '' };
        this.emit('sync', this.syncStatus());
        this.syncState.running = (async () => {
            try {
                const result = await runSync({ stores, files: this.syncFiles, memory: this.#syncMemory(), readGone: () => this.#syncMemory().gone, readRevived: () => this.#syncMemory().revived, device: this.#device(), deviceName: deviceName || this.syncDeviceName || '' });
                // Deletions made while it ran are kept too.
                const markers = syncMarkers([result.memory,this.#syncMemory()]);
                this.#syncMemory({...result.memory,...markers});
                if ([...result.pulled,...result.merged].includes('photos') && markers.gone.photos) {
                    await this.#forgetPhotos(new Set(Object.keys(markers.gone.photos)));
                }
                const preferences = [...result.pulled, ...result.merged].includes('photos') ? await this.getPhone() : null;
                this.syncState = { ...this.syncState, error: '', lastAt: Date.now(), remote: result.remote, lastResult: { pulled: result.pulled, pushed: result.pushed, merged: result.merged } };
                // Only these refresh notifications came from syncing. User writes during network waits stay dirty.
                this.syncApplying = true;
                for (const part of [...result.pulled, ...result.merged]) {
                    if (part === 'chats') this.emit('chat', { threadId: '' });
                    else if (part === 'moments') this.emit('moments', {});
                    else if (part === 'memories') this.emit('memory', {threadId: '', reset: true});
                    else if (part === 'assistant') this.emit('assistant', {threadId: '', restored: true});
                    else this.emit('library', { collection: part });
                }
                if (preferences) this.emit('phone', { preferences });
                return clone(result);
            } catch (error) {
                this.syncState = { ...this.syncState, busy: false, error: error.message || '同步失败' };
                throw error;
            } finally {
                this.syncApplying = false;
                this.syncState.busy = false;
                delete this.syncState.running;
                if (this.syncState.pending) this.scheduleSync(200);
                this.emit('sync', this.syncStatus());
            }
        })();
        return this.syncState.running;
    }

    // ---------- 文字模型 ----------
    /** Text model options: {source:'tavern'|'custom', url, model, temperature, maxTokens}. */
    /** The text settings with a change applied: presets, active and source as given; url, model, temperature, maxTokens and name edit the preset in use. */
    textWith(patch) {
        const p = patch && typeof patch === 'object' ? patch : {};
        const text = normalizeText({ ...this.settings.text, ...Object.fromEntries(['source', 'active', 'presets'].filter(key => key in p).map(key => [key, clone(p[key])])) });
        const active = text.presets.find(x => x.id === text.active);
        for (const key of ['name', 'url', 'model', 'temperature', 'maxTokens', 'thinking', 'stream', 'provider', 'vertexAuthMode', 'vertexRegion', 'vertexSecretId']) if (key in p) active[key] = p[key];
        return normalizeText(text);
    }
    saveText(patch) {
        const next = this.getState();
        next.text = this.textWith(patch);
        // A deleted preset takes its key with it.
        const ids = new Set(next.text.presets.map(x => x.id)), kept = new Map([...this.textKeys].filter(([id]) => ids.has(id)));
        const saved = this.save(next).text;
        if (kept.size !== this.textKeys.size) this.storeTextKeys(kept);
        return saved;
    }
    /**
     * Writes phone text (chat, 朋友圈, calls, picture plans) with the chosen model. context: the tavern context, used
     * when the source is the tavern's model. request: {prompt, responseLength?, ...} as for generateRaw.
     */
    async generateText(context, request) {
        return this.requestLog.run('文字模型', {source: this.settings.text.source, model: activeText(this.settings.text).model, ...request}, () => this.generateTextRaw(context, request));
    }
    async generateTextRaw(context, request) {
        const text = activeText(this.settings.text);
        if (text.source === 'custom') return customRequest({ text, key: this.textKeys.get(text.id) || '', prompt: request.prompt, responseLength: request.responseLength, fetch: this.textFetch, signal: request.signal, context });
        if (!context?.generateRaw) throw Error('当前酒馆版本不支持后台生成');
        if (isXiaociRequest(request.prompt)) assertOrderedChatSupport(context, request.prompt);
        // The chat-completion request the tavern builds is kept, so an empty answer can be asked again as a stream:
        // "假流式" channels only answer streamed requests, and the tavern's background generation never streams.
        // A length the task asks for replaces the tavern's own for that request: the tavern's, when longer, is kept.
        const own = context?.mainApi === 'openai' ? context.chatCompletionSettings?.openai_max_tokens : 0;
        const baseOutgoing = tavernTextRequest(request.responseLength ? {...request, responseLength: answerRoom(request.responseLength, own)} : request);
        // Preserve multimodal content arrays (e.g. [{type:'text'},{type:'image_url'}]) across TauriTavern's createRawPrompt,
        // which otherwise calls substituteParams(message.content) and coerces non-string content to "[object Object]".
        const multimodalMap = new Map();
        const outgoing = Array.isArray(baseOutgoing.prompt)
            ? {
                ...baseOutgoing,
                prompt: baseOutgoing.prompt.map((m, idx) => {
                    if (m && Array.isArray(m.content)) {
                        multimodalMap.set(idx, clone(m.content));
                        const textPart = m.content.filter(p => p?.type === 'text' && typeof p.text === 'string').map(p => p.text).join('\n');
                        return {...m, content: textPart.replaceAll('{{', '{\u200b{')};
                    }
                    return m && typeof m.content === 'string' ? {...m, content: m.content.replaceAll('{{', '{\u200b{')} : m;
                })
            }
            : baseOutgoing;
        const restoreMultimodal = list => {
            if (!multimodalMap.size || !Array.isArray(list)) return;
            for (const [idx, contentArr] of multimodalMap.entries()) {
                if (list[idx] && typeof list[idx] === 'object') {
                    list[idx].content = clone(contentArr);
                }
            }
        };
        const source = context.eventSource;
        const promptReadyEvent = context.eventTypes?.CHAT_COMPLETION_PROMPT_READY;
        const event = context.eventTypes?.CHAT_COMPLETION_SETTINGS_READY;
        const last = JSON.stringify(asMessages(outgoing.prompt).at(-1)?.content ?? '');
        let payload = null;
        const onPromptReady = data => {
            if (Array.isArray(data?.chat)) restoreMultimodal(data.chat);
        };
        const keep = data => {
            if (data?.type === 'quiet' && Array.isArray(data?.messages)) {
                restoreMultimodal(data.messages);
            }
            if (!payload && data?.type === 'quiet' && (multimodalMap.size || JSON.stringify(data.messages?.at?.(-1)?.content ?? '') === last)) {
                payload = clone(data);
                const id = this.requestLog.add('酒馆最终请求', data);
                this.requestLog.finish(id, {state: '已交给酒馆发送'});
            }
        };
        if (source?.on && promptReadyEvent && multimodalMap.size) source.on(promptReadyEvent, onPromptReady);
        if (source?.on && event) source.on(event, keep);
        let empty = false;
        try {
            const text = await context.generateRaw(outgoing);
            if (String(text ?? '').trim() || !payload) return text;
            empty = true;
        } catch (error) {
            if (!payload || !/no message generated|empty/i.test(String(error?.message || ''))) throw error;
            empty = true;
        } finally {
            if (promptReadyEvent && multimodalMap.size) source?.removeListener?.(promptReadyEvent, onPromptReady);
            source?.removeListener?.(event, keep);
        }
        if (empty) { const id = this.requestLog.add('文字模型重试', {reason: '普通请求为空，改用流式'}, 'warn'); this.requestLog.finish(id, {retry: true}); return this.streamTavern(context, payload); }
    }
    /** Sends the tavern's chat-completion request again with streaming on, and reads the whole answer. */
    async streamTavern(context, payload) {
        if (typeof context.getRequestHeaders !== 'function') throw Error('模型没有返回内容');
        let response;
        try { response = await this.textFetch('/api/backends/chat-completions/generate', { method: 'POST', headers: context.getRequestHeaders(), cache: 'no-cache', body: JSON.stringify({ ...payload, stream: true }) }); }
        catch { throw Error('模型没有返回内容，改用流式请求也没连上'); }
        if (!response.ok) throw Error(`模型没有返回内容，改用流式请求也失败了（HTTP ${response.status}）`);
        const text = await streamText(response);
        if (!text.trim()) throw Error('模型没有返回内容（普通请求和流式请求都试过了）');
        return text;
    }
    // ---------- 向量模型 and 记忆 ----------
    saveEmbed(patch) { const next = this.getState(); next.embed = normalizeEmbed({ ...this.settings.embed, ...(patch && typeof patch === 'object' ? patch : {}) }); return this.save(next).embed; }
    embedReady() { return embedReady(this.settings.embed); }
    /** Vectors for texts with the 向量模型 (draft: options not saved yet, for 测试连接). */
    embed(texts, draft = null) { const embed = draft ? normalizeEmbed({ ...this.settings.embed, ...draft, enabled: true }) : this.settings.embed; return embedTexts({ embed, key: this.embedKey, texts, fetch: this.embedFetch }); }
    async embedModels(draft) {
        const url = normalizeEmbed({ ...this.settings.embed, ...(draft || {}) }).url;
        try { return await listModels({ text: { url }, key: this.embedKey }); } catch (error) { throw Error(error.message.replace(/^文字模型/, '向量模型')); }
    }
    /** A chat's memory book (an empty one when nothing is written yet). */
    async exportChatMemories() { return normalizeMemoryBooks(await this.memoryStore.list('memory')); }
    async exportAssistantThreads() { return assistantTransferRows(await this.apps.list()); }
    async importChatMemories(rows, {replace = false, merge, restoring = false, notifySync = true} = {}) {
        const incoming = normalizeMemoryBooks(rows), changed = new Set();
        await this.memoryStore.transformKinds(['memory', 'vectors'], docs => {
            const current = normalizeMemoryBooks(docs.filter(row => row.kind === 'memory'));
            const selected = normalizeMemoryBooks(merge ? merge(current) : incoming);
            const next = new Map((replace ? [] : current).map(row => [row.id, row]));
            for (const row of selected) {
                const old = current.find(item => item.id === row.id);
                next.set(row.id, restoring ? {...row, at: Math.max(Date.now(), (old?.at || 0) + 1)} : row);
            }
            // A replaced/forgotten book stays as an empty record so old devices cannot revive its summaries.
            if (replace && restoring) for (const old of current) if (!next.has(old.id)) next.set(old.id, {...emptyBook(old.threadId, old.name), at: Math.max(Date.now(), old.at + 1)});
            for (const old of current) if (JSON.stringify(old) !== JSON.stringify(next.get(old.id))) changed.add(old.threadId);
            for (const row of next.values()) if (!current.some(old => old.id === row.id)) changed.add(row.threadId);
            return [...next.values(), ...docs.filter(row => row.kind === 'vectors' && !changed.has(row.threadId))];
        });
        if (restoring) this.reviveSync('memories', incoming.map(row => row.id));
        for (const threadId of changed) this.emit('memory', {threadId, reset: true, persisted: notifySync});
        return incoming.length;
    }
    async importAssistantThreads(rows, {replace = false, merge, restoring = false, notifySync = true} = {}) {
        const incoming = normalizeAssistantThreads(rows), changed = new Set(), removed = new Set();
        const restoringIds = new Set(restoring ? incoming.map(row => row.id) : []);
        const gone = this.#syncMemory().gone?.assistant || {};
        let removedAfter = 0;
        await this.apps.transformKinds(['assistant', 'memory', 'vectors'], docs => {
            const current = assistantTransferRows(docs), byId = new Map(docs.map(row => [row.id, row]));
            const selected = normalizeAssistantThreads(merge ? merge(current) : incoming);
            const next = new Map((replace ? [] : current).map(row => [row.id, row]));
            for (const row of selected) next.set(row.id, row);
            const result = docs.filter(row => row.kind !== 'assistant' && !String(row.threadId || '').startsWith('assistant:'));
            for (const row of current) if (!next.has(row.id)) { changed.add(row.id); removed.add(row.id); removedAfter = Math.max(removedAfter, row.restoredAt || 0, row.updatedAt || 0); }
            for (const row of next.values()) {
                const old = byId.get(row.id), exported = current.find(item => item.id === row.id);
                if (!restoringIds.has(row.id) && JSON.stringify(row) === JSON.stringify(exported)) {
                    result.push(old, ...[bookId(row.id), 'vec:' + row.id].map(id => byId.get(id)).filter(Boolean));
                    continue;
                }
                changed.add(row.id);
                const {memory, ...thread} = row;
                thread.revision = Math.max(Date.now(), (old?.revision || 0) + 1);
                thread.memoryRevision = Math.max(Date.now(), (old?.memoryRevision || 0) + 1);
                if (restoringIds.has(row.id)) thread.at = thread.updatedAt = thread.restoredAt = Math.max(Date.now() + 1, (old?.updatedAt || 0) + 1, (gone[row.id] || 0) + 1, (row.restoredAt || 0) + 1);
                result.push(thread);
                if (memory) result.push({...memory, memoryRevision: thread.memoryRevision});
            }
            return result;
        });
        if (restoring) { this.noteGone('assistant', [...removed], removedAfter); this.reviveSync('assistant', incoming.map(row => row.id)); }
        for (const threadId of changed) this.emit('assistant', {threadId, restored: true, memoryReset: true, deleted: removed.has(threadId), persisted: notifySync});
        return incoming.length;
    }
    async memoryBook(threadId) { return (await this.memoryStore.get(bookId(threadId))) || {...emptyBook(threadId), at: 0}; }
    /** Changes a chat's book in one transaction: change(book) returns the new book. Made first when missing. */
    async memoryChange(threadId, change, name = '', expectedBook) {
        this.assertOpen();
        const id = bookId(threadId);
        let saved;
        await this.memoryStore.transformKinds(['memory'], docs => {
            const current = docs.find(row => row.id === id) || {...emptyBook(threadId), at: 0};
            if (expectedBook && JSON.stringify(cleanBook(current, current.at)) !== JSON.stringify(cleanBook(expectedBook, expectedBook.at))) throw Error('聊天记忆已变化，这次整理没有写入');
            if (!current.name) current.name = name;
            saved = cleanBook({...change(clone(current)), threadId}, Math.max(Date.now(), current.at + 1));
            return [...docs.filter(row => row.id !== id), saved];
        });
        this.emit('memory', { threadId, persisted: true });
        return saved;
    }
    /**
     * Deleted messages leave the chat's memory too: with nothing said left in the chat, the memory goes as when the chat
     * is deleted; otherwise the summaries that held them are written again (core/memory.js pruneBook). Before this, a
     * chat emptied message by message kept its summaries, and with 一直带着 on the story still knew it all.
     */
    async memoryAfterDelete(threadId, before, after) {
        const kept = new Set((after?.messages || []).map(m => m.id)), gone = (before?.messages || []).filter(m => !kept.has(m.id) && m.kind !== 'system');
        if (!gone.length) return;
        if (!(after?.messages || []).some(m => m.kind !== 'system')) return this.memoryForget(threadId);
        const book = await this.memoryBook(threadId), next = pruneBook(book, gone.map(m => m.at), after.messages);
        if (next !== book) await this.memoryChange(threadId, () => next);
    }
    memoryVectors(threadId) { return this.memoryStore.get('vec:' + threadId); }
    memorySaveVectors(threadId, doc) { return this.memoryStore.put([{ ...doc, id: 'vec:' + threadId, kind: 'vectors', threadId, at: Date.now() }]); }
    async memoryForget(threadId) {
        await this.memoryStore.transformKinds(['memory', 'vectors'], docs => {
            const old = docs.find(row => row.id === bookId(threadId));
            return [...docs.filter(row => row.id !== bookId(threadId) && row.id !== 'vec:' + threadId), {...emptyBook(threadId), at: Math.max(Date.now(), (old?.at || 0) + 1)}];
        });
        this.emit('memory', { threadId, reset: true, persisted: true });
    }
    /** Model ids of the custom API (also a free connection check). `draft`: options not saved yet. */
    textModels(draft) { const text = activeText(this.textWith(draft)); return listModels({ text, key: this.textKeys.get(text.id) || '' }); }

    // ---------- Drawing ----------
    assertImageIdle() { this.assertOpen(); if (this.drawQueue.pending) throw Error('还有图片正在生成或排队，请等完成或取消队列后再换生图引擎或账号连接'); }
    activateImageKeys() {
        this.novelai.setKey(this.imageKeys.nai.get(this.settings.draw.connections.nai.active) || '');
        this.novelai.relay = this.settings.draw.relay.url;
        this.gptKey = this.imageKeys.gpt.get(this.settings.draw.connections.gpt.active) || '';
        this.subscription = null;
        this.imageConnectionRevision++;
    }
    storeImageKeys(engine, map) {
        this.keyStore.save(engine, joinTextKeys(map));
        this.imageKeys[engine] = map;
        this.activateImageKeys();
        this.emit('keys', {engine, configured: this.keyStatus(engine)});
    }
    commitImageConnection(next, engine, map) {
        // Validate before either store is touched. A synchronous key-storage failure must not leave a new
        // address paired with the previous secret; a host persistence failure restores the previous keys.
        validateSettings(normalizeSettings(next));
        const before = this.imageKeys[engine];
        this.keyStore.save(engine, joinTextKeys(map));
        this.imageKeys[engine] = map;
        try { this.save(next); }
        catch (error) { this.imageKeys[engine] = before; this.keyStore.save(engine, joinTextKeys(before)); throw error; }
        this.activateImageKeys();
        this.emit('keys', {engine, configured: this.keyStatus(engine)});
    }
    imageConnectionList(engine) {
        if (!['nai', 'gpt'].includes(engine)) throw Error('生图引擎无效');
        const group = this.settings.draw.connections[engine];
        return group.presets.map(p => ({...clone(p), current: p.id === group.active, configured: this.imageKeys[engine].has(p.id), tail: keyTail(this.imageKeys[engine].get(p.id))}));
    }
    /** Missing id creates and selects an empty connection; a blank key keeps its saved key. */
    saveImageConnection(engine, patch = {}) {
        this.imageConnectionList(engine); this.assertImageIdle();
        const next = this.getState(), group = next.draw.connections[engine];
        const id = patch.id || crypto.randomUUID(), old = group.presets.find(p => p.id === id);
        if (patch.id && !old) throw Error('这组生图连接已经不在了');
        const name = String(patch.name ?? old?.name ?? `连接 ${group.presets.length + 1}`).trim();
        if (!name || name.length > 60) throw Error('请填写连接名称（最多 60 字）');
        const url = (engine === 'nai' ? relayUrl : gptBase)(patch.url ?? old?.url ?? '');
        const item = {id, name, url};
        if (engine === 'nai') item.assumeOpus = patch.assumeOpus ?? old?.assumeOpus ?? false;
        else { item.model = String(patch.model ?? old?.model ?? 'gpt-image-1').trim(); if (!/^[\w.:/-]{1,80}$/.test(item.model)) throw Error('模型名称无效'); }
        const typed = String(patch.key ?? '').trim();
        // The public editing API accepts one key, never the internal backup representation.
        if (typed.includes('\t') || typed.includes('\n')) throw Error('每组连接请填写一个密钥');
        const key = typed ? validateKey(engine, typed) : '';
        if (old) group.presets[group.presets.indexOf(old)] = item; else group.presets.push(item);
        group.active = id; applyImageConnection(next.draw, engine);
        const map = new Map(this.imageKeys[engine]);
        if (key) map.set(id, key);
        this.commitImageConnection(next, engine, map);
        return this.imageConnectionList(engine).find(p => p.id === id);
    }
    selectImageConnection(engine, id) {
        if (!this.imageConnectionList(engine).some(p => p.id === id)) throw Error('这组生图连接已经不在了');
        const next = this.getState(); next.draw.connections[engine].active = id;
        applyImageConnection(next.draw, engine); this.save(next);
    }
    deleteImageConnection(engine, id) {
        const list = this.imageConnectionList(engine);
        if (!list.some(p => p.id === id)) throw Error('这组生图连接已经不在了');
        if (list.length < 2) throw Error('请至少保留一组生图连接');
        this.assertImageIdle();
        const next = this.getState(), group = next.draw.connections[engine];
        group.presets = group.presets.filter(p => p.id !== id);
        if (group.active === id) group.active = group.presets[0].id;
        applyImageConnection(next.draw, engine);
        const map = new Map(this.imageKeys[engine]); map.delete(id); this.commitImageConnection(next, engine, map);
    }
    // ComfyUI, 绘图 settings, 画风, 绘图预设, the prompt preview and the NovelAI subscription: core/backend-draw.js.
    // ---------- Vibes ----------
    async loadVibes() { const rows = await this.library.listVibes(); this.vibes = new Map(rows.map(row => [row.id, { ...row.meta, id: row.id, name: row.name }])); }
    listVibes() { return [...this.vibes.values()].map(clone); }
    async vibeDoc(id) {
        const row = await this.library.getVibe(id);
        if (!row) throw Error('这个 Vibe 已经不在了');
        try { return JSON.parse(await row.blob.text()); } catch { throw Error('这个 Vibe 的数据坏了，请删掉重新导入'); }
    }
    /** Swappable in tests (no canvas there). */
    shrinkVibeImage(base64) { return smallVibeImage(base64); }
    async storeVibe(doc) {
        if (!doc.thumbnail && doc.image) { const thumb = await vibeThumbnail(doc.image); if (thumb) doc = { ...doc, thumbnail: thumb }; }
        // The picture is kept small; the vibe keeps its id (taken from the picture it was made from), so groups and
        // a later import of the same picture still find it.
        if (doc.image) { const small = await this.shrinkVibeImage(doc.image); if (small !== doc.image) doc = { ...doc, image: small }; }
        const summary = vibeSummary(doc);
        await this.library.saveVibe({ id: doc.id, name: doc.name, meta: summary, blob: new Blob([JSON.stringify(doc)], { type: 'application/json' }) });
        this.vibes.set(doc.id, summary);
        return summary;
    }
    /**
     * Imports vibe files (.naiv4vibe, .naiv4vibebundle, 智绘姬 exports) and pictures. A vibe already saved gains what it
     * lacked (encodings, image); groups in the files become groups here. names: a vibe already saved also takes the name
     * 智绘姬 gives it (importing from 智绘姬 again). {added, updated, renamed, groups, errors: [{name, message}]}.
     */
    async importVibes(files, { names = false } = {}) {
        this.assertOpen();
        const result = { added: 0, updated: 0, renamed: 0, groups: 0, errors: [] }, groups = [];
        for (const file of [...(files || [])]) {
            const name = String(file?.name || 'vibe');
            try {
                const picture = /^image\//.test(file.type || '') && !/\.naiv4vibe/i.test(name) || /\.(png|jpe?g|webp|avif|gif)$/i.test(name) && !/\.naiv4vibe/i.test(name);
                const found = picture ? { vibes: [await imageVibe(name, await this.base64(file))], groups: [] } : await readVibeFile(name, await file.text());
                for (const doc of found.vibes) {
                    if (this.vibes.has(doc.id)) {
                        const merged = mergeVibe(await this.vibeDoc(doc.id), doc);
                        if (names && found.named?.includes(doc.id) && merged.name !== doc.name) { merged.name = doc.name; result.renamed++; }
                        await this.storeVibe(merged); result.updated++;
                    }
                    else { await this.storeVibe(doc); result.added++; }
                }
                groups.push(...found.groups);
            } catch (error) { result.errors.push({ name, message: error.message }); }
        }
        if (groups.length) {
            const next = this.getState(), taken = new Set(next.draw.vibe.groups.map(g => g.name));
            for (const group of groups) {
                const same = next.draw.vibe.groups.some(g => g.name === group.name && JSON.stringify(g.items.map(i => [i.vibe, i.strength])) === JSON.stringify(group.items.map(i => [i.id, i.strength])));
                if (same) continue;
                // A group of that name left empty (its vibes were deleted, to import them again): fill it rather than make a copy.
                const empty = next.draw.vibe.groups.find(g => g.name === group.name && !g.items.length);
                if (empty) { empty.items = group.items.map(i => ({ vibe: i.id, strength: i.strength })); result.groups++; continue; }
                let name = group.name, n = 1;
                while (taken.has(name)) name = `${group.name} (${++n})`;
                taken.add(name);
                next.draw.vibe.groups.push({ id: crypto.randomUUID(), name, items: group.items.map(i => ({ vibe: i.id, strength: i.strength })) });
                result.groups++;
            }
            next.draw.vibe = normalizeVibeSettings(next.draw.vibe);
            this.save(next);
        }
        this.emit('draw', { vibes: true });
        return result;
    }
    /** Makes the pictures of the vibes saved before small (see smallVibeImage): {count, before, after} in bytes. */
    async compactVibes() {
        this.assertOpen();
        const rows = await this.library.listVibes();
        let count = 0;
        for (const row of rows) {
            const doc = await this.vibeDoc(row.id);
            if (!doc.image) continue;
            const small = await this.shrinkVibeImage(doc.image);
            if (small === doc.image) continue;
            await this.storeVibe({ ...doc, image: small });
            count++;
        }
        const total = list => list.reduce((n, row) => n + (row.size || 0), 0);
        this.emit('draw', { vibes: true });
        return { count, before: total(rows), after: total(await this.library.listVibes()) };
    }
    /** Renames a vibe or sets its own strength (used when it is used alone, and as the default when added to a group). */
    async updateVibe(id, patch = {}) {
        const doc = await this.vibeDoc(id);
        if ('name' in patch) { const name = String(patch.name || '').trim().slice(0, 80); if (!name) throw Error('请填写 Vibe 名字'); doc.name = name; }
        if ('strength' in patch) doc.importInfo.strength = vibeStrength(patch.strength, doc.importInfo.strength);
        const summary = await this.storeVibe(doc);
        this.emit('draw', { vibes: true });
        return clone(summary);
    }
    /** Deletes a vibe, and takes it out of every group (and out of use). */
    async deleteVibe(id) { await this.deleteVibes([id]); }
    /** Deletes several vibes at once (one save, one redraw). Returns how many were deleted. */
    async deleteVibes(ids) {
        this.assertOpen();
        const gone = new Set([...(ids || [])].map(String).filter(id => this.vibes.has(id)));
        for (const id of gone) { await this.library.deleteVibe(id); this.vibes.delete(id); }
        const next = this.getState(), v = next.draw.vibe;
        for (const group of v.groups) group.items = group.items.filter(item => !gone.has(item.vibe));
        if (v.use.kind === 'vibe' && gone.has(v.use.id)) v.use = { kind: '', id: '' };
        this.save(next);
        this.emit('draw', { vibes: true });
        return gone.size;
    }
    /** A file to save: {vibe: id} → .naiv4vibe; {group: id} → .naiv4vibebundle; {all: true} → everything, in the 智绘姬 form. */
    async exportVibes(target = {}) {
        const safe = name => String(name).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'vibe';
        if (target.vibe) { const doc = await this.vibeDoc(target.vibe); // Not marked as JSON: saving would add .json after .naiv4vibe.
            return { name: safe(doc.name) + '.naiv4vibe', blob: new Blob([singleFile(doc)], { type: 'application/octet-stream' }) }; }
        if (target.group) {
            const group = this.settings.draw.vibe.groups.find(g => g.id === target.group);
            if (!group) throw Error('这个 Vibe 组已经不在了');
            const entries = [];
            for (const item of group.items) if (this.vibes.has(item.vibe)) entries.push({ doc: await this.vibeDoc(item.vibe), strength: item.strength });
            if (!entries.length) throw Error('这个组里没有 Vibe');
            return { name: safe(group.name) + '.naiv4vibebundle', blob: new Blob([bundleFile(entries)], { type: 'application/octet-stream' }) };
        }
        const docs = new Map();
        for (const id of this.vibes.keys()) docs.set(id, await this.vibeDoc(id));
        if (!docs.size) throw Error('还没有 Vibe');
        const groups = this.settings.draw.vibe.groups.map(g => ({ name: g.name, items: g.items.map(i => ({ id: i.vibe, strength: i.strength })) }));
        return { name: `vibes-${new Date().toISOString().slice(0, 10)}.json`, blob: new Blob([chatu8File(groups, docs)], { type: 'application/json' }) };
    }
    /**
     * The vibes a picture with this model would use (see VibePlan in ui/backend-client.d.ts). The free-tier guard keeps
     * the first four; a vibe without an encoding for the model is encoded first (2 Anlas), or left out without a picture.
     */
    vibePlan(model) {
        const v = this.settings.draw.vibe, empty = { on: false, model: !!vibeKey(model), used: [], skipped: [], over: 0, encode: 0, extra: 0 };
        if (!v.enabled || !v.use.kind) return empty;
        const items = v.use.kind === 'group' ? (v.groups.find(g => g.id === v.use.id)?.items || []).map(i => ({ id: i.vibe, strength: i.strength }))
            : [{ id: v.use.id, strength: this.vibes.get(v.use.id)?.strength ?? 0.6 }];
        const key = vibeKey(model), used = [], skipped = [];
        for (const item of items) {
            const s = this.vibes.get(item.id);
            if (!s) { skipped.push({ name: '已删除的 Vibe', why: 'missing' }); continue; }
            if (!key) { skipped.push({ name: s.name, why: 'model' }); continue; }
            const encoded = s.keys.includes(key);
            if (!encoded && !s.image) { skipped.push({ name: s.name, why: 'no-encoding' }); continue; }
            used.push({ id: item.id, name: s.name, strength: item.strength, encode: !encoded });
        }
        const over = this.settings.draw.guard ? Math.max(0, used.length - MAX_FREE_VIBES) : 0;
        if (over) used.length = MAX_FREE_VIBES;
        return { on: true, model: !!key, used, skipped, over, encode: used.filter(u => u.encode).length, extra: Math.max(0, used.length - MAX_FREE_VIBES) };
    }
    /** The encodings to send, encoding (and keeping) those missing for the model first. */
    async vibeEncodings(used, model, signal) {
        const key = vibeKey(model), list = [];
        for (const u of used) {
            let doc = await this.vibeDoc(u.id), encoding = encodingFor(doc, key);
            if (!encoding) {
                this.novelai.relay = this.settings.draw.relay.url;
                encoding = await this.novelai.encodeVibe(doc.image, model, doc.importInfo.information_extracted, signal);
                doc = await withEncoding(doc, key, doc.importInfo.information_extracted, encoding);
                await this.storeVibe(doc);
                if (this.subscription) this.subscription.checkedAt = 0;
                this.emit('draw', { vibes: true });
            }
            list.push({ encoding, strength: u.strength });
        }
        return list;
    }
    /** GPT and ComfyUI: GPT costs money on every picture (asked first unless 每张先问 is off); ComfyUI is the user's own. */
    engineQuote(engine, params) {
        const draw = this.settings.draw, orientation = orientationOf(Number(params?.width), Number(params?.height));
        const none = { on: false, model: false, used: [], skipped: [], over: 0, encode: 0, extra: 0 };
        if (engine === 'gpt') {
            const size = gptSize(draw.gpt.model, orientation || draw.gpt.orientation), [width, height] = size.split('x').map(Number);
            return { engine, params: { model: draw.gpt.model, width, height, seed: -1 }, clamped: false, free: draw.gpt.ask ? false : true, paid: true, guard: false, v5: false, usage: null, vibes: none, vibeAnlas: 0 };
        }
        const c = draw.comfy, size = comfySize(c, orientation || orientationOf(c.width, c.height));
        return { engine, params: { model: c.model, ...size, steps: c.steps, scale: c.scale, sampler: c.sampler, seed: Number.isInteger(params?.seed) && params.seed >= 0 ? params.seed : -1 }, clamped: false, free: true, guard: false, v5: false, usage: null, vibes: none, vibeAnlas: 0 };
    }
    /** Whether pictures can be drawn with the engine in use; drawMissing() says what is missing. */
    drawReady() { const engine = this.settings.draw.engine; return engine === 'nai' ? this.novelai.configured : engine === 'gpt' ? !!this.gptKey : !!this.settings.draw.comfy.url; }
    /** What to ask before a picture that costs money, for the engine in use: {title, text, note}. */
    paidPrompt() { return this.settings.draw.engine === 'gpt' ? { title: 'GPT 生图要花钱', text: '每张图都按 OpenAI（或中转）的价格收费，确认后再画。', note: 'GPT 生图要花钱，点一下确认后再画' } : { title: '这张图会扣 Anlas', text: '超出了 NovelAI 的免费档，确认后再画。', note: '这张图会扣 Anlas，点一下确认后再画' }; }
    drawMissing() { const engine = this.settings.draw.engine; return this.drawReady() ? '' : engine === 'gpt' ? '还没有填写 GPT 生图的密钥' : engine === 'comfy' ? '还没有填写 ComfyUI 地址' : '还没有填写 NovelAI 密钥'; }
    /** The GPT drawing models the saved relay (or OpenAI) offers. */
    async gptModels() { this.assertOpen(); return gptModels({ fetch: this.imageFetch, settings: this.settings.draw.gpt, key: this.gptKey }); }
    /** ComfyUI: connection check and what it offers (models, samplers, schedulers). url: an address not saved yet. */
    async comfyCatalog(url) { this.assertOpen(); return comfyCatalog({ fetch: this.imageFetch, headers: this.tavernHeaders(), url: comfyUrl(url ?? this.settings.draw.comfy.url) }); }
    async comfyClips({transport, signal} = {}) { this.assertOpen(); const c = this.settings.draw.comfy; return comfyClips({fetch: this.imageFetch, url: c.url, transport: transport ?? c.loraTransport, signal}); }
    async comfyLoras({transport, signal} = {}) { this.assertOpen(); const c = this.settings.draw.comfy; return comfyLoras({fetch: this.imageFetch, url: c.url, transport: transport ?? c.loraTransport, signal}); }
    async comfyWorkflows() { this.assertOpen(); return tavernWorkflows({ fetch: this.imageFetch, headers: this.tavernHeaders() }); }
    async comfyWorkflow(name) { this.assertOpen(); return tavernWorkflow({ fetch: this.imageFetch, headers: this.tavernHeaders(), name: String(name || '') }); }
    /** Draws with GPT or ComfyUI. Inputs are the NovelAI-shaped picture (scene prompt, one caption per person). */
    async drawWithEngine(engine, { prompt, negative, characters, quote, signal, comfy, comic = false }) {
        const draw = this.settings.draw, p = quote.params;
        if (engine === 'gpt') {
            const text = gptPrompt({ prompt, characters, comic });
            const blob = await gptGenerate({ fetch: this.imageFetch, settings: draw.gpt, key: this.gptKey, prompt: text, size: `${p.width}x${p.height}`, signal });
            return { blob, seed: -1, params: { model: draw.gpt.model, width: p.width, height: p.height }, prompt: text };
        }
        const c = comfy || draw.comfy, seed = p.seed >= 0 ? p.seed : Math.floor(Math.random() * 4294967295);
        const text = comfyPrompt({ prompt, negative, characters });
        const workflow = fillWorkflow(activeLoraWorkflow(c.workflow || defaultWorkflow(c), c.disabledLoras), comfyValues(c, { prompt: text.prompt, negative: text.negative, width: p.width, height: p.height, seed }));
        const blob = await comfyGenerate({ fetch: this.imageFetch, headers: this.tavernHeaders(), url: c.url, workflow, signal });
        return { blob, seed, params: { model: c.model || '工作流', width: p.width, height: p.height, steps: c.steps, scale: c.scale, sampler: c.sampler }, prompt: text.prompt };
    }
    /** How a picture was drawn, as the viewer's 参数 rows (kept with the album photo). */
    pictureInfo(engine, { params = {}, seed, prompt }, { negative = '', characters = [] } = {}) {
        return [
            ['引擎', DRAW_ENGINE_NAMES[engine] || engine], ['模型', NAI_MODEL_NAMES[params.model] || params.model],
            ['尺寸', params.width && params.height ? `${params.width} × ${params.height}` : ''], ['步数', params.steps], ['CFG', params.scale], ['采样器', params.sampler],
            ['种子', seed >= 0 ? seed : ''], ['画于', new Date().toLocaleString('zh-CN', { hour12: false })],
            ['提示词', prompt], ['负面', negative], ['角色', (characters || []).map(c => c?.prompt).filter(Boolean).join(' | ')]
        ].filter(([, v]) => v !== undefined && v !== null && String(v).trim());
    }
    /** Generates one image and keeps it in the album. Requests wait in the NovelAI queue (see draw-queue.js).
     *  key identifies the job in the queue (the same key joins the job already waiting); label is shown in the line. */
    generateImage({ prompt, negative = '', characters = [], params, allowPaid = false, name = '', key, label = '', base = null, refs = [], comic = false } = {}) {
        this.assertOpen();
        if (!String(prompt || '').trim()) return Promise.reject(Error('请先写提示词'));
        const engine = this.settings.draw.engine;
        if (hasComicPage(prompt)) {
            const page = compileComicPage(prompt, {negative, roles: this.settings.routes, dialogue: this.settings.draw.comic?.dialogue !== false});
            prompt = page.prompt; negative = page.negative; characters = page.characters; comic = true;
        }
        if (comic && engine === 'nai' && !isV5(params?.model || this.settings.draw.params.model)) return Promise.reject(Error('漫画模式需要 NovelAI V5，请先在绘图参数中选择 V5，或切换到 GPT 生图'));
        if (!this.drawReady()) return Promise.reject(Error(this.drawMissing()));
        // 底图 (图生图 / 局部重绘) and 角色参考 are NovelAI's: the drawing app sends them only when NovelAI draws.
        const extra = engine === 'nai' ? { base: !!base?.image, refs: (refs || []).filter(r => r?.image).length } : {};
        const quote = this.drawQuote(params, extra);
        if (engine !== 'nai') {
            if (quote.free === false && !allowPaid) return Promise.reject(Object.assign(Error('GPT 生图每张都要花钱，需要确认后再生成'), { code: 'PAID' }));
            // A queued ComfyUI picture keeps the scheme it was asked with, whatever is changed while it waits.
            const c = this.settings.draw.comfy;
            const comfy = engine === 'comfy' ? clone(Object.fromEntries(['url', 'workflow', 'disabledLoras', ...COMFY_PARAM_KEYS].map(k => [k, c[k]]))) : undefined;
            const picture = {prompt, negative, characters: clone(characters), quote, comfy, comic};
            const job = this.drawQueue.add({ key, label: label || String(prompt).slice(0, 40), task: async signal => {
                this.assertOpen();
                this.emit('draw', { phase: 'generating' });
                const made = await this.drawWithEngine(engine, { ...picture, signal });
                this.assertOpen();
                const ext = pictureExtension(made.blob);
                const info = this.pictureInfo(engine, made, picture);
                const photo = await this.library.addPhoto({ name: (name || DRAW_ENGINE_NAMES[engine]) + '-' + (made.seed >= 0 ? made.seed : Date.now()) + '.' + ext, blob: made.blob, info });
                this.emit('library', { collection: 'photos' });
                this.emit('draw', { phase: 'done' });
                return { photoId: photo.id, seed: made.seed, params: made.params, prompt: made.prompt, engine, blob: made.blob, info };
            } });
            job.catch(error => { this.emit('draw', { phase: error.cancelled ? 'cancelled' : 'error', message: error.message }); });
            return job;
        }
        if (quote.free === false && !allowPaid) return Promise.reject(Object.assign(Error('这张图会扣 Anlas，需要确认后再生成'), { code: 'PAID' }));
        const request = buildImageRequest({ prompt, negative, characters, params: quote.params, base: extra.base ? clone(base) : null, refs: extra.refs ? clone(refs) : [] });
        const job = this.drawQueue.add({ key, label: label || String(prompt).slice(0, 40), task: async signal => {
            this.assertOpen();
            this.emit('draw', { phase: 'generating' });
            if (quote.vibes.used.length && !request.refs) Object.assign(request.body.parameters, vibeParameters(await this.vibeEncodings(quote.vibes.used, request.params.model, signal)));
            this.novelai.relay = this.settings.draw.relay.url;
            let blob;
            try { blob = await this.novelai.generate(request.body, signal); }
            catch (error) {
                // 透明背景's flags are not in NovelAI's public documents: refused, the picture is asked for once more without them.
                const p = request.body.parameters;
                if (!p.straight_alpha || ![400, 422, 500].includes(error?.status)) throw error;
                delete p.straight_alpha; delete p.tag_hint_transparent_background;
                blob = await this.novelai.generate(request.body, signal);
            }
            this.assertOpen();
            const info = this.pictureInfo('nai', { params: request.params, seed: request.seed, prompt: request.body.input }, { negative, characters });
            if (request.body.action !== 'generate') info.push(['方式', request.body.action === 'infill' ? `局部重绘 · 强度 ${request.body.parameters.strength}` : `图生图 · 强度 ${request.body.parameters.strength} · 噪声 ${request.body.parameters.noise}`]);
            if (request.refs) info.push(['角色参考', `${request.refs} 张`]);
            const photo = await this.library.addPhoto({ name: `${name || 'NovelAI'}-${request.seed}.${pictureExtension(blob)}`, blob, info });
            this.emit('library', { collection: 'photos' });
            this.emit('draw', { phase: 'done' });
            // Paid images change the Anlas balance and V5 images use up the allowance: read the subscription again next time.
            if (this.subscription && (quote.free === false || isV5(request.params.model))) this.subscription.checkedAt = 0;
            return { photoId: photo.id, seed: request.seed, params: request.params, prompt: request.body.input, engine: 'nai', blob, info };
        } });
        job.catch(error => { this.emit('draw', { phase: error.cancelled ? 'cancelled' : 'error', message: error.message }); });
        return job;
    }
    /**
     * NovelAI's tools on a picture (base64 PNG of width×height): 导演工具 (tool: a DIRECTOR_TOOLS key, with prompt, mood,
     * defry for 上色 / 换表情) or tool 'upscale' (放大 by upscaleBy). Waits in the NovelAI queue like a drawing; the result
     * goes into the album. They cost Anlas, so the drawing app asks first.
     */
    naiTool({ tool, image, width, height, prompt = '', mood = 'neutral', defry = 0, name = 'NovelAI' } = {}) {
        this.assertOpen();
        if (!this.novelai.configured) return Promise.reject(Error('还没有填写 NovelAI 密钥'));
        if (!image || !(width > 0) || !(height > 0)) return Promise.reject(Error('没有图片'));
        const scale = tool === 'upscale' ? upscaleBy(width, height) : 0;
        if (tool === 'upscale' && !scale) return Promise.reject(Error(`这张图已经很大了，放大后会超过 ${UPSCALE_MAX} 像素`));
        const body = tool === 'upscale' ? { image, width, height, scale } : augmentBody({ tool, image, width, height, prompt, mood, defry });
        const label = tool === 'upscale' ? `放大 ×${scale}` : DIRECTOR_TOOLS[tool];
        const job = this.drawQueue.add({ key: `nai-tool:${tool}:${Date.now()}`, label: '绘图 App · ' + label, task: async signal => {
            this.assertOpen();
            this.emit('draw', { phase: 'generating' });
            this.novelai.relay = this.settings.draw.relay.url;
            const blob = tool === 'upscale' ? await this.novelai.upscale(body, signal) : await this.novelai.augment(body, signal);
            this.assertOpen();
            const info = [['引擎', 'NovelAI'], ['工具', label], ['原图', `${width} × ${height}`], ...(body.prompt ? [['说明', body.prompt.replace(';;', ' · ')]] : []), ['画于', new Date().toLocaleString('zh-CN', { hour12: false })]];
            const photo = await this.library.addPhoto({ name: `${name}-${label}-${Date.now()}.${pictureExtension(blob)}`, blob, info });
            this.emit('library', { collection: 'photos' });
            this.emit('draw', { phase: 'done' });
            if (this.subscription) this.subscription.checkedAt = 0;
            return { photoId: photo.id, seed: -1, params: { width: width * (scale || 1), height: height * (scale || 1) }, prompt: label, engine: 'nai', tool };
        } });
        job.catch(error => { this.emit('draw', { phase: error.cancelled ? 'cancelled' : 'error', message: error.message }); });
        return job;
    }
    // ---------- Chat ----------
    // Voice messages and calls on the phone are read by the plugin and shown as bubbles, never as text: they keep the built-in
    // format, whatever the 配音预设 asks of the story (a format made for a beautified card has no place in a chat bubble).
    voiceFormat() { return DEFAULT_FORMAT; }
    saveChatPreset(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('聊天预设格式无效');
        const next = this.getState(), preset = validateChatPreset(normalizeChatPreset({ ...clone(value), id: value.id || crypto.randomUUID() }));
        const index = next.chat.presets.findIndex(p => p.id === preset.id);
        if (index < 0) next.chat.presets.push(preset); else next.chat.presets[index] = preset;
        this.save(next);
        return clone(preset);
    }
    deleteChatPreset(id) {
        const next = this.getState();
        if (next.chat.presets.length === 1) throw Error('请至少保留一个聊天预设');
        next.chat.presets = next.chat.presets.filter(p => p.id !== id);
        return this.save(next).chat;
    }
    selectChatPreset(id) {
        const next = this.getState();
        if (!next.chat.presets.some(p => p.id === id)) throw Error('聊天预设不存在');
        next.chat.activePreset = id;
        return this.save(next).chat;
    }
    saveContact(value) {
        const next = this.getState(), contact = validateContact(normalizeContact(clone(value || {})), this.routesHere());
        contact.storyChatKey = this.activeChatKey || '';
        if (next.chat.contacts.some(c => c.name === contact.name && c.id !== contact.id && (c.storyChatKey || '') === contact.storyChatKey)) throw Error('已经有同名的联系人');
        const index = next.chat.contacts.findIndex(c => c.id === contact.id);
        if (index < 0 && this.cardKey()) contact.space = this.cardKey();
        if (index >= 0 && next.chat.contacts[index].space) contact.space = next.chat.contacts[index].space;
        if (index < 0) next.chat.contacts.push(contact); else next.chat.contacts[index] = contact;
        this.save(next);
        return clone(contact);
    }
    /** Phone chat options: {voiceText: {mode, auto}, profile: {name, status, statusText, signature, bubble, frame, background, backgroundPhoto}, starred: [name]}. */
    saveChatOptions(patch) {
        const next = this.getState();
        if (patch?.voiceText) next.chat.voiceText = normalizeVoiceText({ ...next.chat.voiceText, ...patch.voiceText });
        if (patch?.profile) {
            // A look from the shop goes on only once it is bought.
            for (const kind of ['bubble', 'frame', 'background']) if (patch.profile[kind] && premiumOf(kind, patch.profile[kind]) && !next.chat.wallet.owned.includes(decorKey(kind, patch.profile[kind]))) throw Error('这件装扮还没买：先在商城里买下');
            next.chat.profile = normalizeProfile({ ...next.chat.profile, ...patch.profile });
        }
        if (Array.isArray(patch?.starred)) next.chat.starred = patch.starred;
        if (patch?.pace !== undefined) next.chat.pace = patch.pace !== false;
        // 主动发消息: {on, every, dailyMax}.
        if (patch?.proactive && typeof patch.proactive === 'object') next.chat.proactive = normalizeProactive({ ...next.chat.proactive, ...patch.proactive });
        if (Array.isArray(patch?.stickers)) next.chat.stickers = normalizeStickers(patch.stickers);
        if (patch?.partition !== undefined) { if (!['none', 'card'].includes(patch.partition)) throw Error('分区方式无效'); next.chat.partition = patch.partition; }
        // remarks (备注) and netNames (网名): {name: other name | '' | null}; empty takes it away.
        for (const key of ['remarks', 'netNames']) if (patch?.[key] && typeof patch[key] === 'object') {
            const merged = { ...next.chat[key] };
            for (const [name, other] of Object.entries(patch[key])) { if (other) merged[name] = other; else delete merged[name]; }
            next.chat[key] = normalizeNames(merged, key === 'remarks' ? 20 : 30);
        }
        // avatars: {name: choice | null}; null goes back to the tavern's avatar (or the first letter).
        if (patch?.avatars && typeof patch.avatars === 'object') { const merged = { ...next.chat.avatars }; for (const [name, a] of Object.entries(patch.avatars)) { if (a) merged[name] = a; else delete merged[name]; } next.chat.avatars = normalizeAvatars(merged); }
        const publicChanged = this.syncSoulPublicProfile(patch || {});
        const result = this.save(next).chat;
        if (publicChanged) this.persistActiveChatXeno().catch(error => this.notify(error.message));
        return result;
    }
    deleteContact(id) {
        const next = this.getState(), gone = next.chat.contacts.find(c => c.id === id);
        next.chat.contacts = next.chat.contacts.filter(c => c.id !== id);
        // Its avatar goes with it, unless a role of the same name still uses it.
        if (gone && !next.routes.some(r => r.name === gone.name) && next.chat.avatars?.[gone.name]) { const avatars = { ...next.chat.avatars }; delete avatars[gone.name]; next.chat.avatars = avatars; }
        return this.save(next).chat;
    }
    /** A role from the 角色 App joins this card's contacts (the card's story has not met them yet). */
    addRoleContact(name) {
        const route = findRoute(this.routesHere(), name);
        if (!route) throw Error('角色 App 里没有这个角色');
        if (roleTypeOf(route) === 'protagonist' || roleTypeOf(route) === 'narrator') throw Error('主角和旁白角色不能添加为联系人');
        if (this.spaceKey()) this.tagRoles([name], this.spaceKey());
        return clone(this.contacts());
    }
    previewChatPrompt(preset) {
        const p = validateChatPreset(normalizeChatPreset(clone(preset || activeChatPreset(this.settings.chat))));
        const contact = chatContacts(this.settings)[0] || { name: '联系人', persona: '', voice: false };
        const thread = { type: 'dm', name: contact.name, members: [contact.name], messages: [{ from: 'me', kind: 'text', text: '（这里是手机里的聊天记录）' }] };
        const member = { ...contact, card: contact.persona ? '' : '（酒馆角色卡里的设定）' }, story = [{ name: '（最近的剧情）', text: '……' }], text = request => request.map(m => `【${m.role}】\n${m.content}`).join('\n\n');
        const other = { name: '另一位联系人', persona: '', card: '（酒馆角色卡里的设定）', voice: false };
        const group = { type: 'group', name: '群聊', members: [contact.name, other.name], messages: thread.messages };
        const lore = p.lore !== false ? '（这里是触发的世界书条目：常驻的，以及名字、最近的正文和聊天里命中关键词的）' : '';
        return ['━━ 私聊 ━━', text(buildChatRequest({prompts: this.settings.promptRules,  preset: p, thread, members: [member], story, user: '{{user}}', voiceFormat: this.voiceFormat(), lore })),
            '━━ 群聊 ━━', text(buildChatRequest({prompts: this.settings.promptRules,  preset: p, thread: group, members: [member, other], story, user: '{{user}}', voiceFormat: this.voiceFormat(), lore })),
            '━━ 朋友圈（刷新时） ━━', text(buildMomentsRequest({prompts: this.settings.promptRules,  preset: p, people: [member, other], story, user: '{{user}}', images: this.settings.moments.images, lore })),
            '━━ 电话（接通后第一句） ━━', text(buildCallRequest({prompts: this.settings.promptRules,  preset: p, mode: 'incoming', contact: { ...member, voice: true }, history: thread.messages, story, user: '{{user}}', voiceFormat: this.voiceFormat(), voiceRules: '（这里是这个角色的语音引擎朗读规则）', lore })),
            '━━ 论坛（刷新时） ━━', text(buildForumRequest({prompts: this.settings.promptRules,  preset: p, people: [member, other], story, user: '{{user}}', lore })),
            '━━ 查手机 ━━', text(buildPeekRequest({prompts: this.settings.promptRules,  preset: p, person: member, story, user: '{{user}}', history: thread.messages, lore }))].join('\n\n');
    }
    /** 来电 options: {auto, every, dailyMax, ring}. */
    saveCalls(patch) {
        const next = this.getState(), allowed = ['auto', 'every', 'dailyMax', 'ring'];
        next.calls = normalizeCalls({ ...next.calls, ...Object.fromEntries(Object.entries(patch || {}).filter(([key]) => allowed.includes(key))) });
        return this.save(next).calls;
    }
    // ---------- 音效 ----------
    /** {enabled, ambienceVolume, sfxVolume, vary, tapOnly, generate, versions}. */
    saveSounds(patch) {
        const next = this.getState(), allowed = ['enabled', 'ambienceVolume', 'sfxVolume', 'vary', 'tapOnly', 'generate', 'versions', 'pack', 'packHidden'];
        next.sounds = normalizeSounds({ ...next.sounds, ...Object.fromEntries(Object.entries(patch || {}).filter(([key]) => allowed.includes(key))) });
        return this.save(next).sounds;
    }
    /** The shipped pack, read once (none when the plugin has no sounds folder or it cannot be read). */
    packAll() {
        if (!this.soundPack) return Promise.resolve([]);
        this.packLoad ||= this.assetFetch(new URL('pack.json', this.soundPack).href).then(r => r.ok ? r.json() : null).then(pack => packRows(pack, this.soundPack)).catch(() => { this.packLoad = null; return []; });
        return this.packLoad;
    }
    /** The shipped sounds in use: none while the pack is off, and not the ones taken out. */
    async packSounds() {
        const s = this.settings.sounds;
        if (s.pack === false) return [];
        const hidden = new Set(s.packHidden || []);
        return (await this.packAll()).filter(r => !hidden.has(r.id));
    }
    /** The sound library without the audio: the user's own and ElevenLabs-made ones newest first, then the shipped pack. */
    async listSounds() { return [...(await this.sounds.list('sound')).map(({ blob, kind, ...row }) => row), ...(await this.packSounds()).map(({ url, ...row }) => row)]; }
    async soundBlob(id) {
        if (String(id).startsWith('pack:')) {
            const row = (await this.packAll()).find(r => r.id === id);
            if (!row) return null;
            const r = await this.assetFetch(row.url);
            if (!r.ok) throw Error('读不到自带的声音（' + r.status + '）');
            return r.blob();
        }
        const row = await this.sounds.get(id); return row?.kind === 'sound' ? row.blob : null;
    }
    /** How many of the shipped sounds there are, and how many were taken out. */
    async packInfo() { const all = await this.packAll(); return { names: new Set(all.map(r => r.type + '|' + r.name)).size, count: all.length, hidden: (this.settings.sounds.packHidden || []).length }; }
    /** Adds sounds: each {name, type, layer, strength, source, describe, seconds, blob}. The names they answer are no longer missing. */
    async addSounds(list) {
        this.assertOpen();
        const at = Date.now(), rows = (Array.isArray(list) ? list : [list]).map((value, i) => {
            const row = soundRow(value);
            if (!row.name) throw Error('给声音起个名字');
            // Files selected in the phone iframe belong to another window, so instanceof Blob rejects them.
            // Native slice validates Blob's internal data across realms and gives storage a local Blob.
            let blob;
            try { blob = Blob.prototype.slice.call(value?.blob, 0, undefined, value?.blob?.type || ''); }
            catch { throw Error(`「${row.name}」不是能用的音频文件`); }
            if (!blob.size) throw Error(`「${row.name}」不是能用的音频文件`);
            if (blob.size > SOUND_LIMITS.file) throw Error(`「${row.name}」太大了（单个声音最多 ${SOUND_LIMITS.file / 1024 / 1024} MB）`);
            const type = String(blob.type || '').toLowerCase();
            if (type && !type.startsWith('audio/') && !['application/octet-stream', 'video/webm', 'video/ogg'].includes(type)) throw Error(`「${row.name}」不是音频文件`);
            return { ...row, id: crypto.randomUUID(), kind: 'sound', at: at + i, mime: type.startsWith('audio/') ? type : 'audio/mpeg', size: blob.size, blob };
        });
        if (!rows.length) return [];
        await this.sounds.put(rows);
        for (const key of new Set(rows.map(r => missingKey(r.type, r.name)))) await this.sounds.remove(key);
        this.emit('sounds', {});
        return rows.map(({ blob, kind, ...row }) => row);
    }
    /** Renames or re-sorts a sound: name, type, layer, strength, describe. */
    async updateSound(id, patch = {}) {
        const allowed = ['name', 'type', 'layer', 'strength', 'describe'];
        if (String(id).startsWith('pack:')) throw Error('自带的声音不能改：可以删掉它，再自己传一个');
        const row = await this.sounds.change(id, doc => {
            if (doc.kind !== 'sound') throw Error('这个声音已经不在了');
            const next = soundRow({ ...doc, ...Object.fromEntries(Object.entries(patch || {}).filter(([key]) => allowed.includes(key))) });
            if (!next.name) throw Error('给声音起个名字');
            Object.assign(doc, next);
        });
        await this.sounds.remove(missingKey(row.type, row.name));
        this.emit('sounds', {});
        const { blob, kind, ...rest } = row;
        return rest;
    }
    async deleteSounds(ids) {
        const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map(String).filter(Boolean))];
        // A shipped sound is only taken out of use (it can come back); the others are deleted.
        const pack = list.filter(id => id.startsWith('pack:'));
        if (pack.length) this.saveSounds({ packHidden: [...(this.settings.sounds.packHidden || []), ...pack] });
        for (const id of list) if (!id.startsWith('pack:')) await this.sounds.remove(id);
        if (list.length) this.emit('sounds', {});
        return list.length;
    }
    /** 缺的声音: {type, name, describe, count, at}, the most recent first. */
    async soundMissing() { return (await this.sounds.list('missing')).map(({ kind, id, ...row }) => row); }
    async noteMissing({ type, name, describe = '' } = {}) {
        name = soundName(name);
        if (!name || !SOUND_KINDS.includes(type)) return;
        const id = missingKey(type, name), old = await this.sounds.get(id);
        await this.sounds.put([{ id, kind: 'missing', type, name, describe: String(describe || old?.describe || '').slice(0, 200), count: (old?.count || 0) + 1, at: Date.now() }], { keep: 60 });
        this.emit('sounds', { missing: true });
    }
    async dismissMissing(type, name) { await this.sounds.remove(missingKey(type, name)); this.emit('sounds', { missing: true }); }
    /** Has ElevenLabs make a sound from an English description and keeps it (an ambience loops: about 22 seconds). */
    async generateSound({ name, type = 'sfx', describe = '' } = {}, signal) {
        this.assertOpen();
        if (!this.providers.currentKey('eleven')) throw Error('要先在引擎 App 里填 ElevenLabs 的密钥，才能生成音效');
        const text = String(describe || '').trim();
        if (!/[a-z]/i.test(text)) throw Error('写一句英文描述（比如 heavy wooden door knock），ElevenLabs 才知道做什么声音');
        const ambience = type === 'ambience';
        const blob = await this.providers.soundEffect({ text, loop: ambience, seconds: ambience ? 22 : 0 }, signal);
        const [row] = await this.addSounds([{ name, type, layer: 'bed', source: 'eleven', describe: text, blob }]);
        return row;
    }
    /** 导出音效包: the chosen sounds (all when none are named) in one file to share. */
    async exportSounds(ids = null, name = '') {
        const wanted = Array.isArray(ids) && ids.length ? new Set(ids) : null;
        // Only the user's own and ElevenLabs-made sounds: everyone has the shipped pack.
        const rows = (await this.sounds.list('sound')).filter(r => !wanted || wanted.has(r.id)).reverse();
        if (!rows.length) throw Error('还没有声音可以导出');
        const sounds = [];
        for (const r of rows) sounds.push({ ...soundRow(r), mime: r.mime, data: await this.base64(r.blob) });
        return new Blob([JSON.stringify({ format: PACK_FORMAT, version: 1, name: String(name || '').slice(0, 60), at: Date.now(), sounds })], { type: 'application/json' });
    }
    /** 导入音效包: adds the pack's sounds (one already here, same name, kind and size, is skipped). source: who made them (自带 for the shipped pack). */
    async importSounds(file, { source = '' } = {}) {
        const pack = readPack(typeof file === 'string' ? file : await file.text());
        const have = new Set((await this.sounds.list('sound')).map(r => [r.type, r.name, r.layer, r.size].join('|')));
        const add = [];
        for (const s of pack.sounds) {
            let bytes;
            try { bytes = Uint8Array.from(atob(s.data), c => c.charCodeAt(0)); } catch { continue; }
            const key = [s.type, s.name, s.layer, bytes.length].join('|');
            if (have.has(key)) continue;
            have.add(key);
            add.push({ ...s, ...(source ? { source } : {}), blob: new Blob([bytes], { type: s.mime }) });
        }
        await this.addSounds(add);
        return { added: add.length, skipped: pack.sounds.length - add.length, name: pack.name };
    }
    // ---------- 助手 ----------
    /** Assistant settings never contain chat history or the tavern's assembled request context. */
    saveAssistant(patch) {
        validateAssistantPatch(patch);
        const next = this.getState();
        const proposed = { ...next.assistant, ...clone(patch) };
        if (proposed.activePreset !== 'companion' && !proposed.presets.some(p => p.id === proposed.activePreset)) throw Error('请选择存在的助手预设');
        next.assistant = normalizeAssistant(proposed);
        const result = this.save(next).assistant;
        this.emit('assistant', { settings: true });
        return result;
    }
    /** Assistant conversations belong to this account, independently of the open story/card. */
    async assistantThreads() { this.assertOpen(); return (await this.apps.list('assistant')).map(assistantSummary); }
    async assistantThread(id) {
        this.assertOpen();
        const thread = await this.apps.get(assistantId(id));
        return thread?.kind === 'assistant' ? assertAssistantThread(thread) : null;
    }
    // Assistant books share the conversation's database so edits and summary commits can
    // check the same revision in one transaction. Chat books keep their existing database.
    async assistantMemoryData(id, vector = false) {
        this.assertOpen(); assistantId(id);
        const key = vector ? 'vec:' + id : bookId(id), rows = await this.apps.getMany([id, key]);
        const thread = rows.get(id), doc = rows.get(key);
        if (thread?.kind !== 'assistant' || !doc || doc.memoryRevision !== (thread.memoryRevision || 0)) return vector ? null : emptyBook(id);
        return doc;
    }
    assistantMemoryBook(id) { return this.assistantMemoryData(id); }
    assistantMemoryVectors(id) { return this.assistantMemoryData(id, true); }
    async assistantMemoryChange(id, change, name = '', expectedRevision, expectedMemoryRevision) {
        this.assertOpen(); assistantId(id);
        const key = bookId(id);
        const saved = await this.apps.changeRelated(id, [key], (thread, docs) => {
            assertAssistantThread(thread);
            if ((expectedRevision !== undefined && (thread.revision || 0) !== expectedRevision) || (expectedMemoryRevision !== undefined && (thread.memoryRevision || 0) !== expectedMemoryRevision)) throw Error('助手会话或记忆已变化，这次整理没有写入');
            const old = docs.get(key), current = old?.memoryRevision === (thread.memoryRevision || 0) ? old : emptyBook(id, name);
            const next = {...cleanBook(change(clone(current))), memoryRevision: thread.memoryRevision || 0};
            next.threadId = id; next.id = key;
            thread.at = thread.updatedAt = Math.max(Date.now(), (thread.updatedAt || 0) + 1);
            docs.set(key, next); return next;
        });
        this.emit('memory', {threadId: id, persisted: true});
        return saved;
    }
    async assistantMemorySaveVectors(id, doc, expectedRevision, expectedMemoryRevision) {
        this.assertOpen(); assistantId(id);
        const key = 'vec:' + id;
        return this.apps.changeRelated(id, [key], (thread, docs) => {
            assertAssistantThread(thread);
            if ((expectedRevision !== undefined && (thread.revision || 0) !== expectedRevision) || (expectedMemoryRevision !== undefined && (thread.memoryRevision || 0) !== expectedMemoryRevision)) throw Error('助手会话或记忆已变化，检索缓存没有写入');
            const next = {...clone(doc), id: key, kind: 'vectors', threadId: id, at: Date.now(), memoryRevision: thread.memoryRevision || 0};
            docs.set(key, next); return next;
        });
    }
    async assistantMemoryRevise(id, change = null) {
        this.assertOpen(); assistantId(id);
        const key = bookId(id), vector = 'vec:' + id;
        const saved = await this.apps.changeRelated(id, [key, vector], (thread, docs) => {
            assertAssistantThread(thread);
            const old = docs.get(key), current = old?.memoryRevision === (thread.memoryRevision || 0) ? old : emptyBook(id, thread.title);
            const next = change ? cleanBook(change(clone(current))) : null;
            thread.memoryRevision = (thread.memoryRevision || 0) + 1;
            thread.at = thread.updatedAt = Math.max(Date.now(), (thread.updatedAt || 0) + 1);
            if (next) { next.threadId = id; next.id = key; next.memoryRevision = thread.memoryRevision; }
            docs.set(key, next); docs.set(vector, null);
            return next || emptyBook(id, thread.title);
        });
        this.emit('memory', {threadId: id, reset: true, persisted: true}); return saved;
    }
    assistantMemoryForget(id) { return this.assistantMemoryRevise(id).then(() => {}); }
    async newAssistantThread() {
        this.assertOpen();
        const now = Date.now(), thread = { id: 'assistant:' + crypto.randomUUID(), kind: 'assistant', title: '新对话', createdAt: now, updatedAt: now, at: now, messages: [] };
        const [saved] = await this.apps.put([thread]);
        this.emit('assistant', { threadId: saved.id, persisted: true });
        return saved;
    }
    async appendAssistantMessage(id, value, expectedLastId, expectedRevision) {
        this.assertOpen();
        if (expectedLastId != null && (typeof expectedLastId !== 'string' || !expectedLastId.trim() || expectedLastId.length > 200)) throw Error('助手消息定位无效');
        const message = assistantMessage(value);
        const saved = await this.apps.change(assistantId(id), thread => {
            assertAssistantThread(thread);
            if (expectedRevision !== undefined && (thread.revision || 0) !== expectedRevision) throw Error('助手会话已变化，这次回复没有写入');
            // Check and append share the same IndexedDB readwrite transaction, including across tabs.
            if (expectedLastId != null && thread.messages.at(-1)?.id !== expectedLastId) throw Error('助手会话已变化，这次回复没有写入');
            if (thread.messages.length >= ASSISTANT_LIMITS.messages) throw Error('这条助手会话已达到 500 条消息，请新建对话后继续');
            const now = Math.max(Date.now(), Number(thread.updatedAt || thread.at) + 1);
            message.at = now;
            if (message.role === 'user' && !thread.titleEdited && !thread.messages.some(item => item.role === 'user')) thread.title = (message.text || message.attachments?.[0]?.name || '新对话').replace(/\s+/g, ' ').slice(0, ASSISTANT_LIMITS.title);
            thread.messages.push(message);
            thread.revision = (thread.revision || 0) + 1;
            thread.at = thread.updatedAt = now;
        });
        this.emit('assistant', { threadId: saved.id, persisted: true });
        return saved;
    }
    async mutateAssistantThread(id, mutate, {history = true} = {}) {
        this.assertOpen();
        const saved = await this.apps.changeRelated(assistantId(id), [bookId(id), 'vec:' + id], (thread, docs) => {
            assertAssistantThread(thread); mutate(thread);
            if (history) {
                thread.revision = (thread.revision || 0) + 1;
                thread.memoryRevision = (thread.memoryRevision || 0) + 1;
                docs.set(bookId(id), null); docs.set('vec:' + id, null);
            }
            thread.at = thread.updatedAt = Math.max(Date.now(), Number(thread.updatedAt || thread.at) + 1);
            return thread;
        });
        this.emit('assistant', { threadId: saved.id, persisted: true, ...(history ? {memoryReset: true} : {}) }); return saved;
    }
    async renameAssistantThread(id, title) {
        if (typeof title !== 'string' || !title.trim() || title.trim().length > ASSISTANT_LIMITS.title) throw Error('会话名字请填写 1–80 个字符');
        return this.mutateAssistantThread(id, thread => { thread.title = title.trim(); thread.titleEdited = true; }, {history: false});
    }
    async editAssistantMessage(id, messageId, text, expectedText) {
        if (typeof text !== 'string' || text.length > ASSISTANT_LIMITS.text) throw Error('消息格式无效或超过 100000 字符');
        return this.mutateAssistantThread(id, thread => {
            const message = thread.messages.find(m => m.id === messageId);
            if (message?.role !== 'user') throw Error('只能编辑自己发送的消息');
            if (expectedText !== undefined && message.text !== expectedText) throw Error('这条消息已经被修改，请重新打开编辑');
            if (!text.trim() && !message.attachments?.length) throw Error('消息不能为空');
            message.text = text.trim(); message.editedAt = Date.now();
        });
    }
    async deleteAssistantMessage(id, messageId) {
        return this.mutateAssistantThread(id, thread => {
            const index = thread.messages.findIndex(m => m.id === messageId);
            if (index < 0) throw Error('这条消息已经不在了');
            thread.messages.splice(index, 1);
        });
    }
    async selectAssistantVariant(id, messageId, selected) {
        return this.mutateAssistantThread(id, thread => {
            const message = thread.messages.find(m => m.id === messageId), variants = message?.variants;
            if (message?.role !== 'assistant' || !Array.isArray(variants) || !Number.isInteger(selected) || !variants[selected]) throw Error('这个回复版本已经不在了');
            message.selected = selected;
            message.text = variants[selected].text; message.meta = variants[selected].meta; message.at = variants[selected].at;
        });
    }
    async addAssistantVariant(id, messageId, value, expectedRevision) {
        const result = assistantMessage({...value, role: 'assistant'});
        return this.mutateAssistantThread(id, thread => {
            if ((thread.revision || 0) !== expectedRevision) throw Error('助手会话已变化，这次回复没有写入');
            const message = thread.messages.find(m => m.id === messageId);
            if (message?.role !== 'assistant') throw Error('这条回复已经不在了');
            const variants = message.variants || [{text: message.text, at: message.at, ...(message.meta ? {meta: message.meta} : {})}];
            if (variants.length >= ASSISTANT_LIMITS.variants) throw Error('这条消息已有 20 个回复版本');
            variants.push({text: result.text, at: result.at, meta: result.meta});
            message.variants = variants; message.selected = variants.length - 1;
            message.text = result.text; message.meta = result.meta; message.at = result.at;
        });
    }
    async clearAssistantThread(id) {
        const result = await this.mutateAssistantThread(id, thread => {
            thread.messages = [];
            thread.titleEdited = false;
            thread.title = '新对话';
        });
        const tasks = (await this.apps.list('assistant-task')).filter(task => task.threadId === assistantId(id));
        await this.apps.removeMany(tasks.map(task => task.id));
        return result;
    }
    async deleteAssistantThread(id) {
        this.assertOpen();
        const threadId = assistantId(id), thread = await this.apps.get(threadId);
        if (!thread) return false;
        assertAssistantThread(thread);
        const tasks = (await this.apps.list('assistant-task')).filter(task => task.threadId === threadId);
        await this.apps.removeMany([threadId, bookId(threadId), 'vec:' + threadId, ...tasks.map(task => task.id)]);
        this.noteGone('assistant', [threadId], Math.max(thread.restoredAt || 0, thread.updatedAt || 0));
        this.emit('assistant', { threadId, deleted: true, persisted: true });
        return true;
    }
    // ---------- 朋友圈 ----------
    /** Moments options: {auto, every, dailyMax, images, replyToMe}. */
    saveMoments(patch) {
        const next = this.getState(), allowed = ['auto', 'every', 'dailyMax', 'images', 'replyToMe'];
        next.moments = normalizeMoments({ ...next.moments, ...Object.fromEntries(Object.entries(patch || {}).filter(([key]) => allowed.includes(key))) });
        return this.save(next).moments;
    }
    // ---------- 分区 ----------
    /** The card open in the tavern now: {key, name, members}. With 分区 on, the phone shows that card's own things. */
    setSpace(space, {syncRoles = true} = {}) {
        const next = { key: String(space?.key || '').slice(0, 300), name: String(space?.name || '').slice(0, 80), members: (Array.isArray(space?.members) ? space.members : []).map(String).filter(Boolean).slice(0, 30) };
        if (next.key === this.space.key && next.name === this.space.name && next.members.join('\n') === this.space.members.join('\n')) return;
        const prevKey = this.space.key;
        this.space = next;
        if (syncRoles && next.key && next.key !== prevKey) {
            this.settings.xeno = syncXenoWithRoutes(this.settings.xeno, cardRoutes(this.settings.routes, next.key), next.key);
        }
        // The card's own characters belong to it (so they do not show up in other cards as roles no story has met).
        if (syncRoles && next.key && next.members.length) this.tagRoles(next.members, next.key);
        this.emit('space', { space: clone(next) });
        this.emit('settings', { state: this.cardState() });
        this.emit('xeno', { xeno: clone(this.cardState().xeno) });
        if (!this.here()) return;
        this.emit('chat', { threadId: '' }); this.emit('moments', {}); this.emit('forum', {}); this.emit('peek', {});
    }
    /** The space lists are filtered by, or null when 分区 is off (or no card is open). */
    here() { return activeSpace(this.settings, this.space); }
    /** The key lists are filtered and 查手机 is stored by ('' = shared, also when 分区 is off). */
    spaceKey() { return this.here()?.key || ''; }
    /** The card open now, whether 分区 is on or not: new things remember the card they were made in, so turning 分区 on
     *  later sorts them. ('' when no card is open: shared.) */
    cardKey() { return this.space.key || ''; }
    /** Who the picture rules name: the open card's people and the given speakers (null: everyone). */
    drawCast(speakers = []) { return drawCast(this.cardState(), this.space, speakers); }
    /** The roles that speak in a card's story belong to that card's contacts. Saved only when something changed. */
    initializeCardRoles(userName = '', narratorName = '', {force = false} = {}) {
        const key = this.cardKey();
        this.roleInitContext = {key, userName, narratorName};
        if (!key || this.settings.general.autoRoleInit === false
            || !isValidRoleName(userName) || !isValidRoleName(narratorName) || userName === narratorName
            || !force && Object.hasOwn(this.settings.roleInitializations || {}, key)) return false;
        const next = this.getState();
        for (const [name, roleType] of [[narratorName, 'narrator'], [userName, 'protagonist']]) {
            let route = next.routes.find(row => row.name === name && (row.card || '') === key);
            if (!route) {
                route = normalizeRoute({id: crypto.randomUUID(), name, roleType, engine: 'fish', voice: '', model: '', language: '', card: key});
                next.routes.push(route);
            }
            route.roleType = roleType;
            if (roleType === 'protagonist') {
                for (const other of cardRoutes(next.routes, key)) {
                    if (other.id !== route.id && roleTypeOf(other) === 'protagonist') other.roleType = 'normal';
                }
            }
        }
        next.roleInitializations = {...next.roleInitializations, [key]: true};
        next.xeno.protagonistCleared = false;
        next.xeno = syncXenoWithRoutes(next.xeno, cardRoutes(next.routes, key), key);
        this.save(next);
        this.emit('xeno', {xeno: clone(this.cardState().xeno)});
        return true;
    }
    tagRoles(names, key = this.space.key, userName = '') {
        if (!key || !names?.length) return false;
        const want = [...new Set(names.map(n => String(n || '').trim()).filter(n => n && !isPlaceholderRole(n) && n !== NARRATOR))];
        if (!want.length) return false;
        const next = this.getState();
        const cleanUser = String(userName || next.xeno?.protagonist?.name || '').trim();
        let changed = false;
        for (const name of want) {
            const scoped = cardRoutes(next.routes, key);
            const route = findRoute(scoped, name);
            if (!route) {
                const hasProt = scoped.some(r => roleTypeOf(r) === 'protagonist');
                const isUserRole = !hasProt && cleanUser && cleanUser !== '主角' && name === cleanUser;
                next.routes.push(normalizeRoute({ id: crypto.randomUUID(), name, roleType: isUserRole ? 'protagonist' : 'normal', engine: 'fish', voice: '', model: '', language: '', card: key, cards: [key] }));
                changed = true;
            }
        }
        if (changed) {
            next.xeno = syncXenoWithRoutes(next.xeno, cardRoutes(next.routes, key), key);
            this.save(next);
            this.emit('xeno', { xeno: clone(this.cardState().xeno) });
            this.persistActiveChatXeno().catch(() => {});
        }
        return changed;
    }
    /** Contacts of the card open now (all of them when 分区 is off). */
    contacts() { return chatContacts(this.cardState(), this.here()); }
    /** Who 论坛 and 朋友圈 write about. With 分区 on: the open card's own people (its characters, roles met in its
     *  story or added to it, contacts added under it), not the roles no story has met yet, which can be added from
     *  联系人 →「＋」. All contacts when that leaves no one. */
    crowd() {
        const here = this.here(), all = this.contacts();
        if (!here) return all;
        const own = all.filter(c => c.source === 'manual' || (here.members || []).includes(c.name) || this.routesHere(here.key).some(r => r.name === c.name));
        return own.length ? own : all;
    }
    /** Phone chats of the card open now. */
    async threads() { const here = this.here(); return (await this.chats.list()).filter(t => inSpace(t, here)
        && (this.activeChatKey ? t.storyChatKey === this.activeChatKey : !t.storyChatKey)); }
    /** Removes what was made under the open card (or everything, with 分区 off). */
    async clearHere(list, remove, clearAll) {
        const here = this.here();
        if (!here) return clearAll();
        const mine = (await list()).filter(x => x.space === here.key);
        for (const x of mine) await remove(x.id);
        return mine.length;
    }
    hotId() { const key = this.spaceKey(); return key ? 'forum-hot:' + key : 'forum-hot'; }

    // ---------- 论坛 ----------
    /** Runs a change to an app's documents and tells the phone ('forum' or 'peek'). */
    async appsMutate(type, task) {
        this.assertOpen();
        const result = await task();
        this.emit(type, {});
        return result;
    }
    /** New posts from the board (characters and strangers), with made-up likes and 热度; the oldest go past the limit. */
    async addForumPosts(posts, { source = 'auto', space = this.cardKey() } = {}) {
        // The first post the model wrote is shown on top (newest first).
        const now = Date.now(), id = () => crypto.randomUUID();
        const docs = posts.map((p, i) => cleanForumPost({ ...p, source, space, ...(source === 'me' ? { likes: 0, heat: 1 } : startingHeat(p)) }, id(), now - i * 10, id));
        return this.appsMutate('forum', () => this.apps.put(docs, { keep: FORUM_LIMITS.posts }));
    }
    /** id: the 热搜 of the card the request was made for (hotId() when it was asked). */
    async setForumHot(topics, id = this.hotId()) {
        const list = [...new Set((topics || []).map(t => String(t).trim().slice(0, 40)).filter(Boolean))].slice(0, FORUM_LIMITS.hot);
        if (!list.length) return [];
        await this.appsMutate('forum', () => this.apps.put([{ id, kind: 'forum-hot', at: Date.now(), topics: list }]));
        return list;
    }
    /** Replies added under a post; each one makes it a little hotter. */
    async addForumReplies(postId, replies) {
        const now = Date.now();
        return this.appsMutate('forum', () => this.apps.change(postId, post => {
            if (post.kind !== 'forum') throw Error('这个帖子已经不在了');
            replies.forEach((r, i) => post.replies.push(cleanForumReply(r, crypto.randomUUID(), now + i)));
            post.replies = post.replies.slice(-FORUM_LIMITS.replies);
            post.heat += replies.length * (20 + Math.round(Math.random() * 80));
            post.likes += replies.filter(r => r.from !== 'me').length ? Math.round(Math.random() * 6) : 0;
        }));
    }
    // ---------- 查手机 ----------
    /** A character's phone as the model made it up; replaces the earlier one of the same person. space: the card it was
     *  looked at under (spaceKey() when the look began; the tavern may have moved to another card while it was written). */
    peekScope() { return {space: this.cardKey(), chatKey: this.activeChatKey || ''}; }
    async listPeeks(scope = this.peekScope()) {
        if (!scope.chatKey) return [];
        return (await this.apps.list('peek')).filter(doc => (doc.chatKey || '') === scope.chatKey && (doc.space || '') === scope.space);
    }
    async getPeek(name, scope = this.peekScope()) {
        if (!scope.chatKey) return null;
        const doc = await this.apps.get(peekId(name, scope.space, scope.chatKey));
        return doc && (doc.chatKey || '') === scope.chatKey && (doc.space || '') === scope.space ? doc : null;
    }
    async savePeek(snapshot, scope = this.peekScope()) {
        if (!scope.chatKey) throw Error('请先打开角色卡的聊天，再查手机');
        if (this.deletedXenoChats?.has(scope.chatKey)) throw Error('原聊天已删除，查手机结果没有保存');
        const doc = cleanPeek({...snapshot, ...scope}, Date.now());
        const saved = (await this.appsMutate('peek', () => this.apps.put([doc])))[0];
        if (this.deletedXenoChats?.has(scope.chatKey)) { await this.apps.remove(doc.id); throw Error('原聊天已删除，查手机结果没有保存'); }
        if (scope.chatKey) await this.persistActiveChatXeno(scope.chatKey);
        return saved;
    }
    async deletePeek(name) {
        const scope = this.peekScope();
        await this.appsMutate('peek', () => this.apps.remove(peekId(name, scope.space, scope.chatKey)));
        if (scope.chatKey) await this.persistActiveChatXeno(scope.chatKey);
        return true;
    }

    /** Runs a change to the moments and tells the phone. */
    async momentsMutate(task) {
        this.assertOpen();
        const result = await task();
        this.emit('moments', {});
        return result;
    }
    async chatMutate(threadId, task, {allowOtherChat = false} = {}) {
        this.assertOpen();
        const thread = threadId ? await (allowOtherChat ? this.chats.get(threadId) : this.soulThread(threadId)) : null;
        const scope = thread?.storyChatKey || this.activeChatKey;
        const result = await task();
        if (scope) await this.persistActiveChatXeno(scope);
        this.emit('chat', { threadId });
        return result;
    }
    // ---------- 删好友 ----------
    /** The private chat with `name` on this card (made when there is none yet). */
    async dmThread(name) {
        const here = currentDm(await this.threads(), name);
        return here || this.chats.create({ type: 'dm', members: [name], space: this.cardKey(), storyChatKey: this.activeChatKey });
    }
    /** The user deletes a contact: the chat is put away (kept), and what they send meanwhile becomes 好友申请. */
    async unfriend(name) {
        this.assertOpen();
        if (!this.contacts().some(c => c.name === name)) throw Error(`联系人里没有「${name}」`);
        const thread = await this.dmThread(name);
        const saved = await this.chats.update(thread.id, { friend: { by: 'me', at: Date.now(), requests: [] }, pinned: false });
        this.emit('chat', { threadId: thread.id, friend: true });
        return saved;
    }
    /** Adds a deleted contact back: the chat comes back, with the 好友申请 they sent in it. */
    async refriend(threadId) {
        this.assertOpen();
        const thread = await this.chats.get(threadId);
        if (thread?.friend?.by !== 'me') throw Error('TA 已经是你的好友了');
        const name = thread.members[0], requests = thread.friend.requests || [];
        await this.chats.append(threadId, [{ from: 'me', kind: 'system', text: `你已添加了${name}，现在可以开始聊天了` }, ...requests.map(r => ({ from: name, kind: 'text', text: r.text }))], { read: true });
        const saved = await this.chats.update(threadId, { friend: null });
        this.emit('chat', { threadId, friend: true });
        return saved;
    }
    /** What a deleted contact sends arrives as 好友申请 (kept until the user adds them back). */
    async friendRequest(threadId, texts) {
        this.assertOpen();
        const saved = await this.chats.addRequest(threadId, texts);
        this.emit('chat', { threadId, friend: true, request: true });
        return saved;
    }
    /** The user's messages to someone who deleted them: sent, then refused with the usual note. */
    async appendChat(id, messages, options) {
        const thread = await this.chats.get(id);
        let saved = await this.chats.append(id, messages, options);
        if (thread?.friend?.by === 'them' && messages.some(m => m?.from === 'me' && m.kind !== 'system')) {
            const name = thread.members[0];
            saved = await this.chats.append(id, [{ from: 'me', kind: 'system', text: `消息已发出，但被对方拒收了。${name}开启了好友验证，你还不是TA的好友。请先发送好友申请，对方通过后才能聊天。` }], { read: true });
        }
        this.emit('chat', { threadId: id });
        return saved;
    }
    /** Plays one voice message through the normal player (cache, favourites and the island all work). */
    speak(line) {
        const lines = (Array.isArray(line) ? line : [line]).filter(l => l?.role && l.text);
        if (!lines.length) throw Error('这条语音没有内容');
        return this.player.start(lines.map(l => ({ role: l.role, emotion: l.emotion || 'calm', text: l.text, translation: l.translation || '' })), () => !this.closed);
    }
    // Match the avatar references that #forgetPhotos can clear, including Soul's chat avatars.
    // Discovery thumbnails alone are not avatar bindings.
    #protectedPhotoIds() {
        const used = new Set(vnPhotoBindings(this.settings.xeno).keys());
        for (const avatar of Object.values(this.settings.chat.avatars)) {
            if (avatar.kind === 'photo') used.add(avatar.photoId);
        }
        const keepSoul = session => {
            if (session?.profile?.photoId) used.add(session.profile.photoId);
            for (const person of session?.candidates || []) {
                if (person.accepted && person.photoId) used.add(person.photoId);
            }
        };
        keepSoul(this.soulSession);
        for (const template of this.settings.soul.templates) keepSoul(template);
        for (const [key, record] of this.xenoChatRecords) {
            if (key !== this.activeChatKey) keepSoul(record.soul);
        }
        return used;
    }
    removablePhotoIds(ids) {
        const used = this.#protectedPhotoIds();
        return ids.filter(id => !used.has(id));
    }
    /**
     * Album photos the phone drew, by where they were drawn (told apart by the name generateImage gives them):
     * {count, bytes, ids, sources: {draw|chat|peek|moments: {label, count, bytes, ids}}}. Imported photos are not here.
     */
    async generatedPhotos() {
        const rows = await this.library.listPhotos(), sources = {}, all = [];
        const used = this.#protectedPhotoIds();
        for (const [key, label, pattern] of DRAWN_SOURCES) {
            const mine = rows.filter(row => pattern.test(row.name || ''));
            sources[key] = { label, count: mine.length, bytes: mine.reduce((n, row) => n + (row.size || 0), 0),
                ids: mine.map(row => row.id), protectedCount: mine.filter(row=>used.has(row.id)).length };
            all.push(...mine);
        }
        return { count: all.length, bytes: all.reduce((n, row) => n + (row.size || 0), 0), ids: all.map(row => row.id), sources };
    }
    /**
     * Deletes the drawn photos of the given sources (all when none are given). Whatever showed them lets go: a 朋友圈
     * post's picture and a 查手机 photo can be drawn again. Bound avatars and portraits are kept.
     */
    async deleteGeneratedPhotos(sources = null) {
        const found = await this.generatedPhotos();
        const keys = Array.isArray(sources) && sources.length ? sources.filter(k => found.sources[k]) : Object.keys(found.sources);
        return this.deletePhotos(keys.flatMap(k=>found.sources[k].ids));
    }
    async #forgetPhotos(gone) {
        const affected = new Set();
        const next = this.getState(), avatars = { ...next.chat.avatars };
        let changed = false;
        for (const [key, a] of Object.entries(avatars)) if (a.kind === 'photo' && gone.has(a.photoId)) { delete avatars[key]; changed = true; }
        if (gone.has(next.chat.profile.backgroundPhoto)) { next.chat.profile = { ...next.chat.profile, backgroundPhoto: '' }; changed = true; }
        const sprites = (next.xeno.vnSprites || []).map(row=>normalizeVnPortrait({...row,
            photo:gone.has(row.photo) ? '' : row.photo,
            variants:row.variants.filter(variant=>!gone.has(variant.photo))})).filter(Boolean);
        if (JSON.stringify(sprites)!==JSON.stringify(next.xeno.vnSprites || [])) {
            next.xeno.vnSprites = sprites;
            changed = true;
        }
        for (const template of next.soul?.templates || []) if (forgetSoulPhotos(template,gone)) changed = true;
        if (changed) { next.chat.avatars = avatars; this.save(next); }
        if (forgetSoulPhotos(this.soulSession,gone)) {
            affected.add(this.activeChatKey);
            this.emit('soul',{});
        }
        for (const [key,record] of this.xenoChatRecords) {
            if (key !== this.activeChatKey && forgetSoulPhotos(record.soul,gone)) {
                record.updatedAt = Date.now();
                affected.add(key);
            }
        }
        let posts = 0;
        for (const post of await this.moments.list()) {
            if (![post.photoId, ...(post.imageVersions || [])].some(id => gone.has(id))) continue;
            const imageVersions = [...new Set([...(post.imageVersions || []), post.photoId].filter(id => id && !gone.has(id)))];
            const photoId = gone.has(post.photoId) ? imageVersions.at(-1) || '' : post.photoId;
            await this.moments.setImage(post.id, photoId ? { photoId, imageVersions } : post.imageTags ? { photoId: '', imageVersions, imageState: 'failed', imageNote: '配图已清理' } : { photoId: '', imageVersions });
            posts++;
        }
        if (posts) this.emit('moments', {});
        // Photos in the phone chats: a drawn one can be drawn again; one of the album goes back to its words.
        for (const thread of await this.chats.photoThreads(gone,{forget:true})) {
            if (thread.storyChatKey) affected.add(thread.storyChatKey);
            this.emit('chat',{threadId:thread.id});
        }
        const snaps = (await this.apps.list('peek')).filter(doc => [...(doc.photos || []), doc.wallpaper].some(p => p && gone.has(p.photoId)));
        const strip = p => { if (!p || !gone.has(p.photoId)) return p; const { photoId, state, note, ...rest } = p; return rest; };
        for (const doc of snaps) if (doc.chatKey) affected.add(doc.chatKey);
        if (snaps.length) await this.appsMutate('peek', () => this.apps.put(snaps.map(doc => ({ ...doc, photos: (doc.photos || []).map(strip), ...(doc.wallpaper ? { wallpaper: strip(doc.wallpaper) } : {}) }))));
        for (const key of affected) if (key) await this.persistActiveChatXeno(key);
    }
    /** The shared cloud queue from the drawing settings, or null when it is off or incomplete. */
    cloudQueue() {
        const c = this.settings.draw.queue.cloud;
        if (!c.enabled || !c.url) return null;
        if (c.kind === 'keyhash') {
            if (!(this.cloud instanceof KeyHashQueue) || !this.cloud.matches(c)) this.cloud = new KeyHashQueue(c, { keyHash: () => this.naiKeyHash() });
            return this.cloud;
        }
        if (!validRoom(c.room)) return null;
        if (!(this.cloud instanceof CloudQueue) || !this.cloud.matches(c)) this.cloud = new CloudQueue(c);
        return this.cloud;
    }
    /** SHA-256 of the NovelAI key, for queues that group people by key. Cached per key. */
    async naiKeyHash() {
        const key = this.novelai.key;
        if (!key) return '';
        if (this.keyHashFor !== key) { this.keyHashValue = await sha256Hex(key); this.keyHashFor = key; }
        return this.keyHashValue;
    }
    /** Checks the cloud queue address and room: {ok, length, holder} or {ok: false, message}. */
    async testCloudQueue(value) {
        const c = { ...this.settings.draw.queue.cloud, ...clone(value || {}) };
        try {
            const queue = c.kind === 'keyhash' ? new KeyHashQueue(c, { keyHash: () => this.naiKeyHash() }) : new CloudQueue(c);
            const s = await queue.status();
            return { ok: true, length: s.length, holder: s.holder, cooldown: s.cooldown };
        }
        catch (error) { return { ok: false, message: error.message }; }
    }
    async base64(blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer()); let text = '';
        for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(text);
    }
    /** Keeps a reference audio (Fish) or clone sample (MiMo). wav: MiMo takes only mp3 and wav, so anything else
     *  (an iPhone recording is m4a) is decoded here and kept as a mono wav. */
    async reference(file, { wav = false } = {}) {
        const plain = /wav|wave|mpeg|mp3/i.test(file?.type || '') || /\.(wav|mp3)$/i.test(file?.name || '');
        if (wav && file && !plain) {
            let samples;
            try { samples = await decodeMono(globalThis, file, 24000); } catch { throw Error('这个音频读不出来，请换成 mp3 或 wav'); }
            file = new File([encodeWav(samples, 24000)], String(file.name || '样本').replace(/\.[^.]+$/, '') + '.wav', { type: 'audio/wav' });
        }
        const record = await this.library.saveReference({ name: file?.name || '参考音频', blob: file });
        const audio = await this.base64(file);
        this.assertOpen();
        this.providers.references.set(record.id, audio);
        return record.id;
    }
    async deleteReference(id) {
        const next = this.getState();
        next.connections.fish.params.references = next.connections.fish.params.references.filter(reference => reference.audio !== id);
        next.connections.mimo.params.samples = next.connections.mimo.params.samples.filter(sample => sample.audio !== id);
        this.save(next); await this.library.deleteReference(id); this.providers.references.delete(id);
    }
    getEngineSchema(engine, connection = this.settings.connections[engine]) {
        engineCheck(engine); modelCheck(engine, connection.model);
        const current = clone(connection); TTSParameters.normalize(engine, current);
        const catalog = clone(TTSParameters.catalogs[engine]);
        if (engine === 'fish' && fishSubscription(current)) {
            const props = this.providers.fish.tools?.get('text_to_speech')?.inputSchema?.properties || {};
            const model = props.model || props.model_id;
            return {engine, ...catalog, connection: current, groups: [], source: 'https://docs.fish.audio/overview/mcp',
                models: catalog.models.map(id => ({id, title: id === MCP_MODEL ? '官方 MCP 默认模型' : id,
                    supported: id === MCP_MODEL || !!model && (!model.enum || model.enum.includes(id)),
                    reason: '须由登录后发现的官方工具确认支持'})),
                modelNote: '默认模型由官方 MCP 决定；角色单独指定的模型须符合工具参数。参考音频和原 API 参数不发送。',
                tags: TTSParameters.tags('fish', current.model), sounds: [], sourceDate: '2026-11-11',
                tagNote: '正文演技标签原样发送。台词中的“语速,表现力”仅在官方工具声明对应字段时发送；未开放时自动忽略数值参数。'};
        }
        if (engine === 'fish') catalog.models = catalog.models.filter(id => id !== MCP_MODEL);
        catalog.models = catalog.models.map(id => ({ id, supported: true, reason: '' }));
        // Models only on Fish's own /v1/tts: without a relay they go through the tavern's proxy, which must be on.
        const native = engine === 'fish' && TTSParameters.fishBase(current) === FISH_API ? catalog.models.filter(m => TTSParameters.fishNative({ ...current, model: m.id })).map(m => m.id) : [];
        catalog.modelNote = native.length && tauriTavern() ? `${native.join('、')} 现在只在 Fish 自己的接口上，网页不能直接调用。TauriTavern 现在还没有酒馆的转发功能，要在下面的「中转」里填一个 Fish 格式的中转才能用这个模型；TauriTavern 以后加上转发，或者 Fish 把它放进网页能用的接口，就不用中转了。` : native.length ? `${native.join('、')} 现在只在 Fish 自己的接口上，网页不能直接调用，要借酒馆转发：在酒馆的 config.yaml 里把 enableCorsProxy 改成 true，然后重启酒馆（用中转的不用改）。Fish 把它放进网页能用的接口以后会自动直连。` : '';
        catalog.groups = catalog.groups.map(group => ({ ...group, fields: group.fields.map(field => ({
            ...field, ...(field.type === 'select' ? { options: TTSParameters.allowed(engine, field, current) } : {}),
            unavailable: TTSParameters.unavailable(engine, field, current),
            ...(field.key === 'references' ? { help: '参考音频保存在当前浏览器，按酒馆账户隔离。' } : {}),
            ...(field.key === 'samples' ? { help: '上传 mp3 或 wav（编码后不超过 10 MB），起个名字，角色的音色填这个名字。保存在当前浏览器，按酒馆账户隔离。' } : {}),
        })) }));
        return { engine, ...catalog, connection: current, tags: TTSParameters.tags(engine, current.model), tagNote: TTSParameters.tagNote(engine, current.model), sounds: current.model === 's1' && engine === 'fish' ? [...TTSParameters.vocab.FISH_S1_TONES, ...TTSParameters.vocab.FISH_S1_SOUNDS] : [], sourceDate: engine==='doubao'?'2026-10-18':'2026-09-30' };
    }
    audioInfo(audio) {
        return { key: audio.key, line: clone(audio.line), route: clone(audio.route), bytes: audio.blob.size, fromCache: audio.fromCache };
    }
    /** The audio of a favorite ({favorite: id}), a cached line ({key}) or a line as spoken now ({line}), with a file name. */
    async audioFile({ favorite, key, line } = {}) {
        this.assertOpen();
        if (favorite) {
            const row = await this.library.getFavorite(favorite);
            if (!row?.blob) throw Error('这段收藏已经不在了');
            return { blob: row.blob, name: audioName(row.role, row.translation || row.text) };
        }
        if (!key && line) key = await this.player.lineKey(line);
        const prepared = key && this.prepared?.key === key ? this.prepared : null;
        const record = prepared || !key ? null : await this.cache.getRecord(key);
        const blob = prepared?.blob || record?.blob;
        if (!blob?.size) throw Error('这句还没有生成语音，先播放一次再下载');
        const said = prepared?.line || record?.metadata?.line || line || {};
        return { blob, name: audioName(said.role, said.translation || said.text) };
    }
    async favoriteAudio(key) {
        this.assertOpen();
        const prepared = this.prepared?.key === key ? this.prepared : null;
        const row = prepared ? null : await this.cache.getRecord(key);
        const blob = prepared?.blob || row?.blob;
        if (!blob) throw Error('音频已不在缓存中，请先手动播放一次');
        const line = prepared?.line || row?.metadata?.line || {};
        const route = prepared?.route || row?.metadata?.route || {};
        if (!route.engine) throw Error('旧版缓存缺少角色信息，请先手动播放这句台词再收藏');
        const favorite = await this.library.saveFavorite({ id: 'audio-' + key, requestKey: key, blob, role: line.role || route.name || '未标注角色', text: line.text || '旧版缓存音频', translation: line.translation || '', engine: route.engine || '', model: route.model || '', voice: route.voice || '' });
        this.emit('library', { collection: 'favorites' });
        return favorite;
    }
    /**
     * 自己的接口 → 试一试: one line said with the first voice of the settings being edited (saved or not), so the
     * address, the body and the answer can be checked before any role uses them. {voice, bytes, type}.
     */
    async customTest(connection) {
        this.assertOpen();
        this.player.stop('试一试自己的接口');
        const unlock = Promise.resolve(this.player.sink.unlock?.());
        const c = clone(connection || this.settings.connections.custom), voice = (c.params?.voices || []).find(v => String(v.name || '').trim());
        const lang = languageCode(this.settings.general.defaultLanguage || 'zh').split('-')[0] || 'zh';
        const text = ({ zh: '你好，这是一句试音。', ja: 'こんにちは、テストです。', en: 'Hello, this is a test.', ko: '안녕하세요, 테스트입니다.' })[lang] || '你好，这是一句试音。';
        const request = buildRequest('custom', c, { voice: voice ? String(voice.name).trim() : '', language: lang }, { text, emotion: '' });
        // A first line may load the voice's model: as long as a line in the story may take (two minutes).
        const [blob] = await Promise.all([this.providers.synthesize(request, new AbortController().signal), unlock]);
        this.assertOpen();
        this.player.playBlob(blob, { speaker: voice ? String(voice.name).trim() : '自己的接口', engine: 'custom', line: { role: voice ? String(voice.name).trim() : '', text, translation: '', emotion: '' } });
        return { voice: voice ? String(voice.name).trim() : '', bytes: blob.size, type: blob.type };
    }
    async playFavorite(id) {
        this.assertOpen();
        // Unlock is called during the original click, before the database await.
        this.player.stop('准备播放收藏');
        const unlock = Promise.resolve(this.player.sink.unlock());
        const epoch = this.player.epoch;
        const [favorite] = await Promise.all([this.library.getFavorite(id), unlock]);
        this.assertOpen();
        if (epoch !== this.player.epoch) return;
        if (!favorite) throw Error('收藏不存在');
        this.player.playBlob(favorite.blob, { speaker: favorite.role, engine: favorite.engine, requestKey: favorite.requestKey,
            line: { role: favorite.role, text: favorite.text, translation: favorite.translation, emotion: '' } });
    }
    audition(route) {
        const temporary = this.cardState();
        const raw = clone(route || {});
        if (!raw.name?.trim() || isPlaceholderRole(raw.name)) raw.name = '试听音色';
        route = normalizeRoute(raw);
        if (!route.voice?.trim()) throw Error('请先填写或选择音色 ID');
        route.name = route.name.trim();
        temporary.routes = temporary.routes.filter(row => row.name !== route.name); temporary.routes.push(route);
        const revision = this.revision;
        const langKey = languageCode(route.language || temporary.general.defaultLanguage) || String(route.language || '').trim().toLowerCase();
        const text = ({
            zh: '雨还没停，再坐一会儿吧。',
            yue: '雨仲未停，不如坐多一陣啦。',
            en: 'The rain has not stopped. Stay a little longer.',
            ja: '雨はまだ止んでいません。もう少しここにいましょう。',
            ko: '비가 아직 그치지 않았어요. 조금만 더 같이 있어요.',
            fr: 'La pluie ne s’est pas arrêtée, reste encore un peu.',
            de: 'Der Regen hat noch nicht aufgehört, bleib noch ein wenig.',
            es: 'La lluvia aún no ha parado, quédate un poco más.',
            ru: 'Дождь ещё не закончился, посиди ещё немного.'
        })[langKey] || '雨还没停，再坐一会儿吧。';
        this.player.start([{ role: route.name, emotion: 'calm', text, translation: '' }], () => !this.closed && revision === this.revision, temporary);
    }
    async clearCache() {
        this.player.stop('缓存已清理'); this.prepared = null;
        await this.cache.clear(); this.assertOpen(); this.player.played.clear();
        this.emit('library', { collection: 'cache' }); return this.cache.stats();
    }
    async getPhone() { return { ...await this.library.getPhone(), theme: this.settings.theme }; }
    async savePhone(patch) {
        const { theme, ...local } = clone(patch);
        if (theme !== undefined && !['system', 'light', 'dark'].includes(theme)) throw Error('主题无效');
        const phone = await this.library.savePhone(local);
        if (theme !== undefined) this.save({ ...this.getState(), theme });
        this.assertOpen();
        this.player.setVolume(phone.volume);
        this.emit('phone', { preferences: { ...phone, theme: this.settings.theme } });
        return { ...phone, theme: this.settings.theme };
    }
    #queuePhotoChange(work) {
        const pending = (this.photoChanges || Promise.resolve()).then(work);
        this.photoChanges = pending.then(()=>{},()=>{});
        return pending;
    }
    portraitPhotoUsage(id,used=vnPhotoBindings(this.settings.xeno)) {
        const bindings = used.get(String(id)) || [];
        return {labels:bindings.map(({card,name,wardrobe,label})=>[name,wardrobe,label,card!==this.cardKey() ? '其他角色卡' : ''].filter(Boolean).join(' · ')),
            confirmation:bindings.length ? JSON.stringify(bindings.map(row=>JSON.stringify(row)).sort()) : ''};
    }
    async photoUsage(id) {
        const {labels,confirmation} = this.portraitPhotoUsage(id);
        const uses = new Set(labels.map(label=>'立绘 · '+label));
        const phone = await this.getPhone();
        if (phone.wallpaper?.photoId===id) uses.add('手机壁纸');
        for (const [app,icon] of Object.entries(phone.icons || {})) if (icon.photoId===id) uses.add('图标 · '+app);
        for (const [name,a] of Object.entries(this.settings.chat.avatars)) if (a.photoId===id) uses.add('头像 · '+name);
        if (this.settings.chat.profile.backgroundPhoto===id) uses.add('朋友圈背景');
        const includes = row=>row.photoId===id || row.imageVersions?.includes(id);
        for (const post of await this.moments.list()) if (includes(post)) uses.add(inMomentChat(this,post) ? '朋友圈 · '+[post.author,post.text?.slice(0,25)].filter(Boolean).join(' ') : '朋友圈（其他聊天）');
        for (const thread of await this.chats.photoThreads([id])) {
            uses.add('私聊或群聊 · '+(thread.name || thread.members.join('、'))+(thread.storyChatKey!==this.activeChatKey?'（其他聊天）':''));
        }
        for (const doc of await this.apps.list('peek')) if ([...(doc.photos || []),doc.wallpaper].some(p=>p?.photoId===id)) uses.add('查手机 · '+(doc.name || doc.owner || '照片或壁纸'));
        const sessions = (await this.apps.list('xeno-chat')).filter(r=>r.chatKey!==this.activeChatKey).map(r=>r.soul);
        for (const session of [this.soulSession,...sessions,...(this.settings.soul.templates || [])]) {
            if (session?.profile?.photoId===id) uses.add('Soul 公开主页 · '+(session.profile.nickname || '我'));
            for (const person of session?.candidates || []) if (person.photoId===id) uses.add('Soul · '+person.name);
        }
        return {labels:[...uses],confirmation};
    }
    bindVnPhoto(payload) {
        const input = clone(payload || {});
        return this.#queuePhotoChange(async()=>{
            this.assertOpen();
            if (input.photo && !(await this.library.getPhoto(input.photo))?.blob) throw Error('相册中的图片已不存在，请重新选图');
            return this.xenoAct('setVnSprite',input);
        });
    }
    /** Recheck bulk protection inside the queue. Single deletion confirms current portrait bindings. */
    deletePhotos(ids,{single=false,confirmation=''}={}) {
        const wanted = [...new Set((Array.isArray(ids) ? ids : [ids]).map(String).filter(Boolean))];
        return this.#queuePhotoChange(async()=>{
            this.assertOpen();
            if (single && this.portraitPhotoUsage(wanted[0]).confirmation!==confirmation) {
                throw Error('照片的立绘绑定需要确认，请在相册中查看后重新删除');
            }
            const gone = new Set();
            try {
                if (this.library.deletePhotos && wanted.length) {
                    const targets = single ? wanted : this.removablePhotoIds(wanted);
                    if (!targets.length) return 0;
                    for (const id of await this.library.deletePhotos(targets)) gone.add(id);
                } else for (const id of wanted) {
                    if (!single && this.#protectedPhotoIds().has(id)) continue;
                    if (await this.library.deletePhoto(id)) gone.add(id);
                }
            } finally {
                if (gone.size) {
                    this.noteGone('photos',[...gone]);
                    await this.#forgetPhotos(gone);
                    this.emit('library',{collection:'photos'});
                    this.emit('phone',{preferences:await this.getPhone()});
                }
            }
            return gone.size;
        });
    }
    async mutateLibrary(collection, method, ...args) {
        const result = await this.library[method](...args.map(clone));
        if (method === 'deleteNote') this.noteGone('notes', [args[0]]);
        if (method === 'deletePhoto') this.noteGone('photos', [args[0]]);
        this.emit('library', { collection });
        if (method === 'deletePhoto') this.emit('phone', { preferences: await this.getPhone() });
        return result;
    }
    reportDiagnostic(source, detail, level = 'error') {
        if (this.closed) return;
        const value = detail && typeof detail.message === 'string' ? {message: detail.message, stack: detail.stack, name: detail.name, ...detail} : detail;
        const safe = this.requestLog.clean(value), name = String(source || '小手机').slice(0, 80);
        const signature = JSON.stringify([name, level, safe]);
        const now = Date.now();
        if (this.lastDiagnostic?.signature === signature && now - this.lastDiagnostic.at < 1500) return;
        this.lastDiagnostic = {signature, at: now};
        const id = this.requestLog.add(name, safe, ['info','warn','error'].includes(level) ? level : 'error');
        this.requestLog.finish(id, {recorded: true});
    }
    api({publicMomentsOnly = false} = {}) {
        const methods = {
            reportDiagnostic: (source, detail, level) => this.reportDiagnostic(source, detail, level),
            getRequestLogs: () => this.requestLog.list(), clearRequestLogs: () => this.requestLog.clear(),
            /** 系统提示词: one block as the user changed it ({enabled?, parts: {key: text}}), or null for the shipped one. */
            savePromptRule: (id, rule) => {
                const block = PROMPT_BLOCKS.find(b => b.id === id);
                if (!block && id !== 'legacy') throw Error('未知提示词');
                const next = this.getState(); next.promptRules = {...next.promptRules};
                if (rule === null) delete next.promptRules[id];
                else if (!rule || typeof rule !== 'object') throw Error('提示词格式无效');
                else next.promptRules[id] = clone(rule);
                next.promptRules = normalizePromptRules(next.promptRules);
                this.save(next);
            },
            getState: () => this.cardState(), getSnapshot: () => ({ state: this.cardState(), revision: this.revision }), save: (next, revision) => this.save(next, revision),
            updateGeneral: patch => this.updateGeneral(patch), saveNarration: patch => this.saveNarration(patch), saveRoute: route => this.saveRoute(route), saveVoicePool: list => this.saveVoicePool(clone(list)), deleteRoute: id => this.deleteRoute(id),
            switchRouteEngine, cleanAliases, validRoleName: name => typeof name === 'string' && !!name.trim() && !isPlaceholderRole(name),
            saveConnection: (engine, patch) => this.saveConnection(engine, patch),
            fishStatus: () => ({...this.providers.fish.oauth.status(), nativeRequired: !!this.providers.fish.native, nativeAvailable: !!this.providers.fish.native?.available, nativeRegistered: !!this.providers.fish.native?.registered}),
            fishConnectHost: async () => {
                this.assertOpen();
                if (!this.providers.fish.native) throw Error('当前宿主不需要接入 TT MCP');
                const result = await this.providers.fish.native.connect();
                this.providers.fish.reset(); this.balances.delete('fish');
                this.emit('balance', {engine: 'fish', stale: true}); return result;
            },
            savedKeyCount: () => [...this.keyStore.load().values()].filter(Boolean).length,
            fishLogin: () => { this.assertOpen(); return this.providers.fish.oauth.beginLogin(); },
            fishFinishLogin: url => { this.assertOpen(); return this.providers.fish.oauth.finishLogin(url); },
            fishDisconnect: async () => {
                this.player.stop('Fish 账户已断开'); let failure;
                try { await this.providers.fish.native?.disconnect(); }
                catch (error) { failure = this.providers.fish.native.clean(error.message, {headers: {}}); }
                await this.providers.fish.oauth.disconnect(); this.providers.fish.reset();
                if (failure) throw Error('本地授权已断开，但 TT Fish 服务未能清理，请在 TT MCP 管理器中手动暂停并清除授权：' + failure);
            },
            fishInformation: refresh => this.providers.fish.information(refresh),
            fishClearUnknown: () => this.providers.fish.clearUnknown(),
            savePreset: preset => this.savePreset(preset), deletePreset: id => this.deletePreset(id), selectPreset: id => this.selectPreset(id),
            validatePreset: preset => { try { validatePreset(preset); return ''; } catch (error) { return message(error); } },
            previewPrompt: preset => this.previewPrompt(preset), promptPlan: () => { const s = this.cardState(); return clone(promptPlan(s, modelRules(s))); }, parse: text => this.parse(text),
            voiceBalance: (engine, refresh) => this.voiceBalance(engine, refresh), keyStatus: engine => this.keyStatus(engine), keyHint: engine => this.keyHint(engine), keyPool: engine => this.keyPool(engine), keyList: engine => this.keyList(engine), addKeys: (engine, value) => this.addKeys(engine, value), removeKey: (engine, index) => this.removeKey(engine, index), useKey: (engine, index) => this.useKey(engine, index), setKey: (engine, key) => this.setKey(engine, key), clearKey: engine => this.clearKey(engine),
            saveDraw: patch => this.saveDraw(patch), saveStyle: style => this.saveStyle(style), deleteStyle: id => this.deleteStyle(id),
            imageConnectionList: engine => this.imageConnectionList(engine), saveImageConnection: (engine, patch) => this.saveImageConnection(engine, patch), selectImageConnection: (engine, id) => this.selectImageConnection(engine, id), deleteImageConnection: (engine, id) => this.deleteImageConnection(engine, id),
            drawReady: () => this.drawReady(), drawMissing: () => this.drawMissing(), paidPrompt: () => this.paidPrompt(), comfyCatalog: url => this.comfyCatalog(url), comfyClips: options => this.comfyClips(options), comfyWorkflows: () => this.comfyWorkflows(), comfyWorkflow: name => this.comfyWorkflow(name),
            saveComfyWorkflow: patch => this.saveComfyWorkflow(patch), selectComfyWorkflow: id => this.selectComfyWorkflow(id), deleteComfyWorkflow: id => this.deleteComfyWorkflow(id),
            comfyLoraInfo: () => this.comfyLoraInfo(), editComfyLoras: change => this.editComfyLoras(clone(change || {})), restoreComfyWorkflow: () => this.restoreComfyWorkflow(),
            comfyLoras: options => this.comfyLoras(options),
            saveDrawPreset: preset => this.saveDrawPreset(preset), deleteDrawPreset: id => this.deleteDrawPreset(id), previewDrawPrompt: preset => this.previewDrawPrompt(preset),
            naiSubscription: refresh => this.naiSubscription(refresh), naiProbe: () => this.naiProbe(), fishCatalog: () => this.providers.fishCatalog(), fishProbe: () => { this.assertOpen(); keyCheck('fish'); return this.providers.probeFish(clone(this.settings.connections.fish)); },
            listVibes: () => this.listVibes(), compactVibes: () => this.compactVibes(), importVibes: (files, options) => this.importVibes(files, clone(options || {})), updateVibe: (id, patch) => this.updateVibe(id, clone(patch || {})), deleteVibe: id => this.deleteVibe(id), deleteVibes: ids => this.deleteVibes([...(ids || [])]), exportVibes: target => this.exportVibes(clone(target || {})), vibePlan: model => clone(this.vibePlan(model || this.settings.draw.params.model)), drawQuote: (params, extra) => this.drawQuote(params, extra), naiTool: input => this.naiTool(clone(input || {})),
            generateImage: input => this.generateImage(input).then(({ blob, ...result }) => result),
            drawQueue: () => this.drawQueue.list(), cancelDraw: key => this.drawQueue.cancel(key), cancelAllDraws: () => this.drawQueue.cancelAll(),
            cloudQueueError: () => this.drawQueue.remoteError, testCloudQueue: value => this.testCloudQueue(value), newRoomCode: () => newRoomCode(),
            reference: (file, options) => this.reference(file, clone(options || {})), listReferences: () => this.library.listReferences(), deleteReference: id => this.deleteReference(id),
            voiceModels: (engine, connection) => this.providers.voiceModels(engine, connection || this.settings.connections[engine]),
            engineSchema: (engine, connection) => this.getEngineSchema(engine, connection),
            validateConnection: (engine, connection) => { try { modelCheck(engine, connection.model); return TTSParameters.validate(engine, connection); } catch (error) { return message(error); } },
            voices: (engine, connection, query) => { engineCheck(engine); return this.providers.voices(engine, connection || this.settings.connections[engine], query); },
            previewRequest: (engine, connection, route, line) => { const request = buildRequest(engine, connection || this.settings.connections[engine], route, line, this.providers.references); if (request.body.provider?.options?.['fish-audio']?.references) for (const ref of request.body.provider.options['fish-audio'].references) ref.audio = '[本地参考音频]'; if (request.body.audio?.voice?.startsWith?.('data:')) request.body.audio.voice = '[本地克隆样本：' + route.voice + ']'; return request; },
            status: () => this.player.snapshot(), subscribe: listener => this.subscribe(listener), levels: () => this.player.sink.levels(),
            pendingRole: () => this.player.pending, stop: () => this.player.stop(), toggle: () => this.player.toggle(), resume: () => this.player.continuePending(),
            audition: route => this.audition(route), customTest: connection => this.customTest(clone(connection || null)), lineState: line => this.player.lineState(line),
            setVolume: value => this.savePhone({ volume: value }), getVolume: () => this.player.getVolume(),
            cacheStats: () => this.cache.stats(), clearCache: () => this.clearCache(), listAudio: () => this.cache.list(),
            deleteAudio: async key => { if (this.player.requestKey === key) this.player.stop('音频已删除'); if (this.prepared?.key === key) this.prepared = null; await this.cache.remove(key); this.emit('library', { collection: 'cache' }); },
            latestAudio: () => this.prepared ? this.audioInfo(this.prepared) : null,
            favoriteAudio: key => this.favoriteAudio(key), audioFile: ref => this.audioFile(ref),
            backupParts: () => ({ ...BACKUP_PARTS }), exportBackup: (parts, version, options) => typeof version === 'object' && version ? this.exportBackup(parts, '', version) : this.exportBackup(parts, version, options || {}), inspectBackup: file => this.inspectBackup(file), importBackup: (file, options) => this.importBackup(file, options), listFavorites: query => this.library.listFavorites(query),
            getFavorite: id => this.library.getFavorite(id), playFavorite: id => this.playFavorite(id),
            deleteFavorite: id => this.mutateLibrary('favorites', 'deleteFavorite', id),
            listPhotos: () => this.library.listPhotos(), addPhoto: value => this.mutateLibrary('photos', 'addPhoto', value),
            getPhoto: id => this.library.getPhoto(id), portraitPhotoUsage: id => this.portraitPhotoUsage(id), photoUsage:id=>this.photoUsage(id),
            removablePhotoIds: ids => this.removablePhotoIds(ids),
            deletePhoto: (id,confirmation) => this.deletePhotos([id],{single:true,confirmation}).then(n=>n>0), deletePhotos: ids => this.deletePhotos(ids),
            listNotes: () => this.library.listNotes(), saveNote: value => this.mutateLibrary('notes', 'saveNote', value), deleteNote: id => this.mutateLibrary('notes', 'deleteNote', id),
            getPhone: () => this.getPhone(), savePhone: patch => this.savePhone(patch), libraryStats: () => this.library.stats(), storageBudget: () => this.budget.read(),
            generatedPhotos: () => this.generatedPhotos().then(({ count, bytes, sources }) => ({ count, bytes, sources: Object.fromEntries(Object.entries(sources).map(([k, { ids, ...rest }]) => [k, rest])) })), deleteGeneratedPhotos: sources => this.deleteGeneratedPhotos(sources),
            saveMoments: patch => this.saveMoments(clone(patch)), saveCalls: patch => this.saveCalls(clone(patch)),
            storyCompanionAvatar: async () => (await readCompanion(this.companionStore))?.avatar || null,
            storyCompanionProfile: () => readCompanion(this.companionStore),
            storyCompanionVoices: () => clone(this.settings.voicePool),
            saveStoryCompanion: (draft, revision) => saveCompanion(this.companionStore, draft, revision),
            saveAssistant: patch => this.saveAssistant(patch), assistantThreads: () => this.assistantThreads(), assistantThread: id => this.assistantThread(id),
            assistantOperations: async id => (await this.apps.list('assistant-task')).filter(task => task.threadId === id).map(task => ({turnId: task.turnId, operations: assistantOperations(task.calls)})),
            newAssistantThread: () => this.newAssistantThread(), appendAssistantMessage: (id, value, expectedLastId, expectedRevision) => this.appendAssistantMessage(id, value, expectedLastId, expectedRevision),
            renameAssistantThread: (id, title) => this.renameAssistantThread(id, title),
            editAssistantMessage: (id, mid, text, expectedText) => this.editAssistantMessage(id, mid, text, expectedText),
            deleteAssistantMessage: (id, mid) => this.deleteAssistantMessage(id, mid),
            selectAssistantVariant: (id, mid, selected) => this.selectAssistantVariant(id, mid, selected),
            deleteAssistantThread: id => this.deleteAssistantThread(id), clearAssistantThread: id => this.clearAssistantThread(id),
            assistantMemoryBook: id => this.assistantMemoryBook(id),
            assistantMemoryEdit: (id, nodeId, text) => {
                const value = String(text ?? '').trim();
                if (value.length < 2 || value.length > 6000) throw Error('记忆内容请填写 2–6000 个字符');
                return this.assistantMemoryRevise(id, book => { const node = book.nodes.find(n => n.id === nodeId); if (!node) throw Error('这条记忆已经不在了'); node.text = value; node.edited = true; return book; });
            },
            assistantMemoryRemove: (id, nodeId) => this.assistantMemoryRevise(id, book => removeNode(book, nodeId)),
            assistantMemoryForget: id => this.assistantMemoryForget(id),
            saveSounds: patch => this.saveSounds(clone(patch)), listSounds: () => this.listSounds(), soundBlob: id => this.soundBlob(id), addSounds: list => this.addSounds(list), updateSound: (id, patch) => this.updateSound(id, clone(patch || {})), deleteSounds: ids => this.deleteSounds([...(ids || [])]),
            packInfo: () => this.packInfo(), soundMissing: () => this.soundMissing(), dismissMissing: (type, name) => this.dismissMissing(type, name), generateSound: input => this.generateSound(clone(input || {})), exportSounds: (ids, name) => this.exportSounds(ids ? [...ids] : null, name), importSounds: (file, options) => this.importSounds(file, clone(options || {})),
            saveText: patch => this.saveText(clone(patch)), setTextKey: (id, key) => this.setTextKey(id, key), clearTextKey: id => this.clearTextKey(id), textKeyHint: id => this.textKeyHint(id), textModels: draft => this.textModels(clone(draft || {})), currentVertexSettings: () => vertexSettings(),
            syncStatus: () => this.syncStatus(), saveSync: patch => this.saveSync(clone(patch)), syncNow: () => this.syncNow().then(() => this.syncStatus()), clearSyncFiles: () => this.clearSyncFiles(),
            ...momentActions(this,publicMomentsOnly),
            listForum: async () => { const here = this.here(); return (await this.apps.list('forum')).filter(p => inSpace(p, here)); }, getForumPost: id => this.apps.get(id),
            forumHot: async () => (await this.apps.get(this.hotId()))?.topics || [],
            postForum: async ({ title = '', text = '' } = {}) => (await this.addForumPosts([{ author: 'me', title, text }], { source: 'me' }))[0],
            replyForum: async (id, { text, to } = {}) => { const post = await this.addForumReplies(id, [{ from: 'me', text, to }]); return { post, reply: post.replies.at(-1) }; },
            likeForum: (id, on = true) => this.appsMutate('forum', () => this.apps.change(id, post => { if (post.liked === !!on) return; post.liked = !!on; post.likes = Math.max(0, post.likes + (on ? 1 : -1)); })),
            deleteForumReply: (id, replyId) => this.appsMutate('forum', () => this.apps.change(id, post => { post.replies = post.replies.filter(r => r.id !== replyId); })),
            deleteForum: id => this.appsMutate('forum', () => this.apps.remove(id)),
            clearForum: () => this.appsMutate('forum', async () => { const n = await this.clearHere(() => this.apps.list('forum'), id => this.apps.remove(id), () => this.apps.clear('forum')); await this.apps.remove(this.hotId()); return n; }),
            // 查手机: the open card's snapshot of a person, else the shared one from before 分区.
            listPeeks: () => this.listPeeks(),
            getPeek: name => this.getPeek(name),
            deletePeek: name => this.deletePeek(name),
            /** 分区: the card open now ({key, name}) and whether 分区 is on. */
            phoneSpace: () => ({ ...clone(this.space), on: !!this.here() }),
            saveChatPreset: preset => this.saveChatPreset(preset), deleteChatPreset: id => this.deleteChatPreset(id), selectChatPreset: id => this.selectChatPreset(id),
            previewChatPrompt: preset => this.previewChatPrompt(preset), validateChatPreset: preset => { try { validateChatPreset(normalizeChatPreset(clone(preset))); return ''; } catch (error) { return message(error); } },
            saveChatOptions: patch => this.saveChatOptions(clone(patch)),
            wallet: () => this.wallet(), buyDecoration: (kind, key) => this.buyDecoration(kind, key), saveGift: gift => this.saveGift(gift), deleteGift: id => this.deleteGift(id),
            walletTopup: (amount, note) => this.walletTopup(amount, note),
            storyReport: () => this.storyReport(),
            statusChatKey: () => this.activeChatKey || '',
            statusVisit: () => storyVisit(this),
            cognitionEditScope: () => ({visit:storyVisit(this), swipe:this.xenoSwipeEpoch}),
            operationCount: () => this.operationCount(),
            reviewOperations: () => this.reviewOperations(),
            discardOperations: (review,key) => this.finishOperations(review,{remove:key}),
            characterStorage: () => ({database:databaseOn(this), error:this.characterDbError || ''}),
            switchCharacterStorage: async enabled => {
                // A local role pair cannot be represented in the other storage mode.
                if (enabled && this.settings.xeno.fusion?.conversions?.length) throw Error('请先在衣柜还原转化角色，再切换角色存储');
                if (enabled && this.settings.xeno.fusion?.pair) throw Error('请先正常分离，再切换角色存储');
                if (enabled && this.settings.xeno.possession.pair) throw Error('请先解除其他角色发动的附身，再切换角色存储');
                if (this.switchingCharacterStorage) throw Error('角色存储正在切换，请稍后重试');
                this.switchingCharacterStorage = true;
                try { return await switchCharacterDatabase(this,enabled); }
                finally { this.switchingCharacterStorage = false; }
            },
            saveXeno: patch => this.saveXeno(patch), xenoAct: (action, payload) => action==='setVnSprite' ? this.bindVnPhoto(payload) : this.xenoAct(action, payload), buyXenoItem: (itemId, options) => this.buyXenoItem(itemId, clone(options || {})),
            saveXenoPreset: preset => this.saveXenoPreset(preset), deleteXenoPreset: id => this.deleteXenoPreset(id), selectXenoPreset: id => this.selectXenoPreset(id), previewXenoPrompt: preset => this.previewXenoPrompt(preset),
            sendPaid: (threadId, message) => this.sendPaid(threadId, message), takeSent: (threadId, messageId, accept) => this.takeSent(threadId, messageId, accept !== false),
            shopCatalog: () => clone({ premium: PREMIUM, kinds: DECOR_KINDS, gifts: shopGifts(this.settings.chat.wallet), ledgerKinds: LEDGER_KINDS }), saveContact: contact => this.saveContact(contact), deleteContact: id => this.deleteContact(id), chatContacts: all => clone(all ? chatContacts(this.cardState()) : this.contacts()), addRoleContact: name => this.addRoleContact(name),
            listThreads: () => this.threads(), getThread: id => this.soulThread(id), chatUnread: async () => (await this.threads()).reduce((n, t) => n + (t.muted ? 0 : t.unread), 0),
            createThread: value => this.chatMutate(null, () => this.chats.create({ ...clone(value), space: this.cardKey(), storyChatKey: this.activeChatKey })),
            soulWardrobeNames: () => this.soulSession?.chatKey === this.activeChatKey ? (this.soulSession?.candidates || []).filter(p => p.accepted).map(p => [p.name, p.nickname]) : [],
            soulItemRedeemed: async (id, instanceId) => (await redeemedSkinKeys(this)).has(instanceKey(id, instanceId)),
            soulCanWear: (id, instanceId) => {
                if (!instanceId || this.soulNavigating || databaseOn(this)) return false;
                const xeno = this.settings.xeno;
                return !!soulWearId(xeno, xeno.items.find(i=>i.id===id && i.instanceId===instanceId));
            },
            quoteSoulRedemption: (itemId, instanceId) => quoteSoulRedemption(this, itemId, instanceId),
            openSoulCommissions: () => openSoulCommissions(this),
            getSoul: () => this.getSoul(), saveSoul: patch => this.saveSoul(clone(patch || {})),
            saveSoulProfile: (profile, options) => this.saveSoulProfile(clone(profile), clone(options || {})),
            soulClearHistory: () => this.soulClearHistory(), legacySoulThreads: () => this.legacySoulThreads(),
            importLegacySoulThread: (id, options) => this.importLegacySoulThread(id, clone(options || {})),
            updateThread: (id, patch) => this.chatMutate(id, () => this.chats.update(id, clone(patch))),
            deleteThread: id => this.chatMutate(id, async () => { const done = await this.chats.remove(id); this.noteGone('chats', [id]); await this.memoryForget(id).catch(() => {}); return done; }),
            // 记忆: what a chat remembers; a summary can be corrected or deleted (what it covered is used again).
            memoryBook: threadId => this.memoryBook(threadId),
            memoryEdit: (threadId, nodeId, text) => { const value = String(text ?? '').trim(); if (value.length < 2) throw Error('写点内容再保存'); return this.memoryChange(threadId, book => { const node = book.nodes.find(n => n.id === nodeId); if (!node) throw Error('这条记忆已经不在了'); node.text = value; node.edited = true; return book; }); },
            memoryRemove: (threadId, nodeId) => this.memoryChange(threadId, book => removeNode(book, nodeId)),
            memoryForget: threadId => this.memoryForget(threadId),
            saveEmbed: patch => this.saveEmbed(clone(patch)), embedReady: () => this.embedReady(), embedModels: draft => this.embedModels(clone(draft || {})),
            gptModels: () => this.gptModels(),
            embedTest: async draft => { const [v] = await this.embed(['测试一下向量模型'], clone(draft || {})); return v.length; },
            appendChat: (id, messages, options) => { this.assertOpen(); return this.appendChat(id, clone(messages), clone(options || {})); },
            unfriend: name => this.unfriend(name), refriend: threadId => this.refriend(threadId),
            deleteChatMessages: (id, ids) => this.chatMutate(id, async () => { const before = await this.chats.get(id); const thread = await this.chats.removeMessages(id, clone(ids)); this.noteGone('chats', (ids || []).map(m => `${id}/${m}`)); await this.memoryAfterDelete(id, before, thread).catch(() => {}); return thread; }),
            updateChatMessage: (id, messageId, patch) => this.chatMutate(id, () => this.chats.updateMessage(id, messageId, clone(patch || {}))),
            markThreadRead: id => this.chatMutate(id, () => this.chats.markRead(id)),
            speak: line => this.speak(clone(line)), voiceFormat: () => this.voiceFormat(),
        };
        return Object.freeze({ apiVersion: BACKEND_API_VERSION, defaultPrompt: DEFAULT_PROMPT, defaultFormat: DEFAULT_FORMAT,
            picTagFormat: PIC_TAG_FORMAT, defaultDrawRule: DEFAULT_DRAW_RULE, drawCountMax: DRAW_COUNT_MAX, defaultChatPreset: Object.freeze((({ id, ...rest }) => rest)(defaultChat().presets[0])),
            // The shipped presets of each kind, without ids: for 恢复默认 in the preset app.
            defaultVoicePreset: Object.freeze((({ id, ...rest }) => rest)(freshState().presets[0])), defaultDrawPreset: Object.freeze((({ id, ...rest }) => rest)(defaultDraw().presets[0])), defaultXenoPreset: Object.freeze((({ id, ...rest }) => rest)(defaultXenoPreset())),
            drawCatalog: Object.freeze({ models: NAI_MODELS, modelNames: NAI_MODEL_NAMES, samplers: NAI_SAMPLERS, schedules: NAI_SCHEDULES, engines: DRAW_ENGINES, engineNames: DRAW_ENGINE_NAMES, gptModels: GPT_IMAGE_MODELS, gptQualities: GPT_QUALITIES, comfyWorkflow: DEFAULT_COMFY_WORKFLOW }),
            phoneCatalog: Object.freeze({ apps: PHONE_APPS, wallpapers: PHONE_WALLPAPERS, glyphs: PHONE_GLYPHS, skins: PHONE_SKINS }),
            ...Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, (...args) => { if(name==='reportDiagnostic'&&this.closed)return; this.assertOpen(); const failed = error => { if (!['reportDiagnostic','getRequestLogs','clearRequestLogs'].includes(name)) this.reportDiagnostic('小手机操作', {operation: name, message: error?.message || String(error), stack: error?.stack}, error?.name === 'AbortError'||error?.operation==='subscription' ? 'warn' : 'error'); throw error; }; try { const result = fn(...args); return result?.catch ? result.catch(failed) : result; } catch (error) { return failed(error); } }])),
        });
    }
    async close() {
        if (this.closing) return this.closing;
        this.closed = true; this.prepared = null; this.listeners.clear(); this.providers.clear();
        this.providers.fish?.close();
        this.chats.close();
        clearTimeout(this.syncTimer);
        this.moments.close();
        this.apps.close();
        this.companionStore.close();
        this.memoryStore.close();
        this.sounds.close();
        this.drawQueue.cancelAll();
        this.closing = Promise.all([this.player.close(), this.cache.close(), this.library.close(), Promise.resolve(this.keyStore.flush?.()).then(() => this.keyStore.close?.())]);
        await this.closing;
    }
}
installDrawSettings(TTSBackend);
installSoulBackend(TTSBackend);
