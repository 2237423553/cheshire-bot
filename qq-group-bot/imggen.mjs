// ═══════════════════════════════════════════════════════════════════════
//  文生图客户端 —— 走 sui-xiang.net 中转（OpenAI 兼容 /v1/images/generations）
//
//  实测（2026-10-20）：
//  - gpt-image-2 返回 b64_json（PNG，1024x1024 约 2~3MB），没有 url 字段
//  - 中转的安全审核很敏感：「a cute cartoon cat」都能被 400 拦下，
//    「golden sunset over calm ocean」正常。被拦时要如实告诉指挥官是审核拦了
//  - 生成要等十几秒到一分钟，超时给足
// ═══════════════════════════════════════════════════════════════════════
import { cfg } from './config.mjs';
import { classifyUpstreamError } from './providers.mjs';

const TIMEOUT = 180 * 1000;   // 实测冷启动能到一分钟以上，宁可贵等也不要误报

/** 生图接口自定义请求头（imggenHeaders，mediaapi.json 配置；JSON 对象或「头: 值」多行/逗号串） */
function imggenHeaders(config = cfg) {
  const raw = config.imggenHeaders;
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  const out = {};
  for (const line of String(raw).split(/[\n,;]+/)) {
    const m = /^([^:：=]+)[：:=](.*)$/.exec(line.trim());
    if (m && m[1].trim() && m[2].trim()) out[m[1].trim()] = m[2].trim();
  }
  return out;
}

/** 显式启用的 OpenAI multipart 编辑协议。绝不推测 URL/能力、不降级、不自动转文生图。
 * 429 限流按「先重试后认命」教义等一把再试（11-19 实锤：11-17 首次编辑的 429 就是瞬时的，
 * 当场认输会让群里白吃一次失败提示）。其余错误仍当场明报。
 * 多图支持（2026-11-23 指挥官指示升级）：image 可传 Buffer 或 Buffer[]（上限 16，
 * 官方 edits 端点同款上限）；多图走官方 `image[]` 重复字段，单图维持 `image` 兼容。
 * options 仅用于离线 mock 注入；运行时默认使用 cfg/fetch。prompt 不做 trim/改写。 */
export async function editImage(prompt, image, { config = cfg, fetchImpl = fetch } = {}) {
  if (!config.imggenEditUrl || config.imggenEditProtocol !== 'openai-multipart') {
    throw new Error('图生图尚未启用：需确认服务商支持编辑协议，并配置 imggenEditUrl 和 imggenEditProtocol=openai-multipart；不会转文生图');
  }
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('缺少本轮改图文字');
  const images = Array.isArray(image) ? image : [image];
  if (!images.length || images.some((b) => !Buffer.isBuffer(b) || !b.length)) throw new Error('缺少真实参考图片');
  if (images.length > 16) throw new Error('参考图最多 16 张');
  return editImageInner(prompt, images, 0, { config, fetchImpl });
}

