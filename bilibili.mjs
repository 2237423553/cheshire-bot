// ═══════════════════════════════════════════════════════════════════════
//  B站视频理解 —— 直链直传 MiMo（2026-10-20 实测打通）
//
//  链路：BV号/b23.tv 短链
//        → view API 拿标题/分P/cid（免登录）
//        → playurl API（platform=html5）拿「音画合一 mp4 直链」（免登录 720P 封顶）
//        → video_url 直传模型看片（实测直链不校验 Referer，模型服务器裸拉 206）
//
//  约束备忘：
//    · 直链带 upsig 签名 + deadline，几小时过期 → 现取现喂，绝不囤链接
//    · 720P 码率 ≈1.95Mbps → 300MB ≈ 20 分钟；超长走下载/字幕路线，这里管不了
//    · 会员/付费/充电视频拿不到 durl，会明着报错
//    · 720P 以上要 SESSDATA + DASH 音画分离流 —— 不做，总结场景 720P 够用
//
//  bot.mjs（群聊）和 ../bilibili-summarize.mjs（命令行）共用这套引擎。
// ═══════════════════════════════════════════════════════════════════════

import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.mjs';
import { CANNED_REFUSAL_RE } from './providers.mjs';

const UA_API = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
// MiMo URL 直传官方上限 300MB，留点余量防签名参数差异
const MAX_VIDEO_BYTES = 290 * 1024 * 1024;

/** 从一段文本里抠出B站视频入口：BV 号优先，其次官方短链（b23.tv / bili2233.cn）。没有返回 null */
export function extractBvLink(text) {
  const s = String(text ?? '');
  const full = s.match(/https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]{10})[^\s"'<>]*/i);
  if (full) {
    const p = pageOf(full[0]);
    return p ? `${full[1]}?p=${p}` : full[1];
  }
  const bv = s.match(/BV[0-9A-Za-z]{10}(?:\?p=\d+)?/);
  if (bv) return bv[0];
  const short = s.match(/https?:\/\/(?:b23\.tv|bili2233\.cn)\/[0-9A-Za-z]+/i);
  return short ? short[0] : null;
}

function pageOf(url) {
  const m = String(url).match(/[?&]p=(\d+)/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 1 ? n : 1;
}

/** 输入归一成 BV 号（b23.tv 短链要跟一次重定向） */
export async function resolveBV(input) {
  let s = String(input ?? '').trim();
  if (!s) throw new Error('没给链接或 BV 号');

  const bv = s.match(/BV[0-9A-Za-z]{10}/);
  if (bv) return { bvid: bv[0], page: pageOf(s) ?? 1 };

  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  const r = await fetch(s, {
    method: 'GET',
    redirect: 'follow',
    headers: { 'User-Agent': UA_API },
    signal: AbortSignal.timeout(30_000),
  });
  const finalUrl = r.url ?? '';
  const bv2 = finalUrl.match(/BV[0-9A-Za-z]{10}/);
  if (!bv2) throw new Error(`短链没解析出 BV 号（最终落到：${finalUrl.slice(0, 120)}）`);
  return { bvid: bv2[0], page: pageOf(s) ?? pageOf(finalUrl) ?? 1 };
}

/** view API 拿标题 / 分P / cid */
export async function fetchView(bvid) {
  const r = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, {
    headers: { 'User-Agent': UA_API },
    signal: AbortSignal.timeout(30_000),
  });
  // B 站风控/网关异常时会回 HTML 状态页 —— 裸 r.json() 抛 SyntaxError 进群很难看
  //（10-30 评审），统一兜 {} 并按「拿不到数据」翻人话
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code !== 0) throw new Error(`view API 没拿到数据（HTTP ${r.status}，疑似风控/网关问题）：${String(j.message ?? '').slice(0, 80)}`);
  const d = j.data;
  return {
    title: d.title,
    desc: d.desc ?? '',
    duration: d.duration ?? 0,
    owner: d.owner?.name ?? '未知UP主',
    pages: (d.pages ?? []).map((p) => ({ cid: p.cid, part: p.part, duration: p.duration })),
  };
}

