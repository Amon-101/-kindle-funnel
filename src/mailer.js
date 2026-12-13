const config = require('./config');

let transport = null;
if (config.mail.smtpUrl) {
  const nodemailer = require('nodemailer');
  transport = nodemailer.createTransport(config.mail.smtpUrl);
}

// 送信したメールはすべて outbox に記録し、結果（sent / dev / error）も残す
// SMTP未設定時は送信せず記録のみ（開発モード）
async function sendMail(db, { leadId = null, to, subject, body }) {
  const { lastInsertRowid: id } = db
    .prepare('INSERT INTO outbox (lead_id, to_addr, subject, body, status) VALUES (?, ?, ?, ?, ?)')
    .run(leadId, to, subject, body, transport ? 'sending' : 'dev');
  if (!transport) {
    console.log(`[mail:dev] to=${to} subject=${subject}`);
    return;
  }
  try {
    await transport.sendMail({ from: config.mail.from, to, subject, text: body });
    db.prepare("UPDATE outbox SET status = 'sent' WHERE id = ?").run(id);
    console.log(`[mail] 送信OK to=${to} subject=${subject}`);
  } catch (e) {
    db.prepare('UPDATE outbox SET status = ? WHERE id = ?').run(`error: ${String(e.message).slice(0, 300)}`, id);
    console.error(`[mail] 送信失敗 to=${to}: ${e.message}`);
    throw e;
  }
}

// 起動時にSMTPへ接続・ログインできるか確認
async function verify() {
  if (!transport) return console.log('[mail] SMTP未設定：メールは送信せず管理画面に記録のみ');
  try {
    await transport.verify();
    console.log('[mail] SMTP接続OK');
  } catch (e) {
    console.error(`[mail] SMTP接続エラー: ${e.message}`);
    if (/Username and Password not accepted|Invalid login|535/.test(e.message))
      console.error('[mail] → アドレスかアプリパスワードが違います（@ は %40、パスワードはスペースなし16文字）');
  }
}

module.exports = { sendMail, verify, isLive: () => !!transport };
