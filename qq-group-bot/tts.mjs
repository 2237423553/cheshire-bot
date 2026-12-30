// ═══════════════════════════════════════════════════════════════════════
//  语音合成（TTS）客户端 —— 走 MiMo 官方端点（OpenAI 兼容 chat/completions）
//
//  实测（2026-10-23）：
//  - mimo-v2.5-tts-voicedesign：user 消息=音色设计描述（自然语言捏声线，不用参考音频），
//    assistant 消息=要念的文本；audio.format 默认 wav
//  - 响应 choices[0].message.audio.data = base64 音频（10 秒左右约 345KB）
//  - TTS 系列限时免费；RPM 100 / TPM 10M / 上下文 8K
//  - 唱歌是「预置音色」专属：只有 mimo-v2.5-tts 支持 (唱歌) 标签，
//    voicedesign / voiceclone 都不支持（官方互斥设计，10-23 查证）
//  - 拿到的 wav 丢给 OneBot record 段（base64://），SnowLuma 内置 ffmpeg 自动转
//    QQ 要的 NT SILK——所以这里只管合成，不碰音频编码
// ═══════════════════════════════════════════════════════════════════════
import { cfg } from './config.mjs';
import { classifyUpstreamError } from './providers.mjs';

const TIMEOUT = 120 * 1000;   // 实测合成几秒就回；超时给足防误报

/** 豆包语音大模型（火山引擎官方协议）走不走：ttsUrl 指到 openspeech.bytedance.com 即切换。
 *  官方接口不是 OpenAI 兼容格式（X-Api-Key + X-Api-Resource-Id 头，req_params 包一层），
 *  所以单独一条请求/解析路径；MiMo 路径原样保留。 */
function isVolcUrl(u) {
  return /openspeech\.bytedance\.com/i.test(String(u ?? ''));
}

function isVolc() {
  return isVolcUrl(cfg.ttsUrl);
}

function effectiveSingKey() {
  const k = String(cfg.ttsSingKey ?? '').trim();
  return k && !/在这里填/.test(k) ? k : cfg.ttsKey;
}

/** 从豆包单向流（HTTP chunked）里抠出所有拼接的 JSON 对象——响应是多个 JSON 对象
 *  直接相连、没有分隔符，逐段用括号深度扫描切开（字符串里的引号/转义要避让）。 */
function splitJsonObjects(s) {
  const objs = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}') {
      depth--;
      if (depth === 0 && start >= 0) { objs.push(s.slice(start, i + 1)); start = -1; }
    }
  }
  return objs;
}

/** 豆包官方协议合成：POST /api/v3/tts/unidirectional，响应逐块回
 *  { code, message, data: <base64 音频块> }；code 0=数据块、20000000=流结束、其他=失败。 */
