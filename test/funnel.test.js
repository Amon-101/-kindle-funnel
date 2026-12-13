// 導線全体（巻末LP → LINE → 特典 → メール → 講座 → 会員サイト）のE2Eテスト
process.env.SEQUENCE_UNIT_MINUTES = '1';
process.env.LINE_CHANNEL_SECRET = '';
const test = require('node:test');
const assert = require('node:assert');
const { open } = require('../src/db');
const { createApp } = require('../src/server');

test('funnel end to end', async () => {
  const db = open(':memory:');
  const app = createApp(db);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookies = {};
  const jar = (res) => {
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      cookies[kv.slice(0, i)] = kv.slice(i + 1);
    }
  };
  const req = async (path, opts = {}) => {
    const res = await fetch(base + path, {
      redirect: 'manual',
      ...opts,
      headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), ...(opts.headers || {}) },
    });
    jar(res);
    return res;
  };
  const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

  try {
    // ① 巻末リンクからLPへ
    let res = await req('/?flow=down&sub=B0TEST&sig=x&lref=y');
    assert.equal(res.status, 302);
    res = await req(res.headers.get('location'));
    const lpHtml = await res.text();
    assert.match(lpHtml, /LINEで特典を受け取る/);
    const code = lpHtml.match(/class="code">([A-Z0-9]{6})</)[1];

    // ② LINEへ（デモ）
    res = await req('/go/line');
    assert.equal(res.headers.get('location'), '/demo/line');
    const ev = (body) => req('/demo/line/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    let out = await ev({ type: 'follow', displayName: '山田', source: { userId: 'Udemotest1' } });
    assert.match(out.messages[0].text, /友だち追加ありがとうございます/);
    const firstBonusPath = new URL(out.messages[0].text.match(/https?:\/\/\S+/)[0]).pathname;
    out = await ev({ type: 'message', source: { userId: 'Udemotest1' }, message: { type: 'text', text: code } });
    assert.match(out.messages[0].text, /合言葉を確認しました/);
    const bonusPath = new URL(out.messages[0].text.match(/https?:\/\/\S+/)[0]).pathname;

    // LP由来のリードに統合されていること
    const leads = db.prepare('SELECT * FROM leads WHERE merged_into IS NULL').all();
    assert.equal(leads.length, 1);
    assert.equal(leads[0].sub, 'B0TEST');
    assert.equal(leads[0].line_user_id, 'Udemotest1');
    assert.equal(leads[0].line_name, '山田');

    // 友だち追加時に送ったURLも、統合後のリードの特典ページとして開ける
    res = await req(firstBonusPath);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes(`/b/${leads[0].token}/subscribe`));

    // ③ 特典ページ → ④ メール登録
    res = await req(bonusPath);
    assert.match(await res.text(), /特典をお受け取りください/);
    res = await req(`${bonusPath}/subscribe`, form({ name: '', email: 'bad' }));
    assert.equal(res.status, 400);
    res = await req(`${bonusPath}/subscribe`, form({ name: '山田太郎', email: 'Taro@Example.com' }));
    assert.equal(res.status, 303);
    let mails = db.prepare('SELECT * FROM outbox ORDER BY id').all();
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to_addr, 'taro@example.com');
    assert.match(mails[0].body, /山田太郎 様/);

    // ステップメールが時間経過で送られる
    db.exec("UPDATE email_queue SET send_at = datetime('now', '-1 minute')");
    await app.locals.funnel.processQueue();
    mails = db.prepare('SELECT * FROM outbox ORDER BY id').all();
    assert.equal(mails.length, 5);
    const coursePath = new URL(mails[2].body.match(/https?:\/\/\S+\/course\/\S+/)[0]).pathname;

    // ⑤ 講座案内 → 申込
    res = await req(coursePath);
    assert.match(await res.text(), /講座に申し込む/);
    res = await req(`${coursePath}/apply`, form({ name: '山田太郎', email: 'taro@example.com', agree: '1' }));
    assert.match(await res.text(), /お申し込みありがとうございます/);

    // ⑥ 会員サイト（メールのマジックリンクでログイン）
    res = await req('/members');
    assert.equal(res.headers.get('location'), '/members/login');
    const loginMail = db.prepare("SELECT * FROM outbox WHERE subject LIKE '%会員サイト%'").get();
    const authPath = new URL(loginMail.body.match(/https?:\/\/\S+\/members\/auth\/\S+/)[0]).pathname;
    res = await req(authPath);
    assert.equal(res.headers.get('location'), '/members');
    res = await req('/members');
    assert.match(await res.text(), /ようこそ、山田太郎 様/);
    res = await req('/members/lessons/l1/done', { method: 'POST' });
    res = await req('/members');
    assert.ok((await res.text()).includes(`進捗 1 / ${require("../src/config").lessons.length}`));
    // マジックリンクは使い捨て
    cookies = {};
    res = await req(authPath);
    assert.equal(res.status, 400);

    // 管理画面
    res = await req('/admin');
    assert.equal(res.status, 401);
    const auth = { authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64') };
    res = await req('/admin', { headers: auth });
    const admin = await res.text();
    for (const label of ['① 巻末LP訪問', '④ メール登録', '⑥ 会員サイトログイン']) assert.ok(admin.includes(label));
    const stats = app.locals.funnel.stats();
    assert.deepEqual(stats.map((s) => s.count), [1, 1, 1, 1, 1, 1, 1, 1]);
    res = await req('/admin/leads.csv', { headers: auth });
    assert.match(await res.text(), /B0TEST/);

    // 配信停止
    res = await req(`/unsubscribe/${leads[0].token}`, { method: 'POST' });
    assert.equal(db.prepare('SELECT unsubscribed FROM leads').get().unsubscribed, 1);
  } finally {
    server.close();
  }
});

