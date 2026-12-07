// 「今日の復習」（忘れたころに復習）の動作確認。
// 実行：node tests/review.test.js   （Playwright が必要）
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),vm=require('vm');
const file=path.resolve(__dirname,'..','index.html');
const url='file://'+file;
const html=fs.readFileSync(file,'utf8');
const Q=vm.runInNewContext(html.slice(html.indexOf('const Q=[')+8,html.indexOf('];\nQ.forEach')+1));
let fails=0;
const check=(c,m)=>{console.log((c?'OK: ':'NG: ')+m);if(!c)fails++};

// 今の画面の選択肢から、その問題の正解を見つける
async function pick(page,wantRight){
  const opts=await page.$$eval('.opt span:last-child',a=>a.map(e=>e.textContent));
  const x=Q.find(q=>opts.includes(q.a)&&q.w.every(w=>opts.includes(w)));
  const i=opts.findIndex(o=>wantRight?o===x.a:o!==x.a);
  await page.click('.opt >> nth='+i);
  const nx=await page.textContent('.exp .nx');
  await page.click('[data-go=next]');
  return nx;
}
const load=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('kanbun-v1')));

(async()=>{
  const browser=await chromium.launch();
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-07T09:00:00')});
  await page.goto(url);
  check(await page.locator('[data-go=due]').isDisabled(),'初日：今日の復習はまだ押せない');

  // 1日目：返り点6問。1問目だけまちがえる
  await page.click('[data-cat="0"]');
  const msgs=[];
  for(let i=0;i<6;i++)msgs.push(await pick(page,i!==0));
  check(msgs.every(m=>m.includes('あした')),'解いた直後「この問題はあしたにまた出ます」');
  let st=await load(page);
  const ids=Object.keys(st.q);
  check(ids.length===6&&ids.every(id=>st.q[id].due==='2026-12-08'),'6問とも次は 12/8');
  await page.click('[data-go=home]');
  check((await page.textContent('[data-go=due]')).includes('次はあした'),'ホームに「次はあした」');

  // 2日目：6問が復習に出る。全部正解 → 前日正解の5問は3日後、前日まちがいの1問はあした
  await page.clock.setFixedTime(new Date('2026-12-08T09:00:00'));
  await page.reload();
  check((await page.textContent('[data-go=due]')).includes('6問'),'12/8：今日の復習 6問');
  await page.click('[data-go=due]');
  for(let i=0;i<6;i++)await pick(page,true);
  st=await load(page);
  const lv=ids.map(id=>st.q[id].lv).sort().join(','),due=ids.map(id=>st.q[id].due).sort().join(',');
  check(lv==='1,2,2,2,2,2','段階：1問が1、5問が2');
  check(due==='2026-12-09,2026-12-11,2026-12-11,2026-12-11,2026-12-11,2026-12-11','次回：1問は 12/9、5問は 12/11（3日後）');

  // 3日目：1問だけ。まちがえると段階0に戻る
  await page.clock.setFixedTime(new Date('2026-12-09T09:00:00'));
  await page.reload();
  check((await page.textContent('[data-go=due]')).includes('1問'),'12/9：今日の復習 1問');
  await page.click('[data-go=due]');
  await pick(page,false);
  st=await load(page);
  const back=ids.find(id=>st.q[id].due==='2026-12-10');
  check(back&&st.q[back].lv===0&&st.q[back].m===1,'まちがえたら段階0・あした・「まちがえた問題」にも入る');
  await page.click('[data-go=home]');

  // 11問以上たまったら1回10問
  await page.evaluate(()=>{const q={};for(let i=0;i<15;i++)q[i]={r:1,w:0,m:0,lv:1,due:'2026-12-01'};localStorage.setItem('kanbun-v1',JSON.stringify({q,days:[]}))});
  await page.reload();
  check((await page.textContent('[data-go=due]')).includes('10問（残り15問）'),'15問たまると「10問（残り15問）」');
  await page.click('[data-go=due]');
  check((await page.textContent('.top span')).trim()==='1 / 10','1回は10問');
  await page.click('[data-go=home]');

  // 前の版の記録（予定日なし）は今日の復習に入る
  await page.evaluate(()=>localStorage.setItem('kanbun-v1',JSON.stringify({q:{3:{r:1,w:0,m:0},5:{r:0,w:1,m:1}},days:['2026-12-06']})));
  await page.reload();
  check((await page.textContent('[data-go=due]')).includes('2問'),'前の版の記録2問は今日の復習に入る');

  check(errors.length===0,'ページのエラーなし'+(errors.length?'：'+errors.join(' / '):''));
  await browser.close();
  console.log(fails?fails+'件NG':'すべてOK');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
