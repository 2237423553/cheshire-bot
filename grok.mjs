// Grok 实时联网搜索（sui-xiang.net 新端点，2026-12-09 指挥官提供接入文档）：
//   POST /v1/web_search（网页）/ /v1/x_search（X 平台），JSON {query, max_results}，
//   Bearer 用本分组 KEY（同生图 imggenKey）。计费固定 0.06 元/次、失败不扣费；
//   Grok 实时检索一般 10~30 秒才回——超时给足 90s。网络抖动重试 3 把（先重试后认命），
//   HTTP 状态码错与超时不磨；报错一律人话，不漏底层英文。
import { cfg } from './config.mjs';

// KEY 选择：grokKey 填了真值就用它（接入文档要求用有 Grok Search 权限分组的 KEY），
// 占位符/没填状态回落 imggenKey（12-09 实测 imggenKey 分组 404 不支持 Web Search，
// 留回落只是为了还没拿到新 KEY 时的兼容，拿到 KEY 前搜索就是 404 人话报错）。
function grokKey() {
  const k = String(cfg.grokKey ?? '');
  return k && !k.includes('在这里填') ? k : cfg.imggenKey;
}

const WEB_URL = 'https://www.sui-xiang.vip/v1/web_search';
const X_URL = 'https://www.sui-xiang.vip/v1/x_search';

async function grokSearch(url, query, maxResults) {
  let lastErr = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) {
      console.warn(`[grok] 搜索网络抖动（${lastErr}），缓 3s 重试（第 ${attempt}/3 把）`);
      await new Promise((r) => setTimeout(r, 3000));
    }
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${grokKey()}`,
          'Content-Type': 'application/json',
          'User-Agent': 'qq-group-bot/1.0',
        },
        body: JSON.stringify({ query, max_results: maxResults }),
        signal: AbortSignal.timeout(90 * 1000),
      });
      if (!r.ok) {
        // HTTP 状态码错是确定性失败，重试没意义，直接报人话
        const t = await r.text().catch(() => '');
        throw Object.assign(new Error(`搜索接口 HTTP ${r.status}${t ? '：' + t.slice(0, 120) : ''}`), { http: true });
      }
      const j = await r.json().catch(() => null);
      const rawList = j?.results ?? j?.data?.results;
      if (!Array.isArray(rawList)) return [];
      return rawList
        .map((x) => ({
          title: String(x?.title ?? '').trim(),
          url: String(x?.url ?? '').trim(),
          snippet: String(x?.snippet ?? '').trim(),
        }))
        .filter((x) => x.title || x.url || x.snippet);
    } catch (e) {
      if (e.http) throw e;
      lastErr = e.message;
      // 超时不磨：90s 一把太贵，群里的人等不起
      if (e.name === 'TimeoutError' || e.name === 'AbortError') {
        throw new Error('Grok 搜索超时（超过 90 秒）——稍后再试一次喵');
      }
    }
  }
  throw new Error(`Grok 搜索连不上（网络抖动，重试 3 次都不行）：${lastErr}`);
}

export function searchWeb(query, maxResults = 8) { return grokSearch(WEB_URL, query, maxResults); }
export function searchX(query, maxResults = 8) { return grokSearch(X_URL, query, maxResults); }

/** 双路合并搜索（12-10 指挥官指令：grok-web-search 与 grok-x-search 一起搜）——
 *  web 与 X 并行 allSettled，一路挂另一路活着就带部分结果走，两路全灭才抛人话。
 *  每条结果带 via 标记（web/x），交给模型区分来源。 */
export async function searchBoth(query, maxEach = 6) {
  const [w, x] = await Promise.allSettled([searchWeb(query, maxEach), searchX(query, maxEach)]);
  const web = w.status === 'fulfilled' ? w.value.map((r) => ({ ...r, via: 'web' })) : [];
  const xs = x.status === 'fulfilled' ? x.value.map((r) => ({ ...r, via: 'x' })) : [];
  if (w.status === 'rejected' && x.status === 'rejected') {
    const why = [w.reason?.message, x.reason?.message].filter(Boolean).join('；');
    throw new Error(why || '两路搜索都失败了');
  }
  if (w.status === 'rejected') console.warn('[grok] web 路挂了（X 路活着）：', w.reason?.message);
  if (x.status === 'rejected') console.warn('[grok] X 路挂了（web 路活着）：', x.reason?.message);
  // 交错合并：web/x 轮流取，两路来源在结果里均匀分布
  const merged = [];
  const maxLen = Math.max(web.length, xs.length);
  for (let i = 0; i < maxLen; i++) {
    if (web[i]) merged.push(web[i]);
    if (xs[i]) merged.push(xs[i]);
  }
  return merged;
}
