// ファネルの業務ロジック：
// ①巻末LP → ②LINE → ③特典 → ④メール → ⑤講座案内 → ⑥会員サイト
const config = require('./config');
const { randomToken, refCode, sqlTime } = require('./util');
const { sendMail } = require('./mailer');

const STAGES = [
  { type: 'lp_view', label: '① 巻末LP訪問' },
  { type: 'line_click', label: '② LINEボタンクリック' },
  { type: 'line_follow', label: '② LINE友だち追加' },
  { type: 'bonus_view', label: '③ 特典ページ閲覧' },
  { type: 'email_optin', label: '④ メール登録' },
  { type: 'course_view', label: '⑤ 講座案内の閲覧' },
  { type: 'enroll', label: '⑥ 講座申込（会員登録）' },
  { type: 'member_login', label: '⑥ 会員サイトログイン' },
];

const urls = {
  bonus: (lead) => `${config.baseUrl}/b/${lead.token}`,
  course: (lead) => `${config.baseUrl}/course/${lead.token}`,
  unsubscribe: (lead) => `${config.baseUrl}/unsubscribe/${lead.token}`,
};

function createFunnel(db) {
  const q = {
    insertLead: db.prepare(
      'INSERT INTO leads (token, ref_code, flow, sub, sig, lref, line_user_id, line_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    rawById: db.prepare('SELECT * FROM leads WHERE id = ?'),
    rawByToken: db.prepare('SELECT * FROM leads WHERE token = ?'),
    byRef: db.prepare('SELECT * FROM leads WHERE ref_code = ?'),
    byLine: db.prepare('SELECT * FROM leads WHERE line_user_id = ?'),
    event: db.prepare('INSERT INTO events (lead_id, type, meta) VALUES (?, ?, ?)'),
    hasEvent: db.prepare('SELECT 1 FROM events WHERE lead_id = ? AND type = ? LIMIT 1'),
  };

  // 統合済みリードは転送先をたどる（古いURL・Cookieも有効なまま）
  const follow = (lead) => {
    for (let i = 0; lead && lead.merged_into && i < 5; i++) lead = q.rawById.get(lead.merged_into);
    return lead;
  };
  q.byId = { get: (id) => follow(q.rawById.get(id)) };
  q.byToken = { get: (t) => follow(q.rawByToken.get(t)) };

  const clip = (v, n = 200) => (v == null || v === '' ? null : String(v).slice(0, n));

  function createLead({ flow, sub, sig, lref, lineUserId = null, lineName = null } = {}) {
    for (let i = 0; i < 5; i++) {
      try {
        const r = q.insertLead.run(randomToken(), refCode(), clip(flow), clip(sub), clip(sig), clip(lref), lineUserId, clip(lineName));
        return q.byId.get(r.lastInsertRowid);
      } catch (e) {
        if (!String(e.message).includes('UNIQUE') || lineUserId) throw e;
      }
    }
    throw new Error('lead の作成に失敗しました');
  }

  function track(leadId, type, meta = null, { once = false } = {}) {
    if (once && q.hasEvent.get(leadId, type)) return false;
    q.event.run(leadId, type, meta == null ? null : JSON.stringify(meta));
    return true;
  }

  // ② LINE 友だち追加（follow イベント）
  function lineFollow(lineUserId, lineName) {
    let lead = q.byLine.get(lineUserId);
    if (!lead) lead = createLead({ lineUserId, lineName });
    else if (lineName) db.prepare('UPDATE leads SET line_name = ? WHERE id = ?').run(clip(lineName), lead.id);
    track(lead.id, 'line_follow', null, { once: true });
    return q.byId.get(lead.id);
  }

  // LINE で合言葉が送られたら、巻末LPで発行したリードとLINEユーザーを紐付ける
  function lineLinkRef(lineUserId, code) {
    const target = q.byRef.get(String(code).trim().toUpperCase());
    if (!target) return null;
    if (target.line_user_id === lineUserId) return target;
    if (target.line_user_id) return null; // 別のLINEユーザーに紐付け済み
    db.exec('BEGIN');
    try {
      const placeholder = q.byLine.get(lineUserId);
      let lineName = null;
      if (placeholder && placeholder.id !== target.id) {
        // follow 時に作った仮リードを LP 由来のリードへ統合
        lineName = placeholder.line_name;
        db.prepare('UPDATE events SET lead_id = ? WHERE lead_id = ?').run(target.id, placeholder.id);
        db.prepare('UPDATE email_queue SET lead_id = ? WHERE lead_id = ?').run(target.id, placeholder.id);
        db.prepare('UPDATE members SET lead_id = ? WHERE lead_id = ?').run(target.id, placeholder.id);
        if (placeholder.email && !target.email) {
          db.prepare('UPDATE leads SET email = ?, name = ? WHERE id = ?').run(placeholder.email, placeholder.name, target.id);
        }
        db.prepare('UPDATE leads SET line_user_id = NULL, merged_into = ? WHERE id = ?').run(target.id, placeholder.id);
      }
      db.prepare('UPDATE leads SET line_user_id = ?, line_name = COALESCE(?, line_name) WHERE id = ?').run(lineUserId, lineName, target.id);
      track(target.id, 'line_follow', null, { once: true });
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return q.byId.get(target.id);
  }

  function render(tpl, lead) {
    const vars = {
      name: lead.name || lead.line_name || '読者',
      bonus_url: urls.bonus(lead),
      course_url: urls.course(lead),
      unsubscribe_url: urls.unsubscribe(lead),
      brand: config.brand.name,
      author: config.brand.author,
      book: config.brand.bookTitle,
    };
    return tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  }

  const compose = (tpl, lead) => ({
    subject: render(tpl.subject, lead),
    body: `${render(tpl.body, lead)}\n\n――――――\n${config.brand.name}\n配信停止: ${urls.unsubscribe(lead)}`,
  });

  // 管理画面からのテスト送信（予約や集計には影響しない）
  // リンクは最新のリードのものを使い、実際に開いて確認できるようにする
  async function sendTest(to, steps, name) {
    const sample =
      db.prepare('SELECT * FROM leads WHERE merged_into IS NULL ORDER BY id DESC LIMIT 1').get() ||
      { token: 'sample', name: null, line_name: null };
    const lead = { ...sample, name: name || 'テスト' };
    for (const i of steps) {
      const { subject, body } = compose(config.sequence[i], lead);
      await sendMail(db, { to, subject: `[テスト] ${subject}`, body });
    }
    return steps.length;
  }

  // ④ メール登録 → ステップメールを予約
  async function subscribe(lead, { email, name }) {
    const existing = db.prepare('SELECT * FROM leads WHERE email = ? AND id != ? AND merged_into IS NULL').get(email, lead.id);
    if (existing) lead = existing; // 同じアドレスで再登録された場合は既存リードを使う
    db.prepare('UPDATE leads SET email = ?, name = COALESCE(?, name), unsubscribed = 0 WHERE id = ?').run(email, clip(name, 60), lead.id);
    const isNew = track(lead.id, 'email_optin', null, { once: true });
    if (isNew) {
      const now = Date.now();
      const ins = db.prepare('INSERT OR IGNORE INTO email_queue (lead_id, step, send_at) VALUES (?, ?, ?)');
      config.sequence.forEach((m, i) => {
        ins.run(lead.id, i, sqlTime(new Date(now + m.day * config.sequenceUnitMinutes * 60000)));
      });
      await processQueue();
    }
    return q.byId.get(lead.id);
  }

  let running = false;
  async function processQueue() {
    if (running) return 0;
    running = true;
    let sent = 0;
    try {
      const due = db
        .prepare(
          `SELECT q.id AS qid, q.step, q.lead_id FROM email_queue q
           WHERE q.sent_at IS NULL AND q.error IS NULL AND q.send_at <= datetime('now') ORDER BY q.send_at LIMIT 100`
        )
        .all();
      for (const row of due) {
        const mark = db.prepare("UPDATE email_queue SET sent_at = datetime('now'), error = ? WHERE id = ?");
        const tpl = config.sequence[row.step];
        const lead = q.byId.get(row.lead_id);
        if (!tpl || !lead || lead.unsubscribed || !lead.email) {
          mark.run(tpl ? 'skipped' : 'missing template', row.qid);
          continue;
        }
        try {
          await sendMail(db, { leadId: lead.id, to: lead.email, ...compose(tpl, lead) });
          mark.run(null, row.qid);
          sent++;
        } catch (e) {
          db.prepare('UPDATE email_queue SET error = ? WHERE id = ?').run(String(e.message).slice(0, 300), row.qid);
        }
      }
    } finally {
      running = false;
    }
    return sent;
  }

  function unsubscribe(lead) {
    db.prepare('UPDATE leads SET unsubscribed = 1 WHERE id = ?').run(lead.id);
    track(lead.id, 'unsubscribe', null, { once: true });
  }

  // ⑥ 講座申込 → 会員登録 → ログインリンク送付
  async function enroll({ lead = null, email, name }) {
    let member = db.prepare('SELECT * FROM members WHERE email = ?').get(email);
    if (!member) {
      const r = db.prepare('INSERT INTO members (lead_id, email, name) VALUES (?, ?, ?)').run(lead ? lead.id : null, email, clip(name, 60));
      member = db.prepare('SELECT * FROM members WHERE id = ?').get(r.lastInsertRowid);
    } else if (!member.active) {
      db.prepare('UPDATE members SET active = 1 WHERE id = ?').run(member.id);
    }
    if (lead) track(lead.id, 'enroll', null, { once: true });
    await sendLoginLink(member, true);
    return member;
  }

  // 外部決済（ココナラなど）の購入者向け：1回限りの受講登録リンク
  function createInvite(note) {
    const token = randomToken(18);
    db.prepare('INSERT INTO invites (token, note) VALUES (?, ?)').run(token, clip(note, 120));
    return `${config.baseUrl}/join/${token}`;
  }
  const inviteByToken = (t) => db.prepare('SELECT * FROM invites WHERE token = ?').get(String(t));
  async function redeemInvite(token, { email, name }) {
    // 先に使用済みにして、同じリンクの二重利用を防ぐ
    const claimed = db.prepare("UPDATE invites SET used_at = datetime('now') WHERE token = ? AND used_at IS NULL").run(String(token));
    if (!claimed.changes) return null;
    try {
      const lead = db.prepare('SELECT * FROM leads WHERE email = ? AND merged_into IS NULL ORDER BY id DESC LIMIT 1').get(email) || null;
      const member = await enroll({ lead, email, name });
      db.prepare('UPDATE invites SET member_id = ? WHERE token = ?').run(member.id, String(token));
      return member;
    } catch (e) {
      db.prepare('UPDATE invites SET used_at = NULL WHERE token = ?').run(String(token));
      throw e;
    }
  }

  async function sendLoginLink(member, welcome = false) {
    const token = randomToken(24);
    db.prepare('INSERT INTO login_tokens (token, member_id, expires_at) VALUES (?, ?, ?)').run(
      token,
      member.id,
      sqlTime(new Date(Date.now() + 24 * 3600 * 1000))
    );
    const link = `${config.baseUrl}/members/auth/${token}`;
    const subject = welcome ? `【${config.course.title}】会員サイトのご案内` : `【${config.brand.name}】ログインリンク`;
    const body = `${member.name || ''} 様

${welcome ? `${config.course.title}へのお申し込みありがとうございます。\n下記リンクから会員サイトにログインしてください。` : '会員サイトへのログインリンクをお送りします。'}

${link}

※リンクの有効期限は24時間です。期限切れの場合は ${config.baseUrl}/members/login から再発行できます。`;
    await sendMail(db, { leadId: member.lead_id, to: member.email, subject, body });
    return link;
  }

  function consumeLoginToken(token) {
    const row = db
      .prepare("SELECT * FROM login_tokens WHERE token = ? AND used = 0 AND expires_at > datetime('now')")
      .get(String(token));
    if (!row) return null;
    db.prepare('UPDATE login_tokens SET used = 1 WHERE token = ?').run(row.token);
    const member = db.prepare('SELECT * FROM members WHERE id = ? AND active = 1').get(row.member_id);
    if (member && member.lead_id) track(member.lead_id, 'member_login', null, { once: true });
    return member || null;
  }

  function stats({ sub } = {}) {
    const where = sub ? 'AND l.sub = ?' : '';
    const args = sub ? [sub] : [];
    const stmt = db.prepare(
      `SELECT COUNT(DISTINCT e.lead_id) AS n FROM events e JOIN leads l ON l.id = e.lead_id WHERE e.type = ? ${where}`
    );
    const rows = STAGES.map((s) => ({ ...s, count: stmt.get(s.type, ...args).n }));
    const top = rows[0].count;
    return rows.map((r, i) => ({
      ...r,
      fromTop: top ? r.count / top : null,
      fromPrev: i && rows[i - 1].count ? r.count / rows[i - 1].count : null,
    }));
  }

  function sources() {
    return db
      .prepare(
        `SELECT COALESCE(l.sub, '(LINE直接)') AS sub, COALESCE(l.flow, '') AS flow, COUNT(*) AS leads,
           SUM(EXISTS(SELECT 1 FROM events e WHERE e.lead_id = l.id AND e.type = 'line_follow')) AS line,
           SUM(EXISTS(SELECT 1 FROM events e WHERE e.lead_id = l.id AND e.type = 'email_optin')) AS email,
           SUM(EXISTS(SELECT 1 FROM events e WHERE e.lead_id = l.id AND e.type = 'enroll')) AS enroll
         FROM leads l WHERE l.merged_into IS NULL GROUP BY 1, 2 ORDER BY leads DESC LIMIT 50`
      )
      .all();
  }

  return {
    STAGES,
    urls,
    createLead,
    track,
    lineFollow,
    lineLinkRef,
    subscribe,
    processQueue,
    sendTest,
    unsubscribe,
    enroll,
    sendLoginLink,
    createInvite,
    inviteByToken,
    redeemInvite,
    consumeLoginToken,
    stats,
    sources,
    leadByToken: (t) => q.byToken.get(String(t)),
    leadById: (id) => q.byId.get(id),
  };
}

module.exports = { createFunnel, STAGES };
