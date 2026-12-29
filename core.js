const MAX_CENTS=1000000000;
const NAME_LIMIT=100;
const text=(value,max=NAME_LIMIT)=>String(value??'').trim().slice(0,max);
const sum=values=>values.reduce((a,b)=>a+b,0);
export function money(value,{allowEmpty=false}={}){
 const s=String(value??'').normalize('NFKC').trim().replace(/^([¥￥$€£])\s*/,'');
 if(!s&&allowEmpty)return 0;
 if(!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(s))throw Error('请输入非负金额，最多两位小数');
 const [whole,part='']=s.replace(/,/g,'').split('.');
 const n=Number(whole)*100+Number((part+'00').slice(0,2));
 if(!Number.isSafeInteger(n)||n>MAX_CENTS)throw Error('金额过大');
 return n;
}
export const fmt=c=>(c/100).toFixed(2);
export function integer(v,min=1,max=999){
 const s=String(v??'').trim();
 if(!/^\d+$/.test(s))throw Error('数量或权重必须为整数');
 const n=Number(s);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('数量或权重超出范围');
 return n;
}
function id(v){if(typeof v!=='string'||!(/^[a-zA-Z0-9_-]{1,64}$/).test(v)||Object.prototype.hasOwnProperty.call(Object.prototype,v))throw Error('编号无效');return v;}
export function validatePeople(people){
 if(!Array.isArray(people)||people.length<1||people.length>30)throw Error('需要 1–30 位参与者');
 const out=people.map(p=>{const name=text(p.name,40);if(!name)throw Error('参与者姓名不能为空');return {id:id(p.id),name};});
 if(new Set(out.map(p=>p.id)).size!==out.length||new Set(out.map(p=>p.name.normalize('NFKC').toLowerCase())).size!==out.length)throw Error('参与者姓名或编号重复');
 return out;
}
export function allocate(cents,weights){
 if(!Number.isSafeInteger(cents)||cents<0||cents>MAX_CENTS||!Array.isArray(weights)||!weights.length||weights.some(w=>!Number.isSafeInteger(w.weight)||w.weight<0||w.weight>MAX_CENTS)||new Set(weights.map(w=>w.id)).size!==weights.length)throw Error('分配参数无效');
 const total=weights.reduce((n,w)=>n+BigInt(w.weight),0n);if(!total){if(cents)throw Error('请先分配金额');return Object.fromEntries(weights.map(w=>[w.id,0]));}
 const shares=weights.map((w,i)=>{const product=BigInt(cents)*BigInt(w.weight);return {id:w.id,index:i,n:Number(product/total),r:product%total};});
 const remain=cents-sum(shares.map(s=>s.n));const sorted=[...shares].sort((a,b)=>a.r===b.r?a.index-b.index:a.r>b.r?-1:1);
 for(let i=0;i<remain;i++)sorted[i].n++;
 return Object.fromEntries(shares.map(s=>[s.id,s.n]));
}
export function validateItem(item,people){
 const name=text(item.name);if(!name)throw Error('菜品名称不能为空');
 const quantity=integer(item.quantity??1,1,999);
 const amount=money(item.amount);
 const mode=item.mode==='unit'?'unit':'total';
 const total=mode==='unit'?amount*quantity:amount;
 if(total>MAX_CENTS)throw Error('菜品总额过大');
 const shares=item.shares;if(!shares||typeof shares!=='object'||Array.isArray(shares))throw Error('菜品分配无效');
 if(Object.keys(shares).some(k=>!people.some(p=>p.id===k)))throw Error('账单中有未知参与者');
 const weights=people.map(p=>({id:p.id,weight:Object.hasOwn(shares,p.id)?integer(shares[p.id],0,999):0}));
 if(!weights.some(w=>w.weight))throw Error('请选择至少一位分摊人：'+name);
 return {id:id(item.id),name,quantity,amount,total,mode,weights};
}
export function calculate(state){
 const people=validatePeople(state.people);
 if(!Array.isArray(state.items)||!state.items.length||state.items.length>150)throw Error('请输入 1–150 条菜品');
 const items=state.items.map(x=>validateItem(x,people));if(new Set(items.map(i=>i.id)).size!==items.length)throw Error('菜品编号重复');
 const subtotal=sum(items.map(x=>x.total));if(subtotal>MAX_CENTS)throw Error('账单总额过大');
 const breakdown=people.map(p=>({...p,subtotal:0,discount:0,service:0,tax:0,owed:0,items:[]}));
 for(const item of items){const allocation=allocate(item.total,item.weights);
 for(const row of breakdown){const n=allocation[row.id];row.subtotal+=n;if(n||item.weights.find(w=>w.id===row.id)?.weight)row.items.push({name:item.name,cents:n});}}
 const discount=money(state.discount,{allowEmpty:true});if(discount>subtotal)throw Error('优惠不能大于菜品小计');
 const proportional=breakdown.map(p=>({id:p.id,weight:p.subtotal}));
 const discountBy=allocate(discount,proportional);
 for(const row of breakdown)row.discount=discountBy[row.id];
 const service=money(state.service,{allowEmpty:true}),tax=money(state.tax,{allowEmpty:true});
 if(subtotal-discount+service+tax>MAX_CENTS)throw Error('应付总额过大');
 const post=breakdown.map(p=>({id:p.id,weight:p.subtotal-p.discount}));
 const equal=breakdown.map(p=>({id:p.id,weight:1}));
 const basis=(mode,amount)=>mode==='equal'?equal:post.some(p=>p.weight)?post:amount?(()=>{throw Error('折后小计为 0；请把额外费用切换成均分')})():post;
 const svc=allocate(service,basis(state.serviceMode,service)),tx=allocate(tax,basis(state.taxMode,tax));
 breakdown.forEach(p=>{p.service=svc[p.id];p.tax=tx[p.id];p.owed=p.subtotal-p.discount+p.service+p.tax;});
 const total=subtotal-discount+service+tax;
 if(sum(breakdown.map(p=>p.owed))!==total)throw Error('金额核对失败');
 const expected=String(state.expected??'').trim()?money(state.expected):null;
 // Owed figures remain estimates until the user reconciles against the receipt.
 return {subtotal,discount,service,tax,total,expected,difference:expected===null?null:total-expected,people:breakdown};
}
export function parseReceipt(raw){
 const lines=String(raw??'').normalize('NFKC').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).slice(0,300);
 const rows=[],skipped=[],fees={discount:'',service:'',tax:'',expected:''};
 for(const line of lines){
  const match=line.match(/^(.+?)\s+([+-]?[¥￥$€£]?\s*\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?)$/);
  if(!match){skipped.push(line);continue;}
  let name=match[1].trim().replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu,'');let price=match[2].trim();
  if(/^(小计|subtotal|原价|cash|paid|payment|支付|找零|change|card|visa|微信|支付宝|订单|date|时间|日期|收据|receipt)/i.test(name)){skipped.push(line);continue;}
  let key=/^(优惠|折扣|discount|coupon|promo)/i.test(name)?'discount':/^(服务费|服务|service|tip|小费|gratuity)/i.test(name)?'service':/^(税费|税|tax|vat)/i.test(name)?'tax':/^(实付|合计|总计|应付|total|grand total|amount due)/i.test(name)?'expected':null;
  try{if(price.startsWith('-')&&key!=='discount'){skipped.push(line);continue;}let cents=money(price.replace(/^[+-]/,''));if(key){if(!fees[key])fees[key]=fmt(cents);else skipped.push(line);continue;}if(price.startsWith('-')){skipped.push(line);continue;}
   if(!/\p{L}/u.test(name)||rows.length>=150){skipped.push(line);continue;}
   const qty=name.match(/^(.+?)\s*[x×]\s*(\d{1,3})$/i);
   rows.push({name:text(qty?qty[1]:name),quantity:qty?Number(qty[2]):1,amount:fmt(cents),mode:'total',source:line});
  }catch{skipped.push(line);}
 }
 return {rows,fees,skipped};
}
export function emptyState(){return {people:[{id:'a',name:'我'},{id:'b',name:'朋友'}],items:[],discount:'',service:'',serviceMode:'proportional',tax:'',taxMode:'proportional',expected:'',currency:'CNY',title:'聚餐账单'};}
export function demoState(){return {title:'周末小聚 · 虚构演示',currency:'CNY',people:[{id:'a',name:'小林',paid:'135.00'},{id:'b',name:'阿杰',paid:'0.00'},{id:'c',name:'小雨',paid:'0.00'}],items:[{id:'i1',name:'招牌酸菜鱼',quantity:1,amount:'86.00',mode:'total',shares:{a:1,b:1,c:1}},{id:'i2',name:'冰柠檬茶',quantity:2,amount:'12.50',mode:'unit',shares:{a:1,b:1,c:0}},{id:'i3',name:'鲜榨果汁',quantity:1,amount:'18.00',mode:'total',shares:{a:0,b:0,c:1}},{id:'i4',name:'手工米饭',quantity:3,amount:'3.00',mode:'unit',shares:{a:1,b:1,c:1}}],discount:'12.00',service:'9.00',serviceMode:'proportional',tax:'0.00',taxMode:'proportional',expected:'135.00'};}
export function validateDraft(value){
 if(!value||typeof value!=='object')throw Error('草稿格式错误');
 const people=validatePeople(value.people).map((p,i)=>({...p,paid:text(value.people[i].paid,25)}));if(!Array.isArray(value.items)||value.items.length>150)throw Error('菜品格式错误');
 const s={title:text(value.title,80)||'聚餐账单',currency:['CNY','USD','EUR','HKD','GBP','TWD'].includes(value.currency)?value.currency:'CNY',people,items:[],discount:text(value.discount,25),service:text(value.service,25),tax:text(value.tax,25),expected:text(value.expected,25),serviceMode:value.serviceMode==='equal'?'equal':'proportional',taxMode:value.taxMode==='equal'?'equal':'proportional'};
 s.peerPayments=validatePeerPayments(value.peerPayments,people,s.currency);
 const ids=new Set();for(const row of value.items){
  const rid=id(row.id);if(ids.has(rid))throw Error('菜品编号重复');ids.add(rid);const shares={};
  for(const p of people)shares[p.id]=integer(row.shares&&Object.hasOwn(row.shares,p.id)?row.shares[p.id]:0,0,999);
  if(row.shares&&Object.keys(row.shares).some(k=>!people.some(p=>p.id===k)))throw Error('存在未知参与者');
  s.items.push({id:rid,name:text(row.name),quantity:integer(row.quantity??1),amount:text(row.amount,25),mode:row.mode==='unit'?'unit':'total',shares});
 }
 return s;
}
export function shareText(state,result,includeDetail=true){
 const output=[state.title,'币种: '+state.currency,'菜品小计 '+fmt(result.subtotal)+' | 优惠 '+fmt(result.discount)+' | 服务费 '+fmt(result.service)+' | 税费 '+fmt(result.tax),'合计 '+fmt(result.total)];
 for(const p of result.people){output.push(p.name+'：'+fmt(p.owed));if(includeDetail)output.push('  '+p.items.map(i=>i.name+' '+fmt(i.cents)).join('；')+' | 优惠 −'+fmt(p.discount)+' | 服务费 '+fmt(p.service)+' | 税 '+fmt(p.tax));}
 output.push(result.expected===null?'未与小票实付金额核对':result.difference===0?'已与输入的实付金额一致':'与输入的实付金额相差 '+fmt(result.difference));
 output.push('仅用于人工核对，不执行支付。');return output.join('\n');
}
export function csvCell(value){const s=String(value??'');return '"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';}
export function csvReport(state,r){return '\ufeff'+[['参与者','币种','菜品小计','优惠','服务费','税费','应分摊'],...r.people.map(p=>[p.name,state.currency,...[p.subtotal,p.discount,p.service,p.tax,p.owed].map(fmt)])].map(row=>row.map(csvCell).join(',')).join('\r\n');}


