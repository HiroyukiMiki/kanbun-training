// 問題データと画面の確認。実行：node tests/questions.test.js   （Playwright が必要）
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),vm=require('vm');
const file=path.resolve(__dirname,'..','index.html');
const html=fs.readFileSync(file,'utf8');
const Q=vm.runInNewContext(html.slice(html.indexOf('const Q=[')+8,html.indexOf('];\nQ.forEach')+1));
let fails=0;
const check=(c,m)=>{console.log((c?'OK: ':'NG: ')+m);if(!c)fails++};

// 1) データ：選択肢は4つで重複なし、説明あり、訓点のかっこが閉じている、同じ問題が二つない
const probs=[];const seen=new Set();
Q.forEach((x,i)=>{
  const opts=[x.a,...x.w];
  if(x.w.length!==3||new Set(opts).size!==4)probs.push('選択肢 #'+i);
  if(!x.q||!x.e)probs.push('文 #'+i);
  if(x.k&&(x.k.match(/[{(]/g)||[]).length!==(x.k.match(/[})]/g)||[]).length)probs.push('訓点 #'+i);
  const key=x.q+'|'+(x.k||'')+'|'+x.a;if(seen.has(key))probs.push('重複 #'+i);seen.add(key);
});
check(!probs.length,'問題データに不備なし'+(probs.length?'：'+probs.join(', '):''));
check(Q.length>=120,'問題数 '+Q.length);
// 前の版（63問）の記録は問題の番号で保存されているので、最初の63問の順番を変えてはいけない
check(Q[0].k==='読{レ}書(ヲ)'&&Q[62].a.indexOf('身近なこと')>=0,'最初の63問の並びは前の版のまま');

(async()=>{
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:820,height:1180}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('file://'+file);
  check((await page.textContent('.stats')).includes('/'+Q.length),'ホームに「/'+Q.length+'」');

  // 2) 全分野を最後まで解いて、エラーが出ないこと
  const cats=await page.$$eval('.cat',a=>a.length);
  let asked=0;
  for(let ci=0;ci<cats;ci++){
    await page.click('[data-cat="'+ci+'"]');
    for(;;){
      await page.click('.opt >> nth=0');asked++;
      const t=await page.textContent('[data-go=next]');await page.click('[data-go=next]');
      if(t.includes('結果'))break;
    }
    await page.click('.go [data-go=home]');
  }
  // 3) 制覇と段位：同じ問題に2回続けて正解で制覇、まちがえると外れる
  await page.evaluate(()=>{localStorage.setItem('kanbun-v1',JSON.stringify({q:{0:{r:1,w:0,m:0},1:{r:3,w:1,m:1}},days:[]}));});
  await page.reload();
  check((await page.textContent('.stats')).includes('0/'+Q.length),'前の版の記録は制覇0から');
  check((await page.textContent('.rank')).includes('童子'),'最初の段位は童子');
  const st=await page.evaluate(()=>{const q={};for(let i=0;i<10;i++)q[i]={r:2,w:0,m:0,s:2};return JSON.stringify({q,days:[]})});
  await page.evaluate(v=>localStorage.setItem('kanbun-v1',v),st);await page.reload();
  check((await page.textContent('.rank')).includes('書生'),'10問制覇で書生');
  check(await page.$$eval('.map i.m',a=>a.length)>=10,'制覇マップに10マス');
  check(errors.length===0,'制覇まわりでエラーなし'+(errors.length?'：'+errors.join(' / '):''));
  check(asked>=cats*9,'全'+cats+'分野で計'+asked+'問を表示');
  check(errors.length===0,'ページのエラーなし'+(errors.length?'：'+errors.join(' / '):''));
  await browser.close();
  console.log(fails?fails+'件NG':'すべてOK');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
