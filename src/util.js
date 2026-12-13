const crypto = require('node:crypto');
const config = require('./config');

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const randomToken = (bytes = 18) => crypto.randomBytes(bytes).toString('base64url');

// 紛らわしい文字（0/O/1/I）を除いた6文字の合言葉
function refCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (const b of crypto.randomBytes(6)) s += chars[b % chars.length];
  return s;
}

const hmac = (v) => crypto.createHmac('sha256', config.appSecret).update(v).digest('base64url').slice(0, 32);
const sign = (v) => `${v}.${hmac(String(v))}`;
function unsign(signed) {
  if (!signed || typeof signed !== 'string') return null;
  const i = signed.lastIndexOf('.');
  if (i < 0) return null;
  const v = signed.slice(0, i);
  const a = Buffer.from(signed.slice(i + 1));
  const b = Buffer.from(hmac(v));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? v : null;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// SQLite の datetime('now') と同じ形式（UTC）
const sqlTime = (d) => d.toISOString().replace('T', ' ').slice(0, 19);

module.exports = { esc, randomToken, refCode, sign, unsign, parseCookies, isEmail, sqlTime };
