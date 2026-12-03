import type { QuizText } from '../domain/quiz/generate';
import { boardJa } from './board-ja';
export const quizJa = {
  title: '問題を作る',
  stage: 'もんだいの グラウンド',
  manage: '問題を作る・なおす',
  makerNote:
    'いまのボードから、子どもが解く問題を作れます。作った問題は、ホームの「れんしゅう」で解けます。',
  trialStart: 'ためす',
  next: 'つぎの もんだい',
  create: 'いまのボードから作る',
  edit: '問題を編集',
  save: '問題を保存',
  start: 'はじめる',
  remove: '問題を削除',
  removeConfirm: 'この問題を削除しますか？',
  close: 'ボードに戻る',
  list: '問題一覧',
  empty: 'この作品には、まだ問題がありません。いまのボードから作れます。',
  capture:
    '保存時の場面を問題にします。あとでボードを変えても、問題の場面は変わりません。共有は「作品ファイルを作る」から行えます。',
  offsideReason:
    'この選手は、ボールと、あいてのうしろから2ばんめのひとよりゴールに近い、あいての半分にいるよ。',
  onsideReason:
    'この選手は、オフサイドの位置にはいないよ。同じラインはセーフ。じぶんの半分にいるときや、ボールよりうしろもセーフだよ。',
  yes: 'いる',
  no: 'いない',
  kind: 'クイズの種類',
  question: '問いかけ',
  hint: 'ヒント',
  player: '動かす選手・答える選手',
  owner: 'パスを出す選手',
  target: 'パスを受ける選手',
  team: '自チーム',
  distance: '相手から離れる距離（m）',
  invalid:
    'フィールド内の選手を選んでください。パスを出す・受ける選手は同じチーム、守る選手は反対チームにします。オフサイドはルールがあるグラウンドで作れます。',
  trial: '保存して試す',
  check: 'これでどう？',
  retry: 'もういちど',
  good: 'やったね！',
  near: 'おしい！',
  instruction:
    '目印のある選手だけ動かせるよ。動かしたら「これでどう？」をおしてね。',
  tap: (team: string) =>
    'あいてから はなれた、' + team + 'チームの ばしょを タップしてね。',
  offside: 'オフサイドの位置にいる',
  onside: 'オフサイドの位置にいない',
  offsideNote:
    '味方がパスを出す瞬間の位置を考えよう。位置にいるだけでは反則にならないよ。プレーに関わるかどうかも大切だよ。',
  subject: '答える選手：',
  receiver: 'パスを うける選手：',
  runner: 'はしりこむ選手：',
  run: 'ひかる せんしゅが、どこに はしりこむと パスを もらえるかな？ はしりこむ ばしょを タップしてね。',
  offsidePassNote:
    '白い やじるしが ボールの とおりみち、てんせんが うける ひとの はしる みちだよ。パスを だす しゅんかんの いちで かんがえよう。',
  become: 'なる',
  notBecome: 'ならない',
  becomeOffside: 'オフサイドに なる',
  notOffside: 'オフサイドに ならない',
  offsidePass: {
    yes: (r: string) =>
      'パスの しゅんかん、' +
      r +
      ' は オフサイドの いちに いて、ボールが ' +
      r +
      ' に きたよ。だから オフサイド！',
    level: (r: string) =>
      r +
      ' は、あいての うしろから 2ばんめの ひとと おなじ ラインに いたよ。おなじ ラインは セーフ。',
    run: (r: string) =>
      'パスの しゅんかん、' +
      r +
      ' は オフサイドの いちに いなかったよ。パスの あとで まえに はしっても セーフ。',
    other: (o: string, r: string) =>
      o +
      ' は オフサイドの いちに いたけど、ボールは ' +
      r +
      ' に いったよ。いちに いるだけでは はんそくに ならないよ。',
    onside: (r: string) =>
      'パスの しゅんかん、' + r + ' は オフサイドの いちに いなかったよ。',
  },
  offsideMore:
    'ほかにも、あいての じゃまを する ときなど、オフサイドに なる ルールが あるよ。',
  moveMark: '動かせる選手：',
  passer: 'パスを だす選手：',
  give: 'パスの しゅるいを えらんで、ボールを もっている ひかる せんしゅから、パスを だす ばしょを タップしてね。みかたの あしもとでも、まえの スペースでも いいよ。',
  // パスの種類（コロコロ＝グラウンダー／フワッと＝浮き玉）
  passType: 'パスの しゅるい',
  ground: 'コロコロ',
  loft: 'フワッと',
  loftAllowedReceive: 'フワッと（うきだま）の パスも つかう',
  loftAllowedDefend: 'あいても フワッと（うきだま）の パスを つかう',
  cover: 'あいての しゅびはんい',
  loftTag: 'フワッと',
  // 答えたあとの動き
  motionPass: 'とおった！',
  motionCut: 'とられた！',
  replay: 'うごきを もういちど みる',
  // 採点つきの問題の結果（◎○△）
  rating: {
    GREAT: { mark: '◎', head: 'やったね！' },
    GOOD: { mark: '○', head: 'いいね！' },
    TRY: { mark: '△', head: 'おしい！' },
  },
  strengths: {
    SAFE: 'とられにくい',
    FORWARD: 'まえに すすめる',
    ROOM: 'うけたあと よゆうが ある',
    LOFT: 'フワッと で あいての あたまを こえる',
  },
  weaknesses: {
    RISKY: 'あいてに とられやすい',
    BACKWARD: 'まえに すすまない',
    PRESSED: 'うけたら すぐ あいてが くる',
    OFFSIDE: 'うける ひとが オフサイドの いちに いる',
    DANGER: 'とられると、じぶんの ゴールの ちかくで ピンチ',
  },
  // まもる の よいところ・気をつけるところ
  defendStrengths: {
    CUT: 'だいじな パスを けせる',
    QUICK: 'すぐ いける',
    COVER: 'うしろも あんしん',
  },
  defendWeaknesses: {
    MISS: 'あいての パスを あまり けせない',
    FAR: 'とおくて、つくまでに パスを だされる',
    OPENS: 'うごいた うしろに すきまが できる',
  },
  // よいところと気をつけるところから、一言の解説を作る。
  explain: (rating: 'GREAT' | 'GOOD' | 'TRY', good: string[], bad: string[]) =>
    rating === 'GREAT'
      ? (good.length ? good.join('、') + '。' : '') + 'いい えらびかただね！'
      : rating === 'GOOD'
        ? (good.length ? good.join('、') + '。' : '') +
          (bad.length
            ? 'でも、' + bad.join('、') + '。'
            : 'もっと いい ところも あるよ。')
        : (bad.length ? bad.join('、') + '。' : '') +
          'ほかの こたえも みてみよう。',
  factors: {
    safety: 'あんぜん',
    progress: 'まえへ',
    room: 'よゆう',
    secure: 'とられても あんしん',
    cut: 'パスを けす',
    quick: 'はやさ',
    cover: 'うしろ',
  },
  alternativesTitle: 'ほかの こたえも みてみよう',
  alternative: {
    SAFE: 'いちばん あんぜん',
    FORWARD: 'いちばん まえへ',
    BALANCE: 'バランス',
    PRESS: 'ボールに よせる',
    CUT: 'だいじな パスを けす',
  },
  yours: 'きみの こたえ',
  sameAs: (label: string) => 'きみの こたえは ' + label + ' と おなじ！',
  heat: 'いい ばしょ マップ',
  adult: '大人向け：点数と ものさし',
  adultNote:
    'いちばん良い選択肢を100点とした点数です。◎は85点以上、○は60点以上。ものさしは 0〜100（あんぜん＝パスが通る見こみ、まえへ＝前に進む価値、よゆう＝受けたあと相手が来るまでの時間、とられても あんしん＝とられる見こみ×とられた場所が自分のゴールに近いほど下がる）。',
  adultNoteDefend:
    'いちばん良い位置を100点とした点数です。◎は85点以上、○は60点以上。点数は「相手の攻めのこわさ（パスやドリブルが通る見こみ×前に進む価値）が、動くことでどれだけ下がるか」に「はやさ」をかけたもの。ものさしは 0〜100（パスを けす＝大事なパスほど重く数えた、けせた分／はやさ＝遠いほど着くまでにパスを出される／うしろ＝動いたことで ほかのパスが通りやすくならないか）。',
  moved: (m: number) => m.toFixed(1) + 'm うごく',
  points: (n: number) => n + '点',
  through: 'スルーパス',
  feet: 'あしもと',
  // 解く子どもの立場（問いかけの上の目印）
  youAre: {
    ATTACK: (team: string) => 'きみは ' + team + 'チーム（せめる）',
    DEFEND: (team: string) => 'きみは ' + team + 'チーム（まもる）',
    SPACE: (team: string) => 'きみは ' + team + 'チーム',
    JUDGE: (team: string) => team + 'チームが せめているよ',
  },
  attacks: (team: string) => team + 'が せめる',
  blockPass: (from: string, to: string) => 'ふさぐ パス：' + from + ' → ' + to,
  tapPoint: '選んだ場所',
  spaceKeys: '矢印キーで場所を選び、Enterで答えられます。',
  types: {
    PASS_GIVE: 'どこに パスを だす？',
    PASS_RECEIVE: 'パスをもらえる場所はどこ？',
    IS_OFFSIDE: 'オフサイドの位置にいる？',
    OFFSIDE_PASS: 'この パスで オフサイドに なる？',
    BLOCK_LANE: 'どこを守る？',
    DEFEND: 'どこで まもると いい？',
    FIND_SPACE: '空いているスペースはどこ？',
    RUN_SPACE: 'どこに はしりこむ？',
  },
  hints: {
    PASS_GIVE: 'まえに すすめて、あいてに とられにくい パスを さがそう。',
    PASS_RECEIVE:
      'パスを だす ひとから みて、あいてに じゃまされない ばしょを さがそう。',
    IS_OFFSIDE: 'ボールと、あいての うしろから 2ばんめの ひとを 見てみよう。',
    OFFSIDE_PASS:
      'パスを だす しゅんかんに、ボールを うける ひとが どこに いるかを 見てみよう。',
    BLOCK_LANE: 'あいての パスの せんに 入ってみよう。',
    DEFEND:
      'ボールを もつ あいてと、とおされると こわい パスを みよう。うごいた うしろも わすれずに。',
    FIND_SPACE:
      'じぶんのチームが ちかくて、あいてが とおい ばしょを さがそう。',
    RUN_SPACE:
      'あいてより さきに つける、パスが とおる、まえに すすめる ばしょを さがそう。',
  },
  spaceQuestion: (team: string) =>
    team + 'チームの 空いている スペースは どこ？',
  spaceHint: (team: string) =>
    team + 'チームが ちかくて、あいてが とおい ばしょを さがそう。',
  // ティキタカのレベルの進みぐあい（もんだいの画面に出す）
  progress: {
    title: 'ティキタカの レベル',
    now: (n: number) => 'いまは レベル ' + n + ' まで あそべるよ',
    all: 'ぜんぶの レベルで あそべるよ！',
    next: (n: number) => 'レベル ' + n + ' まで あと：',
    skills: {
      GIVE: 'パスを だす',
      RECEIVE: 'パスを うける',
      SPACE: 'スペース',
      OFFSIDE: 'オフサイド',
      DEFEND: 'まもる',
    },
    solveMore: (n: number) => 'あと ' + n + 'もん とこう',
    moreGreat: '◎ を ふやそう',
    done: 'OK！',
    adult: '大人向け',
    unlockAll: 'すべての レベルを 解除する',
    note: 'もんだいの最初の答えを、種類ごとに最近10問まで この端末に記録します（◎ 3点・○ 1点・△ 0点）。点の割合でティキタカのレベルを解除します。授業や確認のときは、すべて解除できます。',
  },
  // もんだいモード（ホームから入る、解くための画面）
  mode: {
    title: 'れんしゅう',
    choose: 'どの もんだいに チャレンジする？',
    back: 'しゅるいを えらぶ',
    own: 'この作品で作った問題',
    noOffside: '5人制は オフサイドが ないよ',
    failed: 'もんだいを 作れなかったよ。もういちど えらんでね。',
    makeHint:
      '大人の方へ：もんだいは、えらんだ人数制の場面から毎回ちがう配置で作ります。フリーボードの「問題を作る・なおす」で作った問題は、この作品の問題として下に出ます。',
  },
  categories: {
    PASS_GIVE: {
      name: 'パスを だす',
      detail: 'どこに パスを だすと いいかな？',
    },
    PASS_RECEIVE: {
      name: 'パスを うける',
      detail: 'パスを もらえる ばしょに うごこう',
    },
    OFFSIDE_PASS: {
      name: 'オフサイド',
      detail: 'この パスで オフサイドに なるかな？',
    },
    IS_OFFSIDE: {
      name: 'オフサイド',
      detail: 'オフサイドの いちに いるかな？',
    },
    BLOCK_LANE: {
      name: 'まもる',
      detail: 'あいての パスコースを ふさごう',
    },
    DEFEND: {
      name: 'まもる',
      detail: 'いちばん いい まもる ばしょは どこかな？',
    },
    RUN_SPACE: {
      name: 'スペース',
      detail: 'どこに はしりこむと いいかな？',
    },
    FIND_SPACE: {
      name: 'スペース',
      detail: 'あいている ばしょを みつけよう',
    },
  },
};
const team = (id: 'HOME' | 'AWAY') =>
  id === 'HOME' ? boardJa.home : boardJa.away;
// 作った問題の問いかけとヒント。空きスペースはどちらのチームかを入れる。
export const quizText: QuizText = {
  question: (rule) =>
    rule.type === 'FIND_SPACE'
      ? quizJa.spaceQuestion(team(rule.teamId))
      : quizJa.types[rule.type],
  hint: (rule) =>
    rule.type === 'FIND_SPACE'
      ? quizJa.spaceHint(team(rule.teamId))
      : quizJa.hints[rule.type],
};