test('admin test mail sends rendered step emails without touching the queue', async () => {
  const db = open(':memory:');
  const app = createApp(db);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = 'Basic ' + Buffer.from('admin:admin').toString('base64');
  const post = (body, headers = {}) =>
    fetch(base + '/admin/test-mail', {
      method: 'POST',
      redirect: 'manual',
      headers: { authorization: auth, 'content-type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(body).toString(),
    });
  try {
    let res = await post({ to: 'me+t@example.com', step: 'all', name: '確認' });
    assert.equal(res.status, 303);
    assert.match(res.headers.get('location'), /test=ok&n=5/);
    const mails = db.prepare('SELECT * FROM outbox').all();
    assert.equal(mails.length, 5);
    assert.ok(mails.every((m) => m.subject.startsWith('[テスト]') && m.body.includes('確認 様')));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM email_queue').get().n, 0);
    res = await post({ to: 'me@example.com', step: '2' });
    assert.match(res.headers.get('location'), /n=1/);
    res = await post({ to: 'bad', step: '0' });
    assert.match(res.headers.get('location'), /test=bad/);
    res = await post({ to: 'me@example.com', step: '0' }, { origin: 'https://evil.example' });
    assert.equal(res.status, 403);
    res = await fetch(base + '/admin?test=ok&n=5', { headers: { authorization: auth } });
    assert.match(await res.text(), /5通のテストメールを送りました/);
  } finally {
    server.close();
  }
});

test('privacy policy and terms pages render with placeholders', async () => {
  const server = createApp(open(':memory:')).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [path, title] of [['/privacy', 'プライバシーポリシー'], ['/terms', '利用規約'], ['/tokushoho', '特定商取引法に基づく表記']]) {
      const res = await fetch(base + path);
      assert.equal(res.status, 200);
      const body = await res.text();
      assert.ok(body.includes(`<h1 class="display-2">${title}</h1>`));
      assert.ok(body.includes('【要記入：事業者名】'));
    }
    const lp = await (await fetch(base + '/lp')).text();
    assert.ok(lp.includes('href="/privacy"') && lp.includes('href="/terms"') && lp.includes('href="/tokushoho"'));
    const course = await (await fetch(base + '/course')).text();
    assert.ok(course.includes('お支払い時期') && course.includes('【要記入：支払方法】'));
  } finally {
    server.close();
  }
});

