# Study Arena(Muddy's Games)

小学校のテストを、スマホに手書きで解いて、みんなで点数を競うオンラインゲーム。8人まで。ひとりで練習もできる。

- 公開先: https://muddys-games.com/study-arena/ (リポジトリ名 `study-arena` で GitHub Pages)
- 見た目はノート風(ノートシリーズ。テーマの色は赤ペン)。字は Google Fonts のユセイマジック・Caveat・Gamja Flower(韓国語)
- くわしい仕様: muddys-notes の `study-arena/study-arena_spec.md`

## ファイル

| ファイル | 中身 |
| --- | --- |
| `index.html` / `style.css` | 画面 |
| `game.js` | ゲーム本体(最初の画面・ロビー・テスト・結果・みんなの答え・公式戦) |
| `ink.js` | 手書きの読み取り(1字ずつ・スラスラ書きの字の分け方)と、漢字の書き取りの判定(形8割+書き順2割)。外のサービスは使わない |
| `questions.js` | 問題(国語・理科・社会・英語。全部オリジナル) |
| `math.js` | 算数の問題をプログラムで作る(同じ種なら同じ問題) |
| `paper.js` | ノート風の部品(手描きの線・丸・花丸) |
| `i18n.js` | 日本語・英語・韓国語(問題の文は日本語のまま) |
| `backguard.js` | 戻るボタンの確認(全ゲーム共通) |
| `config.js` | Firebase(共通プロジェクト `labyrinth-game-bc5aa`。データは `sa-rooms`) |
| `data/base.js` | ひらがな・カタカナ・数字・英字のお手本の線 |
| `data/kanji1.js`〜`kanji6.js` | 学年別漢字配当表(2020年度〜、1026字)のお手本の線と書き順。テストを始めるときに読む |
| `data/ai.js` | かな・カタカナ・英語を読む小さなAI(v=20〜。約230KB)。作り方は muddys-notes の `study-arena/ai-test/` |
| `tools/build-strokes.mjs` | `data/` を KanjiVG から作る道具 |
| `tools/set-version.mjs` | キャッシュよけの番号(`?v=`)をそろえる道具 |
| `tests/ink-test.mjs` | 読み取り・判定のテスト(`node tests/ink-test.mjs`) |
| `tests/seg-test.mjs` | スラスラ書き(続けて書いた字を分けて読む)のテスト(`node tests/seg-test.mjs`) |

## 書き順データのライセンス

`data/` の線は [KanjiVG](https://kanjivg.tagaini.net/)(Ulrich Apel さん)から作ったもので、**CC BY-SA 3.0**(`data/LICENSE-KANJIVG.txt`)。
遊び方ページなどにも「書き順データ: KanjiVG(CC BY-SA 3.0)」と書く。
`data/ai.js` のAIは、KanjiVG の線をゆがめた字・手書き風フォント(SIL OFL 1.1 と Apache 2.0 のもの)・遊んだ人の手書きで育てた。フォントそのものは入っていない。

## Firebase のルールに足すもの(公開前に必須)

共通プロジェクト(`labyrinth-game-bc5aa`)の Realtime Database → ルール に、ほかのゲームの場所を残したまま、これを足す。

```json
"sa-rooms": {
  "$code": {
    ".read": "auth != null",
    ".write": "auth != null && ((!data.exists() && !newData.child('players').exists()) || data.child('players').child(auth.uid).exists())",
    ".validate": "$code.matches(/^[0-9]{4}$/)",
    "players": {
      "$pid": {
        ".write": "auth != null && $pid === auth.uid",
        ".validate": "newData.hasChild('name') && newData.child('name').isString() && newData.child('name').val().length <= 20"
      }
    }
  }
}
```

## データの形

- `sa-rooms/<ルームID>`: state(lobby → test → result →(公式戦なら)table … final)、players、set(形式・回数・学年・教科)
- `test`: n(何回目)・g・s・seed・qs(問題)・pl(始まったときにいた人)・at(始まった時刻)
- `prog/<uid>`: 答えた数(ほかの人の進み具合) / `ans/<uid>`: 点数・時間・1問ずつの点・答えの字・書いた線
- `sr`: 公式戦のとちゅう(rounds、hist/<回>: その回のポイント)
- 採点はそれぞれのスマホが自分の答えで行う(全部 自動)
- `sa-hand`: 遊んだ人の手書きのお手本(v=14〜)。`{t, d}`(d は `{字: [Ink.enc の形, …]}` の JSON 文字列)。muddys-notes の GitHub Actions(`tools/build_sa_hand.py`)が1時間ごとに作りなおして上げる。ゲームは始めるときに読んで(`Ink.setHand`)、端末にも覚えておく(localStorage の `sa-hand`)。ルールは読むだけ: `"sa-hand": { ".read": true, ".write": false }`
- カタカナだけの答えの問題のスラスラ書きは、行ぜんぶを「カタカナだけ」「ひらがなだけ」の2通りで読んで、近いほうにする(v=25。`Ink.read` の `two`、`Ink.segment` の `side`)
- テストでためすとき: `HAND=お手本.json node tests/ink-test.mjs`(real-test・seg-test も同じ)。前の読み方(AIなし)でためすときは `OLD=1`

## 版を上げるとき

`node tools/set-version.mjs 2` のように、新しい番号で動かす(index.html の `?v=` と、ink.js が読む data/*.js の番号がそろう)。

## ダブルス・4人でチャレンジ(v=24)
- `team.js`: 2つのモードの席・進行・発表・コールド・順位(データの場所は先頭のコメント)
- `questions2.js`: 2文字の答えの問題・4文字の言葉・ダブルスの算数(`SAQ2`)。足すときは、それぞれのうしろに足して `node tests/team-test.mjs`。正解が2つ以上あるときは `問題|おにぎり/おむすび`(全員の字をならべて、1つの正解としてそろっているかで見る)
- `data/kanji7.js`: 中学で習う漢字の書き順(大人向けのときだけ読む)。字の一覧は `tests/grades.json` の "7"
- `tools/trial.js`: テストプレイ用のページだけで読む「お試し」(相手はコンピューター)
