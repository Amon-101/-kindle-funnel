const config = require('./config');
const { esc } = require('./util');

const STEPS = ['Kindle本の巻末', 'LINE', '特典', 'メール', '講座のご案内', '会員サイト'];

// 設定文の装飾：**…** を赤字、改行を <br> に（先にエスケープするので安全）
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<em>$1</em>').replace(/\n/g, '<br>');

// 導線図のアイコン（線画）
const ICONS = [
  '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7.5h6"/>',
  '<path d="M4 5h16v11H10l-4.5 3.5V16H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  '<rect x="3.5" y="9" width="17" height="4"/><path d="M5.5 13v8h13v-8M12 9v12"/><path d="M12 9C10 5 6.5 5 6.5 7.2 6.5 9 12 9 12 9zm0 0c2-4 5.5-4 5.5-1.8C17.5 9 12 9 12 9z"/>',
  '<rect x="3" y="5.5" width="18" height="13"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
  '<rect x="3" y="4" width="18" height="12"/><path d="M7 8.5h6M7 11.5h10M9 20l3-4 3 4"/>',
  '<rect x="5" y="10.5" width="14" height="10"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5M12 14.5v2.5"/>',
];
function flow(active = -1) {
  return `<ol class="flow" aria-label="読者が進む6つのステップ">${STEPS.map(
    (s, i) => `<li${i === active ? ' class="on" aria-current="step"' : ''}><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[i]}</svg></span><span class="t">${esc(s)}</span></li>`
  ).join('')}</ol>`;
}
const rule = '<div class="rule" aria-hidden="true"></div>';

function steps(active) {
  if (active == null) return '';
  return `<ol class="steps" aria-label="ご案内の流れ">${STEPS.map(
    (s, i) => `<li class="${i < active ? 'done' : i === active ? 'now' : ''}"${i === active ? ' aria-current="step"' : ''}>${esc(s)}</li>`
  ).join('')}</ol>`;
}

function layout({ title, body, step = null, wide = false, head = '' }) {
  return `<!DOCTYPE html>
<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}｜${esc(config.brand.name)}</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="/style.css">${head}
</head><body>
<header class="top"><div class="wrap${wide ? ' wide' : ''}"><span class="brand">${esc(config.brand.name)}</span></div></header>
<main class="wrap${wide ? ' wide' : ''}">${steps(step)}${body}</main>
<footer class="foot"><div class="wrap${wide ? ' wide' : ''}"><nav class="foot-links"><a href="/privacy">プライバシーポリシー</a><a href="/terms">利用規約</a><a href="/tokushoho">特定商取引法に基づく表記</a></nav>© ${esc(config.brand.name)}</div></footer>
</body></html>`;
}

const lineUrls = (lead) => {
  const add = config.line.addFriendUrl;
  const send = config.line.basicId
    ? `https://line.me/R/oaMessage/${encodeURIComponent(config.line.basicId)}/?${encodeURIComponent(lead.ref_code)}`
    : '';
  return { add, send };
};

// ① 巻末LP
function lp(lead, { error = '', values = {} } = {}) {
  const { send } = lineUrls(lead);
  return layout({
    title: '読者限定特典',
    step: 0,
    body: `
<section class="s-hero">
  <span class="label">読者限定</span>
  <p class="eyebrow">『${esc(config.brand.bookTitle)}』をお読みいただいた方へ</p>
  <h1 class="display">${rich(config.lp.headline)}</h1>
  ${rule}
  <p class="lead">${esc(config.lp.lead)}</p>
</section>
<section class="s-block">
  <h2 class="display-2">受け取れる<em>特典</em></h2>
  ${rule}
  <ol class="numbered">${config.bonuses.map((b) => `<li><strong>${esc(b.title)}</strong><span>${esc(b.desc)}</span></li>`).join('')}</ol>
</section>
<section class="card cta">
  <h2 class="display-2">受け取り方は<em>2ステップ</em></h2>
  <ol class="howto">
    <li>下のボタンから、LINEで友だち追加</li>
    <li>トークで、次の合言葉を送信</li>
  </ol>
  <p class="callout passphrase">合言葉<b class="code">${esc(lead.ref_code)}</b></p>
  <a class="btn line" href="/go/line">${esc(config.lp.ctaLabel)}</a>
  ${send ? `<a class="btn ghost" href="${esc(send)}">合言葉をLINEで送る</a>` : ''}
  <p class="note">友だち追加後に届くメッセージのリンクからも受け取れます。</p>
</section>
<section class="card" id="mail">
  <h2 class="display-2">LINEをお使いでない方は<em>メール</em>で</h2>
  <p>メールアドレスを登録すると、特典ページのご案内と、本書の続きとなるメール講座をお届けします。</p>
  ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
  <form method="post" action="/lp/subscribe#mail" class="form">
    <label>お名前<input name="name" maxlength="60" autocomplete="name" value="${esc(values.name || '')}"></label>
    <label>メールアドレス<input name="email" type="email" required autocomplete="email" value="${esc(values.email || '')}"></label>
    <button class="btn ghost">メールで特典を受け取る</button>
    <p class="note">いつでもワンクリックで配信停止できます。ご登録の情報は<a href="/privacy" target="_blank">プライバシーポリシー</a>に従って取り扱います。</p>
  </form>
</section>`,
  });
}

