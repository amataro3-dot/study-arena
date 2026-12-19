# 問題を足すときの検査

新しい問題をテキストファイル(1行1問、questions.js と同じ書き方)に書いてから、questions.js に入れる前に調べる道具。

    cd tools/qcheck && npm i kanji-data
    node check-kanji.js kanji 3 new.txt   # 漢字の書き取り(読みが辞書にあるか・習う字か・同じ字がないか)
    node check-kanji.js juku 3 new.txt    # 熟語(読みが辞書と同じか・その学年までの字か)
    node check-kanji.js yomi 3 new.txt    # 読みがな
    node check-other.js ri 3 new.txt      # 国語のほか(koku)・理科(ri)・社会(sha)・英語(ei)

読みの辞書は npm の kanji-data(MIT)。漢字は data/kanji1〜6.js(学年別漢字配当表)。
