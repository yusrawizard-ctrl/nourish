// Automated tests for Nourish.
// Setup:  npm i playwright && npx playwright install chromium
// Run:    node nourish.test.js index.html
const {chromium}=require('playwright'),path=require('path'),assert=require('assert/strict'),fs=require('fs');
const url='file://'+path.resolve(process.argv[2]||(fs.existsSync('index.html')?'index.html':'nourish.html'));

// ---- helpers --------------------------------------------------------------
const tab=(p,n)=>p.click(`[data-tab="${n}"]`);
const get=(p,e)=>p.evaluate(e);
const cell=(l,i,k)=>`[data-l="${l}"][data-i="${i}"][data-k="${k}"]`;
const VEG=cell('items',4,'qty');
// Type like a person: click, select all, type, then Tab out so the change event fires.
const type=async(p,s,v)=>{await p.click(s);await p.press(s,'Control+A');v?await p.keyboard.type(v):await p.press(s,'Backspace');await p.press(s,'Tab')};
const setDate=async(p,s,v)=>{await p.fill(s,v);await p.press(s,'Tab')};
const ticks=async p=>{for(let i=0;i<3;i++)await p.check('#c'+i)};
const approve=async(p,note='Reviewed with site leads.')=>{
  await tab(p,'Plan');await ticks(p);await p.selectOption('#reviewer',{index:1});await p.fill('#note',note);await p.click('#ok')};
const plan=p=>p.$$eval('[data-plan]',a=>a.map(x=>+x.value));
function parseCsv(t){const rows=[];let r=[],c='',q=false;
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
    else if(ch==='"')q=true;else if(ch===','){r.push(c);c=''}else if(ch==='\r'){}
    else if(ch==='\n'){r.push(c);rows.push(r);r=[];c=''}else c+=ch}
  r.push(c);rows.push(r);return rows}
const section=(rows,title)=>{const i=rows.findIndex(r=>r[0]===title);const out=[];
  for(let j=i+1;j<rows.length&&rows[j].join('')!=='';j++)out.push(rows[j]);return out};
const report=async p=>parseCsv(await get(p,`buildReport(S,'2030-01-01T00:00:00Z')`));

