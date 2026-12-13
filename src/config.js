// 環境変数とファネルのコンテンツ設定
// 文章・特典・ステップメール・講座内容はここを書き換えて運用します。
const env = process.env;

const config = {
  port: Number(env.PORT || 3000),
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  appSecret: env.APP_SECRET || 'dev-secret-change-me',
  dbPath: env.DB_PATH || 'data/funnel.db',
  admin: {
    user: env.ADMIN_USER || 'admin',
    password: env.ADMIN_PASSWORD || 'admin',
  },
  line: {
    channelSecret: env.LINE_CHANNEL_SECRET || '',
    accessToken: env.LINE_CHANNEL_ACCESS_TOKEN || '',
    // 例: https://lin.ee/xxxxxxx （LINE公式アカウントの友だち追加URL）
    addFriendUrl: env.LINE_ADD_FRIEND_URL || '',
    // 例: @123abcde （設定すると「合言葉を送る」ボタンで入力済みメッセージを開けます）
    basicId: env.LINE_BASIC_ID || '',
  },
  mail: {
    smtpUrl: env.SMTP_URL || '', // 例: smtps://user:pass@smtp.example.com:465
    from: env.MAIL_FROM || 'Kindle著者事務局 <no-reply@example.com>',
  },
  // ステップメールの「1日」を何分として扱うか（テスト時に 1 などへ短縮）
  sequenceUnitMinutes: Number(env.SEQUENCE_UNIT_MINUTES || 1440),
  // 講座の申込先（決済ページなど）。空なら申込フォームで即時に会員登録
  coursePaymentUrl: env.COURSE_PAYMENT_URL || '',
};

config.brand = {
  name: env.BRAND_NAME || 'Kindle出版アカデミー',
  author: env.AUTHOR_NAME || '〇〇',
  bookTitle: env.BOOK_TITLE || 'AIで始めるKindle出版',
};

// ① Kindle本の巻末から来た読者向けLP
config.lp = {
  headline: '本書をお読みいただいた方へ<br>限定特典をプレゼント',
  lead: 'LINEで友だち追加するだけで、本書の内容をすぐ実践できる3つの特典を無料でお受け取りいただけます。',
  ctaLabel: 'LINEで特典を受け取る',
};

// ③ 特典
config.bonuses = [
  { title: '特典1：本書の要点まとめPDF', desc: '全章のポイントを10ページに凝縮。', url: '/files/bonus1.pdf' },
  { title: '特典2：出版チェックリスト', desc: '原稿〜出版までの全工程をチェック形式で。', url: '/files/bonus2.pdf' },
  { title: '特典3：解説動画（30分）', desc: '著者が本書の実践手順を画面共有で解説。', url: '/files/bonus3.mp4' },
];

// ④ ステップメール（day は登録日からの日数。0 は登録直後）
// 使える差し込み: {{name}} {{bonus_url}} {{course_url}} {{unsubscribe_url}} {{brand}} {{author}} {{book}}
config.sequence = [
  {
    day: 0,
    subject: '【{{brand}}】特典のお届けとご挨拶',
    body: `{{name}} 様

『{{book}}』をお読みいただき、ありがとうございます。著者の{{author}}です。
お約束の特典はこちらからいつでもご覧いただけます。

▼特典ページ
{{bonus_url}}

明日から数日間、本書では書ききれなかった実践のコツをお届けします。`,
  },
  {
    day: 1,
    subject: '本書を読んだ人が最初につまずくポイント',
    body: `{{name}} 様

本書を読んで実践を始めた方が、最初につまずくのは「テーマ選び」です。
…（ここに本文を書きます）

特典ページの「出版チェックリスト」もあわせてご活用ください。
{{bonus_url}}`,
  },
  {
    day: 3,
    subject: '【ご案内】実践講座の募集を開始しました',
    body: `{{name}} 様

本書の内容を、講師と一緒に最短で形にする実践講座の募集を開始しました。

▼講座の詳細
{{course_url}}`,
  },
  {
    day: 5,
    subject: '受講生の成果事例をご紹介します',
    body: `{{name}} 様

講座の受講生がどのように最初の1冊を出版したのか、事例をご紹介します。
…（ここに本文を書きます）

▼講座の詳細
{{course_url}}`,
  },
  {
    day: 7,
    subject: '【本日締切】講座のご案内',
    body: `{{name}} 様

実践講座の募集は本日までとなります。

▼講座の詳細・お申し込み
{{course_url}}`,
  },
];

// ⑤ 講座のご案内
config.course = {
  title: env.COURSE_TITLE || 'Kindle出版 実践講座',
  catch: '本書の内容を、30日で「あなたの1冊」に。',
  price: env.COURSE_PRICE || '49,800円（税込）',
  points: [
    '動画レッスンで、企画から出版・集客まで順番に学べる',
    '原稿テンプレート・表紙作成ガイドなど実践ツール付き',
    '会員サイトでいつでも・何度でも視聴可能',
    '質問フォームで講師に直接相談できる',
  ],
};

// ⑥ 会員サイトのレッスン
config.lessons = [
  { id: 'l1', chapter: '第1章 企画', title: '売れるテーマの見つけ方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l2', chapter: '第1章 企画', title: '目次の作り方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l3', chapter: '第2章 執筆', title: '原稿を最短で書き上げる手順', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l4', chapter: '第2章 執筆', title: 'AIを使った推敲のコツ', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l5', chapter: '第3章 出版', title: '表紙とタイトルの決め方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l6', chapter: '第3章 出版', title: 'KDPへの登録と出版手続き', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l7', chapter: '第4章 集客', title: '巻末からLINEへつなぐ導線設計', video: '', body: 'レッスン本文をここに記載します。' },
];

module.exports = config;