// LINE未設定時の疑似トーク画面（動作確認用）
function lineDemo(lead) {
  return layout({
    title: 'LINE（デモ）',
    step: 1,
    body: `
<section class="card">
  <p class="badge">デモモード</p>
  <h1>LINEトーク画面の再現</h1>
  <p class="muted">LINE公式アカウントが未設定のため、友だち追加と合言葉の送信をこの画面で再現します。本番では <code>LINE_ADD_FRIEND_URL</code> などを設定すると実際のLINEに遷移します。</p>
  <div class="chat" id="chat" aria-live="polite"></div>
  <div class="chat-actions">
    <button class="btn line" id="follow">友だち追加する</button>
    <form id="say" class="row"><input name="text" value="${esc(lead.ref_code)}" aria-label="送信するメッセージ"><button class="btn small">送信</button></form>
  </div>
</section>
<script>
const uid = localStorage.demoLineUid || (localStorage.demoLineUid = 'Udemo' + Math.random().toString(36).slice(2, 12));
const chat = document.getElementById('chat');
function bubble(text, me) {
  const d = document.createElement('div'); d.className = 'bubble' + (me ? ' me' : '');
  d.innerHTML = text.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/(https?:\\/\\/\\S+)/g, '<a href="$1">$1</a>');
  chat.appendChild(d);
}
async function send(ev) {
  const r = await fetch('/demo/line/event', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ ...ev, source: { userId: uid } }) });
  const j = await r.json(); (j.messages || []).forEach(m => bubble(m.text));
}
document.getElementById('follow').onclick = () => { bubble('（友だち追加しました）', true); send({ type: 'follow', displayName: 'デモ読者' }); };
document.getElementById('say').onsubmit = e => { e.preventDefault(); const t = e.target.text.value.trim(); if (!t) return; bubble(t, true); send({ type: 'message', message: { type: 'text', text: t } }); };
</script>`,
  });
}

// ③ 特典ページ（＋④メール登録フォーム）
function bonus(lead, { error = '', values = {} } = {}) {
  const subscribed = !!lead.email && !lead.unsubscribed;
  return layout({
    title: '読者特典',
    step: subscribed ? 3 : 2,
    body: `
<section class="hero small">
  <h1>${esc(lead.name || lead.line_name || '読者')} 様、特典をお受け取りください</h1>
</section>
<section class="card">
  <ul class="dl-list">${config.bonuses
    .map((b) => `<li><div><strong>${esc(b.title)}</strong><span>${esc(b.desc)}</span></div><a class="btn small" href="${esc(b.url)}">開く</a></li>`)
    .join('')}</ul>
</section>
${
  subscribed
    ? `<section class="card ok"><h2>メール講座に登録済みです</h2><p>${esc(lead.email)} 宛にお届けしています。</p>
       <a class="btn" href="/course/${esc(lead.token)}">講座のご案内を見る</a></section>`
    : `<section class="card cta">
  <h2>さらに：無料メール講座（全5回）</h2>
  <p>本書では書ききれなかった実践のコツを、メールで5日間お届けします。</p>
  ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
  <form method="post" action="/b/${esc(lead.token)}/subscribe" class="form">
    <label>お名前<input name="name" maxlength="60" autocomplete="name" value="${esc(values.name || lead.name || lead.line_name || '')}"></label>
    <label>メールアドレス<input name="email" type="email" required autocomplete="email" value="${esc(values.email || '')}"></label>
    <button class="btn">無料で登録する</button>
    <p class="note">いつでもワンクリックで配信停止できます。ご登録の情報は<a href="/privacy" target="_blank">プライバシーポリシー</a>に従って取り扱います。</p>
  </form>
</section>`
}`,
  });
}