// ---- tests ----------------------------------------------------------------
const tests={

// ===== The eight original bugs =====
'Bug 1: invalid or half-typed entries are not saved':async p=>{await tab(p,'Food');
  for(const v of ['2.5','2000000','-5','']){await type(p,VEG,v);assert.equal(await get(p,'S.items[4].qty'),200,'typed '+JSON.stringify(v))}},
'Bug 2: the warning stays while any field is still invalid':async p=>{await tab(p,'Food');
  await type(p,VEG,'2.5');await type(p,cell('items',0,'qty'),'41');assert.notEqual(await p.innerText('#msg'),'')},
'Bug 3: an empty plan cannot be approved':async p=>{await tab(p,'Food');await type(p,VEG,'0');await tab(p,'Plan');
  await ticks(p);await p.selectOption('#reviewer',{index:1});await p.fill('#note','x');
  assert(await p.isDisabled('#ok'));assert.equal(await get(p,'approve()'),false);assert.equal(await get(p,'S.status'),'Draft')},
'Bug 4: a staffing change withdraws approval':async p=>{await approve(p);assert.equal(await get(p,'S.status'),'Approved');
  await tab(p,'Volunteers');await type(p,cell('shifts',1,'filled'),'7');assert.equal(await get(p,'S.status'),'Draft')},
'Bug 5: changing an amount clears the review ticks':async p=>{await tab(p,'Plan');await ticks(p);
  await type(p,'[data-plan="0"]','100');assert.equal(await p.isChecked('#c0'),false)},
'Bug 6: Remove and Restore need a second tap':async p=>{
  await tab(p,'Requests');await p.click('[data-del="sites"]');assert.equal(await get(p,'S.sites.length'),3);
  await p.click('[data-del="sites"]');assert.equal(await get(p,'S.sites.length'),2);
  await tab(p,'Food');await type(p,VEG,'250');await p.click('#reset');assert.equal(await get(p,'S.items[4].qty'),250);
  await p.click('#reset');assert.equal(await get(p,'S.items[4].qty'),200)},
'Bug 7: blank names are rejected':async p=>{await tab(p,'Requests');await type(p,cell('sites',0,'name'),'   ');
  assert.match(await get(p,'S.sites[0].name'),/Cedar/);assert.equal(await p.getAttribute(cell('sites',0,'name'),'aria-invalid'),'true')},
'Bug 8: damaged saved data does not crash the app':async(p,errs)=>{
  for(const bad of ['not json at all','{"items":"x","sites":[],"shifts":[]}','{"items":[{"name":5}],"sites":[],"shifts":[]}','null']){
    await get(p,`localStorage.setItem('nourish-v1',${JSON.stringify(bad)})`);await p.reload();
    await tab(p,'Plan');assert.deepEqual(errs,[],bad);assert.equal(await get(p,'S.items.length'),5,bad);
    if(bad!=='null')assert.match(await p.innerText('#msg'),/could not be read/,bad)}},
'An empty workspace (everything removed) does not crash':async(p,errs)=>{
  await get(p,`localStorage.setItem('nourish-v1','{"items":[],"sites":[],"shifts":[]}')`);await p.reload();
  for(const t of ['Overview','Food','Requests','Volunteers','Plan','Report','About'])await tab(p,t);
  await tab(p,'Overview');assert.match(await p.innerText('#view'),/0 of the 0 meals/);
  await tab(p,'Plan');assert(await p.isDisabled('#ok'));assert.deepEqual(errs,[])},
'Bug 9 (found in final review): totals refresh after an edit':async p=>{await tab(p,'Volunteers');
  await type(p,cell('shifts',1,'hours'),'2.5');assert.equal(await p.innerText('[data-calc="capTotal"]'),'400');
  assert.equal(await p.innerText('[data-calc="shiftMeals"][data-arg="1"]'),'400')},

// ===== Calculations that must stay right =====
'Kept: supply, complete meals, shortage, proportional split':async p=>{
  assert.deepEqual(await get(p,'supply(S.items)'),{Grain:800,Protein:690,Vegetable:600});
  assert.equal(await get(p,'completeMeals(S.items)'),600);
  assert.equal(await get(p,'shortage(750,800)'),0);
  assert.deepEqual(await get(p,'allocate(690,[300,250,200])'),[276,230,184]);
  assert.deepEqual(await get(p,'allocate(2,[1,1,1])'),[1,1,0]);
  assert.deepEqual(await get(p,'allocate(10,[0,0])'),[0,0])},
'The built-in calculation checks all pass':async p=>{await tab(p,'About');
  const t=await p.innerText('#view');assert(!/Fail:/.test(t));assert.equal((t.match(/Pass:/g)||[]).length,10)},

// ===== Stage 1: packing capacity =====
'Stage 1: demo is limited by volunteers (480, not 600)':async p=>{
  assert.equal(await get(p,'producible(S)'),480);assert.match(await p.innerText('#view'),/We can pack 480 of the 750/);
  assert.match(await p.innerText('#view'),/Volunteers are the limit/)},
'Stage 1: capacity edge cases':async p=>{await tab(p,'Volunteers');const f=cell('shifts',1,'filled');
  await type(p,f,'12');assert.equal(await get(p,'producible(S)'),600);
  await type(p,f,'0');assert.equal(await get(p,'producible(S)'),0);
  await type(p,f,'8');await type(p,cell('shifts',1,'hours'),'2.5');assert.equal(await get(p,'producible(S)'),400);
  assert.equal(await get(p,"limit(750,600,600)"),'Inventory and packing capacity');
  assert.equal(await get(p,"limit(400,600,480)"),'None');assert.equal(await get(p,"limit(750,300,480)"),'Food inventory')},
'Stage 1: open places show their capacity gain (2 places x 3h x 20 = 120)':async p=>{
  assert.equal(await get(p,'openGain(S.shifts,S.rate)'),120)},
'Stage 1: food can be the limit':async p=>{await tab(p,'Food');await type(p,VEG,'100');
  assert.equal(await get(p,'limit(750,completeMeals(S.items),capacity(S.shifts,S.rate))'),'Food inventory');
  await tab(p,'Overview');assert.match(await p.innerText('#view'),/Food is the limit \(vegetable runs out first\)/)},
'Stage 1: older saved data is upgraded, not lost':async p=>{
  await get(p,`const d=demo();['minimum','reviewer','approval','history'].forEach(k=>delete d[k]);d.sites.forEach(s=>delete s.due);
    d.items[0].qty=7;d.status='Approved';d.plan=[1,1,1];localStorage.setItem('nourish-v1',JSON.stringify(d))`);
  await p.reload();assert.equal(await get(p,'S.items[0].qty'),7);assert.equal(await get(p,'S.status'),'Draft');
  assert.equal(await get(p,'S.minimum'),50);
  await get(p,`const d=demo();['rate','minimum','reviewer','approval','history'].forEach(k=>delete d[k]);d.sites.forEach(s=>delete s.due);
    d.shifts.forEach(s=>{delete s.hours;delete s.pack});localStorage.setItem('nourish-v1',JSON.stringify(d))`);
  await p.reload();assert.equal(await get(p,'capacity(S.shifts,S.rate)'),480)},

// ===== Stage 2: fair distribution =====
'Stage 2: demo plan is 233, 197, 50 and totals 480':async p=>{await tab(p,'Plan');
  assert.deepEqual(await plan(p),[233,197,50]);assert.equal(await p.innerText('[data-calc="planTotal"]'),'480')},
'Stage 2: with plenty, minimums then earliest date (300, 250, 50)':async p=>{await tab(p,'Volunteers');
  await type(p,'[data-setting="rate"]','40');await tab(p,'Plan');assert.deepEqual(await plan(p),[300,250,50])},
'Stage 2: earliest date is served first, equal dates share (150, 130, 200)':async p=>{await tab(p,'Requests');
  await setDate(p,cell('sites',0,'due'),'2030-01-10');await setDate(p,cell('sites',1,'due'),'2030-01-10');await setDate(p,cell('sites',2,'due'),'2030-01-02');
  await tab(p,'Plan');assert.deepEqual(await plan(p),[150,130,200])},
'Stage 2: minimums that cannot all be met are shared and flagged':async p=>{await tab(p,'Requests');
  await type(p,'[data-setting="minimum"]','200');await tab(p,'Plan');assert.deepEqual(await plan(p),[160,160,160]);
  const t=await p.innerText('#view');assert.equal((t.match(/Below its minimum/g)||[]).length,3);assert.match(t,/3 sites flagged for review/)},
'Stage 2: a minimum larger than a request is capped at the request':async p=>{
  assert.deepEqual(await get(p,"distribute(500,[{need:20,due:'2030-01-01'}],50)"),{alloc:[20],mins:[20],minShort:false})},
'Stage 2: underserved sites are flagged, others are not':async p=>{await tab(p,'Plan');
  const t=await p.innerText('#view');assert.match(t,/Underserved \(25% of request\)/);assert.match(t,/Partly met \(78% of request\)/);
  assert.match(t,/1 site flagged for review/)},
'Stage 2: flagged sites need a note before approval':async p=>{await tab(p,'Plan');await ticks(p);await p.selectOption('#reviewer',{index:1});
  assert(await p.isDisabled('#ok'));assert.match(await p.innerText('#issues'),/how the flagged sites were considered/);
  await p.fill('#note','Maple is short; calling its lead about next week.');assert.equal(await p.isDisabled('#ok'),false)},
'Stage 2: 500 random cases never break the rules':async p=>{
  const bad=await get(p,`(()=>{let x=12345;const r=n=>(x=(x*1103515245+12345)%2147483648)%n;const bad=[];
    for(let k=0;k<500;k++){
      const sites=Array.from({length:1+r(6)},()=>({need:r(400),due:'2030-01-0'+(1+r(4))}));
      const avail=r(900),min=r(120),o=distribute(avail,sites,min),a=o.alloc,need=sites.map(s=>s.need);
      const why=[];
      if(a.some((v,i)=>v>need[i]||v<0||!Number.isInteger(v)))why.push('range');
      if(sum(a)!==Math.min(avail,sum(need)))why.push('total');
      if(!o.minShort&&a.some((v,i)=>v<o.mins[i]))why.push('minimum');
      if(!o.minShort)sites.forEach((s,i)=>sites.forEach((t,j)=>{if(s.due<t.due&&a[i]<need[i]&&a[j]>o.mins[j])why.push('order')}));
      if(why.length)bad.push({sites,avail,min,why});}
    return bad})()`);
  assert.deepEqual(bad,[])},

// ===== Stage 3: human oversight =====
'Stage 3: approval records reviewer, time, meals and locks the plan':async p=>{await approve(p);
  assert.equal(await get(p,'S.status'),'Approved');assert.equal(await get(p,'S.approval.reviewer'),await get(p,'REVIEWERS[0]'));
  assert.equal(await get(p,'S.approval.meals'),480);assert.equal(await get(p,'S.history[0].action'),'Approved');
  assert(await p.isDisabled('[data-plan="0"]'));assert(await p.isDisabled('#note'));assert(await p.isDisabled('#ok'))},
'Stage 3: a reviewer must be chosen':async p=>{await tab(p,'Plan');await ticks(p);await p.fill('#note','ok');
  assert(await p.isDisabled('#ok'));assert.match(await p.innerText('#issues'),/Choose a reviewer/)},
'Stage 3: every relevant change withdraws approval and is logged':async(p,errs,b)=>{
  const changes={
    'inventory':async p=>{await tab(p,'Food');await type(p,cell('items',0,'qty'),'41')},
    'staffing':async p=>{await tab(p,'Volunteers');await type(p,cell('shifts',1,'filled'),'7')},
    'request amount':async p=>{await tab(p,'Requests');await type(p,cell('sites',0,'need'),'310')},
    'needed-by date':async p=>{await tab(p,'Requests');await setDate(p,cell('sites',0,'due'),'2031-05-05')},
    'minimum':async p=>{await tab(p,'Requests');await type(p,'[data-setting="minimum"]','60')},
    'packing rate':async p=>{await tab(p,'Volunteers');await type(p,'[data-setting="rate"]','19')},
    'added site':async p=>{await tab(p,'Requests');await p.click('[data-add="sites"]')},
    'removed shift':async p=>{await tab(p,'Volunteers');await p.click('[data-del="shifts"]');await p.click('[data-del="shifts"]')}};
  for(const [name,fn] of Object.entries(changes)){
    const c=await b.newContext(),q=await c.newPage();await q.route(/^https?:/,r=>r.abort());await q.goto(url);
    await approve(q);assert.equal(await get(q,'S.status'),'Approved',name);await fn(q);
    assert.equal(await get(q,'S.status'),'Draft','after '+name);assert.match(await get(q,'S.history[0].action'),/^Approval withdrawn/,name);
    assert.equal(await get(q,'S.reviewer'),'',name);await c.close()}},
'Stage 3: returning to draft is logged and allows edits':async p=>{await approve(p);await p.click('#back');
  assert.equal(await get(p,'S.status'),'Draft');assert.equal(await get(p,'S.history[0].action'),'Returned to draft');
  assert.equal(await p.isDisabled('[data-plan="0"]'),false)},
'Stage 3: edited amounts need a note':async p=>{await tab(p,'Plan');await type(p,'[data-plan="0"]','200');await ticks(p);await p.selectOption('#reviewer',{index:2});
  assert.match(await p.innerText('#issues'),/your changes/);await p.fill('#note','Moved 33 meals to Maple.');assert.equal(await p.isDisabled('#ok'),false)},
'Stage 3: plan cannot exceed availability or requests':async p=>{await tab(p,'Plan');await type(p,'[data-plan="2"]','999');
  const t=await p.innerText('#issues');assert.match(t,/only 480 can be packed/);assert.match(t,/above its request/)},
'Stage 3: history survives a reload; Restore clears it':async p=>{await approve(p);await p.reload();
  assert.equal(await get(p,'S.history.length'),1);assert.equal(await get(p,'S.status'),'Approved');
  await p.click('#reset');await p.click('#reset');assert.equal(await get(p,'S.history.length'),0)},

// ===== Stage 4: CSV report =====
'Stage 4: report contains every section with correct figures':async p=>{const r=await report(p);
  assert.deepEqual(section(r,'APPROVAL'),[['Status','Draft, not approved']]);
  assert.deepEqual(section(r,'RESOURCES').map(x=>x.join('=')),['Meals requested=750','Meals the food allows=600','Meals volunteers can pack=480','Meals that can be produced=480','Limiting resource=Packing capacity']);
  assert.deepEqual(section(r,'INVENTORY')[1],['Rice bags','Grain','40','10','400']);
  const sh=section(r,'SHORTAGES AGAINST MEALS REQUESTED');
  assert.deepEqual(sh.slice(1),[['Grain','800','750','0','50'],['Protein','690','750','60','0'],['Vegetable','600','750','150','0'],['Packing capacity','480','750','270','0']]);
  assert.deepEqual(section(r,'VOLUNTEER CAPACITY')[2],['Meal packing','10','8','2','3','Yes','480']);
  const d=section(r,'DISTRIBUTION');assert.deepEqual(d[1].slice(2),['300','50','233','233','78','Partly met (78% of request)']);
  assert.deepEqual(d[3].slice(2),['200','50','50','50','25','Underserved (25% of request), flagged for review']);
  assert.deepEqual(d[4],['Total','','750','150','480','480']);
  assert.deepEqual(section(r,'APPROVAL HISTORY'),[['When','Action','Reviewer','Meals','Note'],['No approvals recorded']])},
'Stage 4: report shows approval status and history':async p=>{await approve(p,'Looks right, with Maple flagged.');const r=await report(p);
  const a=section(r,'APPROVAL');assert.equal(a[0][1],'Approved');assert.match(a[1][1],/Avery Lindqvist/);assert.equal(a[3][1],'480');
  assert.equal(section(r,'APPROVAL HISTORY')[1][1],'Approved')},
'Stage 4: commas, quotes and spreadsheet formulas are handled safely':async p=>{await tab(p,'Requests');
  await type(p,cell('sites',0,'name'),'Hall, "North"');await type(p,cell('sites',1,'name'),'=HYPERLINK("x")');
  const raw=await get(p,`buildReport(S,'t')`);assert(raw.includes(`"'=HYPERLINK(""x"")"`),'formula is neutralised');
  const d=section(parseCsv(raw),'DISTRIBUTION');assert.equal(d[1][0],'Hall, "North"');assert.equal(d[2][0],`'=HYPERLINK("x")`)},
'Stage 4: the Download button delivers the file':async p=>{await tab(p,'Report');
  const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#download')]);
  assert.match(dl.suggestedFilename(),/^nourish-report-\d{4}-\d{2}-\d{2}\.csv$/);
  const text=fs.readFileSync(await dl.path(),'utf8');assert(text.startsWith('﻿Nourish operations report'));assert(text.includes('DISTRIBUTION'))},

'Stage 4: with no download permission, only Copy is offered':async(p,errs,b)=>{
  const c=await b.newContext(),q=await c.newPage();await q.route(/^https?:/,r=>r.abort());
  await q.addInitScript(()=>{window.claude={use:async()=>null}});await q.goto(url);await tab(q,'Report');
  assert.equal(await q.locator('#download').count(),0);assert.equal(await q.locator('#copy').count(),1);
  assert.match(await q.innerText('#view'),/Saving files isn't available/);await c.close()},
'Stage 4: when the host grants downloads, the CSV goes through it':async(p,errs,b)=>{
  const c=await b.newContext(),q=await c.newPage();await q.route(/^https?:/,r=>r.abort());
  await q.addInitScript(()=>{window.__saved=[];window.claude={use:async n=>n==='downloads'?{save:async x=>{window.__saved.push(x);return{status:'saved'}}}:null}});
  await q.goto(url);await tab(q,'Report');await q.waitForSelector('#download');await q.click('#download');
  const s=await get(q,'window.__saved');assert.equal(s.length,1);assert.match(s[0].filename,/^nourish-report-.*\.csv$/);
  assert(s[0].data.startsWith('﻿Nourish operations report'));await c.close()},
'Stage 4: a declined save shows no error; a failed one points to Copy':async(p,errs,b)=>{
  for(const [code,expect] of [['declined',''],['unavailable','Use Copy instead']]){
    const c=await b.newContext(),q=await c.newPage();await q.route(/^https?:/,r=>r.abort());
    await q.addInitScript(k=>{window.claude={use:async()=>({save:async()=>{throw {code:k}}})}},code);
    await q.goto(url);await tab(q,'Report');await q.waitForSelector('#download');await q.click('#download');await q.waitForTimeout(100);
    assert((await q.innerText('#msg')).includes(expect),code);await c.close()}},

// ===== Key figures, width and readability =====
'Figures: Overview shows requested, packable, short and the limit':async p=>{
  const figs=()=>p.$$eval('dl.figures>div',d=>d.map(x=>x.querySelector('dd').innerText.trim()));
  assert.deepEqual(await figs(),['750','480','270','Volunteers']);
  await tab(p,'Volunteers');await type(p,cell('shifts',1,'filled'),'12');await tab(p,'Overview');
  assert.deepEqual(await figs(),['750','600','150','Food']);
  await tab(p,'Requests');await type(p,cell('sites',0,'need'),'0');await type(p,cell('sites',1,'need'),'0');await type(p,cell('sites',2,'need'),'100');
  await tab(p,'Overview');assert.deepEqual(await figs(),['100','100','0','None'])},
'Figures: Plan shows available, planned, flagged and status, and keeps them current':async p=>{await tab(p,'Plan');
  const figs=()=>p.$$eval('dl.figures>div',d=>d.map(x=>x.querySelector('dd').innerText.trim()));
  assert.deepEqual(await figs(),['480','480','1','Draft']);
  await type(p,'[data-plan="2"]','60');assert.deepEqual(await figs(),['480','490','1','Draft']);
  await type(p,'[data-plan="0"]','223');assert.deepEqual(await figs(),['480','480','1','Draft']);
  await type(p,'[data-plan="2"]','150');await type(p,'[data-plan="1"]','150');await type(p,'[data-plan="0"]','180');
  assert.deepEqual(await figs(),['480','480','0','Draft']);   // 60%, 60% and 75% of requests: nobody flagged
  await ticks(p);await p.selectOption('#reviewer',{index:1});await p.fill('#note','Rebalanced toward Maple.');await p.click('#ok');
  assert.equal((await figs())[3],'Approved')},
'Layout: wide content area, 17px text, short line length':async(p,errs,b)=>{
  const c=await b.newContext({viewport:{width:1440,height:900}}),q=await c.newPage();await q.route(/^https?:/,r=>r.abort());await q.goto(url);
  const m=await get(q,`(()=>{const pg=document.querySelector('.page').getBoundingClientRect().width;
    const fs=parseFloat(getComputedStyle(document.body).fontSize);
    const longest=Math.max(...[...document.querySelectorAll('p.measure,ol.steps,li')].map(e=>e.getBoundingClientRect().width/ (fs*0.5)));
    return {pg,fs,longest}})()`);
  assert(m.pg>=1100,'page width '+m.pg);assert.equal(m.fs,17);assert(m.longest<=95,'line length ~'+Math.round(m.longest)+' chars');
  await tab(q,'Plan');assert.equal(await get(q,'document.documentElement.scrollWidth>innerWidth'),false);await c.close()},
'Sharing: link-preview tags, description and no remote scripts':async p=>{
  const m=await get(p,`({title:document.title,og:document.querySelector('meta[property="og:title"]')&&document.querySelector('meta[property="og:title"]').content,
    desc:!!document.querySelector('meta[name=description]'),search:!!document.querySelector('meta[name="claude:search"]'),
    scripts:[...document.scripts].filter(s=>s.src).length,lang:document.documentElement.lang})`);
  assert.deepEqual(m,{title:'Nourish: Every meal matters',og:'Nourish: Every meal matters',desc:true,search:true,scripts:0,lang:'en'})},

// ===== Why the plan can differ from the fixed example (dates) =====
'Dates: all three sites needed the same day gives 188, 160, 132 (not 233, 197, 50)':async p=>{
  await tab(p,'Requests');for(let i=0;i<3;i++)await setDate(p,cell('sites',i,'due'),'2031-03-03');
  await tab(p,'Plan');assert.deepEqual(await plan(p),[188,160,132]);
  assert.deepEqual(await get(p,"distribute(480,[{need:300,due:'a'},{need:250,due:'a'},{need:200,due:'a'}],50).alloc"),[188,160,132]);
  assert.deepEqual(await get(p,"distribute(480,[{need:300,due:'a'},{need:250,due:'a'},{need:200,due:'b'}],50).alloc"),[233,197,50])},
'Dates: older saved data gets one shared default date, so its plan is 188, 160, 132':async p=>{
  await get(p,`const d=demo();['minimum','reviewer','approval','history'].forEach(k=>delete d[k]);d.sites.forEach(s=>delete s.due);localStorage.setItem('nourish-v1',JSON.stringify(d))`);
  await p.reload();assert.equal(new Set(await get(p,'S.sites.map(s=>s.due)')).size,1);
  await tab(p,'Plan');assert.deepEqual(await plan(p),[188,160,132]);
  await p.click('#reset');await p.click('#reset');await tab(p,'Plan');assert.deepEqual(await plan(p),[233,197,50])},
'About: author note and the explanation of the example are shown':async p=>{await tab(p,'About');const t=await p.innerText('#view');
  assert.match(t,/inspired by my nonprofit volunteering and meal-packing experience/);assert.match(t,/developed it with Claude's assistance/);
  assert.match(t,/Yusra Nisar/);assert.match(t,/188, 160 and 132/);assert.match(t,/233, 197 and 50/)},

// ===== Safety, layout and accessibility =====
'Typed markup is shown as text, never run':async p=>{await tab(p,'Requests');
  await type(p,cell('sites',0,'name'),'<img src=x onerror=alert(1)>');await tab(p,'Plan');
  assert.equal(await p.locator('#view img').count(),0);assert.match(await p.innerText('#view'),/<img src=x/)},
'No sideways scrolling on phone or desktop':async(p,errs,b)=>{
  for(const w of [375,1280]){const c=await b.newContext({viewport:{width:w,height:800}}),q=await c.newPage();await q.route(/^https?:/,r=>r.abort());await q.goto(url);
    for(const t of ['Overview','Food','Requests','Volunteers','Plan','Report','About']){await tab(q,t);
      assert.equal(await get(q,'document.documentElement.scrollWidth>innerWidth'),false,`${t} at ${w}px`)}await c.close()}},
'Every control has an accessible name':async p=>{
  for(const t of ['Overview','Food','Requests','Volunteers','Plan','Report','About']){await tab(p,t);
    const bad=await get(p,`[...document.querySelectorAll('input,select,textarea,button')].filter(e=>{
      if(e.getAttribute('aria-label'))return false;if(e.labels&&e.labels.length)return false;
      return !(e.tagName==='BUTTON'&&e.textContent.trim())}).map(e=>e.outerHTML.slice(0,80))`);
    assert.deepEqual(bad,[],t)}},
'A full tour raises no errors':async(p,errs)=>{
  for(const t of ['Food','Requests','Volunteers','Plan','Report','About','Overview'])await tab(p,t);
  await p.click('[data-tab="Plan"]');await approve(p);await tab(p,'Report');assert.deepEqual(errs,[])},
};

(async()=>{const b=await chromium.launch();let fail=0;const names=Object.keys(tests);
  for(const name of names){
    const c=await b.newContext(),p=await c.newPage(),errs=[];p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/net::ERR/.test(m.text()))errs.push(m.text())});
    await p.route(/^https?:/,r=>r.abort());await p.goto(url);
    try{await tests[name](p,errs,b);assert.deepEqual(errs,[],'console errors');console.log('PASS',name)}
    catch(e){fail++;console.log('FAIL',name,'|',String(e.message).split('\n').slice(0,3).join(' '))}
    await c.close()}
  await b.close();console.log(`\n${names.length-fail} passed, ${fail} failed, ${names.length} total`);process.exitCode=fail?1:0})();
