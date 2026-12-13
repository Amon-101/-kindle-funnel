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
  // 申込ボタンの文言と、ボタンの下に出す補足（決済ページを使う場合）
  coursePaymentLabel: env.COURSE_PAYMENT_LABEL || 'お申し込みはこちら',
  coursePaymentNote: env.COURSE_PAYMENT_NOTE || '',
};

config.brand = {
  name: env.BRAND_NAME || 'Kindle出版アカデミー',
  author: env.AUTHOR_NAME || '〇〇',
  bookTitle: env.BOOK_TITLE || 'AIで始めるKindle出版',
};

// ① Kindle本の巻末から来た読者向けLP
config.lp = {
  // **…** で囲んだ部分は赤字、改行はそのまま改行になります
  headline: '本書の読者だけに、\n**特典**をご用意しました。',
  lead: 'LINEで友だち追加するだけで、本書の内容をすぐ実践できる3つの特典を、無料でお受け取りいただけます。',
  ctaLabel: 'LINEで特典を受け取る',
};

// ③ 特典
config.bonuses = [
  { title: '本書の要点まとめPDF', desc: '全章のポイントを10ページに凝縮。', url: '/files/bonus1.pdf' },
  { title: '出版チェックリスト', desc: '原稿〜出版までの全工程をチェック形式で。', url: '/files/bonus2.pdf' },
  { title: '解説動画（30分）', desc: '著者が本書の実践手順を画面共有で解説。', url: '/files/bonus3.mp4' },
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

// ⑤ 講座のご案内（セールスページ）
// **…** で囲んだ部分は赤字、\n は改行。実績・人数など事実に基づく内容はご自身で追記してください。
config.course = {
  title: env.COURSE_TITLE || 'Kindle出版 実践講座',
  price: env.COURSE_PRICE || '49,800円（税込）',
  tag: '講座のご案内',
  headline: 'Kindle本を、\n読んで終わりに\n**させない。**',
  sub: '巻末のひとことから、会員サイトまで。\n読者が迷わず進める一本の道を、自分の手で作る講座です。',

  problemTitle: '本を出したのに、\n**その先**が続かない。',
  problemLead: '出版まではたどり着いたのに、そこで止まってしまう。こんな状態に心当たりはありませんか。',
  problems: [
    '巻末にリンクを載せたものの、何人が来たのか分からない',
    'LINEの友だちは少しずつ増えるが、何を送ればいいか迷っている',
    '特典を渡したあと、次の案内につながっていない',
    'メール配信や会員サイトは難しそうで、手を付けていない',
    '道具がバラバラで、読者がどこで離れているのか見えない',
  ],

  insightTitle: '本は、ゴールではなく\n**入り口**です。',
  insightBody:
    'Kindleの読者は、あなたの考えに最後まで付き合ってくれた人です。\nその読者に「次に進む場所」を用意しておくだけで、一冊の本が果たす役割は大きく変わります。',
  callout: '本の「次」を、**先に**用意しておく。',

  flowTitle: '読者が進む道は、\n**6つのステップ**。',
  flowBody:
    'どれか一つが欠けると、読者はつなぎ目で立ち止まってしまいます。\nこの講座では、6つのステップを順番に作り、最初から最後まで一本の道としてつなげます。',

  deliverablesTitle: 'この講座で、\n**手元に残るもの**。',
  deliverables: [
    { title: '計測できる巻末リンク', desc: 'どの本から何人が来たのかを、数字で確かめられます。' },
    { title: '自動で返信するLINE', desc: '友だち追加と同時に特典を届け、読者を待たせません。' },
    { title: '届き続けるステップメール', desc: '登録した日から決まった順番で届き、講座の案内まで自然につなぎます。' },
    { title: '申込から会員サイトまで', desc: '申し込んだ方が、その日から学び始められる場所を用意します。' },
  ],

  points: [
    '動画レッスンで、企画から出版・集客まで順番に学べます',
    '会員サイトで、いつでも何度でも視聴できます',
    'レッスンごとに進み具合を記録できます',
  ],
  ctaTitle: '一冊目を、\n**次につながる一冊**に。',
};

// ⑥ 会員サイトのレッスン
config.lessons = [
  { id: 'l1', chapter: '第1章 企画', title: '読者が手に取るテーマの見つけ方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l2', chapter: '第1章 企画', title: '目次の作り方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l3', chapter: '第2章 執筆', title: '原稿を最後まで書き上げる手順', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l4', chapter: '第2章 執筆', title: 'AIを使った推敲のコツ', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l5', chapter: '第3章 出版', title: '表紙とタイトルの決め方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l6', chapter: '第3章 出版', title: 'KDPへの登録と出版手続き', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l7', chapter: '第4章 導線', title: '巻末に載せる一文とリンクの作り方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l8', chapter: '第4章 導線', title: 'LINE公式アカウントと特典の準備', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l9', chapter: '第4章 導線', title: 'ステップメールの書き方', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l10', chapter: '第4章 導線', title: '講座の案内ページと会員サイト', video: '', body: 'レッスン本文をここに記載します。' },
  { id: 'l11', chapter: '第5章 改善', title: '数字を見て、つなぎ目を直す', video: '', body: 'レッスン本文をここに記載します。' },
];

// 運営者情報（プライバシーポリシー・利用規約に表示）。未設定の項目は【要記入】と表示されます
config.operator = {
  name: env.OPERATOR_NAME || '',          // 事業者名（屋号または法人名）
  representative: env.OPERATOR_REP || '', // 代表者名
  address: env.OPERATOR_ADDRESS || '',    // 所在地
  email: env.CONTACT_EMAIL || '',         // お問い合わせ先メールアドレス
  phone: env.OPERATOR_PHONE || '',        // 電話番号（「請求があれば遅滞なく開示します」とすることも可）
};
config.legal = {
  updated: env.LEGAL_DATE || '',          // 制定日（例：2026年12月20日）
  court: env.LEGAL_COURT || '',           // 合意管轄の裁判所（例：東京地方裁判所）
  // 返金・キャンセルの条件（例：「お申し込み後の返金には応じておりません」「8日以内であれば全額返金します」など）
  refundPolicy: env.REFUND_POLICY || '',
  // 以下は特定商取引法に基づく表記で使用
  paymentMethods: env.PAYMENT_METHODS || '',  // 支払方法（例：クレジットカード決済、銀行振込）
  paymentTiming: env.PAYMENT_TIMING || '',    // 支払時期（例：クレジットカードはお申し込み時、銀行振込はお申し込みから7日以内）
  deliveryTiming:
    env.DELIVERY_TIMING ||
    'お申し込み（お支払い）の確認後、ただちに会員サイトのログイン用リンクをメールでお送りし、その時点から受講いただけます。',
  extraFees: env.EXTRA_FEES || 'インターネット接続にかかる通信料は、お客様のご負担となります。',
  environment:
    env.OPERATING_ENV ||
    'パソコン・スマートフォン・タブレットの最新のブラウザ（Google Chrome、Safari、Microsoft Edge）。動画の視聴には安定したインターネット接続が必要です。',
};

module.exports = config;
