/* 言語(日本語・English・한국어)。game.js より先に読む。Party-Arcade・Labyrinth・Hit & Blow と同じ決まり。問題の文は日本語のまま(日本の小学校のテストなので)。
   - 画面の文字は T('日本語の文')。下の辞書 I18N に [英語, 韓国語] を書く。辞書にない文は日本語のまま出る。
   - {n} などは T('{n}けた',{n:3}) のように置きかえる(HTMLもそのまま入る)。
   - 名前のあとの「さん」は SAN(名前)(英語はなし、韓国語は「님」)。
   - Firebase には数字・名前・uid だけが入る(文は入らない)ので、同じ部屋でも人それぞれの言語で出る。
   - 言語は URL の ?lang=ja/en/ko → localStorage の muddys-lang(全ゲーム共通)→ スマホの言語設定 の順で決める。 */

const LANGS = ['ja', 'en', 'ko'];
const LANG_NAMES = { ja: '日本語', en: 'English', ko: '한국어' };
const LANG = (() => {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(q)) { localStorage.setItem('muddys-lang', q); return q; }
  } catch (e) { }
  try { const s = localStorage.getItem('muddys-lang'); if (LANGS.includes(s)) return s; } catch (e) { }
  const n = String(navigator.language || '').toLowerCase();
  return n.startsWith('ko') ? 'ko' : n.startsWith('ja') ? 'ja' : 'en';
})();
document.documentElement.lang = LANG;

function T(ja, vars) {
  const e = I18N[ja];
  let s = LANG === 'ja' || !e ? ja : (e[LANG === 'en' ? 0 : 1] ?? ja);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
const SAN = n => n + (LANG === 'ja' ? 'さん' : LANG === 'ko' ? '님' : '');
/* サイトへのリンク(英語・韓国語は /en/ /ko/ のページ) */
const sitePath = p => (LANG !== 'ja' ? '/' + LANG + p : p);

/* ホームの「日本語 / English / 한국어」(右上のふせん。game.js の home() が出す)。押したら、なまえを覚えてから読みこみ直す */
function langSwitchInit(saveName) {
  document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => {
    const l = b.dataset.lang; if (l === LANG) return;
    try { saveName(); localStorage.setItem('muddys-lang', l); } catch (e) { }
    const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString();
  });
}

