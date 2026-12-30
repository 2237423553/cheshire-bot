// ═══════════════════════════════════════════════════════════════════════
//  Exa MCP 客户端 —— 搜索/抓取走 MCP Server（https://mcp.exa.ai/mcp）
//  不再直连 Exa REST API。
//
//  协议：JSON-RPC over HTTP（Streamable），响应是 SSE 格式（event: message / data: {...}）。
//  实测无需 API key 即可用；若被限流，可在 URL 上追加 ?exaApiKey=xxx。
//
//  工具：
//    web_search_exa  必填 query + objective（Exa 要求成对给，见 bot.mjs 的 TOOLS）
//    web_fetch_exa   必填 urls（数组）
// ═══════════════════════════════════════════════════════════════════════
import { cfg } from './config.mjs';

let sessionId = '';
let ready = false;

/** MCP 的响应是 SSE 格式，遍历所有 data: 行优先取带 result/error 或匹配 id 的响应；通知类调用返回空体 */
function parseSse(txt, expectedId) {
  if (!txt?.trim()) return null;
  const dataLines = txt.split(/\r?\n/).filter((l) => l.startsWith('data:'));
  if (dataLines.length) {
    let fallback = null;
    for (const l of dataLines) {
      try {
        const obj = JSON.parse(l.slice(5).trim());
        if (expectedId !== undefined && obj?.id === expectedId) return obj;
        if (obj?.result !== undefined || obj?.error !== undefined) fallback = obj;
      } catch { /* 跳过非 JSON 行 */ }
    }
    return fallback;
  }
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

async function rpc(method, params, id) {
  // ⚠️ 必须带超时（10-24 评审）：MCP 端点一旦挂起不响应，无超时会让工具循环无限等待，
  // 这条 @ 消息永远没回音也没报错。60s 够 Exa 慢慢想，不至于卡死整条回复。
  let r;
  try {
    r = await fetch(cfg.exaMcpUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',   // MCP 规范要求两个都给
        ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...(id ? { id } : {}), method, ...(params ? { params } : {}) }),
      signal: AbortSignal.timeout(60 * 1000),
    });
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      throw new Error('Exa 搜索 60 秒没响应，已掐断这次请求（是超时不是卡死）');
    }
    throw e;
  }
  const s = r.headers.get('mcp-session-id');
  if (s) sessionId = s;
  const bodyText = await r.text();
  const parsed = parseSse(bodyText, id);
  if (!r.ok) {
    return parsed?.error ? parsed : { error: { code: r.status, message: `MCP HTTP ${r.status}${bodyText ? `：${bodyText.slice(0, 120)}` : ''}` } };
  }
  return parsed;
}

/** 初始化握手（只做一次；并发请求共享同一个进行中 Promise） */
let readyPromise = null;
async function ensureReady() {
  if (ready) return;
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const res = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'qq-group-bot', version: '1.0' },
    }, 1);
    if (!res?.result) throw new Error(res?.error?.message ?? 'MCP 初始化失败');
    await rpc('notifications/initialized');   // 规范要求握手后补一条通知，返回空体
    ready = true;
  })().finally(() => { readyPromise = null; });
  return readyPromise;
}

/** 调 MCP 工具；会话失效（如 HTTP 404/服务端回收）或返回空对象时自动重新握手再试一次 */
async function callTool(name, args) {
  await ensureReady();
  let res = await rpc('tools/call', { name, arguments: args }, Date.now());
  if (!res || res.error) {
    ready = false;
    sessionId = '';
    await ensureReady();
    res = await rpc('tools/call', { name, arguments: args }, Date.now());
  }
  if (!res) throw new Error('MCP 工具调用返回空响应');
  if (res.error) throw new Error(res.error.message ?? 'MCP 调用失败');
  const text = (res?.result?.content ?? [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n\n');
  if (res?.result?.isError) throw new Error(text || 'MCP 工具返回错误');
  return text;
}

/** Exa 匿名 MCP 免费额度耗尽时不再回错误，而是把限流提示当「搜索结果」返回
 *  （12-22 实锤：模型拿着英文提示当资料答群）。识别到就当场抛人话，
 *  走 humanizeError 正常报错链路；配了 key 后此文本不再出现。 */
const EXA_RATE_LIMIT_RE = /hit Exa's free MCP rate limit|create a free Exa account/i;
export function isRateLimitNotice(text) {
  return EXA_RATE_LIMIT_RE.test(String(text ?? ''));
}

/** 搜索。objective 是 Exa 要求的「这次搜索想达成什么」，缺省时退回用 query */
export async function search(query, objective, numResults) {
  const out = await callTool('web_search_exa', {
    query,
    objective: objective || query,
    numResults: numResults ?? cfg.searchResults,
  });
  if (isRateLimitNotice(out)) {
    throw new Error('Exa 搜索免费额度已用完（匿名通道被限流，需要注册 Exa 免费账号配 API key 才能恢复）');
  }
  return out;
}

/** 抓取网页正文 */
export async function fetchPage(url) {
  const out = await callTool('web_fetch_exa', { urls: [url] });
  if (isRateLimitNotice(out)) {
    throw new Error('Exa 抓取免费额度已用完（匿名通道被限流，需要注册 Exa 免费账号配 API key 才能恢复）');
  }
  return out;
}
