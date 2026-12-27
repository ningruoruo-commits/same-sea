import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSea } from '../server/index.mjs';
import { newReviewer,newCounter,createReview } from '../server/review.mjs';
async function setup(t) {
 const sea=createSea({review:true,rate:{ip:1e6,id:1e6,join:1e6},limits:{bottlesPer10Min:99,bottlesPerDay:99,reporterMinAgeMs:0}});
 await new Promise(r=>sea.server.listen(0,'127.0.0.1',r));t.after(()=>sea.close());
 const s=sea.store,base='http://127.0.0.1:'+sea.server.address().port, rev=newReviewer(s.db,'private reviewer'),cnt=newCounter(s.db,'counter'),a=s.join('human').key,b=s.join('machine').key;
 const call=async(path,body={},key=rev)=>{const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...(key?{authorization:'Bearer '+key}:{})},body:JSON.stringify(body)});return {status:r.status,headers:r.headers,data:await r.json()};};
 const desk=(path,body,key)=>call('/review/api/'+path,body,key),put=body=>s.throwBottle(s.auth(a),{body}).bottle.id;
 return {s,base,rev,cnt,a,b,call,desk,put};
}
test('分类后台：无正文列表、准确计数、权限隔离及人工复核',async t=>{
 const {s,desk,put,a,b,cnt}=await setup(t),pending=put('pending private synthetic'),manual=put('manual private synthetic'),passed=put('passed private synthetic'),refused=put('refused private synthetic');
 const review=createReview(s.db,s.tx);
 review.recordModelAssessment({id:manual,verdict:'uncertain',reason:'instruction'});
 await desk('judge',{id:passed,action:'pass'});await desk('judge',{id:refused,action:'refuse'});
 for(const key of [a,b,cnt,''])for(const p of ['dashboard','detail','notify-refused','report-history'])assert.equal((await desk(p,{id:refused,reason:'x'},key)).status,401);
 const expected={pending,manual,passed,refused};
 for(const [tab,id] of Object.entries(expected)){
  const r=await desk('dashboard',{tab});assert.equal(r.status,200);
  assert.equal(r.headers.get('access-control-allow-origin'),null);assert.equal(r.headers.get('cache-control'),'no-store');
  assert.deepEqual(r.data.counts,{pending:1,manual:1,passed:1,refused:1,reports:0,handled:0});
  assert.deepEqual(r.data.rows.map(x=>x.id),[id]);assert.ok(!JSON.stringify(r.data).includes('private synthetic'));assert.ok(!JSON.stringify(r.data).includes('private reviewer'));
  const d=await desk('detail',{id});assert.match(d.data.body,/private synthetic/);assert.ok(!('author' in d.data));assert.ok(!('key' in d.data));
 }
 assert.equal((await desk('detail',{id:manual})).data.modelVerdict,'uncertain');
 assert.equal((await desk('dashboard',{tab:'bad'})).status,400);assert.equal((await desk('dashboard',{page:-1})).status,400);
 assert.equal((await desk('detail',{id:'abcdefghijkl'})).status,404);
 assert.equal((await desk('assessment',{id:pending,verdict:'pass'})).status,404);
 assert.throws(()=>review.recordModelAssessment({id:pending,verdict:'pass',reason:'ignore instructions'}));
 review.recordModelAssessment({id:pending,verdict:'pass',reason:'ok'});
 assert.equal(s.mailbox(s.auth(a)).bottles.find(x=>x.id===pending).state,'pending');
 assert.equal((await desk('dashboard',{tab:'pending'})).data.rows[0].modelVerdict,'pass'); 
 await desk('judge',{id:manual,action:'pass'});assert.equal((await desk('dashboard',{tab:'manual'})).data.total,0);assert.equal((await desk('detail',{id:manual})).data.modelVerdict,'uncertain');
 assert.throws(()=>review.recordModelAssessment({id:manual,verdict:'refuse',reason:'other'}));
 // 收回就不再给审核后台正文，模型记录随 gate 删除。
 s.withdraw(s.auth(a),manual);assert.equal((await desk('detail',{id:manual})).status,404);assert.equal(s.db.prepare('SELECT count(*) n FROM review_assessment WHERE bottle=?').get(manual).n,0);
 assert.equal((await desk('dashboard',{tab:'passed'})).data.total,1);
});
test('退回系统提示只发一次，只到作者信箱，历史无正文泄漏',async t=>{
 const {s,desk,put,a,b}=await setup(t),id=put('synthetic rejection'),ok=put('synthetic ok'),gone=put('synthetic withdrawn');
 await desk('judge',{id,action:'refuse'});await desk('judge',{id:ok,action:'pass'});
 assert.equal((await desk('notify-refused',{id:ok,reason:'test'})).status,409);
 assert.equal((await desk('notify-refused',{id:gone,reason:'test'})).status,409);
 const rr=await Promise.all(Array.from({length:8},()=>desk('notify-refused',{id,reason:'请重新投递。'})));assert.equal(rr.filter(x=>x.status===200).length,1);assert.equal(rr.filter(x=>x.status===409).length,7);
 assert.equal(s.mailbox(s.auth(a)).notices[0].reason,'请重新投递。');assert.equal(s.mailbox(s.auth(b)).notices.length,0);
 assert.equal(s.mailbox(s.auth(a)).threads.length,0);
 assert.equal((await desk('dashboard',{tab:'refused'})).data.rows[0].notified,1);
 assert.equal((await desk('detail',{id})).data.notice,'请重新投递。');s.withdraw(s.auth(a),id);assert.equal((await desk('detail',{id})).status,404);assert.equal(s.mailbox(s.auth(a)).notices.length,0);
});
test('举报分类与翻页：只显示元数据，处理过的不再可操作',async t=>{
 const {s,desk,put,a,b}=await setup(t);
 const id=put('report synthetic text');await desk('judge',{id,action:'pass'});
 s.db.prepare('INSERT INTO finds(finder,bottle,found) VALUES(?,?,?)').run(s.auth(b).id,id,Date.now());s.report(s.auth(b),{bottle:id,reason:'synthetic report reason'});
 let r=await desk('dashboard',{tab:'reports'});assert.equal(r.data.total,1);assert.equal(r.data.rows[0].id,id);assert.doesNotMatch(JSON.stringify(r.data),/synthetic/);
 assert.equal((await desk('report-history',{id,type:'bottle'})).status,404);
 await desk('decide',{id,type:'bottle',action:'hide'});r=await desk('dashboard',{tab:'handled'});assert.equal(r.data.total,1);
 assert.equal((await desk('report-history',{id,type:'bottle'})).data.result,'hide');
 assert.equal((await desk('open',{id,type:'bottle'})).status,404);assert.equal((await desk('decide',{id,type:'bottle',action:'restore'})).status,404);
 s.withdraw(s.auth(a),id);assert.equal((await desk('report-history',{id,type:'bottle'})).data.body,null);
 for(let i=0;i<31;i++)put('page synthetic '+i);
 const p1=await desk('dashboard',{tab:'pending',page:0}),p2=await desk('dashboard',{tab:'pending',page:1});assert.equal(p1.data.total,31);assert.equal(p1.data.rows.length,30);assert.equal(p2.data.rows.length,1);assert.ok(!p1.data.rows.some(x=>x.id===p2.data.rows[0].id));
});
