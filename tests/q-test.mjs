// 問題と「最近出た問題」のテスト(node tests/q-test.mjs): 全部の問題で正しい答えが〇になるか・書ける字か、続けて遊んだとき同じ問題が出ないか(v=21)
import {readFileSync as R} from 'node:fs';import vm from 'node:vm';
const G=new URL('../',import.meta.url).pathname,run=f=>vm.runInThisContext(R(G+f,'utf8'),{filename:f});globalThis.window=globalThis;
for(const f of['ink.js','data/base.js','data/kanji1.js','data/kanji2.js','data/kanji3.js','data/kanji4.js','data/kanji5.js','data/kanji6.js','data/kanjix.js','questions.js','math.js'])run(f);
const g=R(G+'game.js','utf8'),cut=(a,b)=>{const i=g.indexOf(a),j=g.indexOf(b,i);if(i<0||j<0)throw a;return g.slice(i,j)};
const mem={};const LS={get:k=>mem[k]??null,set:(k,v)=>mem[k]=v};
const code=cut('const NQ =','/* 書き取り(1字')+cut('const isKj =','const senHTML')+cut('const toHira','/* 正解の見せ方')+cut('const range =','/* 書いた1字');
const F=new Function('Ink','SAQ','SAMath','LS',code+';return{buildTest,markSeen,seenAll,correct,candsOf,isKj,isTap}')(Ink,SAQ,SAMath,LS);
let n=0,bad=0;const SM='ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ',BG='あいうえおつやゆよわアイウエオツヤユヨワ',ans={};
for(const gr of[1,2,3,4,5,6])for(const u of['kanji','juku','yomi','koku','ri','sha','ei']){const ps=SAQ.pool(gr,u),ids=new Set(ps.map(q=>q.id)),ts=new Set(ps.map(q=>(q.sen||q.t)+(q.ch||[]).join()));if(ids.size!==ps.length||ts.size!==ps.length){bad++;console.log('重なり',gr,u,ps.length,ts.size)}
 for(const q0 of ps){n++;const q={...q0,s:u};if(F.isKj(q)){for(const c of q.a[0])if(!Ink.has(c)){bad++;console.log('字なし',q.a)}continue}
  if(q.k==='kigou'){(ans[gr+u]??={});ans[gr+u][q.a[0]]=(ans[gr+u][q.a[0]]||0)+1;const i='アイウエ'.indexOf(q.a[0]);if(i<0||!q.ch[i]||q.a.length!==1){bad++;console.log('選',q)}continue}
  const cs=new Set(F.candsOf(q));let any=false;for(const a of q.a){if(!F.correct(q,a)){bad++;console.log('×',q.t,a)}
   if(q.k==='kazu'?/^\d+$/.test(a):[...a].every(c=>cs.has(c)||cs.has(BG[SM.indexOf(c)])||cs.has(c.toLowerCase())))any=true}
  if(u==='ri'||u==='sha')for(const a of q.a)for(const c of a)if(SAQ.isKanji(c)&&!Ink.has(c)){bad++;console.log('お手本なし(tools/build-strokes.mjs … x)',q.t,c)}
  if(!any){bad++;console.log('書けない',q.t,q.a.slice(0,4))}}}
console.log('問題',n,'NG',bad,'選ぶ答え',JSON.stringify(ans));
/* くり返し */
const subs=g=>SAQ.subjects(g).concat(g>=3?['all']:[]);let R1=1;const sd=()=>(R1=(R1*16807)%2147483647);
for(const on of[false,true]){let rep=0,tot=0,short=0,worst={};for(const gr of[1,2,3,4,5,6])for(const s of subs(gr)){if(s==='san')continue;for(let t=0;t<30;t++){delete mem['sa-seen'];const hist=[];for(let k=0;k<7;k++){const qs=F.buildTest(gr,s,sd(),on?F.seenAll():{}).filter(q=>q.id);if(new Set(qs.map(q=>q.id+q.s)).size!==qs.length)short++;for(const q of qs)if(q.s!=='san'){tot++;if(hist.includes(q.id)){rep++;if(on)worst[gr+s]=(worst[gr+s]||0)+1}}hist.push(...qs.map(q=>q.id));F.markSeen(qs)}}}
 console.log(on?'覚える':'覚えない','7回続けて同じ問題',rep,'/',tot,(100*rep/tot).toFixed(1)+'%','1回の中の重なり',short,JSON.stringify(worst))}
delete mem['sa-seen'];let e=0;for(let k=0;k<300;k++){const qs=F.buildTest(5,'ri',sd(),F.seenAll());if(qs.length!==10)e++;F.markSeen(qs)}mem['sa-seen']='こわれた';if(F.buildTest(3,'koku',5,F.seenAll()).length!==10)e++;mem['sa-seen']='{"3-ri":5}';if(F.buildTest(3,'ri',5,F.seenAll()).length!==10)e++;F.markSeen(SAQ.pool(3,'ri').slice(0,3));console.log('300回続けても/こわれていても NG',e,'大きさ',mem['sa-seen'].length);
