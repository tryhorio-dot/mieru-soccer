# みえるサッカー

子どもと一緒に考えるサッカー戦術ボード（Web アプリ / PWA）。
仕様は [SPEC.md](SPEC.md)、作業ルールは [AGENTS.md](AGENTS.md) を参照してください。

## 現在の段階

M3：ボードにペン・矢印・図形・文字を書き込み、選択・移動・編集・削除できます。書き込みの取り消し・やり直し、筆圧・ホバー・ペンのボタンにも対応します。
ホームの「ボードを開く」から使えます。iPhone で指がきする場合は「指・マウスでも描く」をオンにしてください。
操作方法・検証範囲・未確認事項は [M3 の記録](docs/M3.md) を参照してください。配置・人数・ズームについては [M2 の記録](docs/M2.md) にあります。

利用者の指示で Duet のペン実機確認は後回しにしています。ペン入力の確認画面も残しています。
作品全体の保存は後続工程のため、ボードの配置と書き込みは再読み込みで初期状態に戻ります。名前を付けて保存したフォーメーションは端末内に残ります。

公開先：https://tryhorio-dot.github.io/mieru-soccer/

Chrome / Edge のメニューからインストールできます。
iPhone / iPad は Safari の共有メニューから「ホーム画面に追加」を選びます。
一度読み込んだ最小画面はオフラインでも起動します。

## 開発

Node.js 24 と npm を使います。

```sh
npm ci
npx playwright install chromium webkit
npm run dev
```

```sh
npm run build
npm run lint
npm test
npm run test:e2e
```

E2E はビルド済みの画面を使います。変更後は先に build を実行してください。
Linux ではブラウザの準備に `npx playwright install --with-deps chromium webkit` を使います。
Windows では Y: などのネットワークドライブに移動し、npm スクリプト実行時に `$env:npm_config_script_shell = 'pwsh'` を設定してください。

main への push で上の検証を実行し、成功時だけ GitHub Pages に公開します。
GitHub の Settings → Pages → Source は GitHub Actions を使用します。
Vite、manifest、Service Worker はすべて `/mieru-soccer/` を使用します。
新しい版への切り替えは利用者が「更新する」を押してから行います。

## プライバシー

作品は今後 IndexedDB に保存します。外部送信、アクセス解析、広告、外部フォントや CDN は使いません。
GitHub Pages が配信時の IP アドレスなどを記録する場合があります。
実在する子どもの名前・写真・チーム名、認証情報をリポジトリに入れないでください。

## ライセンス

- プログラム（src のコード、設定、テスト、スクリプト）：[PolyForm Noncommercial 1.0.0](LICENSE)。
- 文書、説明文、画像、今後追加するテンプレート・クイズ：[CC BY-NC 4.0](LICENSE-CONTENT)。表示上の著作者名は tryhorio-dot。
- 第三者のライブラリは各ライブラリのライセンスが適用されます。ビルド時に著作権表示とライセンス本文を `dist/THIRD-PARTY-NOTICES.txt` に含めます。実際に配信コードへ組み込まれる React・Workbox などの部品だけを抽出し、開発ツールは含めません。

保護者・少年団・学校での非営利の利用はできます。
アプリの販売、有料サービスへの組み込み、広告を付けた配布はできません。
判断に迷う場合はリポジトリの Issues から作者へ連絡してください。

M0 の実装内容、確認結果、追加ライブラリは [作業報告](docs/M0.md) を参照してください。

ペン試作の内容と確認方法は [M1 ペン入力の試作](docs/M1-pen-trial.md) を参照してください。

ボードの実装と受け入れ基準の確認範囲は [M1 作業報告](docs/M1-board.md) を参照してください。
