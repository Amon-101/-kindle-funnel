# Kindle集客導線アプリ

**Kindle本の巻末 › LINE › 特典 › メール › 講座のご案内 › 会員サイト** の流れを1つにまとめたWebアプリです。
各ステップの到達人数と転換率は、本（`sub`）ごとに管理画面で確認できます。

## 起動方法

```bash
npm install
```

```bash
npm start
```

- 読者向けLP: http://localhost:3000/lp?flow=down&sub=本のID
- 管理画面: http://localhost:3000/admin （初期値 admin / admin）

設定は `.env.example` を `.env` にコピーして編集します。LINEとSMTPを設定しなくても、**デモモード**で導線全体を試せます（LINEは疑似トーク画面、メールは管理画面の「送信メール」に記録）。

## 導線の流れ

| # | ステップ | URL | 内容 |
|---|---|---|---|
| ① | Kindle本の巻末 | `/lp?flow=&sub=&sig=&lref=` | 巻末リンクの着地LP。パラメータを記録し、読者ごとに6文字の**合言葉**を発行 |
| ② | LINE | `/go/line` → 友だち追加 | 友だち追加で特典URLを自動返信。合言葉が送られると、LPの流入元とLINEユーザーを紐付け |
| ③ | 特典 | `/b/:token` | 特典のダウンロード（ファイルは `public/files/` に配置） |
| ④ | メール | `/b/:token/subscribe` | メール講座に登録し、ステップメールを予約（0・1・3・5・7日目）。配信停止リンク付き |
| ⑤ | 講座のご案内 | `/course/:token` | セールスページ。申込フォーム、または外部の決済ページへ |
| ⑥ | 会員サイト | `/members` | パスワード不要のメールリンクでログイン。レッスン視聴と進捗管理 |

## 本番設定

### LINE公式アカウント（Messaging API）
1. LINE Developersで Messaging API チャネルを作成
2. Webhook URL に `https://あなたのドメイン/line/webhook` を設定し、Webhookをオンにする
3. LINE Official Account Manager で「あいさつメッセージ」「応答メッセージ」をオフにする（このアプリが返信します）
4. `.env` に `LINE_CHANNEL_SECRET` `LINE_CHANNEL_ACCESS_TOKEN` `LINE_ADD_FRIEND_URL` を設定します。`LINE_BASIC_ID` も設定すると、合言葉が入力済みのトークを開くボタンがLPに表示されます

### メール
`SMTP_URL` を設定すると実際に送信されます（例: SendGrid、Amazon SES、Gmail のSMTP）。ステップメールは1分ごとに配信キューを確認して送ります。

### 講座の決済
`COURSE_PAYMENT_URL`（Stripeの Payment Link など）を設定すると、申込ボタンは決済ページへ遷移します。その際 `client_reference_id` にリードのトークンを付けて渡します。
決済が完了した人は、管理画面のリード一覧にある「会員にする」ボタンで会員登録できます（ログインリンクがメールで届きます）。

## 内容の編集
LPの文面、特典、ステップメールの本文、講座内容、レッスンは、すべて `src/config.js` で編集できます。
ステップメールで使える差し込み文字: `{{name}}` `{{bonus_url}}` `{{course_url}}` `{{unsubscribe_url}}` `{{brand}}` `{{author}}` `{{book}}`

## テスト

```bash
npm test
```

①から⑥までの全ステップと、LINE Webhookの署名検証を自動テストで確認します。

## 構成
- Node.js 22.5以上、Express、SQLite（Node組み込みの `node:sqlite`。`data/funnel.db` に保存）
- `src/funnel.js` 導線の処理 ／ `src/line.js` LINE連携 ／ `src/views.js` 画面 ／ `src/server.js` ルーティング

## 公開（Render）
`render.yaml` に Render 用の設定があります。

1. Render にGitHubアカウントでサインアップし、このリポジトリへのアクセスを許可します。
2. 「New → Blueprint」でこのリポジトリを選び、「Apply」を押します（有料の Starter プランとディスク1GBが作成されます）。
3. サービスの「Environment」で「Add from .env」を使い、`.env` の内容を貼り付けます。`BASE_URL` は公開するアドレスに、`APP_SECRET` は貼り付けない（自動生成のものを使う）ようにします。
4. 「Settings → Custom Domains」で独自ドメインを追加し、表示された CNAME をドメインのDNSに設定します。
5. `BASE_URL` を独自ドメインに変更し、LINE Developers の Webhook URL を `https://独自ドメイン/line/webhook` に変更します。

データは `/var/data/funnel.db` に保存されます。
