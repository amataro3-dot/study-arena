// 学年別漢字・今の問題を読む(検査用)
const fs=require('fs'), D=require('path').join(__dirname, '../../');
const grades={};for(let g=1;g<=6;g++){let got;global.SA_STROKES=o=>got=o;eval(fs.readFileSync(D+`data/kanji${g}.js`,'utf8'));grades[g]=Object.keys(got).join('');}
eval(fs.readFileSync(D+'questions.js','utf8').replace(/\}\)\(typeof window[^;]*;\s*$/,'})(global);'));
module.exports={grades,Q:SAQ._Q,SAQ};