/** Record what each guest has actually paid to the restaurant, not peer transfers.
 * Blank deliberately means unknown, not zero. No transfer suggestions until fully reconciled. */
export function settlement(state,result=calculate(state)){
 const persons=validatePeople(state.people);
 if(!result||!Number.isSafeInteger(result.total)||result.total<0||
  !Array.isArray(result.people)||result.people.length!==persons.length||
  result.people.some((p,i)=>p.id!==persons[i].id||!Number.isSafeInteger(p.owed)||p.owed<0)||
  sum(result.people.map(p=>p.owed))!==result.total)throw Error('账单分摊结果不一致，请重新计算');
 const ledger=validatePeerPayments(state.peerPayments,persons,state.currency);
 const confirmed=ledger.map(t=>({...t,from:persons.find(p=>p.id===t.fromId).name,to:persons.find(p=>p.id===t.toId).name}));
 const invalid=[],missing=[];
 const rows=persons.map((p,i)=>{
  const value=String(state.people[i].paid??'').trim(),owed=result.people[i].owed,sent=sum(ledger.filter(t=>t.fromId===p.id).map(t=>t.cents)),received=sum(ledger.filter(t=>t.toId===p.id).map(t=>t.cents));
  if(!value){missing.push(p.id);return {...p,owed,paid:null,sent,received,net:null};}
  try{const paid=money(value);return {...p,owed,paid,sent,received,net:paid+sent-received-owed};}
  catch{invalid.push(p.id);return {...p,owed,paid:null,sent,received,net:null};}
 });
 const paidTotal=sum(rows.map(p=>p.paid??0));
 const common={rows,total:result.total,paidTotal,difference:paidTotal-result.total,missing,invalid,transfers:[],confirmed,confirmedTotal:sum(ledger.map(t=>t.cents))};
 if(invalid.length)return {...common,status:'invalid'};
 if(missing.length)return {...common,status:'incomplete'};
 if(result.expected===null)return {...common,status:'unreconciled'};
 if(result.difference!==0)return {...common,status:'receipt-mismatch'};
 if(paidTotal!==result.total)return {...common,status:paidTotal<result.total?'underpaid':'overpaid'};
 if(rows.some(p=>Math.abs(p.net)>MAX_CENTS))return {...common,status:'ledger-limit'};
 const ordered=rows.map((p,i)=>({...p,index:i}));
 const creditors=ordered.filter(p=>p.net>0).map(p=>({...p,left:p.net})).sort((a,b)=>b.left-a.left||a.index-b.index);
 const debtors=ordered.filter(p=>p.net<0).map(p=>({...p,left:-p.net})).sort((a,b)=>b.left-a.left||a.index-b.index);
 const transfers=[];let c=0,d=0;
 while(c<creditors.length&&d<debtors.length){
  const from=debtors[d],to=creditors[c],cents=Math.min(from.left,to.left);
  transfers.push({fromId:from.id,from:from.name,toId:to.id,to:to.name,cents});
  from.left-=cents;to.left-=cents;if(!from.left)d++;if(!to.left)c++;
 }
 if(c!==creditors.length||d!==debtors.length)throw Error('结算金额不一致');
 return {...common,status:'ready',transfers};
}
export function singlePayer(people,payer,total){
 const clean=validatePeople(people);
 if(!clean.some(p=>p.id===payer)||!Number.isSafeInteger(total)||total<0||total>MAX_CENTS)throw Error('垫付人或金额无效');
 return clean.map(p=>({...p,paid:fmt(p.id===payer?total:0)}));
}
export function settlementText(state,plan){
 if(plan?.status!=='ready')throw Error('请先完成账单与付款金额核对');
 return [state.title+' · 结算建议','币种：'+state.currency,'账单及向餐厅实付合计：'+fmt(plan.total),
  ...plan.rows.map(p=>p.name+'：应分摊 '+fmt(p.owed)+'，已向餐厅付 '+fmt(p.paid)+'，朋友间已付 '+fmt(p.sent??0)+' / 已收 '+fmt(p.received??0)+'，'+(p.net>0?'待收回 '+fmt(p.net):p.net<0?'待补给朋友 '+fmt(-p.net):'已平衡')),
  '已人工确认的朋友间转账（仅记录，不要重复付）：',...((plan.confirmed||[]).length?plan.confirmed.map(t=>t.from+' → '+t.to+' '+fmt(t.cents)):['无已确认记录']),
  '仍需建议转账（仅供人工确认）：',...(plan.transfers.length?plan.transfers.map(t=>t.from+' → '+t.to+' '+fmt(t.cents)):['无需再互相转账']),
  '请核实实际收款对象、金额及已发生的转账，避免重复支付。本工具不执行付款。'].join('\n');
}
export function validateCandidate(candidate){
 const name=text(candidate?.name);if(!name)throw Error('候选菜品名称不能为空');
 const quantity=integer(candidate.quantity,1,999),amount=money(candidate.amount);
 return {name,quantity,amount:fmt(amount),mode:'total'};
}
export function isSimilarCandidate(item,candidate){
 try{return text(item.name).normalize('NFKC').toLowerCase()===text(candidate.name).normalize('NFKC').toLowerCase()&&integer(item.quantity)===candidate.quantity&&money(item.amount)*(item.mode==='unit'?integer(item.quantity):1)===money(candidate.amount);}
 catch{return false;}
}
export function readDraftEnvelope(value){
 if(!value||![1,2,3].includes(value.schema))throw Error('草稿版本不兼容');
 return validateDraft(value.schema<3?{...value.draft,peerPayments:[]}:value.draft);
}


