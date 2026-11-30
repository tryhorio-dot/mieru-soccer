export const overlayJa = {
  open: '表示するもの',
  close: '表示を閉じる',
  offside: 'オフサイドライン',
  highlight: 'オフサイドの位置に目印をつける',
  target: '表示する守備側のライン',
  targets: {
    BOTH: '両チーム',
    HOME: 'あおが守るライン',
    AWAY: 'あかが守るライン',
  },
  cover: 'カバー円',
  territory: '陣地（いちばん近い選手）',
  gk: '陣地の計算にGKを含める',
  zones: 'グラウンドの区分け',
  zoneChoices: { NONE: 'なし', THIRDS: '3 × 3', FIVE_LANES: '5レーン' },
  labels: '背番号・ポジション名を表示',
  labelMode: '選手に表示する文字',
  labelModes: { NUMBER: '背番号', POSITION: 'ポジション名（CB・LWなど）' },
  positionNote:
    '初期配置から割り当てたポジション名です。コマを動かしても変わりません。',
  away: '相手のコマを表示',
  ink: '線・図形・文字を表示',
  globalRadius: '全員のカバー半径（m）',
  player: '円を変える選手',
  choosePlayer: '選手を選ぶ',
  playerRadius: 'この選手のカバー半径（m）',
  apply: '半径を反映する',
  resetRadius: '全体の半径に戻す',
  invalidRadius: '半径には0より大きい数を入れてください。',
  applied: 'カバー円の半径を変更しました。',
  futsalDisabled: 'フットサルにはオフサイドがないため、表示できません。',
  disabled:
    'このグラウンドは「オフサイドなし」の設定です。人数・グラウンドの設定から変更できます。',
  lineNames: { HOME: 'あおの ライン', AWAY: 'あかの ライン' },
  distanceLabels: {
    HOME: 'あおのゴールからラインまで（m）',
    AWAY: 'あかのゴールからラインまで（m）',
  },
  status: 'オフサイド位置の目安',
  positions: 'ラインより まえに いるひと',
  none: 'いないよ',
  marker: '!',
  reminder:
    'いちに いるだけでは、はんそくでは ないよ。ボールを けった ときの いちと、そのあとの プレーで かわるよ。',
  coincident:
    'ちがうチームの ひとが かさなる ばしょは、うすい はいいろで みせるよ。',
  helpNames: {
    offside: 'オフサイドの説明',
    cover: 'カバー円の説明',
    territory: '陣地の説明',
    zones: '区分けの説明',
  },
  help: {
    offside:
      'ボールと、あいての うしろから2ばんめの ひとより ゴールに ちかい いちを みせるよ。じぶんの はんぶんでは オフサイドに ならないよ。ゴールキック・スローイン・コーナーキックから ちょくせつ うけた ときも ならないよ。',
    cover:
      'まるの なかは、そのひとが まもれる はんいの めやすだよ。まるの おおきさは かえられるよ。',
    territory:
      'いろの ついた ところは、そのチームの ひとが いちばん ちかい ばしょだよ。ひとの はやさや、ボールの うごきは いれていないよ。',
    zones: 'グラウンドを わけると、どこに うごくと よいか かんがえやすいよ。',
  },
};
