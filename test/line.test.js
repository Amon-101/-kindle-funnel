// LINE Webhook の署名検証テスト
process.env.LINE_CHANNEL_SECRET = 'testsecret';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { open } = require('../src/db');
const { createApp } = require('../src/server');

test('LINE webhook verifies signature and registers follower', async () => {
  const db = open(':memory:');
  const server = createApp(db).listen(0);
  const url = `http://127.0.0.1:${server.address().port}/line/webhook`;
  const body = JSON.stringify({ events: [{ type: 'follow', source: { userId: 'U123' } }] });
  try {
    let res = await fetch(url, { method: 'POST', body, headers: { 'x-line-signature': 'bad' } });
    assert.equal(res.status, 401);
    const sig = crypto.createHmac('sha256', 'testsecret').update(body).digest('base64');
    res = await fetch(url, { method: 'POST', body, headers: { 'x-line-signature': sig, 'content-type': 'application/json' } });
    assert.equal(res.status, 200);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(db.prepare("SELECT line_user_id FROM leads").get().line_user_id, 'U123');
  } finally {
    server.close();
  }
});