/** playurl API 拿音画合一 mp4 直链。
 *  ⚠️ 官方口径 URL 直传上限 300MB，但实际瓶颈是 MiMo 服务端拉直链约 50s 内部时限
 *  （12-20 实锤：91.1MB/13min 三连 500 且都精准挂 ~51s；本地实测 B 站 CDN ~1MB/s，
 *  91MB 要 94s 拉不完；360P 34MB 拉 35s → 端到端 200 出总结）。
 *  html5 直链平台只有 720P/360P 两档（qn=32 实测回落 360P；DASH 流要登录，不做）。
 *  策略：720P 默认先试（≤290MB 就给，服务端拉取速度不恒定，不拍死线预降档）；
 *  forceQn=16 用于模型 500 后的第二把——降 360P 提高拉取成功率，而非同质量空磨。 */
export async function fetchDirectUrl(bvid, cid, log = () => {}, forceQn = null) {
  for (const qn of forceQn ? [forceQn] : [64, 16]) {
    const u = `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=${qn}&platform=html5&high_quality=1`;
    const r = await fetch(u, {
      headers: { 'User-Agent': UA_API, Referer: 'https://www.bilibili.com/' },
      signal: AbortSignal.timeout(30_000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.code !== 0) throw new Error(`playurl API 没拿到数据（HTTP ${r.status}，疑似风控/网关问题）：${String(j.message ?? '').slice(0, 80)}`);
    const durl = j.data?.durl?.[0];
    if (!durl?.url) throw new Error('playurl 返回里没有 durl.url（视频可能是会员/付费/充电专属，走不通）');
    const mb = ((durl.size ?? 0) / 1024 / 1024).toFixed(1);
    // qn=32（480P）实测被 B 站回落成 360P，请求 64/16 之外的档位没有意义
    if ((durl.size ?? 0) <= MAX_VIDEO_BYTES) return { url: durl.url, quality: j.data.quality, sizeMB: mb };
    log(`${qn === 64 ? '720P' : '360P'} 有 ${mb}MB，超 ${Math.floor(MAX_VIDEO_BYTES / 1048576)}MB 上限，${qn === 64 ? '降 360P 再试' : '没办法了'}`);
    if (qn === 16) throw new Error('360P 也超过 300MB 上限 —— 视频太长，总结不了');
  }
  throw new Error('拿不到可用的视频直链');
}

/** 秒 → 「x分x秒」 */
export function fmtDur(sec) {
  sec = Math.round(sec ?? 0);
  const m = Math.floor(sec / 60), s = sec % 60;
  return m ? `${m}分${String(s).padStart(2, '0')}秒` : `${s}秒`;
}

async function callLLM(body) {
  const payload = JSON.stringify(body);
  // 视频理解是分钟级长请求，网关偶发回非 JSON/截断包（10-30 实战实锤：200+非 JSON，
  // 同视频最小复现立刻成功——纯瞬时故障）。解析失败**重试一把**；现场原文头落 stderr
  // 留证（不外发）；HTTP 硬错重试价值不大直接抛人话。
  let goodBody = '';
  let r = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((res) => setTimeout(res, 4000));   // 网关缓一缓再打
      console.warn('[bilibili] LLM 响应解析失败，4s 后重试一把');
    }
    r = await fetch(cfg.llmUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${cfg.llmKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'bilibili-summarize/1.0',
        'x-opencode-session': 'bilibili-summarize', // 稳定会话 ID（OpenCode 要求，坑8；Token Plan 无视此头）
        ...(cfg.llmHeaders ?? {}),                  // 自定义头放最后，允许覆盖
      },
      body: payload,
      signal: AbortSignal.timeout(15 * 60_000), // 视频理解慢，给足 15 分钟
    });
    goodBody = await r.text();
    let j = null;
    try { j = JSON.parse(goodBody.length ? goodBody : 'null'); }
    catch {
      // HTTP 硬错（如 500/502 HTML 网关页）保留状态码立即抛出，供 summarizeVideo 识别降档
      if (!r.ok) throw new Error(`LLM HTTP ${r.status}: ${goodBody.slice(0, 120)}`);
      continue;   // 200 非 JSON：下一把再试（现场在 goodBody，循环外留证）
    }
    if (!r.ok) throw new Error(`LLM HTTP ${r.status}: ${String(j?.error?.message ?? goodBody.slice(0, 120))}`);
    if (j?.error) throw new Error(`LLM 错误: ${JSON.stringify(j.error).slice(0, 300)}`);
    if (!j?.choices) throw new Error(`LLM 返回结构不对（HTTP ${r.status}）：${goodBody.slice(0, 100)}`);
    return j;
  }
  console.error('[bilibili] LLM 两次都无法解析成 JSON：status=', r?.status, 'body头300字=', goodBody.slice(0, 300));
  throw new Error('LLM 返回不是 JSON（重试一把也不行——网关抖动，过几分钟再试喵）');
}