function subscribed(lead) {
  return layout({
    title: '登録完了',
    step: 3,
    body: `<section class="card ok"><h1>ご登録ありがとうございます</h1>
<p>${esc(lead.email)} 宛に1通目のメールをお送りしました。届かない場合は迷惑メールフォルダをご確認ください。</p>
<p><a href="/b/${esc(lead.token)}">特典ページに戻る</a></p></section>`,
  });
}

// ⑤ 講座のご案内
function course(lead, { error = '', values = {} } = {}) {
  const c = config.course;
  const payment = config.coursePaymentUrl;
  const chapters = [];
  for (const l of config.lessons) {
    const last = chapters[chapters.length - 1];
    if (last && last.name === l.chapter) last.items.push(l);
    else chapters.push({ name: l.chapter, items: [l] });
  }
  return layout({
    title: c.title,
    step: 4,
    body: `
<section class="s-hero">
  <span class="label">${esc(c.tag)}</span>
  <p class="eyebrow">${esc(c.title)}</p>
  <h1 class="display xl">${rich(c.headline)}</h1>
  ${rule}
  <p class="lead">${rich(c.sub)}</p>
  <a class="btn" href="#apply">講座の内容と申し込み</a>
</section>

<section class="s-block">
  <h2 class="display-2">${rich(c.problemTitle)}</h2>
  ${rule}
  <p>${rich(c.problemLead)}</p>
  <ul class="checks">${c.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
</section>

<section class="s-block">
  <h2 class="display-2">${rich(c.insightTitle)}</h2>
  ${rule}
  <p>${rich(c.insightBody)}</p>
  <p class="callout">${rich(c.callout)}</p>
</section>

<section class="s-block">
  <h2 class="display-2">${rich(c.flowTitle)}</h2>
  ${rule}
  ${flow(-1)}
  <p>${rich(c.flowBody)}</p>
</section>

<section class="s-block">
  <h2 class="display-2">${rich(c.deliverablesTitle)}</h2>
  ${rule}
  <ol class="deliverables">${c.deliverables
    .map((d, i) => `<li><span class="no">${String(i + 1).padStart(2, '0')}</span><strong>${esc(d.title)}</strong><span>${esc(d.desc)}</span></li>`)
    .join('')}</ol>
</section>

<section class="s-block">
  <h2 class="display-2">カリキュラム<small>全${config.lessons.length}講</small></h2>
  ${rule}
  ${chapters
    .map((ch) => `<div class="chapter-block"><h3>${esc(ch.name)}</h3><ol>${ch.items.map((l) => `<li>${esc(l.title)}</li>`).join('')}</ol></div>`)
    .join('')}
  <ul class="checks plain">${c.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
</section>

<section class="card cta" id="apply">
  <h2 class="display-2">${rich(c.ctaTitle)}</h2>
  <p class="price">受講料<b>${esc(c.price)}</b></p>
  ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
  ${require('./legal').orderSummary()}
  ${
    payment
      ? `<a class="btn" href="/course/${esc(lead.token)}/pay">${esc(config.coursePaymentLabel)}</a>${
          config.coursePaymentNote ? `<p class="note">${esc(config.coursePaymentNote)}</p>` : ''
        }`
      : `<form method="post" action="/course/${esc(lead.token)}/apply#apply" class="form">
    <label>お名前<input name="name" required maxlength="60" autocomplete="name" value="${esc(values.name || lead.name || '')}"></label>
    <label>メールアドレス<input name="email" type="email" required autocomplete="email" value="${esc(values.email || lead.email || '')}"></label>
    <label class="inline"><input type="checkbox" name="agree" value="1" required> <span><a href="/terms" target="_blank">利用規約</a>と<a href="/privacy" target="_blank">プライバシーポリシー</a>に同意します</span></label>
    <button class="btn">講座に申し込む</button>
  </form>`
  }
</section>`,
  });
}

// 受講登録（外部決済の購入者が、発行されたリンクから登録する）
function join(token, { error = '', values = {} } = {}) {
  return layout({
    title: '受講登録',
    body: `<section class="card narrow"><span class="label">受講登録</span>
<h1 class="display-2">${esc(config.course.title)}へようこそ</h1>
<p>ご購入ありがとうございます。お名前とメールアドレスを登録すると、会員サイトのログイン用リンクをメールでお送りします。</p>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/join/${esc(token)}" class="form">
  <label>お名前<input name="name" required maxlength="60" autocomplete="name" value="${esc(values.name || '')}"></label>
  <label>メールアドレス<input name="email" type="email" required autocomplete="email" value="${esc(values.email || '')}"></label>
  <label class="inline"><input type="checkbox" name="agree" value="1" required> <span><a href="/terms" target="_blank">利用規約</a>と<a href="/privacy" target="_blank">プライバシーポリシー</a>に同意します</span></label>
  <button class="btn">登録して会員サイトへ</button>
</form></section>`,
  });
}