const MAX_PEER_RECORDS=200;
const MAX_ARCHIVES=60;
const MAX_ARCHIVE_CHARS=1000000;
const supportedCurrency=value=>['CNY','USD','EUR','HKD','GBP','TWD'].includes(value);
function validTime(v){
 if(typeof v!=='string'||v.length!==24||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)throw Error('时间格式无效');
 return v;
}
/** Actual peer transfer history is declarative: no transfer is initiated by this app. */
export function validatePeerPayments(raw,people,currency){
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>MAX_PEER_RECORDS||!supportedCurrency(currency))throw Error('朋友转账记录无效');
 const ids=new Set(),personIds=new Set(people.map(p=>p.id));
 const rows=raw.map(p=>{
  if(!p||typeof p!=='object')throw Error('朋友转账记录无效');
  const pid=id(p.id);if(ids.has(pid))throw Error('转账记录编号重复');ids.add(pid);
  if(!personIds.has(p.fromId)||!personIds.has(p.toId)||p.fromId===p.toId)throw Error('朋友转账人不匹配');
  if(!Number.isSafeInteger(p.cents)||p.cents<=0||p.cents>MAX_CENTS||p.currency!==currency)throw Error('朋友转账金额或币种无效');
  return {id:pid,fromId:p.fromId,toId:p.toId,cents:p.cents,currency,confirmedAt:validTime(p.confirmedAt)};
 });
 if(sum(rows.map(t=>t.cents))>MAX_CENTS)throw Error('已确认转账金额累积过大，请人工复核');
 return rows;
}
export function appendPeerPayment(state,entry,{suggestionOnly=false}={}){
 const plan=settlement(state);
 if(plan.status!=='ready')throw Error('请先完成账单与餐厅付款核对');
 if(suggestionOnly&&!plan.transfers.some(t=>t.fromId===entry.fromId&&t.toId===entry.toId&&t.cents===entry.cents))throw Error('结算建议已变化，请重新核对');
 return validatePeerPayments([...(state.peerPayments||[]),{...entry,currency:state.currency}],validatePeople(state.people),state.currency);
}
export function removePeerPayment(state,paymentId){
 const current=validatePeerPayments(state.peerPayments,validatePeople(state.people),state.currency);
 if(!current.some(t=>t.id===paymentId))throw Error('该转账记录不存在');
 return current.filter(t=>t.id!==paymentId);
}
export function personHasPeerPayments(state,personId){
 return (state.peerPayments||[]).some(t=>t.fromId===personId||t.toId===personId);
}
export function makeArchiveRecord(state,recordName,recordId,savedAt){
 const draft=validateDraft(state);
 const name=text(recordName,80)||draft.title;
 return {id:id(recordId),name,savedAt:validTime(savedAt),draft};
}
export function validateArchive(value){
 if(!value||value.schema!=='dinner-archive/1'||!Array.isArray(value.records)||value.records.length>MAX_ARCHIVES)throw Error('档案格式不兼容或超过 '+MAX_ARCHIVES+' 份');
 const ids=new Set();
 const records=value.records.map(r=>{
  if(!r||typeof r!=='object')throw Error('档案项无效');
  const rid=id(r.id);if(ids.has(rid))throw Error('档案编号重复');ids.add(rid);
  const name=text(r.name,80);if(!name)throw Error('档案名称不能为空');
  return {id:rid,name,savedAt:validTime(r.savedAt),draft:validateDraft(r.draft)};
 });
 const result={schema:'dinner-archive/1',records};
 if(JSON.stringify(result).length>MAX_ARCHIVE_CHARS)throw Error('档案数据超过本地容量上限（约 100 万字符）');
 return result;
}
export function mergeArchive(current,incoming){
 const existing=validateArchive(current).records,other=validateArchive(incoming).records;
 const map=new Map(existing.map(r=>[r.id,r]));let added=0,duplicate=0,conflict=0;
 for(const r of other){const old=map.get(r.id);if(old){if(JSON.stringify(old)===JSON.stringify(r))duplicate++;else conflict++;continue;}map.set(r.id,r);added++;}
 const archive=validateArchive({schema:'dinner-archive/1',records:[...map.values()]});
 return {archive,added,duplicate,conflict};
}
export function archiveSearch(archive,query=''){
 const v=validateArchive(archive);const q=text(query,100).normalize('NFKC').toLowerCase();
 return v.records.filter(r=>[r.name,r.draft.title,r.savedAt,r.draft.currency,...r.draft.people.map(p=>p.name)].some(x=>x.normalize('NFKC').toLowerCase().includes(q)))
  .sort((a,b)=>b.savedAt.localeCompare(a.savedAt)||a.id.localeCompare(b.id));
}
export function templateFromArchive(record){
 const d=validateDraft(record.draft);
 return {...d,title:d.title.slice(0,70)+' · 新账单',discount:'',service:'',tax:'',expected:'',people:d.people.map(p=>({...p,paid:''})),peerPayments:[]};
}

