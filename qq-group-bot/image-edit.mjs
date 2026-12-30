// 图生图独立通道：本轮原文 + 一张真实参考图；不依赖会话模型/历史 prompt。
export function originalEditText(event) {
  return (Array.isArray(event.message) ? event.message : [])
    .filter(s => s.type === 'text').map(s => s.data?.text ?? '').join('');
}

export class ImageEditRouter {
  constructor({ now = Date.now, ttl = 10 * 60 * 1000 } = {}) {
    this.now = now; this.ttl = ttl; this.successes = new Map();
  }
  key(scope, user) { return JSON.stringify([String(scope), String(user)]); }
  remember(scope, user, image) {
    const now = this.now();
    for (const [key, value] of this.successes) if (now - value.at >= this.ttl) this.successes.delete(key);
    this.successes.delete(this.key(scope, user));
    this.successes.set(this.key(scope, user), { image: Buffer.from(image), at: now });
    // 有界内存；最多保留 32 张、总共 64MB，不持久化用户图。
    let bytes = [...this.successes.values()].reduce((n, v) => n + v.image.length, 0);
    for (const [key, value] of this.successes) {
      if (bytes <= 64 * 1024 * 1024 && this.successes.size <= 32) break;
      bytes -= value.image.length; this.successes.delete(key);
    }
  }
  previous(scope, user) {
    const key = this.key(scope, user), value = this.successes.get(key);
    if (value && this.now() - value.at < this.ttl) return value.image;
    this.successes.delete(key); return null;
  }
  async run({ event, scope, enabled, loadReply, loadImage, edit, send, ack, judge, draw, recentText = '' }) {
    const segs = Array.isArray(event.message) ? event.message : [];
    const prompt = originalEditText(event);
    const attached = segs.filter(s => s.type === 'image');
    const replies = segs.filter(s => s.type === 'reply');

    // 引用提前解析（12-08 指挥官指令：所有引用一律模型判意——判官必须看到引用里
    // 是文字还是图、写了什么，否则「引用文字当素材画图」会被误判成「改图没图可改」）
    let quotedMsg = null, quotedSegs = null, quotedText = '', quotedImages = 0;
    if (replies.length > 1) throw new Error('请只引用一条消息');
    if (replies.length === 1) {
      quotedMsg = await loadReply(replies[0].data?.id);
      if (!Array.isArray(quotedMsg?.message)) throw new Error('引用消息读取失败，请重新引用');
      quotedSegs = quotedMsg.message;
      quotedImages = quotedSegs.filter(s => s.type === 'image').length;
      quotedText = quotedSegs.filter(s => s.type === 'text')
        .map(s => s.data?.text ?? '').join('\n');
    }

    if (!judge) throw new Error('功能意图识别未配置');
    const judgeContext = JSON.stringify({
      currentMessage: prompt,
      attachedImages: attached.length,
      quotedMessage: quotedText,
      quotedImages,
      quoteCount: replies.length,
      previousImageAvailable: !replies.length && !!this.previous(scope, event.user_id),
      recentConversation: recentText,
    });
    const verdict = await judge(judgeContext);
    if (['none', 'video', 'voice', 'song', 'random_image'].includes(verdict)) return false;
    if (verdict === 'draw' || verdict === 'gif') {
      if (!enabled) throw new Error('画画业务暂停营业');
      if (!draw) throw new Error('画图功能未配置');
      const material = [prompt, quotedText].filter(Boolean).join('\n');
      await draw({ prompt: material, quotedText, animated: verdict === 'gif' });
      return true;
    }
    if (verdict !== 'edit') throw new Error('功能意图识别返回了无效结果');
    if (!enabled) throw new Error('画画业务暂停营业');
    let candidates = attached;
    if (!candidates.length && replies.length) {
      // 显式引用优先且失败不回退，避免误拿用户上次成功图。
      if (replies.length !== 1) throw new Error('请只引用一条含图片的消息');
      if (!quotedSegs) {
        // 判意阶段没拉到引用，这里再拉一把（loadReply=getMsgResolvingUrls 自带 3 把重试）
        quotedMsg = await loadReply(replies[0].data?.id);
        quotedSegs = Array.isArray(quotedMsg?.message) ? quotedMsg.message : [];
      }
      // 群聊校验归属（防跨群拿图）；私聊只有白名单指挥官和机器人两个人，
      // 引用什么都算本人授权——旧 pv 归属校验因 get_msg 字段形状差异必误杀
      // （11-23 实锤：私聊引用自己的图报「无法确认私聊引用图片归属」），直接放开
      if (!String(scope).startsWith('pv') && quotedMsg?.group_id != null && String(quotedMsg.group_id) !== String(scope)) throw new Error('引用图片不属于当前会话');
      candidates = quotedSegs.filter(s => s.type === 'image');
      if (!candidates.length) {
        throw new Error('引用消息没有可用图片，请附上一张参考图');
      }
    }
    // 多图支持（2026-11-23 指挥官指示）：官方 edits 端点最多 16 张参考图，
    // 多图合照/对比场景直接全收，不再「首版仅单张」。
    if (candidates.length > 16) throw new Error('参考图最多 16 张，多的先删掉再发');
    const references = candidates.length
      ? await Promise.all(candidates.map((s) => loadImage(s)))
      : [this.previous(scope, event.user_id)].filter(Boolean);
    if (!references.length || references.some((b) => !b?.length)) throw new Error('缺少可用参考图片，请附图或引用含图消息');
    // 「收到」回执 + 接管日志（11-19 实锤：编辑一把 1~3 分钟且全程无日志，
    // 群里体感就是没反应——出图慢可以等，无声干等不行）
    if (ack) { try { await ack(); } catch { /* 回执发不出去不挡正事 */ } }
    const output = await edit(prompt, references);
    await send(output);
    this.remember(scope, event.user_id, output);
    return true;
  }
}
