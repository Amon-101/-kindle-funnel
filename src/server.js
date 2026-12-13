const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const config = require('./config');
const { open } = require('./db');
const { createFunnel } = require('./funnel');
const line = require('./line');
const mailer = require('./mailer');
const views = require('./views');
const { sign, unsign, parseCookies, isEmail } = require('./util');

function createApp(db = open()) {
  const funnel = createFunnel(db);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  const secure = config.baseUrl.startsWith('https://');
  const setCookie = (res, name, value, days = 365) =>
    res.cookie(name, sign(value), { httpOnly: true, sameSite: 'lax', secure, maxAge: days * 86400000 });

  app.use((req, res, next) => {
    req.cookies = parseCookies(req.headers.cookie);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });

  // ② LINE Webhook（署名検証のため生のボディを使う）
  app.post('/line/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!line.verifySignature(req.body, req.get('x-line-signature'))) return res.status(401).end();
    let payload;
    try {
      payload = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).end();
    }
    res.status(200).end(); // LINE には即時に200を返す
    for (const ev of payload.events || []) {
      try {
        await line.handleEvent(funnel, ev);
      } catch (e) {
        console.error('[line]', e.message);
      }
    }
  });

  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(express.json({ limit: '20kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public'), { index: false }));

  // 巻末LPで発行したリードをCookieで追跡
  const cookieLead = (req) => {
    const id = unsign(req.cookies.lid);
    return id ? funnel.leadById(Number(id)) : null;
  };
  function ensureLead(req, res) {
    let lead = cookieLead(req);
    if (!lead) {
      const { flow, sub, sig, lref } = req.query;
      lead = funnel.createLead({ flow, sub, sig, lref });
      setCookie(res, 'lid', String(lead.id));
    }
    return lead;
  }
  const html = (res, body, status = 200) => res.status(status).type('html').send(body);
  const notFound = (res) => html(res, views.message('ページが見つかりません', 'URLをご確認ください。'), 404);

  // ① Kindle本の巻末 → LP
  // サーバーの死活監視用（Render のヘルスチェック）
  app.get('/healthz', (req, res) => {
    db.prepare('SELECT 1').get();
    res.type('text').send('ok');
  });
  app.get('/', (req, res) => res.redirect(`/lp${req.originalUrl.slice(1)}`));
  app.get('/lp', (req, res) => {
    let lead = cookieLead(req);
    // 別の本（sub）の巻末から来た場合は新しいリードとして計測
    if (lead && req.query.sub && lead.sub && lead.sub !== String(req.query.sub)) lead = null;
    if (!lead) {
      const { flow, sub, sig, lref } = req.query;
      lead = funnel.createLead({ flow, sub, sig, lref });
      setCookie(res, 'lid', String(lead.id));
    }
    funnel.track(lead.id, 'lp_view', null, { once: true });
    html(res, views.lp(lead));
  });

  // LINEを使わない読者向け：LPから直接メール登録 → 特典ページへ
  app.post('/lp/subscribe', async (req, res) => {
    let lead = ensureLead(req, res);
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();
    if (!isEmail(email))
      return html(res, views.lp(lead, { error: 'メールアドレスを正しく入力してください。', values: { email, name } }), 400);
    funnel.track(lead.id, 'mail_direct', null, { once: true });
    lead = await funnel.subscribe(lead, { email, name: name || null });
    setCookie(res, 'lid', String(lead.id));
    res.redirect(303, `/b/${lead.token}`);
  });

  app.get('/go/line', (req, res) => {
    const lead = ensureLead(req, res);
    funnel.track(lead.id, 'line_click', null, { once: true });
    res.redirect(config.line.addFriendUrl || '/demo/line');
  });

  // LINE 未設定時のデモ（本番接続時は無効）
  app.get('/demo/line', (req, res) => {
    if (line.isLive()) return res.redirect(config.line.addFriendUrl || '/lp');
    html(res, views.lineDemo(ensureLead(req, res)));
  });
  app.post('/demo/line/event', async (req, res) => {
    if (line.isLive()) return res.status(404).end();
    const ev = req.body || {};
    const userId = String(ev.source?.userId || '');
    if (!/^Udemo[a-z0-9]{1,16}$/.test(userId)) return res.status(400).json({ error: 'bad user' });
    const clean = {
      type: ev.type === 'follow' ? 'follow' : 'message',
      displayName: ev.displayName ? String(ev.displayName).slice(0, 40) : undefined,
      source: { userId },
      message: { type: 'text', text: String(ev.message?.text || '').slice(0, 200) },
    };
    res.json({ messages: await line.handleEvent(funnel, clean) });
  });

  // ③ 特典ページ
  const leadParam = (req, res) => {
    const lead = funnel.leadByToken(req.params.token);
    if (!lead) notFound(res);
    return lead;
  };
  app.get('/b/:token', (req, res) => {
    const lead = leadParam(req, res);
    if (!lead) return;
    funnel.track(lead.id, 'bonus_view', null, { once: true });
    setCookie(res, 'lid', String(lead.id));
    html(res, views.bonus(lead));
  });

  // ④ メール登録
  app.post('/b/:token/subscribe', async (req, res) => {
    let lead = leadParam(req, res);
    if (!lead) return;
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();
    if (!isEmail(email)) return html(res, views.bonus(lead, { error: 'メールアドレスを正しく入力してください。', values: { email, name } }), 400);
    lead = await funnel.subscribe(lead, { email, name: name || null });
    res.redirect(303, `/b/${lead.token}/thanks`);
  });
  app.get('/b/:token/thanks', (req, res) => {
    const lead = leadParam(req, res);
    if (lead) html(res, views.subscribed(lead));
  });

  app.get('/unsubscribe/:token', (req, res) => {
    const lead = leadParam(req, res);
    if (!lead) return;
    html(
      res,
      views.message('配信停止', 'メール講座の配信を停止しますか？', `<form method="post"><button class="btn">配信を停止する</button></form>`)
    );
  });
  app.post('/unsubscribe/:token', (req, res) => {
    const lead = leadParam(req, res);
    if (!lead) return;
    funnel.unsubscribe(lead);
    html(res, views.message('配信を停止しました', 'これ以降、メール講座はお届けしません。'));
  });

  // ⑤ 講座のご案内
  app.get('/course', (req, res) => res.redirect(`/course/${ensureLead(req, res).token}`));
  app.get('/course/:token', (req, res) => {
    const lead = leadParam(req, res);
    if (!lead) return;
    funnel.track(lead.id, 'course_view', null, { once: true });
    html(res, views.course(lead));
  });
  app.get('/course/:token/pay', (req, res) => {
    const lead = leadParam(req, res);
    if (!lead) return;
    if (!config.coursePaymentUrl) return res.redirect(`/course/${lead.token}`);
    funnel.track(lead.id, 'checkout_click', null, { once: true });
    const u = new URL(config.coursePaymentUrl);
    // Stripe の Payment Link のときだけ、購入者を照合するための値を付ける（ココナラなどには付けない）
    if (/(^|\.)stripe\.com$/.test(u.hostname)) {
      u.searchParams.set('client_reference_id', lead.token);
      if (lead.email) u.searchParams.set('prefilled_email', lead.email);
    }
    res.redirect(u.toString());
  });
  app.post('/course/:token/apply', async (req, res) => {
    const lead = leadParam(req, res);
    if (!lead) return;
    if (config.coursePaymentUrl) return res.status(400).end();
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();
    const values = { email, name };
    if (!name) return html(res, views.course(lead, { error: 'お名前を入力してください。', values }), 400);
    if (!isEmail(email)) return html(res, views.course(lead, { error: 'メールアドレスを正しく入力してください。', values }), 400);
    if (!req.body.agree) return html(res, views.course(lead, { error: '利用規約への同意が必要です。', values }), 400);
    const member = await funnel.enroll({ lead, email, name });
    html(res, views.enrolled(member));
  });

  // 受講登録リンク（ココナラなど外部決済の購入者向け）
  const inviteParam = (req, res) => {
    const inv = funnel.inviteByToken(req.params.token);
    if (!inv) notFound(res);
    else if (inv.used_at)
      html(res, views.message('このリンクは使用済みです', 'すでに受講登録が完了しています。会員サイトのログインページから、ご登録のメールアドレスでログインしてください。', '<a class="btn" href="/members/login">会員サイトへ</a>'), 410);
    else return inv;
  };
  app.get('/join/:token', (req, res) => {
    if (inviteParam(req, res)) html(res, views.join(req.params.token));
  });
  app.post('/join/:token', async (req, res) => {
    if (!inviteParam(req, res)) return;
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();
    const values = { email, name };
    if (!name) return html(res, views.join(req.params.token, { error: 'お名前を入力してください。', values }), 400);
    if (!isEmail(email)) return html(res, views.join(req.params.token, { error: 'メールアドレスを正しく入力してください。', values }), 400);
    if (!req.body.agree) return html(res, views.join(req.params.token, { error: '利用規約への同意が必要です。', values }), 400);
    const member = await funnel.redeemInvite(req.params.token, { email, name });
    if (!member) return inviteParam(req, res);
    html(res, views.enrolled(member));
  });

  // ⑥ 会員サイト
  const currentMember = (req) => {
    const id = unsign(req.cookies.mid);
    return id ? db.prepare('SELECT * FROM members WHERE id = ? AND active = 1').get(Number(id)) : null;
  };
  const requireMember = (req, res, next) => {
    req.member = currentMember(req);
    if (!req.member) return res.redirect('/members/login');
    next();
  };

  app.get('/members/login', (req, res) => {
    if (currentMember(req)) return res.redirect('/members');
    html(res, views.memberLogin());
  });
  const loginLimiter = new Map();
  app.post('/members/login', async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!isEmail(email)) return html(res, views.memberLogin({ error: 'メールアドレスを正しく入力してください。' }), 400);
    const last = loginLimiter.get(email) || 0;
    if (Date.now() - last > 60000) {
      loginLimiter.set(email, Date.now());
      const member = db.prepare('SELECT * FROM members WHERE email = ? AND active = 1').get(email);
      if (member) await funnel.sendLoginLink(member);
    }
    html(res, views.memberLogin({ sent: true }));
  });
  app.get('/members/auth/:token', (req, res) => {
    const member = funnel.consumeLoginToken(req.params.token);
    if (!member)
      return html(res, views.message('リンクが無効です', 'リンクの有効期限が切れているか、すでに使用されています。', '<a class="btn" href="/members/login">ログインリンクを再発行</a>'), 400);
    setCookie(res, 'mid', String(member.id), 30);
    res.redirect('/members');
  });
  app.post('/members/logout', (req, res) => {
    res.clearCookie('mid');
    res.redirect('/members/login');
  });

  const doneSet = (memberId) =>
    new Set(db.prepare('SELECT lesson_id FROM progress WHERE member_id = ?').all(memberId).map((r) => r.lesson_id));

  app.get('/members', requireMember, (req, res) => html(res, views.memberHome(req.member, doneSet(req.member.id))));
  app.get('/members/lessons/:id', requireMember, (req, res) => {
    const i = config.lessons.findIndex((l) => l.id === req.params.id);
    if (i < 0) return notFound(res);
    html(res, views.lesson(config.lessons[i], doneSet(req.member.id).has(req.params.id), config.lessons[i - 1], config.lessons[i + 1]));
  });
  app.post('/members/lessons/:id/done', requireMember, (req, res) => {
    const l = config.lessons.find((x) => x.id === req.params.id);
    if (!l) return notFound(res);
    const r = db.prepare('DELETE FROM progress WHERE member_id = ? AND lesson_id = ?').run(req.member.id, l.id);
    if (!r.changes) db.prepare('INSERT INTO progress (member_id, lesson_id) VALUES (?, ?)').run(req.member.id, l.id);
    res.redirect(303, `/members/lessons/${l.id}`);
  });

  // 管理画面（Basic認証）
  const adminAuth = (req, res, next) => {
    const [type, b64] = String(req.get('authorization') || '').split(' ');
    const [u, ...p] = type === 'Basic' ? Buffer.from(b64 || '', 'base64').toString().split(':') : [];
    const eq = (a, b) => {
      const x = crypto.createHash('sha256').update(String(a)).digest();
      const y = crypto.createHash('sha256').update(String(b)).digest();
      return crypto.timingSafeEqual(x, y);
    };
    if (eq(u, config.admin.user) & eq(p.join(':'), config.admin.password)) return next();
    res.set('WWW-Authenticate', 'Basic realm="admin", charset="UTF-8"').status(401).send('認証が必要です');
  };

  const stageSql = `(SELECT e.type FROM events e WHERE e.lead_id = l.id ORDER BY e.id DESC LIMIT 1) AS stage`;
  app.get('/admin', adminAuth, (req, res) => {
    const sub = req.query.sub ? String(req.query.sub) : '';
    const queue = {};
    for (const r of db
      .prepare('SELECT step, SUM(sent_at IS NOT NULL AND error IS NULL) AS sent, SUM(sent_at IS NULL) AS pending FROM email_queue GROUP BY step')
      .all())
      queue[r.step] = r;
    const stageLabel = Object.fromEntries(funnel.STAGES.map((s) => [s.type, s.label]));
    const leads = db
      .prepare(`SELECT l.*, ${stageSql} FROM leads l WHERE l.merged_into IS NULL ${sub ? 'AND l.sub = ?' : ''} ORDER BY l.id DESC LIMIT 100`)
      .all(...(sub ? [sub] : []))
      .map((l) => ({ ...l, stage: stageLabel[l.stage] || l.stage }));
    html(
      res,
      views.admin({
        stats: funnel.stats({ sub }),
        sources: funnel.sources(),
        leads,
        outbox: db.prepare('SELECT * FROM outbox ORDER BY id DESC LIMIT 20').all(),
        queue,
        sub,
        test: { result: String(req.query.test || ''), n: Number(req.query.n) || 0 },
        invites: db
          .prepare('SELECT i.*, m.email, m.name FROM invites i LEFT JOIN members m ON m.id = i.member_id ORDER BY i.created_at DESC, i.rowid DESC LIMIT 20')
          .all(),
        inviteNew: req.query.invite === 'new',
        memberResult: String(req.query.member || ''),
        members: db.prepare('SELECT * FROM members ORDER BY id DESC LIMIT 20').all(),
        status: { line: line.isLive(), mail: mailer.isLive() },
      })
    );
  });
  app.get('/admin/leads.csv', adminAuth, (req, res) => {
    const rows = db.prepare(`SELECT l.id, l.created_at, l.ref_code, l.flow, l.sub, l.line_name, l.email, l.name, l.unsubscribed, ${stageSql} FROM leads l WHERE l.merged_into IS NULL ORDER BY l.id`).all();
    const cols = ['id', 'created_at', 'ref_code', 'flow', 'sub', 'line_name', 'email', 'name', 'unsubscribed', 'stage'];
    const cell = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s)) s = `'${s}`; // CSVインジェクション対策
      return `"${s.replace(/"/g, '""')}"`;
    };
    const csv = '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
    res.type('text/csv; charset=utf-8').attachment('leads.csv').send(csv);
  });
  // 管理画面のPOSTは同じサイトからのみ受け付ける（CSRF対策）
  app.post('/admin/*', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && new URL(origin).host !== req.get('host')) return res.status(403).send('Forbidden');
    next();
  });
  // 購入者のメールアドレスがわかる決済（ペライチ、銀行振込など）向け：管理画面から直接会員登録
  app.post('/admin/members', adminAuth, async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim().slice(0, 60);
    if (!isEmail(email)) return res.redirect(303, '/admin?member=bad#members');
    const exists = db.prepare('SELECT 1 FROM members WHERE email = ? AND active = 1').get(email);
    const lead = db.prepare('SELECT * FROM leads WHERE email = ? AND merged_into IS NULL ORDER BY id DESC LIMIT 1').get(email) || null;
    try {
      await funnel.enroll({ lead, email, name: name || (lead && (lead.name || lead.line_name)) || null });
      res.redirect(303, `/admin?member=${exists ? 'resent' : 'ok'}#members`);
    } catch {
      res.redirect(303, '/admin?member=error#members');
    }
  });
  app.post('/admin/invites', adminAuth, (req, res) => {
    funnel.createInvite(String(req.body.note || '').trim());
    res.redirect(303, '/admin?invite=new#invites');
  });
  app.post('/admin/test-mail', adminAuth, async (req, res) => {
    const to = String(req.body.to || '').trim();
    if (!isEmail(to)) return res.redirect(303, '/admin?test=bad#test-mail');
    const all = config.sequence.map((_, i) => i);
    const steps = req.body.step === 'all' ? all : all.filter((i) => String(i) === req.body.step);
    if (!steps.length) return res.redirect(303, '/admin?test=bad#test-mail');
    try {
      const n = await funnel.sendTest(to, steps, String(req.body.name || '').trim().slice(0, 60));
      res.redirect(303, `/admin?test=ok&n=${n}#test-mail`);
    } catch {
      res.redirect(303, '/admin?test=error#test-mail');
    }
  });
  app.post('/admin/leads/:id/enroll', adminAuth, async (req, res) => {
    const lead = funnel.leadById(Number(req.params.id));
    if (!lead || !lead.email) return notFound(res);
    await funnel.enroll({ lead, email: lead.email, name: lead.name || lead.line_name });
    res.redirect(303, '/admin');
  });

  // プライバシーポリシー・利用規約
  const legal = require('./legal');
  app.get('/privacy', (req, res) => html(res, views.legalPage('プライバシーポリシー', legal.privacy())));
  app.get('/terms', (req, res) => html(res, views.legalPage('利用規約', legal.terms())));
  app.get('/tokushoho', (req, res) => html(res, views.legalPage('特定商取引法に基づく表記', legal.tokushoho())));

  // 特典ファイル未配置時の案内
  app.get('/files/:name', (req, res) =>
    html(res, views.message('特典ファイル未配置', `public/files/${req.params.name} に特典ファイルを配置してください。`), 404)
  );

  app.use((req, res) => notFound(res));
  app.use((err, req, res, next) => {
    console.error(err);
    html(res, views.message('エラーが発生しました', '時間をおいて再度お試しください。'), 500);
  });

  app.locals.funnel = funnel;
  app.locals.db = db;
  return app;
}

if (require.main === module) {
  const app = createApp();
  const { funnel } = app.locals;
  setInterval(() => funnel.processQueue().catch((e) => console.error('[queue]', e)), 60000).unref();
  mailer.verify().then(() => funnel.processQueue()).catch(() => {});
  app.listen(config.port, () => {
    console.log(`Funnel app: ${config.baseUrl}/lp`);
    console.log(`Admin:      ${config.baseUrl}/admin (user: ${config.admin.user})`);
    if (config.admin.password === 'admin') console.warn('⚠ ADMIN_PASSWORD を設定してください');
    if (config.appSecret === 'dev-secret-change-me') console.warn('⚠ APP_SECRET を設定してください');
  });
}

module.exports = { createApp };