function enrolled(member) {
  return layout({
    title: 'お申し込み完了',
    step: 5,
    body: `<section class="card ok"><h1>お申し込みありがとうございます</h1>
<p>${esc(member.email)} 宛に会員サイトのログインリンクをお送りしました。</p>
<p><a class="btn" href="/members/login">会員サイトへ</a></p></section>`,
  });
}

// ⑥ 会員サイト
function memberLogin({ sent = false, error = '' } = {}) {
  return layout({
    title: '会員ログイン',
    body: `<section class="card narrow"><h1>会員サイト ログイン</h1>
${
  sent
    ? '<p class="ok-text">ご登録のメールアドレス宛にログインリンクをお送りしました（登録がない場合は送信されません）。</p>'
    : `${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<p class="muted">パスワードは不要です。登録メールアドレスにログインリンクをお送りします。</p>
<form method="post" action="/members/login" class="form">
  <label>メールアドレス<input name="email" type="email" required autocomplete="email"></label>
  <button class="btn">ログインリンクを送る</button>
</form>`
}</section>`,
  });
}

function memberHome(member, done) {
  const total = config.lessons.length;
  const pct = Math.round((done.size / total) * 100);
  let chapter = '';
  const items = config.lessons
    .map((l) => {
      const head = l.chapter !== chapter ? `<li class="chapter">${esc((chapter = l.chapter))}</li>` : '';
      return `${head}<li><a href="/members/lessons/${esc(l.id)}"><span class="tick${done.has(l.id) ? ' on' : ''}" aria-label="${done.has(l.id) ? '完了' : '未完了'}"></span>${esc(l.title)}</a></li>`;
    })
    .join('');
  return layout({
    title: '会員サイト',
    body: `<section class="member-head"><div><p class="eyebrow">${esc(config.course.title)}</p><h1>ようこそ、${esc(member.name || '')} 様</h1></div>
<form method="post" action="/members/logout"><button class="btn ghost small">ログアウト</button></form></section>
<section class="card"><div class="progress"><div style="width:${pct}%"></div></div><p class="muted">進捗 ${done.size} / ${total} レッスン（${pct}%）</p>
<ul class="lessons">${items}</ul></section>`,
  });
}

function lesson(l, isDone, prev, next) {
  return layout({
    title: l.title,
    body: `<p><a href="/members">← レッスン一覧</a></p>
<section class="card"><p class="eyebrow">${esc(l.chapter)}</p><h1>${esc(l.title)}</h1>
${l.video ? `<div class="video"><iframe src="${esc(l.video)}" title="${esc(l.title)}" allowfullscreen></iframe></div>` : '<div class="video placeholder">動画をここに埋め込みます（config.js の video にURLを設定）</div>'}
<div class="lesson-body">${esc(l.body).replace(/\n/g, '<br>')}</div>
<form method="post" action="/members/lessons/${esc(l.id)}/done"><button class="btn${isDone ? ' ghost' : ''}">${isDone ? '完了済み（取り消す）' : 'このレッスンを完了にする'}</button></form>
<nav class="pager">${prev ? `<a href="/members/lessons/${esc(prev.id)}">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="/members/lessons/${esc(next.id)}">${esc(next.title)} →</a>` : ''}</nav>
</section>`,
  });
}

function legalPage(title, html) {
  return layout({
    title,
    body: `<article class="legal"><h1 class="display-2">${esc(title)}</h1>${rule}${html}</article>`,
  });
}

function message(title, text, link = '') {
  return layout({ title, body: `<section class="card narrow"><h1>${esc(title)}</h1><p>${esc(text)}</p>${link}</section>` });
}

// 管理画面
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);

const mailStatus = (s) =>
  s === 'sent' ? '<span class="tag ok">送信済</span>' : s === 'dev' ? '<span class="tag">記録のみ</span>' : s && s.startsWith('error') ? '<span class="tag err">失敗</span>' : '<span class="tag">送信中</span>';

