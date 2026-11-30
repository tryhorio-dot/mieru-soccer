# UI 改修：Material 3 とアイコン操作

## 変更

利用者の要望により、M4までの機能を維持したままUIを改修した。M5には進んでいない。Duetで既存版を操作できたという利用者の報告を受領済みだが、新UIの実機での押しやすさは未確認。

- Material 3の役割別カラー、フラットなトーン、丸い操作面・入力欄に統一。
- ペン・矢印・図形・消しゴム、取り消し／やり直し、リセット、設定、ズーム、移動、表示、保存・反映・閉じるなどの主要操作をアイコン化。
- Google Material Symbols Roundedの24px SVGを、実際に使う26種類だけ同梱。外部フォントやCDNへのアクセスなしで表示する。
- 各アイコンに日本語のaria-labelを残し、ホバーとキーボードのフォーカスでツールチップを表示する。ツールチップは画面内に配置する。
- 48px以上の操作領域と、選択・無効・フォーカスの状態を維持。スマホでは選択中のツール名を短く表示する。
- 操作列を圧縮してボードを拡大。長い説明は「操作のヒント」にまとめる。
- 「指で描く」は常時見えるスイッチにし、既定の「ペンで描き、指で動かす」の割り当ては維持する。
- 数値入力や設定項目、ホームの主な案内ボタン、確認メッセージ、ペン試作の診断画面は、意味が伝わるテキストを残す。

## 検証

ChromiumとWebKitで既存の主な操作、アイコンの名前・48px領域・選択状態・キーボード操作、360px幅、オフラインでのSVG表示、外部配信に依存しないことを検証する。デスクトップ・スマホ・設定画面のスクリーンショットも確認する。

最終のビルド・lint・単体テスト・E2Eと公開版の結果はリリース時の報告を参照。新UIのDuet／iPhone実機での操作感と、全表示時の実機60fpsは未確認。

## ライセンス

npmの依存追加はない。Material Symbols Rounded（Google、Apache-2.0）を新たに同梱したため、`third_party/material-symbols/LICENSE`と出典・採用一覧を保存し、ビルド時のTHIRD-PARTY-NOTICES.txtにも追加する。実行部品8件に、実際に配布するアイコン素材の表記1件が加わる。devDependenciesは引き続き含めない。

参照：[Material 3 Icon buttons](https://m3.material.io/components/icon-buttons/overview)、[Google Material Symbols guide](https://developers.google.com/fonts/docs/material_symbols)。SVGの出典コミットは `third_party/material-symbols/UPSTREAM.md` に記録。

SPEC.mdは変更していない。

### ローカル検証結果

- ビルド・lint：成功。
- Vitest：65件成功。
- Playwright：Chromium／WebKitで114件成功、2件スキップ（Chromium専用のブラウザ入力テストをWebKitでは対象外にしている）。
- デスクトップ、360px幅のスマホ、設定画面の画像を確認。横にはみ出さず、操作領域と選択状態が見分けられる。
- 既存のコマ移動、ペン・矢印・図形、設定、オーバーレイ、端末内保存、オフライン起動を含む回帰テストが成功。

## Chromeのフィールド黒表示への対処

利用者からChromeでフィールドが黒くなるとの報告を受領。こちらのWindows版Chrome 158のヘッドレス実行では再現せず、芝生Canvas内のピクセルは緑だった。一方、書き込みとコマの透明Canvasには `desynchronized: true` を指定しており、[Chromeの公式説明](https://developer.chrome.com/blog/desynchronized)にある透明Canvasの重ね合わせ制約と、[Chromiumの黒表示報告](https://issues.chromium.org/issues/450752884)に該当しうる構成だった。

ボードの透明レイヤーを通常の合成描画（`alpha: true, desynchronized: false`）へ変更した。ペン試作の低遅延比較設定は維持する。仕様の変更や依存追加はない。通常の合成描画によるDuet実機の遅延・書き心地と、報告端末での改善は利用者の再確認が必要。

回帰テストではCanvas内部の色だけではなく、合成後のスクリーンショットに緑の芝生と白線が含まれ、黒が面積を占めないことを検証する。1280×800、360×800、1920×1200のサイズ変更と再起動を対象にし、透明レイヤーの背景が透明なことと、独立した低遅延表示面を使わないことも確認する。

対策後のローカル検証：ビルド・lint成功、単体65件成功、E2EはChromium／WebKitで116件成功・2件スキップ（Chromium専用入力テスト）。報告端末の黒表示そのものは未再現のため、改善の確定には利用者の実機確認を要する。