// Build only the selected participant's statement from freshly calculated data.
// Counterparty names are necessary only for transfers involving this participant.
export function personalStatement(state,personId,{includeItems=true}={}){
 const bill=calculate(state),plan=settlement(state,bill);
 if(plan.status!=='ready')throw Error('请先核对完整账单和餐厅实付金额');
 const person=bill.people.find(p=>p.id===personId),row=plan.rows.find(p=>p.id===personId);
 if(!person||!row)throw Error('请选择有效参与者');
 const safe=x=>String(x).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').trim();
 const lines=['个人对账单 · '+safe(person.name),'币种：'+state.currency,'本人应分摊：'+fmt(person.owed)];
 if(includeItems)lines.push('本人菜品分摊：',...person.items.map(x=>'  '+safe(x.name)+'：'+fmt(x.cents)),'  优惠：'+fmt(-person.discount),'  服务费：'+fmt(person.service),'  税费：'+fmt(person.tax));
 lines.push('本人已向餐厅付：'+fmt(row.paid),'本人朋友间已付：'+fmt(row.sent||0)+' / 已收：'+fmt(row.received||0),row.net>0?'本人待收：'+fmt(row.net):row.net<0?'本人待补：'+fmt(-row.net):'本人账目已平衡');
 const own=t=>t.fromId===personId||t.toId===personId;
 const label=t=>(t.fromId===personId?'付给 '+safe(t.to):'收到 '+safe(t.from))+' '+fmt(t.cents);
 const confirmed=plan.confirmed.filter(own),remaining=plan.transfers.filter(own);
 lines.push('已人工确认（不要重复付）：',...(confirmed.length?confirmed.map(label):['无本人相关确认记录']),'剩余建议（仅供核实）：',...(remaining.length?remaining.map(t=>(t.fromId===personId?'建议付给 '+safe(t.to):'建议向 '+safe(t.from)+' 收取')+' '+fmt(t.cents)):['无需再互相转账']));
 lines.push('此清单为当前本机账本的个人摘要。请核实实际记录和收款人，避免重复支付；工具不发送消息、不发起付款。');
 return lines.join('\n');
}
