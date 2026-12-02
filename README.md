# ティキタカ

パスを つなぐ「ティキタカ」を、あそびながら学ぶ 子ども向けのサッカーゲーム（Web アプリ / PWA）。
仕様は [SPEC.md](SPEC.md)、作業ルールは [AGENTS.md](AGENTS.md) を参照してください。

## できること

- **もんだい**：パスを だす・うける、スペース（走りこみ）、オフサイド、まもる。答えると ◎○△ と解説、ほかの こたえ、ボールと人の動きを見せます。
- **ティキタカ**（作っているところ）：もんだいで練習した判断を合わせて、パスをつないでゴール前へ運ぶモード。設計は [docs/tikitaka-plan.md](docs/tikitaka-plan.md)。
- **フリーボード**：コマを動かし、書き込み・ステップのアニメーション・オーバーレイ（オフサイドライン・パスコースなど）で作戦を説明する戦術ボード。

もんだいの採点の考え方は [docs/quiz-scoring-design.md](docs/quiz-scoring-design.md)、モードの記録は [docs/play-modes.md](docs/play-modes.md) にあります。これまでの段階の記録は docs/ の M0〜M7 などです。

公開先：https://tryhorio-dot.github.io/tiki-taka/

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
Vite、manifest、Service Worker はすべて `/tiki-taka/` を使用します（2026-12-02 に `/mieru-soccer/` から変更）。
新しい版への切り替えは利用者が「更新する」を押してから行います。

## プライバシー

作品は端末内の IndexedDB に保存します。外部送信、アクセス解析、広告、外部フォントや CDN は使いません。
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

Google Material Symbols RoundedのアイコンはApache-2.0です。出典とライセンスは [third_party/material-symbols](third_party/material-symbols/UPSTREAM.md) に記載し、配布するライセンス一覧にも含めます。
