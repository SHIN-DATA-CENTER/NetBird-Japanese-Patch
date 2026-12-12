# NetBird Japanese Patch

NetBird Web ダッシュボード v2.101.0 の日本語化パッチです。ピア、ユーザー、ネットワーク、アクセス制御、DNS、リバースプロキシ、監査イベント、設定の画面に加え、操作メニュー、確認ダイアログ、日時・カレンダー、主なエラー表示を日本語化します。表示言語は日本語に固定されます。端末名やグループ名、コマンド、識別子は登録値や原文で表示されます。外部から追加されるお知らせや辞書にないサーバー応答は、元の言語で表示される場合があります。

## ビルド

```sh
docker build -t netbird-dashboard-ja:v2.101.0-full .
```

Dockerfile は公式イメージをダイジェストで固定し、ビルド時にテストを実行します。公式イメージの起動方法と環境変数をそのまま使用できます。変更した JavaScript には新しいファイル名を割り当てるため、ブラウザーや CDN に以前の JavaScript が残っていても、新しく開いたページは日本語版を取得します。

## Docker Compose への適用

既存の `dashboard` サービスの `image` を `netbird-dashboard-ja:v2.101.0-full` に変更し、`build` にこのリポジトリへの相対パスを指定します。ダッシュボードの環境変数は既存の設定を使います。

```sh
docker compose config --quiet
docker compose build dashboard
docker compose up -d --no-deps --no-build --pull never dashboard
```

公式版へ戻すには `build` を外し、`image` を `netbirdio/dashboard:v2.101.0` に戻して、同じ `docker compose up` コマンドを実行します。

## 文言の更新

[`ja.tsv`](ja.tsv) と [`ja-extra.tsv`](ja-extra.tsv) は原文と訳文をタブで区切った辞書です。主な画面の確認済みの訳語は `ja.tsv`、補足文言の訳語は `ja-extra.tsv` にあります。補足文言の下訳にはローカルの翻訳モデルを使用しています。翻訳モデルはビルドや運用には不要です。

変更後は再ビルドしてダッシュボードを再作成します。NetBird を更新するときは、対応する公式イメージで原文と画面表示を検証してください。公式の Web ダッシュボードは AGPL-3.0 ライセンスに従います。[NetBird Dashboard](https://github.com/netbirdio/dashboard/tree/0c64760c60ceeea7320c824728519a5e1750dfcc)
