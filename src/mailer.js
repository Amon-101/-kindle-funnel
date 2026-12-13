const config = require('./config');

let transport = null;
if (config.mail.smtpUrl) {
  const nodemailer = require('nodemailer');
  transport = nodemailer.createTransport(config.mail.smtpUrl);
}

// 送信したメールはすべて outbox に記録（SMTP未設定時は記録のみ＝開発モード）
async function sendMail(db, { leadId = null, to, subject, body }) {
  db.prepare('INSERT INTO outbox (lead_id, to_addr, subject, body) VALUES (?, ?, ?, ?)').run(leadId, to, subject, body);
  if (!transport) {
    console.log(`[mail:dev] to=${to} subject=${subject}`);
    return;
  }
  await transport.sendMail({ from: config.mail.from, to, subject, text: body });
}

module.exports = { sendMail, isLive: () => !!transport };
