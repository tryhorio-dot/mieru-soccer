# みえるサッカー

子どもと一緒に考えるサッカー戦術ボード（Web アプリ / PWA）。
仕様は [SPEC.md](SPEC.md)、作業ルールは [AGENTS.md](AGENTS.md) を参照してください。

## 現在の段階

M6：フィールド下の＋で場面をコピーし、コマを動かしてステップを作れます。再生・一時停止・コマ送り・3段階の速さ・ループ・前の位置の表示と、ボードを大きく見せる説明モードに対応しました。矢印の吸着先と全ステップ共通の書き込みは、書き込みの色・設定から選べます。
[M6 の記録](docs/M6.md) に操作と検証範囲をまとめています。

人数制・人数・寸法・向きは作品全体、フォーメーションの並べ直しは選択中のステップに反映します。保存・作品ファイル・共有リンク・バックアップに全ステップを含め、既存の1場面の作品も引き続き開けます。PNGは現在の場面、または全ステップを1枚ずつ用意できます。動画の書き出しはM9です。

人数制は屋外5／8／11人制です。フォーメーションはフィールドの下、文字とオフサイドはボード上のアイコンで切り替えます。指やマウスで描くときは「タッチ」をオンにしてください。取り消し／やり直しは、コマ・線・配置・表示・寸法などの編集を100回まで扱います。歯車からコマの大きさ・チーム色も設定できます。

作品・バックアップの読み込みは、既存作品を残してコピーを追加します。定期的にバックアップしてください。ファイル上限は16MB、共有リンクは8,000文字が目安です。長い場合は作品ファイルで共有してください。

[M5](docs/M5.md)、[M4](docs/M4.md)、[M3](docs/M3.md)、[M2](docs/M2.md)、[UIの記録](docs/board-controls.md) は各段階の記録です。Duetの基本操作は利用者が確認済みですが、ステップ再生・説明モードの実機での押しやすさや滑らかさと、実機のペン性能は未確認です。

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