// ── 存档：总结落盘到 ../B站总结/，之后可批量进知识库。失败不影响主流程 ──
function archive(info, content, question) {
  try {
    const outDir = path.join(import.meta.dir, '..', 'B站总结');
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `${info.bvid}_P${info.page}.md`);
    fs.writeFileSync(
      file,
      `# ${info.title}${info.pages > 1 ? `（P${info.page}：${info.part}）` : ''}\n\n` +
      `- 链接：https://www.bilibili.com/video/${info.bvid}${info.page > 1 ? `?p=${info.page}` : ''}\n` +
      `- UP主：${info.owner}｜时长：${info.durationText}\n` +
      `- 总结时间：${new Date().toLocaleString('zh-CN')}${question ? `\n- 提问：${question}` : ''}\n\n` +
      content + '\n',
      'utf8',
    );
  } catch (e) {
    console.warn('[bilibili] 存档失败（不影响总结）：', e.message);
  }
}

/**
 * 高层入口：链接/BV号 → 看片 → 总结（含存档）。
 * onStep(line) 用于进度汇报（命令行打日志 / 机器人发「正在看」的依据），可省略。
 */
export async function summarizeVideo(input, question = '', onStep = () => {}) {
  const { bvid, page } = await resolveBV(input);
  onStep(`视频 ${bvid}（P${page}）`);

  const view = await fetchView(bvid);
  const pg = view.pages[Math.min(page, view.pages.length) - 1];
  if (!pg) throw new Error(`分P ${page} 不存在（共 ${view.pages.length}P）`);
  onStep(`《${view.title}》 UP主：${view.owner} | ${fmtDur(pg.duration)} | 共${view.pages.length}P`);

  const prompt =
    `这是一个B站视频：《${view.title}》（UP主：${view.owner}，时长 ${fmtDur(pg.duration)}）。\n` +
    `请完整观看视频后，${question ? `回答这个问题：${question}` : '给我一份总结，格式如下：\n' +
      '## 一句话概括\n## 内容要点（分点，教程类按步骤列出）\n## 值得注意的细节\n## 结论/建议'}\n` +
    `必须用简体中文回答：视频里说的哪怕是英语，时间轴上的哪一秒讲了什么，也一律用中文转述` +
    `（专用武器型号名保留英文可以，整段正文绝不许是英文）。`;

  // ⚠️ 偶发坑（2026-10-20 群内首秀踩到）：服务端偶尔拉不动直链，此时 API 照样 200、
  // 照样计费两万 tok，模型却「装看不见」回一段「无法访问外部视频」——不报错就是黑洞。
  // 对策：识别这种拒答，重新取直链（新签名新节点）再喂，最多 3 次；仍不行就明着报错。
  const REFUSAL_RE = /无法(直接)?(访问|观看|查看|处理)|不能(直接)?(观看|访问|处理)(外部)?(视频|链接)|无法观看/i;

  // ⚠️ 第二类拒答（2026-10-31 群内实锤）：内容风控罐头（HTTP 200 里藏英文拒收提示）。
  // 11-02 起罐头正则上收 providers.mjs 共享层（CANNED_REFUSAL_RE，主聊天同源）——
  // 打法：审核 ensemble 有抖动（同视频隔几分钟就过审），重试 1 把；连撞 2 次即弃，
  // 绝不缓存/存档/发群。正则细节与误伤口径见 providers.mjs 注释。
  const MODERATION_RE = CANNED_REFUSAL_RE;

  let modTries = 0;
  let emptyTries = 0;      // 「200 空正文」重试计次（只想不写的思考模型空包）
  let zhRetried = false;   // 语言MISS（英文出稿）重打计次：只放一次额外轮
  let forceQn = null;      // 模型 500 后降 360P 重试（12-20 拉取超时实锤的同质量空磨反例）
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { url: directUrl, quality, sizeMB } = await fetchDirectUrl(bvid, pg.cid, (m) => onStep(m), forceQn);
    onStep(`直链到手：${quality}P / ${sizeMB}MB（第 ${attempt} 次，签名链接现取现喂）`);

    let j;
    try {
      j = await callLLM({
        model: cfg.model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              // 与 bot.mjs 视频同款参数：URL 直传 + MiMo 精细度
              { type: 'video_url', video_url: { url: directUrl }, fps: 2, media_resolution: 'default' },
            ],
          },
        ],
        ...(cfg.thinking && cfg.thinking !== 'default' ? { thinking: cfg.thinking } : {}),
      });
    } catch (e) {
      // 错误分流（12-20 实锤修正：旧版把任何 HTTP 错误 + >30MB 一律说成「太大」，
      // 掩盖了真实病因）。状态码从报错话里抠（HTTP xxx / 200 裹 {"error":{"code":"500"}}）：
      // · 400 类 = 参数被拒（12-12 实锤形态），片大才报「太大」人话
      // · 500/502/504 类 = 服务端拉直链超时/处理失败：720P 还没降过档就降 360P 重试
      //   （成功上限提质量、失败换低档，比固定预降档更吃服务端拉取速度的波动）；
      //   已是 360P 才如实报错带原话，不冒充「太大」
      const sm = /HTTP (\d{3})/.exec(e.message) ?? /"code"\s*:\s*"?(\d{3})"?/.exec(e.message);
      const status = sm ? Number(sm[1]) : 0;
      if (status === 400 && Number(sizeMB) > 30) {
        throw new Error(`这条视频太大（${sizeMB}MB，模型直传看不了这么大部头的），换条短点的视频喵`);
      }
      if ([500, 502, 504].includes(status) && quality !== 16) {
        forceQn = 16;
        onStep(`服务端处理 ${quality}P 失败（多半是拉直链超时），下一把降 360P 再试…`);
        continue;
      }
      throw e;
    }

    const content = j.choices?.[0]?.message?.content;
    if (!content) {
      // 空正文不再当场抛（2026-11-19 空指部实锤：HTTP 200、reasoning_content 一大篇、
      // content 空串、finish_reason=stop——思考模型偶发的「只想不写」空包）。
      // 按教义先重试后认命：继续循环（直链重取），连着两把空才明着报错。
      emptyTries++;
      const finish = j.choices?.[0]?.finish_reason ?? '?';
      if (emptyTries >= 2) {
        throw new Error(`LLM 连着 ${emptyTries} 把只思考没写正文（finish_reason=${finish}），这条视频总结不了，过一会儿再试`);
      }
      onStep('模型只出思考没写正文（空包抖动），缓一缓重试一把…');
      continue;
    }

    if (MODERATION_RE.test(content)) {
      modTries++;
      if (modTries >= 2) {
        throw new Error('视频内容被上游审核拦了喵（战争/武器类题材容易撞风控），这条咱总结不了，换条视频或过一会儿再试');
      }
      onStep('模型把内容拦了（上游审核拒答），缓一缓再试一把…');
      continue;
    }

    // ⚠️ 第三类毛病（2026-11-02 群内实锤）：中文钳失守——外国武器题材的英文视频，
    // 提示词写了「用中文回答」，模型还是通篇英文出稿（满屏英语时间轴）。
    // 对策：提示词把中文钳拧紧（见上），引擎再兜一把「中文占比」闸——英文字母
    // 明显多于汉字 = 语言MISS，敲打一把重打；连歪两次就认命先发原文（不加无限钱的额外轮）。
    const ratio = (() => {
      const cjk = (content.match(/[一-鿿]/g) ?? []).length;
      const ascii = (content.match(/[A-Za-z]/g) ?? []).length;
      return ascii < 60 || cjk * 1.2 >= ascii;   // 短稿（<60 个字母）不算翻车；汉字达到英文字母量级即算中文
    })();
    if (!ratio) {
      if (!zhRetried && attempt < 3) {
        zhRetried = true;
        onStep('总结写成英文了，敲打一把让乖乖说中文再试…');
        continue;
      }
      onStep('英文没压住，先把原文贴出来（见谅喵）');
    }

    if (!REFUSAL_RE.test(content)) {
      const info = {
        bvid, page,
        title: view.title, owner: view.owner, part: pg.part || `P${page}`,
        durationText: fmtDur(pg.duration), pages: view.pages.length,
        quality, sizeMB, attempt,
      };
      archive(info, content, question);
      return { ...info, summary: content, usage: j.usage ?? null };
    }
    if (attempt < 3) onStep('模型说看不到视频（服务端拉直链失败？），重取直链再试…');
  }
  throw new Error('模型连看 3 次都没给出总结（一直说看不到视频或拦内容），稍后再发一次试试喵');
}