async function volcRequest(text, instructions) {
  const body = {
    req_params: {
      text,
      speaker: cfg.ttsVoice,
      audio_params: { format: 'mp3' },   // 流式块拼出来的 wav 头里 RIFF 尺寸是占位符，mp3 帧格式没这隐患
      ...(instructions.length ? { context_texts: instructions } : {}),   // 语音指令：2.0 音色专属，不计费
    },
  };
  let r, raw;
  try {
    r = await fetch(cfg.ttsUrl, {
      method: 'POST',
      headers: {
        'X-Api-Key': cfg.ttsKey,
        'X-Api-Resource-Id': cfg.ttsModel || 'seed-tts-2.0',   // 豆包模式下 ttsModel 存的是资源 ID
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    raw = await r.text();
  } catch (e) {
    throw new Error((e.name === 'TimeoutError' || e.name === 'AbortError') ? '语音合成超时（超过 2 分钟）' : `连不上 TTS 接口：${e.message}`);
  }

  if (!r.ok && !raw) throw new Error(`语音合成失败（HTTP ${r.status}）`);
  // 出错时响应是普通 JSON；流式成功时是拼接 JSON 块——统一走切块解析
  const objs = splitJsonObjects(raw);
  const chunks = [];
  for (const o of objs) {
    let j;
    try { j = JSON.parse(o); } catch { continue; }
    const code = Number(j.code ?? 0);
    if (code === 20000000) continue;   // 流结束信号（实测 body：code 非 0 但 message=OK、data=null——文档说「非 0 即失败」是骗人的，以实测为准）
    if (code !== 0) {
      const msg = String(j.message ?? `错误码 ${j.code}`);
      const kind = classifyUpstreamError(r.status, j.message ?? j.code);
      if (kind === 'moderation') {
        throw new Error('⛔ 这段话被 TTS 服务的安全审核拦了——念不了，换个说法试试吧');
      }
      if (kind === 'key') throw new Error('TTS API Key 无效（401）');
      if (kind === 'quota') {
        throw new Error('⛔ TTS API 没钱了——等指挥官去控制台处理，别再试了');
      }
      throw new Error(`语音合成失败：${msg.slice(0, 120)}`);
    }
    if (j.data) chunks.push(Buffer.from(j.data, 'base64'));
  }
  if (!chunks.length) {
    // 兜底：整个响应体就是一段普通错误 JSON（HTTP 非 2xx 也可能到这里）
    let j = {};
    try { j = JSON.parse(raw); } catch { /* 保持空 */ }
    const msg = String(j.message ?? j.msg ?? raw.slice(0, 120) ?? '');
    if (r.status === 401) throw new Error('TTS API Key 无效（401）');
    throw new Error(`语音合成失败（HTTP ${r.status}）：${msg.slice(0, 120)}`);
  }
  return Buffer.concat(chunks);
}

/** 底层请求（MiMo chat/completions 形态）：429 限流重试带 attempt 封顶（坑 36）；
 *  欠费/审核按 body 内容当场明报不重试（坑 37）。
 *  ep（可选）：唱歌借道时换端点/Key（豆包占走主 ttsUrl/ttsKey 之后的专用一对）。 */
async function ttsRequest(body, ep = {}) {
  const url = ep.url || cfg.ttsUrl;
  const key = ep.key || cfg.ttsKey;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let r;
    try {
      r = await fetch(url, {
        method: 'POST',
        headers: {
          'api-key': key,   // MiMo 官方端点用 api-key 头（不是 Bearer）
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch (e) {
      throw new Error((e.name === 'TimeoutError' || e.name === 'AbortError') ? '语音合成超时（超过 2 分钟）' : `连不上 TTS 接口：${e.message}`);
    }

    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      const kind = classifyUpstreamError(r.status, j.error ?? undefined);
      if (kind === 'moderation') {
        throw new Error('⛔ 这段话被 TTS 服务的安全审核拦了——念不了，换个说法试试吧');
      }
      if (kind === 'key') throw new Error('TTS API Key 无效（401）');
      if (kind === 'quota') {
        throw new Error('⛔ TTS API 没钱了——等指挥官去控制台处理，别再试了');
      }
      if (kind === 'rate') {
        if (attempt < 3) {
          const wait = Math.min(Number(r.headers.get('retry-after')) || 15, 60);
          console.log(`[bot] TTS 被限流（429），等 ${wait}s 重试（第 ${attempt}/2 次重试）`);
          await new Promise((res) => setTimeout(res, wait * 1000));
          continue;
        }
        throw new Error('TTS 被限流了（重试 2 次都不行）——过几分钟再试一次');
      }
      const msg = String(j.error?.message ?? j.error ?? `HTTP ${r.status}`);
      throw new Error(`语音合成失败（HTTP ${r.status}）：${msg.slice(0, 120)}`);
    }

    const b64 = j.choices?.[0]?.message?.audio?.data;
    if (!b64) throw new Error('TTS 返回里没有音频数据');
    return Buffer.from(b64, 'base64');
  }
  return null;   // 走不到：循环里要么 return 要么 throw
}

/** 把一段文本合成为语音，返回音频 Buffer（mp3；OneBot record 段交给 SnowLuma 的 ffmpeg 转）。失败抛 Error（消息直接给群里看）。
 *  tone（可选）：本轮的动态语气描述——MiMo voicedesign 拼进音色描述；豆包模式并进语音指令。
 *  upstream（可选）：触发这条语音的那句用户原话——豆包「引用上文」用法（context_texts 里
 *  引用而不合成，模型自动承接语境情绪，10-27 官方文档查证）。
 *  voiceReq（可选）：用户原话里**明确点名的**声线/音色/腔调要求（11-10 指挥官铁令：
 *  明确要求原样直达，补提示词不许改写不许稀释——拼在最前，压过底色里的默认柴郡味）。
 *  ⚠️ 官方口径：context_texts 数组只第一个元素生效——底色/动态语气/上文必须拼成一条，分两条第二条会被静默丢弃。 */
export async function generateSpeech(text, tone = '', upstream = '', voiceReq = '') {
  const t = String(text ?? '').trim();
  if (!t) throw new Error('没给要念的文本');
  if (t.length > 800) throw new Error('要念的文本太长了（上限 800 字）');
  const req = String(voiceReq ?? '').trim();

  if (isVolc()) {
    // 指挥官明令（11-10）：明确要求拼第一，原样直达——这一段一个字不改
    const ctx = (req ? `音色要求（指挥官明确点名，照办）：${req}。` : '')
      + String(cfg.ttsVoiceDesign).trim()
      + (tone ? `这一次的语气：${String(tone).trim().slice(0, 80)}。` : '')
      + (upstream ? `说话的语境：对方刚说：「${String(upstream).trim().slice(0, 120)}」。` : '');
    return volcRequest(t, [ctx]);
  }

  // 底色在前保住「柴郡是谁」，动态语气在后只改这次的情绪/语速；
  // 明确点名的音色要求压在 everything 前面（不稀释）
  const voiceDesign = req
    ? `音色要求（指挥官明确点名，照办）：${req}。${cfg.ttsVoiceDesign}`
    : cfg.ttsVoiceDesign;
  const finalDesign = tone
    ? `${voiceDesign}这一次的语气：${String(tone).trim().slice(0, 80)}。`
    : voiceDesign;

  return ttsRequest({
    model: cfg.ttsModel,
    messages: [
      { role: 'user', content: finalDesign },
      { role: 'assistant', content: t },
    ],
    audio: { format: 'wav' },
  });
}

/** 唱一段歌词，返回音频 Buffer。两条路：
 *  ①说话走豆包时（isVolc）→ Seed Audio 1.0（豆包音频生成模型，prompt 驱动，真测 2026-10-27 可唱小段；
 *    免费试用 60 分钟额度）——声线+风格+歌词写进一条自然语言 prompt
 *  ②非火山场景（克隆用户）→ 借道 MiMo mimo-v2.5-tts 预置音色（ttsSingVoice，(唱歌) 标签专属能力）。
 *  style（可选）：演唱风格指令（「欢快地唱」「悲伤地唱」…）。 */
export async function generateSong(lyrics, style = '') {
  const l = String(lyrics ?? '').trim();
  if (!l) throw new Error('没给要唱的歌词');
  if (l.length > 600) throw new Error('歌词太长了（上限 600 字）');

  const singUrl = String(cfg.ttsSingUrl || cfg.ttsUrl || '').trim();
  if (isVolcUrl(singUrl)) {
    return singCreate(`用一位清甜俏皮的年轻女声、轻轻带点气声，${style ? `${String(style).trim().slice(0, 30)}地` : '欢快投入地'}唱下面这段歌词，把词咬清楚：\n${l}`);
  }

  // (唱歌) 标签必须在目标文本最开头；歌词中文效果最好（官方口径）
  return ttsRequest({
    model: cfg.ttsSingModel,
    messages: [
      { role: 'user', content: style ? `演唱风格：${String(style).trim().slice(0, 60)}` : '投入地唱' },
      { role: 'assistant', content: `(唱歌)${l}` },
    ],
    audio: { format: 'wav', voice: cfg.ttsSingVoice },
  }, { url: singUrl, key: effectiveSingKey() });
}

/** Seed Audio 1.0 合成（豆包音频生成模型）：POST /api/v3/tts/create，
 *  扁平请求体 { model, text_prompt }，响应 JSON { audio: base64 wav }——
 *  和 TTS 的 req_params 嵌套不是一套形状（10-27 实测）。 */
async function singCreate(textPrompt) {
  const key = effectiveSingKey();
  if (!key || /在这里填/.test(String(key))) {
    throw new Error('唱歌还差豆包的 API Key（ttsSingKey/ttsKey 没配）喵');
  }
  const url = isVolcUrl(cfg.ttsSingUrl)
    ? cfg.ttsSingUrl
    : 'https://openspeech.bytedance.com/api/v3/tts/create';
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: {
        'X-Api-Key': key,
        'X-Api-Resource-Id': cfg.ttsSingModel || 'seed-audio-1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: cfg.ttsSingModel || 'seed-audio-1.0', text_prompt: textPrompt }),
      signal: AbortSignal.timeout(180 * 1000),
    });
  } catch (e) {
    throw new Error((e.name === 'TimeoutError' || e.name === 'AbortError') ? '唱歌合成超时（超过 3 分钟）' : `连不上唱歌接口：${e.message}`);
  }
  const j = await r.json().catch(() => ({}));
  if (j.audio) return Buffer.from(j.audio, 'base64');
  const kind = classifyUpstreamError(r.status, j.message ?? j.msg ?? undefined);
  const msg = String(j.message ?? j.msg ?? `HTTP ${r.status}`);
  if (kind === 'moderation') {
    throw new Error('⛔ 这段词被安全审核拦了——唱不了，换个歌词试试吧');
  }
  if (kind === 'quota') {
    throw new Error('⛔ 唱歌接口没钱了——等指挥官去控制台处理');
  }
  throw new Error(`唱歌合成失败（HTTP ${r.status}）：${msg.slice(0, 120)}`);
}
