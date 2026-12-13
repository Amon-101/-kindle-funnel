// LINE Messaging API 連携
// 友だち追加 → 挨拶＋合言葉の案内＋特典URLを返信
// 合言葉（巻末LPに表示された6文字）を受信 → LPの流入元とLINEユーザーを紐付け
const crypto = require('node:crypto');
const config = require('./config');

function verifySignature(rawBody, signature) {
  if (!config.line.channelSecret || !signature) return false;
  const expected = crypto.createHmac('sha256', config.line.channelSecret).update(rawBody).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function api(path, body, method = 'POST') {
  if (!config.line.accessToken) return null;
  const res = await fetch(`https://api.line.me${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.line.accessToken}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`LINE API ${res.status}: ${await res.text()}`);
  return res.status === 200 && method === 'GET' ? res.json() : null;
}

const reply = (replyToken, messages) => api('/v2/bot/message/reply', { replyToken, messages });

async function profileName(userId) {
  try {
    const p = await api(`/v2/bot/profile/${encodeURIComponent(userId)}`, null, 'GET');
    return p ? p.displayName : null;
  } catch {
    return null;
  }
}

function bonusMessages(funnel, lead, { linked = false } = {}) {
  const intro = linked
    ? '合言葉を確認しました。ありがとうございます！'
    : `友だち追加ありがとうございます！\n『${config.brand.bookTitle}』の著者、${config.brand.author}です。`;
  return [
    {
      type: 'text',
      text: `${intro}\n\nお約束の読者特典はこちらからお受け取りください👇\n${funnel.urls.bonus(lead)}\n\n特典ページでメールアドレスをご登録いただくと、本書の続きとなる実践メール講座もお届けします。`,
    },
  ];
}

// 受信イベントを処理して、返信したメッセージを返す（デモ画面からも利用）
async function handleEvent(funnel, ev) {
  const userId = ev.source && ev.source.userId;
  if (!userId) return [];
  let messages = [];
  if (ev.type === 'follow') {
    const name = ev.displayName || (await profileName(userId));
    const lead = funnel.lineFollow(userId, name);
    messages = bonusMessages(funnel, lead);
  } else if (ev.type === 'message' && ev.message && ev.message.type === 'text') {
    const text = ev.message.text.trim();
    const code = (text.match(/[A-HJ-NP-Z2-9]{6}/i) || [])[0];
    let lead = code ? funnel.lineLinkRef(userId, code) : null;
    if (lead) {
      messages = bonusMessages(funnel, lead, { linked: true });
    } else if (/特典|とくてん|プレゼント/.test(text)) {
      lead = funnel.lineFollow(userId, null);
      messages = bonusMessages(funnel, lead);
    } else {
      messages = [{ type: 'text', text: '特典をご希望の方は「特典」と送信してください。' }];
    }
  }
  if (messages.length && ev.replyToken) await reply(ev.replyToken, messages);
  return messages;
}

module.exports = { verifySignature, handleEvent, isLive: () => !!(config.line.channelSecret && config.line.accessToken) };