function admin({ stats, sources, leads, outbox, queue, sub, status, test = {}, invites = [], inviteNew = false, memberResult = '', members = [] }) {
  const max = Math.max(1, ...stats.map((s) => s.count));
  return layout({
    title: '管理画面',
    wide: true,
    body: `<h1>集客導線ダッシュボード</h1>
<p class="muted">LINE: ${status.line ? '本番接続' : 'デモモード'} ／ メール: ${status.mail ? 'SMTP送信' : '記録のみ（開発）'} ／ ステップメール1日 = ${config.sequenceUnitMinutes}分</p>
<form class="row filter" method="get"><label>流入元(sub)で絞り込み <input name="sub" value="${esc(sub || '')}"></label><button class="btn small">適用</button>${sub ? ' <a href="/admin">解除</a>' : ''}</form>
<section class="card"><h2>ファネル</h2>
<table class="funnel"><thead><tr><th>ステップ</th><th class="num">人数</th><th></th><th class="num">前ステップ比</th><th class="num">LP比</th></tr></thead><tbody>
${stats
  .map(
    (s) => `<tr><td>${esc(s.label)}</td><td class="num">${s.count}</td><td class="barcell"><div class="bar" style="width:${(s.count / max) * 100}%"></div></td><td class="num">${pct(s.fromPrev)}</td><td class="num">${pct(s.fromTop)}</td></tr>`
  )
  .join('')}
</tbody></table></section>
<section class="card"><h2>流入元別（巻末リンクの sub / flow）</h2>
<table><thead><tr><th>sub</th><th>flow</th><th class="num">リード</th><th class="num">LINE</th><th class="num">メール</th><th class="num">申込</th></tr></thead><tbody>
${sources.map((r) => `<tr><td>${esc(r.sub)}</td><td>${esc(r.flow)}</td><td class="num">${r.leads}</td><td class="num">${r.line}</td><td class="num">${r.email}</td><td class="num">${r.enroll}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">まだデータがありません</td></tr>'}
</tbody></table></section>
<section class="card"><h2>リード（最新100件）</h2><p><a href="/admin/leads.csv">CSVダウンロード</a></p>
<div class="scroll"><table><thead><tr><th>ID</th><th>作成</th><th>合言葉</th><th>sub</th><th>LINE</th><th>メール</th><th>到達</th><th></th></tr></thead><tbody>
${leads
  .map(
    (l) => `<tr><td>${l.id}</td><td>${esc(l.created_at)}</td><td>${esc(l.ref_code)}</td><td>${esc(l.sub || '')}</td><td>${esc(l.line_name || (l.line_user_id ? '✓' : ''))}</td><td>${esc(l.email || '')}${l.unsubscribed ? '（停止）' : ''}</td><td>${esc(l.stage || '')}</td>
<td>${l.email ? `<form method="post" action="/admin/leads/${l.id}/enroll"><button class="btn small ghost">会員にする</button></form>` : ''}</td></tr>`
  )
  .join('')}
</tbody></table></div></section>
<section class="card"><h2>ステップメール予約</h2>
<table><thead><tr><th>#</th><th>件名</th><th class="num">配信日</th><th class="num">送信済</th><th class="num">待機中</th></tr></thead><tbody>
${config.sequence.map((m, i) => { const r = queue[i] || { sent: 0, pending: 0 }; return `<tr><td>${i + 1}</td><td>${esc(m.subject)}</td><td class="num">${m.day}日目</td><td class="num">${r.sent}</td><td class="num">${r.pending}</td></tr>`; }).join('')}
</tbody></table>
<h3 id="test-mail">テスト送信</h3>
<p class="muted">ステップメールを指定のアドレスに今すぐ送ります。読者の予約や集計には影響しません。件名の先頭に［テスト］が付きます。</p>
${test.result === 'ok' ? `<p class="ok-text" role="status">${test.n}通のテストメールを送りました（結果は下の「送信メール」で確認できます）。</p>` : ''}
${test.result === 'bad' ? '<p class="error" role="alert">メールアドレスを正しく入力してください。</p>' : ''}
${test.result === 'error' ? '<p class="error" role="alert">送信に失敗しました。下の「送信メール」で「失敗」の行を開くと原因が表示されます。</p>' : ''}
<form method="post" action="/admin/test-mail" class="form test-mail">
  <label>送信先<input name="to" type="email" required placeholder="you+test@gmail.com"></label>
  <label>宛名<input name="name" maxlength="60" placeholder="テスト"></label>
  <label>送る内容<select name="step"><option value="all">全${config.sequence.length}通をまとめて</option>${config.sequence
    .map((m, i) => `<option value="${i}">${i + 1}通目（${m.day}日目）${esc(m.subject)}</option>`)
    .join('')}</select></label>
  <button class="btn small">テスト送信</button>
</form></section>
<section class="card" id="members"><h2>会員登録（ペライチ・銀行振込など、購入者のメールアドレスがわかる場合）</h2>
<p class="muted">決済サービスから届いた購入通知のお名前とメールアドレスを入力すると、会員登録してログイン用リンクをメールで送ります。登録済みのアドレスを入力した場合は、ログイン用リンクを送り直します。</p>
${memberResult === 'ok' ? '<p class="ok-text" role="status">会員登録し、ログイン用リンクを送りました。</p>' : ''}
${memberResult === 'resent' ? '<p class="ok-text" role="status">登録済みの会員です。ログイン用リンクを送り直しました。</p>' : ''}
${memberResult === 'bad' ? '<p class="error" role="alert">メールアドレスを正しく入力してください。</p>' : ''}
${memberResult === 'error' ? '<p class="error" role="alert">メールの送信に失敗しました。「送信メール」で原因を確認してください。</p>' : ''}
<form method="post" action="/admin/members" class="row invite-form"><label class="grow">お名前<input name="name" maxlength="60"></label><label class="grow">メールアドレス<input name="email" type="email" required></label><button class="btn small">会員登録してメール送信</button></form>
<div class="scroll"><table><thead><tr><th>ID</th><th>登録日時(UTC)</th><th>お名前</th><th>メールアドレス</th></tr></thead><tbody>
${members.map((m) => `<tr><td>${m.id}</td><td>${esc(m.created_at)}</td><td>${esc(m.name || '')}</td><td>${esc(m.email)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">まだいません</td></tr>'}
</tbody></table></div></section>
<section class="card" id="invites"><h2>受講登録リンク（ココナラなど、購入者のメールアドレスがわからない場合）</h2>
<p class="muted">購入を確認したら、ここでリンクを発行し、ココナラの納品メッセージなどで購入者に送ってください。リンクは1回だけ使えます。購入者がお名前とメールアドレスを入力すると会員登録され、ログイン用リンクがメールで届きます。</p>
<form method="post" action="/admin/invites" class="row invite-form"><label class="grow">メモ（購入者名・取引番号など）<input name="note" maxlength="120" placeholder="例：ココナラ 〇〇様 2026/12/20"></label><button class="btn small">リンクを発行</button></form>
${inviteNew ? '<p class="ok-text" role="status">リンクを発行しました。下の一覧の一番上のURLをコピーして送ってください。</p>' : ''}
<div class="scroll"><table><thead><tr><th>発行日時(UTC)</th><th>メモ</th><th>リンク</th><th>状態</th></tr></thead><tbody>
${invites
  .map(
    (i) => `<tr><td>${esc(i.created_at)}</td><td>${esc(i.note || '')}</td><td>${i.used_at ? '<span class="muted">—</span>' : `<input class="copy" readonly value="${esc(config.baseUrl)}/join/${esc(i.token)}" onclick="this.select()" aria-label="受講登録リンク">`}</td><td>${i.used_at ? `<span class="tag ok">登録済</span> ${esc(i.name || '')} ${esc(i.email || '')}` : '<span class="tag">未使用</span>'}</td></tr>`
  )
  .join('') || '<tr><td colspan="4" class="muted">まだありません</td></tr>'}
</tbody></table></div></section>
<section class="card"><h2>送信メール（最新20件）</h2><p class="muted">時刻はUTC（日本時間 −9時間）。行をクリックすると本文とエラー内容を表示します。</p>
${outbox.map((m) => `<details><summary>${mailStatus(m.status)} ${esc(m.created_at)} → ${esc(m.to_addr)}：${esc(m.subject)}</summary>${m.status && m.status.startsWith('error') ? `<p class="error">${esc(m.status)}</p>` : ''}<pre>${esc(m.body)}</pre></details>`).join('') || '<p class="muted">まだありません</p>'}
</section>
<section class="card"><h2>計測用リンク</h2><p class="muted">Kindle本の巻末に載せるURLの形式です。sub に本ごとのIDを入れると、流入元別に集計できます。</p>
<pre>${esc(config.baseUrl)}/lp?flow=down&amp;sub=本のID</pre></section>`,
  });
}

module.exports = { join, legalPage, layout, lp, lineDemo, bonus, subscribed, course, enrolled, memberLogin, memberHome, lesson, message, admin };
