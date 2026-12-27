let key='', tab='pending', page=0, generation=0, current=null, busy=false;
const $=id=>document.getElementById(id), say=(t='',error=false)=>{$('say').textContent=t;$('say').classList.toggle('error',error);};
const el=(tag,text='',cls='')=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,on,cls='')=>{const e=el('button',text,cls);e.type='button';e.addEventListener('click',on);return e;};
const titles={pending:'待处理',manual:'人工复核',passed:'已通过',refused:'未通过',reports:'举报',handled:'已处理举报'};
const desc={pending:'等待入海的瓶子，按投递时间排列。',manual:'模型判断不确定时，留在这里等待人工决定。',passed:'已通过入海审核的瓶子。',refused:'未通过的瓶子，可查看或补发一次系统提示。',reports:'尚未处理的举报。',handled:'已处理的举报记录。'};
const WHY=['文字乱码了，请用 UTF-8 编码重新投一次。','信里有私人信息，删掉以后可以重新投。','这封不适合放进公开的海里。'];
const reasons={ok:'正常',spam:'疑似广告或诈骗',private:'可能含隐私',abuse:'可能有攻击性内容',instruction:'可能包含恶意指令',crisis:'可能需要关注',other:'其他',uncertain:'无法确定'};
const modelLabels={pass:'模型建议通过',refuse:'模型建议退回',uncertain:'模型不确定'};
const time=t=>t?new Date(t).toLocaleString('zh-CN',{hour12:false}):'';
async function call(path,body,token=key){
 const r=await fetch('/review/api/'+path,{method:'POST',cache:'no-store',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body||{})});
 const v=await r.json();if(!r.ok){const e=Error(v.message||'暂时无法连接。');e.status=r.status;throw e;}return v;
}
function logout(){generation++;key='';current=null;busy=false;page=0;tab='pending';$('rows').replaceChildren();$('desk').hidden=true;$('tools').hidden=true;$('login').hidden=false;$('key').value='';say();$('key').focus();}
function error(e){if(e.status===401){logout();say('审核钥匙不对，或已经收回。',true);}else say(e.message,true);}
function switchTab(t){if(busy)return;tab=t;page=0;load();}
async function load(){
 const g=++generation,token=key, wanted=tab, wantedPage=page;
 $('refresh').disabled=true;$('prev').disabled=$('next').disabled=true;
 try{const d=await call('dashboard',{tab:wanted,page:wantedPage},token);if(g!==generation||key!==token)return;
 if(wantedPage>0&&!d.rows.length&&d.total>0){page=Math.max(0,Math.ceil(d.total/d.pageSize)-1);return load();}
 if(!d.total)page=0;current=d;$('login').hidden=true;$('desk').hidden=false;$('tools').hidden=false;say();
 for(const b of $('tabs').querySelectorAll('[data-tab]')){const t=b.dataset.tab; b.querySelector('.num').textContent=String(d.counts[t]);b.setAttribute('aria-selected',String(t===wanted||(t==='reports'&&wanted==='handled')));}
 $('heading').textContent=titles[wanted];$('caption').textContent=desc[wanted];$('report-tabs').hidden=!['reports','handled'].includes(wanted);
 $('report-pending').setAttribute('aria-pressed',String(wanted==='reports'));$('report-done').setAttribute('aria-pressed',String(wanted==='handled'));
 $('report-done').textContent='已处理 '+d.counts.handled;
 $('rows').replaceChildren(...d.rows.map(x=>makeRow(x,wanted,g)));
 $('empty').hidden=!!d.rows.length;$('empty-title').textContent=wanted==='manual'?'暂无需要人工复核的瓶子':'暂无'+titles[wanted]+'记录';$('empty-note').textContent=wanted==='manual'?'模型拿不准的信件会出现在这里。':'';
 $('page-info').textContent=d.total?'共 '+d.total+' 条 · 第 '+(page+1)+' / '+Math.ceil(d.total/d.pageSize)+' 页':'共 0 条';
 $('prev').disabled=page<=0;$('next').disabled=(page+1)*d.pageSize>=d.total;
 }catch(e){if(g===generation)error(e);}finally{if(g===generation)$('refresh').disabled=false;}
}
function makeRow(x,t,g){
 const report=['reports','handled'].includes(t),li=el('li','','row'),top=el('div','','row-top'),info=el('div','','info'),headline=el('div','','title-line');
 headline.append(el('span',report?(x.type==='bottle'?'瓶子':'回信')+' · 举报 '+x.times+' 次':'漂流瓶 '+x.id));
 if(x.modelVerdict)headline.append(el('span',modelLabels[x.modelVerdict]||'模型结果','badge '+(x.modelVerdict==='uncertain'?'attn':x.modelVerdict==='refuse'?'bad':'')));
 if(t==='refused')headline.append(el('span',x.notified?'已发送系统提示':'未发送提示','badge'));
 info.append(headline,el('small',time(report?x.last:x.decided||x.created)));
 const detail=el('div','','detail');detail.hidden=true;
 const toggle=btn('查看内容',async()=>{
   if(busy||g!==generation)return;
   if(!detail.hidden){detail.hidden=true;detail.replaceChildren();toggle.textContent='查看内容';toggle.setAttribute('aria-expanded','false');return;}
   toggle.disabled=true;const token=key;
   try{const d=await call(report?(t==='handled'?'report-history':'open'):'detail',report?{id:x.id,type:x.type}:{id:x.id},token);
   if(g!==generation||token!==key)return;renderDetail(detail,d,x,t,g);detail.hidden=false;toggle.textContent='收起';toggle.setAttribute('aria-expanded','true');}
   catch(e){if(g===generation)error(e);}finally{if(g===generation)toggle.disabled=false;}
 });toggle.setAttribute('aria-expanded','false');
 top.append(info,toggle);li.append(top,detail);return li;
}
async function perform(path,body,g,message,place){
 if(busy||g!==generation)return;
 busy=true;const token=key;const inputs=[...place.querySelectorAll('button,input,textarea')];const states=inputs.map(e=>e.disabled);inputs.forEach(e=>e.disabled=true);
 try{await call(path,body,token);if(key!==token||g!==generation)return;await load();say(message);}
 catch(e){if(key===token&&g===generation){inputs.forEach((e,i)=>e.disabled=states[i]);error(e);if(e.status===409){await load();say(e.message,true);}}}
 finally{busy=false;}
}
function renderDetail(box,d,x,t,g){
 box.replaceChildren(el('blockquote',d.body??'这封信已经被写信的人清掉了。','letter'));
 if(d.modelVerdict)box.append(el('p',modelLabels[d.modelVerdict]+'：'+(reasons[d.modelReason]||'其他')+' · '+time(d.modelAt),'model-note'));
 if(d.notice)box.append(el('p','已发送系统提示：'+d.notice,'notice'));
 if(d.reasons?.length)box.append(el('p','举报原因：'+d.reasons.join('；'),'notice'));
 const ops=el('div','','toolbar');box.append(ops);
 if(['pending','manual'].includes(t)){
   ops.append(btn('通过入海',()=>perform('judge',{id:x.id,action:'pass'},g,'已通过。',box),'primary'),
   btn('不通过',()=>noticeForm(box,x.id,g,false),'danger'));
 }else if(t==='refused'&&!x.notified){ops.append(btn('发送系统提示',()=>noticeForm(box,x.id,g,true),'primary'));}
 else if(t==='reports'){
   ops.append(btn('收起来',()=>perform('decide',{type:x.type,id:x.id,action:'hide'},g,'已处理举报。',box),'danger'),
   btn('没问题，放回去',()=>perform('decide',{type:x.type,id:x.id,action:'restore'},g,'已处理举报。',box),'primary'));
 }else if(t==='handled'){box.append(el('small',d.result==='hide'?'处理结果：收起':d.result==='restore'?'处理结果：放回':'处理记录'));}
}
function noticeForm(box,id,g,late){
 if(box.querySelector('fieldset'))return;
 const f=el('fieldset'),legend=el('legend','系统提示'),own=el('textarea');own.placeholder='或者自己写一句（最多120字）'; own.maxLength=120;own.hidden=true;own.setAttribute('aria-label','自定义提示');
 let choice=null;const send=btn(late?'确认发送':'确认不通过并发送',()=>perform(late?'notify-refused':'judge',{id,...(!late?{action:'refuse'}:{}),reason:choice===''?own.value.trim():choice},g,'系统提示已送到信箱。',box),'primary');send.disabled=true;
 const update=()=>{send.disabled=choice===null||(choice===''&&!own.value.trim());};
 own.addEventListener('input',update);f.append(legend);
 for(const v of [...WHY,'']){const l=el('label','','option'),i=el('input');i.type='radio';i.name='why-'+id;i.addEventListener('change',()=>{choice=v;own.hidden=v!=='';update();if(v==='')own.focus();});l.append(i,document.createTextNode(v||'自定义提示'));f.append(l);}
 f.append(own);const ops=el('div','','toolbar');ops.append(send);if(!late)ops.append(btn('不通过，不通知',()=>perform('judge',{id,action:'refuse'},g,'已退回。',box),'danger'));ops.append(btn('取消',()=>f.remove()));f.append(ops);box.append(f);f.scrollIntoView({block:'nearest'});
}
$('in').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;key=$('key').value.trim();$('key').value='';if(!key)return;await load();});
$('refresh').addEventListener('click',()=>{if(!busy)load();});$('logout').addEventListener('click',logout);
$('prev').addEventListener('click',()=>{if(!busy&&page>0){page--;load();}});$('next').addEventListener('click',()=>{if(!busy&&current&&(page+1)*current.pageSize<current.total){page++;load();}});
for(const b of $('tabs').querySelectorAll('[data-tab]'))b.addEventListener('click',()=>switchTab(b.dataset.tab));
$('report-pending').addEventListener('click',()=>switchTab('reports'));$('report-done').addEventListener('click',()=>switchTab('handled'));