const I18N = {
  "Muddy's Games トップ": ["Muddy's Games Home", "Muddy's Games 홈"],
  'プライバシーポリシー': ['Privacy Policy', '개인정보 처리방침'],
  '手書きでテスト、みんなで競争！': ['Handwritten tests — race your friends!', '손글씨로 시험, 다 함께 경쟁!'],
  'なまえ': ['Name', '이름'],
  'ルームを作成': ['Create room', '방 만들기'],
  'ルームID': ['Room ID', '방 ID'],
  '4けた': ['4 digits', '4자리'],
  '入室する': ['Join', '입장'],
  'ひとりで練習': ['Practice alone', '혼자 연습'],
  '学年': ['Grade', '학년'],
  '教科': ['Subject', '과목'],
  '{g}年': ['G{g}', '{g}학년'],
  '小{g}': ['Grade {g}', '초{g}'],
  'はじめる': ['Start', '시작'],
  'Study Arena とは': ['What is Study Arena?', 'Study Arena란?'],
  '小学1〜6年の国語・算数・理科・社会・英語のテストを、スマホに手書きで解いて点数を競います。漢字は書き順も点数に入ります。1つのルームに8人まで、ひとりでの練習もできます。': ['Solve Japanese elementary school tests (grades 1–6: Japanese, math, science, social studies, English) by handwriting on your phone, and compete for the best score. Kanji stroke order counts too. Up to 8 players per room, or practice alone. (Questions are in Japanese.)', '일본 초등학교 1~6학년 국어·수학·과학·사회·영어 시험을 스마트폰에 손글씨로 풀고 점수를 겨뤄요. 한자는 획순도 점수에 들어가요. 한 방에 8명까지, 혼자 연습도 할 수 있어요. (문제는 일본어예요)'],
  '国語': ['Japanese', '국어'],
  '算数': ['Math', '수학'],
  '理科': ['Science', '과학'],
  '社会': ['Social', '사회'],
  '英語': ['English', '영어'],
  '全教科': ['All', '전 과목'],
  'なまえを入れてね': ['Please enter your name', '이름을 입력해 주세요'],
  'ルームIDは4けたの数字だよ': ['The room ID is a 4-digit number', '방 ID는 4자리 숫자예요'],
  'ルームがありません': ['Room not found', '방이 없어요'],
  '満員です(8人まで)': ['The room is full (max 8)', '정원이 찼어요(8명까지)'],
  'つながりませんでした。もう一度ためしてね': ['Could not connect. Please try again', '연결되지 않았어요. 다시 시도해 주세요'],
  'ルームが閉じました': ['The room was closed', '방이 닫혔어요'],
  'オンライン対戦に今つなげません(ひとりで練習はできます)': ['Online play is unavailable right now (you can still practice alone)', '지금은 온라인 대전에 연결할 수 없어요(혼자 연습은 할 수 있어요)'],
  '接続中…': ['Connecting…', '연결 중…'],
  'テストを準備しています…': ['Preparing the test…', '시험을 준비하고 있어요…'],
  'のこり': ['Left', '남은 시간'],
  '({n}点)': ['({n} pts)', '({n}점)'],
  '問目': [' ', '번'],
  '答え': ['Answer', '답'],
  '次の字': ['Next char', '다음 글자'],
  '小': ['Small', '작게'],
  '答える': ['Answer', '답하기'],
  '1画もどす': ['Undo stroke', '한 획 지우기'],
  '全部消す': ['Clear', '모두 지우기'],
  '提出': ['Submit', '제출'],
  'やめる': ['Quit', '그만두기'],
  'ルームを出る': ['Leave room', '방에서 나가기'],
  'ルームを出ますか？': ['Leave the room?', '방에서 나갈까요?'],
  '練習をやめますか？': ['Quit practice?', '연습을 그만둘까요?'],
  'まだ答えていない問題があります。提出しますか？': ['Some questions are unanswered. Submit anyway?', '아직 답하지 않은 문제가 있어요. 제출할까요?'],
  '形が合えば8点、書き順も合えば+2点。': ['Right shape: 8 pts. Right stroke order too: +2.', '모양이 맞으면 8점, 획순도 맞으면 +2점.'],
  '横に続けて書けます。字を押すと、その字を書き直せます。': ['Write across without stopping. Tap a character to rewrite it.', '옆으로 이어서 쓸 수 있어요. 글자를 누르면 그 글자를 다시 쓸 수 있어요.'],
  '📝 手書きを送って協力する': ['📝 Send my handwriting to help', '📝 손글씨를 보내서 도와주기'],
  '手書きの読み取りをよくするために使います': ['Used only to improve handwriting recognition', '손글씨 인식을 좋게 하는 데에만 써요'],
  '書いた字の線と答えを、名前なしで送ります。手書きの読み取りをよくするためだけに使います。送りますか？': ['Your handwritten strokes and answers will be sent without your name. They are used only to improve handwriting recognition. Send?', '쓴 글자의 선과 답을 이름 없이 보내요. 손글씨 인식을 좋게 하는 데에만 써요. 보낼까요?'],
  '送りました。ありがとう！': ['Sent. Thank you!', '보냈어요. 고마워요!'],
  '送れませんでした': ['Could not send', '보내지 못했어요'],
  'スラスラ': ['Free writing', '이어 쓰기'],
  '1字ずつ': ['One at a time', '한 글자씩'],
  '点線のところに書き直してね': ['Rewrite it in the dotted box', '점선 칸에 다시 써 주세요'],
  '読みとれない字があります。赤い字を押して書き直してね': ['Some characters could not be read. Tap the red one to rewrite it.', '읽을 수 없는 글자가 있어요. 빨간 글자를 눌러 다시 써 주세요'],
  '1字書いて手を止めると、次の字に進みます。': ['Write one character and pause to move to the next.', '한 글자 쓰고 손을 멈추면 다음 글자로 넘어가요.'],
  'ひらがなでも漢字でも正解です。': ['Hiragana or kanji are both fine.', '히라가나도 한자도 정답이에요.'],
  'ひらがなで書きましょう。': ['Write it in hiragana.', '히라가나로 써 보세요.'],
  '1字ずつマスに書きます。1字5点(形が合えば4点、書き順も合えば+1点)。': ['Write one kanji in each box. 5 pts each (right shape: 4, right stroke order too: +1).', '한 칸에 한 글자씩 써요. 한 글자 5점(모양이 맞으면 4점, 획순도 맞으면 +1점).'],
  '答えのボタンを押して、「答える」を押します。': ['Tap your choice, then press "Answer".', '답 버튼을 누르고 「답하기」를 눌러요.'],
  'らんを押すと、そのらんに数字を入れられます。': ['Tap a box to type numbers in it.', '칸을 누르면 그 칸에 숫자를 넣을 수 있어요.'],
  '計算メモは点数に入りません。「みんなの答え」で見られます。': ['Scratch notes are not scored. Everyone can see them in the answers.', '계산 메모는 점수에 들어가지 않아요. 「모두의 답」에서 볼 수 있어요.'],
  '計算メモ': ['Scratch notes', '계산 메모'],
  '1本もどす': ['Undo', '한 획 되돌리기'],
  'メモなし': ['No notes', '메모 없음'],
  '答えを選んでね': ['Choose an answer', '답을 골라 주세요'],
  '答えを入れてね': ['Enter your answer', '답을 넣어 주세요'],
  '大文字でも小文字でも正解です。': ['Capital or small letters are both fine.', '대문자도 소문자도 정답이에요.'],
  '小さい字(っ・ゃ など)は、書いてから「小」を押します。': ['For small kana (っ, ゃ…), write it and press "Small".', '작은 글자(っ・ゃ 등)는 쓰고 나서 「작게」를 눌러요.'],
  'マスに漢字を書いてね': ['Write the kanji in the box', '칸에 한자를 써 주세요'],
  '答えを書いてね': ['Write your answer', '답을 써 주세요'],
  '読みとれませんでした。もう一度書いてね': ['Could not read that. Please write it again', '읽지 못했어요. 다시 써 주세요'],
  'あまり': ['R', '나머지'],
  '{q} あまり {r}': ['{q} R {r}', '{q} 나머지 {r}'],
  '自分': ['Me', '나'],
  '(自分)': [' (me)', '(나)'],
  '解いています…': ['Solving…', '푸는 중…'],
  'みんなの提出を待っています': ['Waiting for everyone to submit', '모두의 제출을 기다리고 있어요'],
  'いまテスト中です。次の回から参加できます。': ['A test is in progress. You can join from the next round.', '지금 시험 중이에요. 다음 회부터 참가할 수 있어요.'],
  'ふつう': ['Normal', '일반'],
  '公式戦': ['Tournament', '공식전'],
  '{n}回戦': ['{n} rounds', '{n}회전'],
  '{n}回戦の{i}回目': ['Round {i} of {n}', '{n}회전 중 {i}회째'],
  '{t}で提出': ['Submitted at {t}', '{t}에 제출'],
  'この回は見学です': ['You watched this round', '이번 회는 견학이에요'],
  '答え合わせ': ['Check answers', '채점 보기'],
  'もう一度': ['Again', '한 번 더'],
  '学年と教科を選ぶ': ['Choose grade & subject', '학년과 과목 고르기'],
  '順位': ['Rank', '순위'],
  '時間 ・ 点数': ['Time · Score', '시간 · 점수'],
  '時間 ・ 点数 ・ ポイント': ['Time · Score · Pts', '시간 · 점수 · 포인트'],
  '次へ': ['Next', '다음'],
  '「次へ」で合計ポイントの表に進みます。': ['"Next" shows the total points.', '「다음」으로 합계 포인트 표로 가요.'],
  '「次へ」でロビーにもどります。': ['"Next" returns to the lobby.', '「다음」으로 로비로 돌아가요.'],
  '管理者が「次へ」を押すのを待っています': ['Waiting for the host to press "Next"', '방장이 「다음」을 누르기를 기다리고 있어요'],
  '(白紙)': ['(blank)', '(백지)'],
  '{n}画': ['{n} strokes', '{n}획'],
  'みんなの答え': ["Everyone's answers", '모두의 답'],
  '結果にもどる': ['Back to results', '결과로 돌아가기'],
  '正解': ['Answer', '정답'],
  '▶ 書き順': ['▶ Stroke order', '▶ 획순'],
  '正解 {a}/{b}人': ['Correct {a}/{b}', '정답 {a}/{b}명'],
  '(書き順も合っていたのは{n}人)': [' ({n} with right stroke order)', '(획순도 맞은 사람 {n}명)'],
  '書き順 −2': ['Order −2', '획순 −2'],
  '書き順 −{n}': ['Order −{n}', '획순 −{n}'],
  '← 前の問題': ['← Prev', '← 이전 문제'],
  '次の問題 →': ['Next →', '다음 문제 →'],
  '合計ポイント': ['Total points', '합계 포인트'],
  '合計': ['Total', '합계'],
  '{n}回目 {t}': ['R{n} {t}', '{n}회째 {t}'],
  'ポイント': [' pts', '포인트'],
  '優勝！': ['Champion!', '우승!'],
  '同率優勝！': ['Joint champions!', '공동 우승!'],
  '合計が同じなら、同率優勝です。': ['Equal totals share the title.', '합계가 같으면 공동 우승이에요.'],
  'ロビーにもどる': ['Back to lobby', '로비로 돌아가기'],
  '管理者が「ロビーにもどる」を押すのを待っています': ['Waiting for the host', '방장을 기다리고 있어요'],
  '次は {n}回目。管理者が学年と教科を選びます。': ['Next is round {n}. The host picks the grade and subject.', '다음은 {n}회째. 방장이 학년과 과목을 골라요.'],
  '{n}回目の設定へ': ['Set up round {n}', '{n}회째 설정으로'],
  '管理者が次の回の設定をしています': ['The host is setting up the next round', '방장이 다음 회를 설정하고 있어요'],
  '公式戦 {n}回戦': ['Tournament · {n} rounds', '공식전 {n}회전'],
  'おわり': ['Finished', '끝'],
  '{n}回目まで おわり': ['{n} rounds done', '{n}회째까지 끝'],
  'メンバー {n}/8': ['Members {n}/8', '멤버 {n}/8'],
  '設定(管理者)': ['Settings (host)', '설정(방장)'],
  '設定': ['Settings', '설정'],
  '形式': ['Mode', '형식'],
  '回数': ['Rounds', '횟수'],
  '公式戦は、1回ごとに学年と教科を選びます。': ['In a tournament, the grade and subject are chosen each round.', '공식전은 회마다 학년과 과목을 골라요.'],
  '小5・小6の全教科は5教科×3問・15問。': ['Grades 5–6 "All": 5 subjects × 3 = 15 questions.', '초5·초6 전 과목은 5과목×3문제·15문제.'],
  '小3・小4の全教科は4教科×4問・16問。': ['Grades 3–4 "All": 4 subjects × 4 = 16 questions.', '초3·초4 전 과목은 4과목×4문제·16문제.'],
  '時間は5分。': ['Time limit: 5 minutes.', '시간은 5분.'],
  'スタート': ['Start', '시작'],
  'スタート({n}回目)': ['Start (round {n})', '시작({n}회째)'],
  '管理者がスタートするのを待っています': ['Waiting for the host to start', '방장이 시작하기를 기다리고 있어요']
};