async function editImageInner(prompt, images, attempt, { config, fetchImpl }, netAttempt = 0) {
  const form = new FormData();
  form.set('model', config.imggenModel);
  form.set('prompt', prompt);
  // 真实字节识别格式，不把任意错误页当图片上传。
  images.forEach((image, i) => {
    const mime = image.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
      : image[0] === 255 && image[1] === 216 && image[2] === 255 ? 'image/jpeg'
      : image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
    if (!mime) throw new Error(`参考图第 ${i + 1} 张仅支持 PNG、JPEG、WebP`);
    if (images.length === 1) {
      form.set('image', new Blob([image], { type: mime }), 'reference.' + mime.split('/')[1]);
    } else {
      // 官方多图字段名 image[]（gpt-image 系多参考图同款）
      form.append('image[]', new Blob([image], { type: mime }), `reference-${i + 1}.${mime.split('/')[1]}`);
    }
  });
  form.set('n', '1');
  if (config.imggenQuality) form.set('quality', config.imggenQuality);
  if (config.imggenSize) form.set('size', config.imggenSize);
  // moderation=low / complexity 与文生图同口径（12-18 指挥官定档；12-27 编辑端点补齐
  // ——「速冻柴郡」被默认 auto 档审核拒，宽松档治误伤）
  if (config.imggenModeration) form.set('moderation', config.imggenModeration);
  if (config.imggenComplexity) form.set('complexity', config.imggenComplexity);
  let r;
  try {
    r = await fetchImpl(config.imggenEditUrl, {
      method: 'POST', headers: { Authorization: `Bearer ${config.imggenKey}`, ...imggenHeaders(config) },
      body: form, signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (e) {
    // TimeoutError/AbortError 异名同源（不同运行时叫法不同），都按超时翻成人话
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('图生图编辑超时（超过 3 分钟），中转太慢——过几分钟再试一次喵');
    // 瞬时网络抖动（2026-12-03 群内实锤：2.1MB 大图 multipart 上传中「socket
    // connection was closed unexpectedly」一击即溃，且文生图侧 11-06 同款
    // 实锤复测全通=掐线瞬时）——补上文生图同款教义：缓 3s 重试一把再认命，
    // 绝不把 Bun 英文底层报错原样漏进群。独立 3 把预算，不与 429 混用。
    if (netAttempt >= 2) throw new Error('图生图编辑接口连不上（网络抖动，重试 3 次都不行）——过几分钟再试一次喵');
    console.warn(`[bot] 图生图编辑接口网络抖动（${e.message}），3s 后重试（第 ${netAttempt + 1}/3 次）`);
    await new Promise((res) => setTimeout(res, 3000));
    return editImageInner(prompt, images, attempt, { config, fetchImpl }, netAttempt + 1);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || j.code) {
    const kind = classifyUpstreamError(r.status, j.error ?? j);
    if (kind === 'quota') throw new Error('图生图 API 额度已用完，请充值或调整 Key 限额；未转文生图');
    if (kind === 'moderation') {
      // 审核拒绝也带原话（12-27 实锤：moderation=low 上线前「速冻柴郡」被 auto 档误拒，
      // 无原话就分不清是真违规还是误伤）
      const modMsg = String(j.error?.message ?? j.message ?? '').slice(0, 160);
      throw new Error(`图生图被服务商安全审核拒绝${modMsg ? `：${modMsg}` : ''}；用户原文未修改，未自动重试`);
    }
    if (kind === 'key') {
      const keyMsg = String(j.error?.message ?? j.message ?? '').slice(0, 160);
      throw new Error(`图生图 API Key 无效或无权限${keyMsg ? `：${keyMsg}` : ''}`);
    }
    // 429 先重试后认命：Retry-After 给多久等多久（封顶 90s），最多 2 把重试
    if (kind === 'rate') {
      if (attempt >= 2) throw new Error('图生图接口限流（429 重试 2 次都不行），中转在限流高峰——过几分钟再试');
      const wait = Math.min(Number(r.headers.get('retry-after')) || 30, 90);
      console.warn(`[bot] 图生图限流（429），等 ${wait}s 重试（第 ${attempt + 1}/2 次）`);
      await new Promise((res) => setTimeout(res, wait * 1000));
      return editImageInner(prompt, images, attempt + 1, { config, fetchImpl });
    }
    // 带「上游原话」（12-10 指挥官指令口径）：400 可能是图片形态被拒/审核词/参数问题，
    // 只报状态码定位不了（12-26 群内实锤：同参数复现 200，那次 400 的真实病因被吞了）
    const editMsg = String(j.error?.message ?? j.message ?? JSON.stringify(j ?? {}).slice(0, 160)).slice(0, 160);
    throw new Error(`图生图编辑接口失败（HTTP ${r.status}）：${editMsg || '（无详情）'}；未转文生图`);
  }
  const d = j.data?.[0];
  if (d?.b64_json) {
    const output = Buffer.from(d.b64_json, 'base64');
    if (output.length) return output;
  }
  // 首版只接受 b64_json；不从不受信任的响应 URL 发起额外请求。
  throw new Error('编辑接口未返回有效 b64_json 图片，请核对服务商响应协议');
}

/** 画一张图，返回 PNG Buffer。失败抛 Error（消息直接给模型/群里看）。
 *  外壳只做参数校验；真正的抓取在内层（429 限流时内层自己等一把重试，最多重试 3 次）。 */
export async function generateImage(prompt) {
  const p = String(prompt ?? '').trim();
  if (!p) throw new Error('没给画面描述');
  return generateImageInner(p, 0);
}

async function generateImageInner(prompt, attempt, lastFail = '') {
  if (attempt >= 4) throw new Error(lastFail === 'net'
    ? '连不上生图接口（中转网络抖动，重试 3 次都不行）——过几分钟再试一次喵'
    : lastFail === 'http'
      ? '生图接口持续异常（重试 3 次都不行），中转可能暂时故障——过几分钟再试一次喵'
      : '生图被限流了（429 重试 3 次都不行），中转在限流高峰——过几分钟再试一次');
  let r;
  try {
    r = await fetch(cfg.imggenUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cfg.imggenKey}`,
        'Content-Type': 'application/json',
        ...imggenHeaders(),
      },
      body: JSON.stringify({
        model: cfg.imggenModel,
        prompt,
        // 两套参数体系按模型分家：
        //   gpt-image 系：size（如 1024x1024）+ quality（low/medium/high）
        //   xAI Grok 系：aspect_ratio + resolution(1k/2k) + quality
        //   ⚠️ Grok 的 quality 不传 = auto = 生成走 low 最低档（官方文档实测口径），
        //      档位上限就是 medium —— 所以必须显式传，指挥官按张收费拉满档。
        ...(String(cfg.imggenModel).includes('grok-imagine')
          ? {
              aspect_ratio: cfg.imggenAspectRatio || 'auto',
              resolution: cfg.imggenResolution || '2k',
              quality: cfg.imggenQuality || 'medium',
            }
          : {
              size: cfg.imggenSize,
              quality: cfg.imggenQuality || undefined,
              // complexity（12-18 指挥官指示 medium）：构图规划算力，与渲染质量独立；
              // moderation（12-18 指挥官指示 low）：审核放宽档，治「正常内容也被拦」
              ...(cfg.imggenComplexity ? { complexity: cfg.imggenComplexity } : {}),
              ...(cfg.imggenModeration ? { moderation: cfg.imggenModeration } : {}),
            }),
        // ⚠️ response_format 不传：gpt-image 系默认回 b64_json，inferera 传了反报 400
        n: 1,
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (e) {
    // TimeoutError/AbortError 异名同源（不同运行时叫法不同），都按超时翻成人话
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('生图超时（超过 3 分钟）');
    // 瞬时网络抖动（2026-11-06 群内实锤：中转偶发「socket connection was closed
    // unexpectedly」，现场 6 连发复测全通=掐线瞬时）——缓 3s 重试一把再认命，
    // 且绝不把 Bun 英文底层报错原样漏进群
    console.warn(`[bot] 生图接口网络抖动（${e.message}），3s 后重试（第 ${Math.min(attempt + 1, 3)}/3 次）`);
    if (attempt >= 3) return generateImageInner(prompt, attempt + 1, 'net');
    await new Promise((res) => setTimeout(res, 3000));
    return generateImageInner(prompt, attempt + 1, 'net');
  }

  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    // 统一走分类器（10-30 评审：审核/欠费正则 5 处漂移，现在只此一张表；连 error.code 也认）
    const kind = classifyUpstreamError(r.status, j.error ?? j);
    const rawMsg = String(j.error?.message ?? j.message ?? '').slice(0, 160);
    const msg = String(j.error?.message ?? j.error ?? `HTTP ${r.status}`);
    if (kind === 'moderation') {
      // 审核=当场拒绝、不重试（重试也没用），带上游原话便于核对
      throw new Error(`⛔ 这张图被生图服务的安全审核拒绝了${rawMsg ? `：${rawMsg}` : ''}——画不了，换个描述试试吧`);
    }
    if (kind === 'key') throw new Error(`生图 API Key 无效或无权限（HTTP ${r.status}）${rawMsg ? `：${rawMsg}` : ''}`);
    // 中转把「没钱」也用 429 包着发——认出来当场明报，不重试
    if (kind === 'quota') {
      throw new Error('⛔ 生图 API 没钱了（额度用完）——等指挥官去控制台充值或调限额，别再试了');
    }
    // 429 = 中转限流（今天连画几张很容易撞上）。有 Retry-After 就等一把重试一次，
    // 还不行就明说「限流了等几分钟」，别让群里以为机器人坏了
    if (kind === 'rate') {
      if (attempt >= 3) return generateImageInner(prompt, attempt + 1, 'rate');
      const wait = Math.min(Number(r.headers.get('retry-after')) || 30, 90);
      console.log(`[bot] 生图被限流（429），等 ${wait}s 重试（第 ${attempt + 1}/3 次重试）`);
      await new Promise((res) => setTimeout(res, wait * 1000));
      return generateImageInner(prompt, attempt + 1, 'rate');
    }
    // 404/5xx = 中转瞬时抖动（2026-11-10 群内实锤：健康端点偶发 404 Not Found，
    // 半小时后原样复测 200 出图）——按「先重试后认命」教义并入梯队，缓 3s 再来；
    // 真挂了的路径 3 把之后仍走原报错人话，不会无限锤
    if (r.status === 404 || r.status >= 500) {
      if (attempt >= 3) return generateImageInner(prompt, attempt + 1, 'http');
      console.warn(`[bot] 生图接口 HTTP ${r.status} 瞬时抖动，3s 后重试（第 ${Math.min(attempt + 1, 3)}/3 次）`);
      await new Promise((res) => setTimeout(res, 3000));
      return generateImageInner(prompt, attempt + 1, 'http');
    }
    throw new Error(`生图失败（HTTP ${r.status}）：${msg.slice(0, 120)}`);
  }

  const d = Array.isArray(j.data) ? j.data[0] ?? {} : {};
  if (d.b64_json) {
    const buf = Buffer.from(d.b64_json, 'base64');
    if (!buf.length) throw new Error('生图接口返回了空图片');
    return buf;
  }
  if (d.url) {
    // 兼容返回 url 的模型：现下一把，拿不到就算了
    const ir = await fetch(d.url, { signal: AbortSignal.timeout(60 * 1000) });
    if (!ir.ok) throw new Error(`图片下载失败（HTTP ${ir.status}）`);
    return Buffer.from(await ir.arrayBuffer());
  }
  throw new Error('生图接口返回里既没有 b64_json 也没有 url，可能改版了');
}

// ─────────── GIF 动图（2026-12-11 指挥官指示）───────────
// 同一端点 /v1/images/generations，gpt-image-2.6-sunburst 用 output_format:'gif'
// 出动图（OpenAI Images 2.6 官方口径）。参数：frame_count(2~16，默认 9)、
// frame_duration_ms(20~2000，默认 200)。
// ⚠️ 文档明示的坑：响应可能混带**静态分镜图**（即使 n:1，data 可能多条）；url
// 后缀和 Content-Type 都可能标成 PNG、响应的 output_format 字段也不可信——
// 必须**逐条按字节验真**（GIF 魔数 + 多帧），挑出真动图，不能信任何声明字段。

/** 解析 GIF：返回 { frames, loop }；非 GIF（魔数不对/结构断）返回 null。
 *  纯字节解析不依赖任何库：块类型 0x21 扩展 / 0x2C 图像描述符 / 0x3B 结束。 */
export function parseGif(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 14) return null;
  if (buf.subarray(0, 6).toString('ascii') !== 'GIF87a' && buf.subarray(0, 6).toString('ascii') !== 'GIF89a') return null;
  let i = 13;
  if (buf[10] & 0x80) i += 3 * (2 ** ((buf[10] & 7) + 1));   // 跳全局色表
  let frames = 0, loop = false;
  try {
    while (i < buf.length - 1) {
      const b = buf[i];
      if (b === 0x3b) break;                                 // trailer
      if (b === 0x21) {                                      // 扩展块
        if (i + 2 > buf.length) return null;
        const label = buf[i + 1];
        i += 2;
        if (label === 0xff) {                                // 应用扩展（NETSCAPE 循环）
          let blob = Buffer.alloc(0);
          while (true) {
            if (i >= buf.length) return null;
            const n = buf[i]; i += 1;
            if (n === 0) break;
            if (i + n > buf.length) return null;
            blob = Buffer.concat([blob, buf.subarray(i, i + n)]); i += n;
          }
          if (blob.subarray(0, 11).toString('ascii') === 'NETSCAPE2.0' && blob.length >= 14) loop = true;
        } else {                                             // 其余扩展按子块链跳过
          while (true) {
            if (i >= buf.length) return null;
            const n = buf[i]; i += 1;
            if (n === 0) break;
            if (i + n > buf.length) return null;
            i += n;
          }
        }
        continue;
      }
      if (b === 0x2c) {                                      // 图像描述符 = 一帧
        frames += 1;
        if (i + 10 > buf.length) return null;
        i += 9;
        const packed = buf[i]; i += 1;                       // 先越过 packed 再跳局部色表
        if (packed & 0x80) i += 3 * (2 ** ((packed & 7) + 1));  // 跳局部色表
        if (i >= buf.length) return null;
        i += 1;                                              // LZW 最小码长
        while (true) {
          if (i >= buf.length) return null;
          const n = buf[i]; i += 1;
          if (n === 0) break;
          if (i + n > buf.length) return null;
          i += n;
        }
        continue;
      }
      return null;                                           // 未知块类型 = 结构坏了
    }
  } catch { return null; }
  return frames ? { frames, loop } : null;
}

/** 画一张 GIF 动图，返回**验真过多帧**的 GIF Buffer。失败抛 Error（消息直接给群里看）。
 *  重试梯队与文生图同款教义：429 按 Retry-After 等、404/5xx/网络抖动缓 3s 再来。
 *  所有 data 条目按字节验真后挑多帧 GIF；一张动图都没有才认输（不拿静态分镜图冒充）。 */
export async function generateGif(prompt, { frames = 9, frameMs = 200 } = {}) {
  const p = String(prompt ?? '').trim();
  if (!p) throw new Error('没给画面描述');
  if (!(frames >= 2 && frames <= 16)) throw new Error('GIF 帧数要在 2~16 之间');
  if (!(frameMs >= 20 && frameMs <= 2000)) throw new Error('GIF 每帧时长要在 20~2000ms 之间');
  return generateGifInner(p, Math.round(frames), Math.round(frameMs), 0);
}

async function generateGifInner(prompt, frames, frameMs, attempt, lastFail = '') {
  if (attempt >= 4) throw new Error(lastFail === 'net'
    ? '连不上生 GIF 接口（中转网络抖动，重试 3 次都不行）——过几分钟再试一次喵'
    : lastFail === 'http'
      ? '生 GIF 接口持续异常（重试 3 次都不行），中转可能暂时故障——过几分钟再试一次喵'
      : '生 GIF 被限流了（429 重试 3 次都不行），中转在限流高峰——过几分钟再试一次');
  let r;
  try {
    r = await fetch(cfg.imggenUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cfg.imggenKey}`,
        'Content-Type': 'application/json',
        ...imggenHeaders(),
      },
      body: JSON.stringify({
        model: cfg.imggenModel,
        prompt,
        // size 用 auto（文档口径：固定 WxH 可能返回单帧文件，等于没动画）
        size: 'auto',
        quality: cfg.imggenQuality || undefined,
        ...(cfg.imggenComplexity ? { complexity: cfg.imggenComplexity } : {}),
        ...(cfg.imggenModeration ? { moderation: cfg.imggenModeration } : {}),
        output_format: 'gif',
        frame_count: frames,
        frame_duration_ms: frameMs,
        // response_format 不传（同文生图：inferera 报 400）；b64 验真靠 data[].b64_json
        n: 1,
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('生 GIF 超时（超过 3 分钟）——多帧比静态图慢是正常的，过几分钟再试一次喵');
    console.warn(`[bot] 生 GIF 接口网络抖动（${e.message}），3s 后重试（第 ${Math.min(attempt + 1, 3)}/3 次）`);
    if (attempt >= 3) return generateGifInner(prompt, frames, frameMs, attempt + 1, 'net');
    await new Promise((res) => setTimeout(res, 3000));
    return generateGifInner(prompt, frames, frameMs, attempt + 1, 'net');
  }

  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const kind = classifyUpstreamError(r.status, j.error ?? j);
    const rawMsg = String(j.error?.message ?? j.message ?? '').slice(0, 160);
    const msg = String(j.error?.message ?? j.error ?? `HTTP ${r.status}`);
    if (kind === 'moderation') throw new Error(`⛔ 这张 GIF 被生图服务的安全审核拒绝了${rawMsg ? `：${rawMsg}` : ''}——画不了，换个描述试试吧`);
    if (kind === 'key') throw new Error(`生 GIF API Key 无效或无权限（HTTP ${r.status}）${rawMsg ? `：${rawMsg}` : ''}`);
    if (kind === 'quota') throw new Error('⛔ 生 GIF API 没钱了（额度用完）——等指挥官去控制台充值或调限额，别再试了');
    if (kind === 'rate') {
      if (attempt >= 3) return generateGifInner(prompt, frames, frameMs, attempt + 1, 'rate');
      const wait = Math.min(Number(r.headers.get('retry-after')) || 30, 90);
      console.log(`[bot] 生 GIF 被限流（429），等 ${wait}s 重试（第 ${attempt + 1}/3 次重试）`);
      await new Promise((res) => setTimeout(res, wait * 1000));
      return generateGifInner(prompt, frames, frameMs, attempt + 1, 'rate');
    }
    if (r.status === 404 || r.status >= 500) {
      if (attempt >= 3) return generateGifInner(prompt, frames, frameMs, attempt + 1, 'http');
      console.warn(`[bot] 生 GIF 接口 HTTP ${r.status} 瞬时抖动，3s 后重试（第 ${Math.min(attempt + 1, 3)}/3 次）`);
      await new Promise((res) => setTimeout(res, 3000));
      return generateGifInner(prompt, frames, frameMs, attempt + 1, 'http');
    }
    throw new Error(`生 GIF 失败（HTTP ${r.status}）：${msg.slice(0, 120)}`);
  }

  // 逐条验真：GIF 请求可能同时返回动图和静态分镜图，按字节挑多帧 GIF
  const cands = Array.isArray(j.data) ? j.data : [];
  let sawAnyData = false;
  for (const d of cands) {
    const buf = d?.b64_json ? Buffer.from(d.b64_json, 'base64') : null;
    if (buf?.length) sawAnyData = true;
    const info = parseGif(buf);
    if (info && info.frames >= 2) {
      console.log(`[bot] 生 GIF 验真通过：${info.frames} 帧、${buf.length} 字节、循环=${info.loop}`);
      return buf;
    }
  }
  if (!sawAnyData) throw new Error('生 GIF 接口返回里没有 b64_json 数据，可能改版了');
  // 有返回但全是静态图/单帧——如实报告，不拿静态图冒充动图
  throw new Error('这次生成出来的是静态图不是动图（没验出多帧 GIF）——换个描述强调「循环连续动画」再试一次吧喵');
}