test('invite link enrolls an external buyer once', async () => {
  const db = open(':memory:');
  const app = createApp(db);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64') };
  const form = (o) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  try {
    let res = await fetch(base + '/admin/invites', { ...form({ note: 'ココナラ テスト様' }), headers: { ...form({}).headers, ...auth } });
    assert.equal(res.status, 303);
    const inv = db.prepare('SELECT * FROM invites').get();
    assert.equal(inv.note, 'ココナラ テスト様');
    res = await fetch(`${base}/join/${inv.token}`);
    assert.match(await res.text(), /登録して会員サイトへ/);
    res = await fetch(`${base}/join/${inv.token}`, form({ name: '購入者', email: 'Buyer@Example.com', agree: '1' }));
    assert.match(await res.text(), /お申し込みありがとうございます/);
    assert.equal(db.prepare('SELECT email FROM members').get().email, 'buyer@example.com');
    assert.ok(db.prepare("SELECT 1 FROM outbox WHERE to_addr = 'buyer@example.com' AND body LIKE '%/members/auth/%'").get());
    res = await fetch(`${base}/join/${inv.token}`, form({ name: '別人', email: 'other@example.com', agree: '1' }));
    assert.equal(res.status, 410);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM members').get().n, 1);
    res = await fetch(`${base}/admin`, { headers: auth });
    assert.match(await res.text(), /登録済.*購入者/);
  } finally {
    server.close();
  }
});

test('admin can enroll a buyer directly by email', async () => {
  const db = open(':memory:');
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (o) =>
    fetch(base + '/admin/members', {
      method: 'POST',
      redirect: 'manual',
      headers: { authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(o).toString(),
    });
  try {
    let res = await post({ name: '購入者', email: 'Pay@Example.com' });
    assert.match(res.headers.get('location'), /member=ok/);
    assert.equal(db.prepare('SELECT email FROM members').get().email, 'pay@example.com');
    res = await post({ email: 'pay@example.com' });
    assert.match(res.headers.get('location'), /member=resent/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE body LIKE '%/members/auth/%'").get().n, 2);
    res = await post({ email: 'nope' });
    assert.match(res.headers.get('location'), /member=bad/);
  } finally {
    server.close();
  }
});

test('reader without LINE can get the bonus by email from the LP', async () => {
  const db = open(':memory:');
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const req = async (path, opts = {}) => {
    const res = await fetch(base + path, { redirect: 'manual', ...opts, headers: { cookie, ...(opts.headers || {}) } });
    const set = res.headers.getSetCookie().map((c) => c.split(';')[0]);
    if (set.length) cookie = set.join('; ');
    return res;
  };
  const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  try {
    let res = await req('/lp?sub=ai-gundan');
    assert.match(await res.text(), /メールで特典を受け取る/);
    res = await req('/lp/subscribe', form({ email: 'x' }));
    assert.equal(res.status, 400);
    res = await req('/lp/subscribe', form({ name: '読者', email: 'reader@example.com' }));
    assert.equal(res.status, 303);
    const lead = db.prepare('SELECT * FROM leads').get();
    assert.equal(lead.sub, 'ai-gundan');
    assert.equal(lead.email, 'reader@example.com');
    assert.equal(res.headers.get('location'), `/b/${lead.token}`);
    const mail = db.prepare('SELECT * FROM outbox').get();
    assert.ok(mail.body.includes(`/b/${lead.token}`));
  } finally {
    server.close();
  }
});
