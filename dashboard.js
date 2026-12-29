import {money,fmt,integer,calculate,parseReceipt,emptyState,demoState,validateDraft,shareText,csvReport,settlement,singlePayer,settlementText,validateCandidate,isSimilarCandidate,readDraftEnvelope,validatePeerPayments,appendPeerPayment,removePeerPayment,personHasPeerPayments,makeArchiveRecord,validateArchive,mergeArchive,archiveSearch,templateFromArchive,personalStatement} from './core.js';
import {encryptArchive,decryptArchive,isEncryptedArchive} from './backup.js';
import {recognizeReceipt} from './ocr.js';
const $=id=>document.getElementById(id);
const E=(tag,cls='',txt='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
const button=(text,fn,cls='')=>{const n=E('button',cls,text);n.type='button';n.addEventListener('click',fn);return n;};
const UID=()=>crypto.randomUUID();
const colors=['#7fa186','#dca885','#d7c279','#a7b9d0','#c9b2ca','#a2ccc0','#d5a5a1','#a6ba7c'];
const safeColor=i=>colors[i%colors.length];
const symbol={CNY:'¥',USD:'$',EUR:'€',HKD:'HK$',GBP:'£',TWD:'NT$'};
let state=emptyState(),last=null,plan=null,receipt=null,url=null,ocrEpoch=0,originalOCR=null,toastTimer;
const DRAFT_KEY='dinner-bill-mosaic.draft.1';
const ARCHIVE_KEY='dinner-bill-mosaic.archive.1';let archive=null;
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
function visible(el,yes){el.hidden=!yes;}
function avatar(name,i){const n=E('span','avatar',(name.trim()||'?').slice(0,1));n.style.setProperty('--avatar',safeColor(i));return n;}
function input(value,onChange,options={}){const n=E('input');n.value=String(value??'');for(const [k,v] of Object.entries(options))n.setAttribute(k,String(v));n.addEventListener('input',()=>onChange(n.value,n));return n;}
function wrap(label,node,cls=''){const n=E('label',cls,label);n.append(node);return n;}
function select(opts,value,change){const n=E('select');for(const [v,t] of opts){const o=E('option','',t);o.value=v;n.append(o);}n.value=value;n.addEventListener('change',()=>change(n.value));return n;}
for(const key of ['title','currency','discount','service','serviceMode','tax','taxMode','expected'])$(key).addEventListener('input',()=>{
 if(key==='currency'&&$(key).value!==state[key]&&state.peerPayments?.length){$(key).value=state[key];return toast('存在真实朋友转账确认记录，不允许直接更换币种。请先核对记录。');}
 if(key==='currency'&&$(key).value!==state[key]&&(state.items.length||state.people.some(p=>String(p.paid??'').trim()))&&!confirm('仅更改币种标签，不换算已输入金额；确认？')){$(key).value=state[key];return;}
 state[key]=$(key).value;renderSummary();
});
function sync(){for(const key of ['title','currency','discount','service','serviceMode','tax','taxMode','expected'])$(key).value=state[key];renderPeople();renderItems();renderPayments();renderSummary();}
function renderPeople(){
 $('people').replaceChildren();
 state.people.forEach((p,i)=>{
  const n=E('div','person');const av=avatar(p.name,i);
  const v=input(p.name,next=>{p.name=next;av.textContent=(next.trim()||'?').slice(0,1);renderSummary();},{maxlength:40,'aria-label':'参与者 '+(i+1)});
  v.addEventListener('blur',()=>{renderItems();renderPayments();renderSummary();});
  const rm=button('×',()=>{if(state.people.length===1)return toast('至少保留一人');if(personHasPeerPayments(state,p.id))return toast('此人存在已确认转账；请先复核朋友间转账记录。');if(!confirm('删除「'+(p.name||'此人')+'」并清除对应菜品分摊权重及其已录入餐厅付款？'))return;state.people=state.people.filter(x=>x.id!==p.id);for(const row of state.items)delete row.shares[p.id];renderPeople();renderItems();renderPayments();renderSummary();});
  rm.setAttribute('aria-label','移除参与者 '+p.name);rm.disabled=state.people.length===1;n.append(av,v,rm);$('people').append(n);
 });
 $('addPerson').disabled=state.people.length>=30;
}
$('addPerson').onclick=()=>{if(state.people.length>=30)return;state.people.push({id:UID(),name:'朋友 '+(state.people.length+1)});renderPeople();renderItems();renderPayments();renderSummary();$('people').lastElementChild?.querySelector('input')?.focus();};
function makeItem(name='',amount='',qty=1,mode='total',assign=true){return {id:UID(),name,amount,quantity:qty,mode,shares:Object.fromEntries(state.people.map(p=>[p.id,assign?1:0]))};}
function addItem(){if(state.items.length>=150)return toast('最多 150 条菜品');state.items.push(makeItem());renderItems();renderSummary();$('items').lastElementChild?.querySelector('input')?.focus();}
$('addItem').onclick=addItem;
function renderItems(){
 const root=$('items');root.replaceChildren();
 $('addItem').disabled=state.items.length>=150;
 if(!state.items.length){const n=E('div','empty','还没有菜品。先导入小票或添加第一道菜。');root.append(n);return;}
 state.items.forEach((item,index)=>{
  const box=E('div','item');box.dataset.itemId=item.id;
  const main=E('div','item-main');
  const name=input(item.name,v=>{item.name=v;renderSummary();},{maxlength:100,placeholder:'例如：番茄炒蛋','aria-label':'菜品 '+(index+1)+' 名称'});
  const qty=input(item.quantity,v=>{item.quantity=v;refreshTotal();renderSummary();},{inputmode:'numeric','aria-label':'菜品 '+(index+1)+' 份数'});
  const amount=input(item.amount,v=>{item.amount=v;refreshTotal();renderSummary();},{inputmode:'decimal',placeholder:'0.00','aria-label':'菜品 '+(index+1)+' 金额'});
  const mode=select([['total','行总价'],['unit','每份单价']],item.mode,v=>{item.mode=v;refreshTotal();renderSummary();});mode.setAttribute('aria-label','菜品 '+(index+1)+' 金额类型');
  const del=button('×',()=>{if(!confirm('移除这条菜品？'))return;state.items.splice(index,1);renderItems();renderSummary();},'item-delete');del.setAttribute('aria-label','删除菜品 '+(index+1));
  main.append(wrap('菜品名称',name,'item-name'),wrap('份数',qty,'item-qty'),wrap('金额',amount,'item-amount'),wrap('计价方式',mode,'item-mode'),del);
  const foot=E('div','item-footer');const line=E('span','','行总计 ');const total=E('strong');line.append(total);const acts=E('div','share-actions');
  acts.append(button('全员等份',()=>{item.shares=Object.fromEntries(state.people.map(p=>[p.id,1]));renderChips();renderSummary();}),button('清空分配',()=>{item.shares={};renderChips();renderSummary();}),button('复制菜品',()=>{if(state.items.length>=150)return toast('最多 150 条菜品');state.items.splice(index+1,0,{...item,id:UID(),shares:{...item.shares}});renderItems();renderSummary();}));
  foot.append(line,acts);const chips=E('div','shares');
  function refreshTotal(){try{const num=money(item.amount);const q=integer(item.quantity);total.textContent=(symbol[state.currency]||'')+fmt(item.mode==='unit'?num*q:num);}catch{total.textContent='—';}}
  function renderChips(){chips.replaceChildren();state.people.forEach((p,i)=>{
   let w=Number(item.shares[p.id]||0);const chip=E('span','share-chip'+(w>0?' on':''));
   const toggle=button((p.name||'?'),()=>{item.shares[p.id]=Number(item.shares[p.id]||0)>0?0:1;renderChips();renderSummary();});
   toggle.prepend(avatar(p.name,i));toggle.setAttribute('aria-pressed',String(w>0));toggle.setAttribute('aria-label','菜品 '+(index+1)+' 分配给 '+p.name);
   const weight=input(w,(v,el)=>{item.shares[p.id]=v;chip.classList.toggle('on',Number(v)>0);toggle.setAttribute('aria-pressed',String(Number(v)>0));renderSummary();},{inputmode:'numeric','aria-label':'菜品 '+(index+1)+' '+p.name+' 权重',title:'0 = 不参与，1 = 一份权重，2 = 双份权重'});
   chip.append(toggle,weight);chips.append(chip);
  });}
  box.append(main,foot,chips);root.append(box);renderChips();refreshTotal();
 });
}
function renderPayments(){
 const root=$('paymentRows');root.replaceChildren();
 const old=$('payerSelect').value;$('payerSelect').replaceChildren();
 for(const [i,p] of state.people.entries()){
  const o=E('option','',p.name||('参与者 '+(i+1)));o.value=p.id;$('payerSelect').append(o);
  const row=E('div','payment-row');row.dataset.personId=p.id;
  const title=E('div','payment-name');title.append(avatar(p.name,i),E('span','',p.name||'?'));
  const owed=E('span','payment-owed','—');const change=E('span','payment-net','待录入');
  const paid=input(p.paid??'',v=>{p.paid=v;renderSettlement();},{inputmode:'decimal',placeholder:'未知','aria-label':p.name+' 已向餐厅付款',maxlength:25});
  row.append(title,owed,paid,change);root.append(row);
 }
 if(state.people.some(p=>p.id===old))$('payerSelect').value=old;
 for(const [key,index] of [['peerFrom',0],['peerTo',1]]){
  const node=$(key),prior=node.value;node.replaceChildren();for(const p of state.people){const option=E('option','',p.name||'?');option.value=p.id;node.append(option);}
  if(state.people.some(p=>p.id===prior))node.value=prior;else node.selectedIndex=Math.min(index,state.people.length-1);
 }
}
function renderSettlement(){
 const root=$('transfers');root.replaceChildren();plan=null;renderPeerHistory();$('settleConfirmed').textContent='';$('recordPeer').disabled=true;
 const canBill=last&&last.difference===0&&last.expected!==null;
 $('singlePayer').disabled=!canBill;
 $('copySettlement').disabled=true;$('personalStatement').disabled=true;$('paidTotal').textContent='—';$('paidDifference').textContent='—';
 $('settleBadge').textContent='待核对';$('settleBadge').classList.add('warning');
 for(const row of $('paymentRows').children){row.querySelector('.payment-owed').textContent='—';row.querySelector('.payment-net').textContent='待录入';row.querySelector('.payment-net').className='payment-net';}
 if(!last){$('settleStatus').textContent='先完成菜品分摊，再录入餐厅付款。';return;}
 try{
  const s=settlement(state,last);plan=s;
  s.rows.forEach((p,i)=>{
   const el=$('paymentRows').children[i];if(!el)return;el.querySelector('.payment-owed').textContent=fmt(p.owed);
   const net=el.querySelector('.payment-net');net.textContent=p.net===null?'未知':p.net>0?'待收 '+fmt(p.net):p.net<0?'待补 '+fmt(-p.net):'已平衡';
   net.classList.toggle('is-credit',p.net!==null&&p.net>0);net.title='朋友间已付 '+fmt(p.sent||0)+'、已收 '+fmt(p.received||0);
  });
  $('paidTotal').textContent=fmt(s.paidTotal);
  $('paidDifference').textContent=s.missing.length||s.invalid.length?'未填完整':fmt(s.difference);
  const descriptions={invalid:'有无效的餐厅付款金额，请检查格式。',incomplete:'尚有 '+s.missing.length+' 位未录入实际付款；如果没有付款请明确填 0。',unreconciled:'请先填写小票实际应付金额并核对。', 'receipt-mismatch':'账单与小票应付不一致；不生成转账建议。',underpaid:'餐厅付款合计还少 '+fmt(-s.difference)+'。请记录实际付款后再结算。',overpaid:'餐厅付款合计多 '+fmt(s.difference)+'。请核查是否重复录入、含退款或其他金额。','ledger-limit':'朋友转账净额过大，请人工复核记录。',ready:'账单和餐厅实付一致。已确认转账已计入，只显示剩余补款。'};
  $('settleStatus').textContent=descriptions[s.status]||'请检查账单。';
  $('settleConfirmed').textContent='已人工确认 '+s.confirmed.length+' 笔朋友转账，共 '+fmt(s.confirmedTotal)+'。';
  if(s.status!=='ready')return;
  $('recordPeer').disabled=state.people.length<2;
  $('settleBadge').textContent='可结算';$('settleBadge').classList.remove('warning');
  $('copySettlement').disabled=false;$('personalStatement').disabled=false;
  if(!s.transfers.length){$('settleBadge').textContent='本地账本已平衡';root.append(E('div','settle-empty','✓ 已确认记录计入后，无需再互相转账。'));return;}
  for(const t of s.transfers){
   const row=E('div','transfer-row');const who=E('div','transfer-who');who.append(E('strong','',t.from),E('span','transfer-arrow','→'),E('strong','',t.to));
   row.append(who,E('strong','transfer-amount',fmt(t.cents)));
   const mark=button('标记已转账',()=>{if(!confirm('请确认 '+t.from+' → '+t.to+' '+fmt(t.cents)+' 已真实发生。仅记录到本机账本，不执行付款。'))return;try{state.peerPayments=appendPeerPayment(state,{id:UID(),fromId:t.fromId,toId:t.toId,cents:t.cents,confirmedAt:new Date().toISOString()},{suggestionOnly:true});renderSettlement();toast('已计入实际发生的转账。记得保存或归档。');}catch(e){toast(e.message);}},'mark-transfer');
   mark.setAttribute('aria-label','确认 '+t.from+' 向 '+t.to+' 已转账 '+fmt(t.cents));row.append(mark);root.append(row);
  }
 }catch(e){$('settleStatus').textContent=e.message;}
}
$('singlePayer').onclick=()=>{
 if(!last||last.expected===null||last.difference!==0)return;
 const chosen=state.people.find(p=>p.id===$('payerSelect').value);if(!chosen)return toast('请先选择垫付人');
 if(!confirm('按「'+chosen.name+'」已向餐厅付 '+fmt(last.total)+'、其余人已付 0 填入？这将覆盖餐厅付款记录，已确认的朋友转账保留；请仅在符合实际付款情况时采用。'))return;
 const amounts=singlePayer(state.people,chosen.id,last.total);state.people.forEach((p,i)=>p.paid=amounts[i].paid);renderPayments();renderSettlement();
};
$('clearPayments').onclick=()=>{if(!confirm('清空全部已录入餐厅付款记录？账单分摊和朋友间转账确认记录保留。'))return;state.people.forEach(p=>p.paid='');renderPayments();renderSettlement();};
$('copySettlement').onclick=async()=>{if(plan?.status!=='ready')return;await copyOrDialog(settlementText(state,plan),'已复制结算建议。');};
$('personalStatement').onclick=()=>{
 if(plan?.status!=='ready')return;
 const d=E('dialog','statement-dialog');d.id='statementDialog';
 d.append(E('h3','','个人对账单 · 分享前预览'),E('p','muted','只列所选朋友的分摊及有关转账，不包含其他人的菜品、余额、全单金额或原小票。菜品名可能有敏感内容，请先核对。'));
 const recipient=select(state.people.map(p=>[p.id,p.name]),state.people[0].id,update);recipient.id='statementRecipient';
 const details=E('input');details.type='checkbox';details.id='statementDetails';details.checked=true;
 const detailLabel=E('label','checkline');detailLabel.append(details,E('span','','包含本人菜品明细'));details.onchange=update;
 const output=E('textarea');output.id='statementOutput';output.readOnly=true;output.rows=18;output.setAttribute('aria-label','个人对账单预览');
 const actions=E('div','dialog-actions');
 const copy=button('复制这份个人对账单',async()=>{await copyOrDialog(output.value,'已复制个人对账单；请自行分享。');},'primary');copy.id='statementCopy';
 const save=button('下载 TXT',()=>dl('dinner-personal-statement.txt',output.value,'text/plain;charset=utf-8'));save.id='statementDownload';
 actions.append(copy,save,button('关闭',()=>d.close()));d.append(wrap('收件人（仅本机选择）',recipient),detailLabel,output,actions);
 function update(){try{output.value=personalStatement(state,recipient.value,{includeItems:details.checked});copy.disabled=save.disabled=false;}catch(e){output.value=e.message;copy.disabled=save.disabled=true;}}
 d.addEventListener('close',()=>d.remove());document.body.append(d);update();d.showModal();
};
function renderPeerHistory(){
 const root=$('peerRows');root.replaceChildren();
 let records;try{records=validatePeerPayments(state.peerPayments,state.people,state.currency);}catch(e){root.append(E('p','notice',e.message));return;}
 if(!records.length){root.append(E('div','empty','尚无已确认的朋友间转账。只有确认实际发生后才记录。'));return;}
 for(const t of records){
  const from=state.people.find(p=>p.id===t.fromId)?.name||'?',to=state.people.find(p=>p.id===t.toId)?.name||'?';
  const row=E('div','peer-history-row');const label=E('div','');label.append(E('strong','',from+' → '+to+' · '+fmt(t.cents)),E('small','muted','已人工确认 · '+new Date(t.confirmedAt).toLocaleString('zh-CN')));
  const del=button('删除记录',()=>{if(!confirm('删除此本机确认记录？这不会取消实际转账，且可能重新生成补款建议。请确认此记录确实有误。'))return;try{state.peerPayments=removePeerPayment(state,t.id);renderSettlement();toast('已删除本机确认记录；没有撤销真实转账。');}catch(e){toast(e.message);}},'quiet');del.setAttribute('aria-label','删除 '+from+' 向 '+to+' '+fmt(t.cents)+' 记录');row.append(label,del);root.append(row);
 }
}
$('recordPeer').onclick=()=>{
 try{
  const from=$('peerFrom').value,to=$('peerTo').value,amount=money($('peerAmount').value);
  if(!amount||from===to)throw Error('请输入正金额且付款人与收款人不同');
  const f=state.people.find(p=>p.id===from),t=state.people.find(p=>p.id===to);
  if(!f||!t)throw Error('请选择参与者');
  if(!confirm('确认已真实发生 '+f.name+' → '+t.name+' '+fmt(amount)+'？仅记录，不发起付款。'))return;
  if(state.peerPayments?.some(p=>p.fromId===from&&p.toId===to&&p.cents===amount)&&!confirm('已存在相同方向与金额的记录，是否确定这是另一笔独立实际转账？'))return;
  state.peerPayments=appendPeerPayment(state,{id:UID(),fromId:from,toId:to,cents:amount,confirmedAt:new Date().toISOString()});$('peerAmount').value='';renderSettlement();toast('已记录实际发生的朋友转账。记得保存或归档。');
 }catch(e){toast(e.message);}
};
function renderSummary(){
 $('symbol').textContent=symbol[state.currency]||'';$('printTitle').textContent=state.title+' · '+state.currency;
 $('results').replaceChildren();$('billBreakdown').replaceChildren();last=null;
 try{
  const r=calculate(state);last=r;
  const mismatch=r.difference!==null&&r.difference!==0;
  $('total').textContent=fmt(r.total);$('resultStatus').textContent=mismatch?'需核对':r.expected===null?'待核对原单':'金额一致';$('resultStatus').classList.toggle('warning',mismatch||r.expected===null);
  $('reconcile').textContent=r.expected===null?'尚未输入小票应付总额':mismatch?'与小票应付差额 '+fmt(r.difference)+'，请核对':'对账一致 · 小票应付 '+fmt(r.expected);
  for(const [label,value] of [['菜品小计',r.subtotal],['全单优惠',-r.discount],['服务费',r.service],['税费',r.tax]]){const n=E('div','line');n.append(E('dt','',label),E('dd','',fmt(value)));$('billBreakdown').append(n);}
  visible($('resultError'),mismatch);$('resultError').textContent=mismatch?'原单差额未消除；请修正金额或清空错误的原单金额，再导出应付清单。':'';
  r.people.forEach((p,i)=>{
   const n=E('article','result-row');const h=E('div','result-header');h.append(avatar(p.name,i),E('span','name',p.name),E('strong','',fmt(p.owed)));
   const bar=E('div','bar');const b=E('span');b.style.width=(r.total?p.owed/r.total*100:0)+'%';b.style.setProperty('--avatar',safeColor(i));bar.append(b);
   const details=E('details');details.append(E('summary','','查看分摊明细'));
   for(const [label,v] of [...p.items.map(x=>[x.name,x.cents]),['优惠',-p.discount],['服务费',p.service],['税费',p.tax]]){const line=E('div');line.append(E('span','',label),E('span','',fmt(v)));details.append(line);}
   n.append(h,bar,details);$('results').append(n);
  });
  for(const k of ['copy','csv','print'])$(k).disabled=mismatch;
 }catch(e){$('total').textContent='—';$('reconcile').textContent='完善账单信息后显示结果';$('resultStatus').textContent='需补全';$('resultStatus').classList.add('warning');visible($('resultError'),true);$('resultError').textContent=e.message;for(const k of ['copy','csv','print'])$(k).disabled=true;}
 renderSettlement();
}
$('currency').addEventListener('change',renderItems);
$('toggleReceipt').onclick=()=>{let show=$('receiptPanel').hidden;visible($('receiptPanel'),show);$('toggleReceipt').textContent=show?'收起导入':'展开导入';$('toggleReceipt').setAttribute('aria-expanded',String(show));};
function revoke(){if(url){URL.revokeObjectURL(url);url=null;}}
function clearReceipt(){ocrEpoch++;receipt=null;originalOCR=null;$('restoreOriginal').disabled=true;revoke();$('receiptFile').value='';$('receiptPreview').removeAttribute('src');visible($('receiptPreview'),false);$('receiptText').value='';$('ocr').disabled=true;$('ocrStatus').textContent='不会上传、不会保存原始图片。';visible($('parsed'),false);}
$('clearReceipt').onclick=clearReceipt;
$('receiptFile').onchange=()=>{
 ocrEpoch++;revoke();receipt=null;originalOCR=null;$('restoreOriginal').disabled=true;visible($('receiptPreview'),false);
 $('receiptText').value='';visible($('parsed'),false);const f=$('receiptFile').files[0];if(!f||!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>12*1024*1024){$('ocr').disabled=true;$('ocrStatus').textContent='请选择 12 MiB 以内的 JPG / PNG / WebP';return;}
 receipt=f;url=URL.createObjectURL(f);$('receiptPreview').src=url;visible($('receiptPreview'),true);$('ocr').disabled=false;$('ocrStatus').textContent='图片已在本地加载。点击识别后核对结果。';
};
$('ocr').onclick=async()=>{if(!receipt)return;const epoch=++ocrEpoch;const f=receipt;visible($('parsed'),false);$('ocr').disabled=true;$('ocrStatus').textContent='准备…';try{const result=await recognizeReceipt(f,t=>{if(epoch===ocrEpoch)$('ocrStatus').textContent=t;});if(epoch!==ocrEpoch)return;originalOCR=result.text;$('receiptText').value=result.text;$('restoreOriginal').disabled=false;$('ocrStatus').textContent='本地识别完成（估计置信度 '+Math.round(result.confidence??0)+'%），请仔细核对。';parse();}catch(e){if(epoch===ocrEpoch)$('ocrStatus').textContent=e.message;}finally{if(epoch===ocrEpoch)$('ocr').disabled=false;}};
$('restoreOriginal').onclick=()=>{if(originalOCR===null)return;if(!confirm('恢复本次 OCR 原文并重生成候选项？尚未添加的候选编辑将丢失，已加入账单的菜品不变。'))return;$('receiptText').value=originalOCR;parse();toast('已恢复本次识别原文。');};
function parse(){
 const data=parseReceipt($('receiptText').value);const root=$('candidates'),fee=$('feeCandidates');root.replaceChildren();fee.replaceChildren();
 if(!data.rows.length)root.append(E('p','muted','没有可识别的菜品格式。可以手动输入每行「名称 金额」。'));
 if(data.rows.length){const all=button('选中所有候选项',()=>{root.querySelectorAll('input[type=checkbox]:not(:disabled)').forEach(x=>x.checked=true);});root.append(all);}
 for(const [i,row] of data.rows.entries()){
  const n=E('div','candidate');const chk=E('input');chk.type='checkbox';chk.dataset.index=String(i);chk.setAttribute('aria-label','核对并选中 '+row.name);
  const name=input(row.name,v=>row.name=v,{maxlength:100,'aria-label':'候选 '+(i+1)+' 名称'});
  const qty=input(row.quantity,v=>row.quantity=v,{inputmode:'numeric','aria-label':'候选 '+(i+1)+' 数量'});
  const amount=input(row.amount,v=>row.amount=v,{inputmode:'decimal','aria-label':'候选 '+(i+1)+' 行总价'});
  n.append(chk,wrap('名称',name),wrap('数量',qty),wrap('行总价',amount),E('small','candidate-source','识别原文：'+row.source));root.append(n);
 }
 for(const [key,label] of [['discount','候选优惠'],['service','候选服务费'],['tax','候选税费'],['expected','候选小票应付']]){
  if(data.fees[key]){const n=E('div','fee-candidate');let corrected=data.fees[key];const field=input(corrected,v=>{corrected=v;b.textContent='采用';},{inputmode:'decimal','aria-label':label+' 修正金额'});
  const b=button('采用',()=>{try{const val=fmt(money(corrected));if(state[key]&&state[key]!==val&&!confirm('将现有 '+label+' 金额 '+state[key]+' 替换为 '+val+'？'))return;state[key]=val;$(key).value=val;b.textContent='已采用';renderSummary();}catch(e){toast(e.message);}});n.append(E('span','',label+' '+data.fees[key]),field,b);fee.append(n);}
 }
 $('skippedText').textContent=data.skipped.join('\n')||'无';$('skipped').querySelector('summary').textContent='未解析原文（'+data.skipped.length+' 行）';
 $('applyRows').disabled=!data.rows.length;
 $('applyRows').onclick=()=>{
  const selected=[...root.querySelectorAll('input[type=checkbox]:checked:not(:disabled)')];if(!selected.length)return toast('请先选中已核对候选项');if(state.items.length+selected.length>150)return toast('最多 150 条菜品');
  let valid;try{valid=selected.map(el=>validateCandidate(data.rows[Number(el.dataset.index)]));}catch(e){return toast('候选未添加：'+e.message);}
  const duplicates=valid.filter((row,i)=>state.items.some(item=>isSimilarCandidate(item,row))||valid.slice(0,i).some(item=>isSimilarCandidate(item,row))).length;
  if(duplicates&&!confirm('有 '+duplicates+' 条候选与现有或本批次其他菜品同名、同数量、同总价。确认仍要添加？'))return;
  valid.forEach((row,i)=>{const el=selected[i];state.items.push(makeItem(row.name,row.amount,row.quantity,'total',false));el.checked=false;const card=el.closest('.candidate');card.querySelectorAll('input').forEach(f=>f.disabled=true);card.classList.add('applied');});
  renderItems();renderSummary();toast('已加入 '+selected.length+' 条菜品，选择参与者后计算。');
 };
 visible($('parsed'),true);
}
$('parse').onclick=parse;
$('receiptText').addEventListener('input',()=>visible($('parsed'),false));
function replaceState(next){state=next;clearReceipt();$('peerAmount').value='';sync();}
$('demo').onclick=()=>{if((state.items.length||state.peerPayments?.length)&&!confirm('载入虚构演示并替换当前账单？'))return;replaceState(demoState());toast('已载入虚构演示。');};
$('reset').onclick=()=>{if(!confirm('开始新账单？当前页面更改将清空；已保存本地草稿不受影响。'))return;replaceState(emptyState());toast('已开始新账单。');};
$('save').onclick=()=>{try{const draft=validateDraft(state);localStorage.setItem(DRAFT_KEY,JSON.stringify({schema:3,draft}));toast('已保存在本机（不含小票照片与原文）。');}catch(e){toast('无法保存：'+e.message);}};
$('restore').onclick=()=>{try{const raw=localStorage.getItem(DRAFT_KEY);if(!raw)return toast('没有保存过本机草稿');if(!confirm('恢复草稿并替换当前账单？'))return;const parsed=readDraftEnvelope(JSON.parse(raw));replaceState(parsed);toast('已恢复本机草稿。');}catch(e){toast('无法恢复：'+e.message);}};
const clearSaved=button('清除已保存草稿',()=>{if(confirm('永久删除本机保存的草稿？当前页面账单不受影响。')){try{localStorage.removeItem(DRAFT_KEY);toast('已清除本机草稿。');}catch(e){toast('清除失败：'+e.message);}}},'quiet');$('reset').after(clearSaved);
function dl(name,text,type){const blob=new Blob([text],{type});const u=URL.createObjectURL(blob),a=E('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);}
$('csv').onclick=()=>{if(last&&last.difference!==null&&last.difference!==0)return;if(last)dl('dinner-bill.csv',csvReport(state,last),'text/csv;charset=utf-8');};
$('print').onclick=()=>{if(!last||last.difference!==null&&last.difference!==0)return;window.print();};
async function copyOrDialog(content,success){try{await navigator.clipboard.writeText(content);toast(success);}catch{const d=E('dialog');d.append(E('h3','','手动复制清单'));const t=E('textarea');t.value=content;t.rows=10;t.readOnly=true;d.append(t,button('关闭',()=>d.close()));d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();t.select();}}
$('copy').onclick=async()=>{if(!last||last.difference!==null&&last.difference!==0)return;await copyOrDialog(shareText(state,last,$('copyDetails').checked),'已复制应付清单。');};
$('exportDraft').onclick=()=>{try{if(!confirm('草稿包含参与者姓名、账单金额和本机转账确认记录，文件未加密；确认导出？'))return;dl('dinner-bill-draft.json',JSON.stringify({schema:3,draft:validateDraft(state)},null,2),'application/json');}catch(e){toast('导出失败：'+e.message);}};
$('importDraft').onclick=()=>$('draftFile').click();
$('draftFile').onchange=async()=>{const f=$('draftFile').files[0];$('draftFile').value='';if(!f)return;try{if(f.size>2*1024*1024)throw Error('草稿文件过大');const next=readDraftEnvelope(JSON.parse(await f.text()));if(!confirm('导入草稿并替换当前账单？'))return;replaceState(next);toast('草稿导入成功。');}catch(e){toast('导入失败：'+e.message);}};
function readArchiveStorage(){
 const raw=localStorage.getItem(ARCHIVE_KEY);return raw===null?{schema:'dinner-archive/1',records:[]}:validateArchive(JSON.parse(raw));
}
function commitArchive(next){
 const checked=validateArchive(next);
 localStorage.setItem(ARCHIVE_KEY,JSON.stringify(checked));archive=checked;renderArchive();
}
function archiveInfo(msg){$('archiveStatus').textContent=msg||'';}
function refreshArchive(){
 try{archive=readArchiveStorage();archiveInfo('本机共有 '+archive.records.length+' 份档案');}
 catch(e){archive=null;archiveInfo('本机档案无法读取，未自动覆盖：'+e.message);}
 renderArchive();
}
function renderArchive(){
 const root=$('archiveRows');root.replaceChildren();
 $('archiveToggle').textContent='账单档案 ('+(archive?archive.records.length:'!')+')';
 $('archiveSave').disabled=!archive;$('archiveExport').disabled=!archive||!archive.records.length;$('archiveSecureExport').disabled=!archive||!archive.records.length;$('archiveImport').disabled=!archive;
 if(!archive){root.append(E('div','notice','档案读取失败。未覆盖已有数据，请保留原数据后人工检查。'));return;}
 const found=archiveSearch(archive,$('archiveQuery').value);
 if(!found.length){root.append(E('div','empty',archive.records.length?'未找到匹配聚餐档案。':'还没有聚餐档案。给当前账单起个名字并归档。'));return;}
 for(const record of found){
  const n=E('article','archive-card');n.dataset.archiveId=record.id;
  const head=E('div','archive-card-head'),name=E('h4','',record.name);
  let total='待补全',status='未核对';
  try{const r=calculate(record.draft),p=settlement(record.draft,r);total=record.draft.currency+' '+fmt(r.total);status=p.status==='ready'?(p.transfers.length?'剩余 '+p.transfers.length+' 笔建议':'本地记录已平衡'):'未完成结算核对';}catch{}
  head.append(name,E('strong','',total));
  const meta=E('p','muted',new Date(record.savedAt).toLocaleString('zh-CN')+' · '+record.draft.people.length+' 人 · '+record.draft.items.length+' 道菜 · '+status);
  const acts=E('div','archive-card-actions');
  const restore=button('恢复快照',()=>{if(!confirm('恢复「'+record.name+'」中的账单和本机转账确认记录，替换当前工作账单？档案快照保留不变。请先核实快照保存时间之后实际发生的朋友转账，避免重复付款。'))return;replaceState(validateDraft(record.draft));toast('已恢复历史快照；本机确认记录已计入结算。');},'primary');
  const copy=button('复制为新账单',()=>{if(!confirm('复用「'+record.name+'」的菜品、参与者与分摊权重？会清空优惠/费用、原单核对、餐厅付款及朋友转账记录，不修改档案。'))return;replaceState(templateFromArchive(record));toast('已生成新账单模板；旧结算记录未继承。');});
  const del=button('删除档案',()=>{if(!confirm('永久删除本机档案「'+record.name+'」？当前工作账单不受影响。'))return;
   try{const latest=readArchiveStorage();if(!latest.records.some(r=>r.id===record.id))throw Error('这份档案已不存在');commitArchive({...latest,records:latest.records.filter(r=>r.id!==record.id)});archiveInfo('已删除 1 份快照');}catch(e){toast(e.message);}},'quiet');
  restore.setAttribute('aria-label','恢复快照 '+record.name);copy.setAttribute('aria-label','复制新账单 '+record.name);del.setAttribute('aria-label','删除档案 '+record.name);
  acts.append(restore,copy,del);n.append(head,meta,acts);root.append(n);
 }
}
$('archiveToggle').onclick=()=>{const show=$('archivePanel').hidden;visible($('archivePanel'),show);$('archiveToggle').setAttribute('aria-expanded',String(show));if(show){refreshArchive();$('archivePanel').scrollIntoView({block:'start'});}};
$('archiveClose').onclick=()=>{visible($('archivePanel'),false);$('archiveToggle').setAttribute('aria-expanded','false');};
$('archiveQuery').oninput=renderArchive;
$('archiveSave').onclick=()=>{try{const latest=readArchiveStorage();const r=makeArchiveRecord(state,$('archiveName').value,UID(),new Date().toISOString());commitArchive({...latest,records:[...latest.records,r]});$('archiveName').value='';$('archiveQuery').value='';renderArchive();archiveInfo('已保存独立快照；当前修改不会覆盖它。');}catch(e){toast('归档失败：'+e.message);}};
$('archiveExport').onclick=()=>{try{const latest=readArchiveStorage();if(!latest.records.length)return toast('没有可导出的档案');if(!confirm('导出全部聚餐档案？JSON 未加密，包含姓名、账单和转账确认记录。请仅存放在受信任位置。'))return;dl('dinner-bill-archive.json',JSON.stringify(latest,null,2),'application/json');}catch(e){toast('导出失败：'+e.message);}};
$('archiveImport').onclick=()=>$('archiveFile').click();
function requestBackupPassword(encrypt){
 return new Promise(resolve=>{
  const d=E('dialog','backup-dialog');d.id='backupPasswordDialog';d.append(E('h3','',encrypt?'加密档案备份':'解锁加密档案'),E('p','muted',encrypt?'密码至少 12 字符。请用长且独特的密码，另行安全保存；遗失密码无法恢复。仅加密导出的文件，本机浏览器档案仍为普通数据。':'请输入原备份密码；错误密码或文件损坏不会改动现有档案。'));
  const pass=E('input');pass.type='password';pass.id='backupPassword';pass.autocomplete=encrypt?'new-password':'current-password';pass.maxLength=256;
  d.append(wrap('密码',pass));const again=E('input');again.type='password';again.id='backupPasswordConfirm';again.autocomplete='new-password';again.maxLength=256;
  if(encrypt)d.append(wrap('再输一次密码',again));const msg=E('p','notice');msg.hidden=true;msg.setAttribute('role','alert');
  pass.oninput=again.oninput=()=>{msg.hidden=true;};let result=null;const submit=button(encrypt?'生成加密备份':'解锁并预览导入',()=>{
   if(pass.value.length<12||pass.value.length>256||encrypt&&pass.value!==again.value){msg.textContent='请输入 12–256 字符密码，并确认两次完全一致。';msg.hidden=false;return;}result=pass.value;d.close();
  },'primary');submit.id='backupPasswordSubmit';
  const actions=E('div','dialog-actions');actions.append(submit,button('取消',()=>d.close()));d.append(msg,actions);
  pass.addEventListener('keydown',e=>{if(e.key==='Enter'&&!encrypt)submit.click();});again.addEventListener('keydown',e=>{if(e.key==='Enter')submit.click();});
  d.addEventListener('close',()=>{pass.value=again.value='';d.remove();resolve(result);});document.body.append(d);d.showModal();
 });
}
let backupBusy=false;
$('archiveSecureExport').onclick=async()=>{if(backupBusy)return;backupBusy=true;try{
 const latest=readArchiveStorage();if(!latest.records.length)return toast('没有可导出的档案');const password=await requestBackupPassword(true);if(password===null)return;
 archiveInfo('正在本机加密…');const encrypted=await encryptArchive(latest,password);
 dl('dinner-bill-archive.encrypted.json',JSON.stringify(encrypted),'application/json');archiveInfo('已生成加密文件，请妥善保管密码。');
 }catch(e){toast('加密备份失败：'+e.message);archiveInfo('没有导出加密文件。');}finally{backupBusy=false;}};
$('archiveFile').onchange=async()=>{const f=$('archiveFile').files[0];$('archiveFile').value='';if(!f)return;try{if(f.size>4*1024*1024)throw Error('档案文件过大');const value=JSON.parse(await f.text());let incoming;if(isEncryptedArchive(value)){if(backupBusy)return toast('已有备份操作正在进行');backupBusy=true;try{const password=await requestBackupPassword(false);if(password===null)return;incoming=await decryptArchive(value,password);}finally{backupBusy=false;}}else incoming=validateArchive(value);if(!confirm('合并导入 '+incoming.records.length+' 份档案？同编号记录永不覆盖现有档案。'))return;const merged=mergeArchive(readArchiveStorage(),incoming);commitArchive(merged.archive);archiveInfo('新增 '+merged.added+' · 相同跳过 '+merged.duplicate+' · 编号冲突跳过 '+merged.conflict);$('archiveQuery').value='';renderArchive();}catch(e){toast('档案导入失败：'+e.message);}};
window.addEventListener('storage',e=>{if(e.key===ARCHIVE_KEY||e.key===null)refreshArchive();});
refreshArchive();
window.addEventListener('pagehide',revoke);
sync();
