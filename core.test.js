import test from 'node:test';
import assert from 'node:assert/strict';
import {money,fmt,integer,validatePeople,allocate,validateItem,calculate,parseReceipt,demoState,validateDraft,csvCell,csvReport,shareText} from './core.js';
const demo=()=>demoState();
test('01 exact amount parsing, Unicode normalization and validation',()=>{assert.equal(money('￥1,234.56'),123456);assert.equal(money('１２．３０'),1230);for(const x of ['1.234','-1','1e4','1,23','1.','  ','9999999999999'])assert.throws(()=>money(x));assert.equal(fmt(3),'0.03');assert.equal(money('',{allowEmpty:true}),0)});
test('02 positive bounded integer quantity and weights',()=>{assert.equal(integer('3'),3);assert.throws(()=>integer(1.5));assert.throws(()=>integer(1000));assert.equal(integer('0',0),0)});
test('03 participant collision and bounds',()=>{assert.throws(()=>validatePeople([{id:'x',name:'a'},{id:'y',name:'Ａ'}]));assert.throws(()=>validatePeople([]));assert.throws(()=>validatePeople([{id:'a',name:'a'},{id:'a',name:'b'}]))});
test('04 deterministic remainder and weighted allocation',()=>{assert.deepEqual(allocate(100,[{id:'a',weight:1},{id:'b',weight:1},{id:'c',weight:1}]),{a:34,b:33,c:33});assert.deepEqual(allocate(101,[{id:'a',weight:2},{id:'b',weight:1}]),{a:67,b:34});assert.throws(()=>allocate(2,[{id:'a',weight:0}]))});
test('05 unit vs receipt line total',()=>{const d=demo();assert.equal(validateItem(d.items[1],d.people).total,2500);d.items[1].mode='total';assert.equal(validateItem(d.items[1],d.people).total,1250)});
test('06 unassigned/unknown people block allocation',()=>{const d=demo();d.items[0].shares={};assert.throws(()=>calculate(d),/请选择/);d.items[0].shares={x:1};assert.throws(()=>calculate(d),/未知/)});
test('07 discount proportion and no negative shares',()=>{const d=demo();d.discount='138';d.service='0';const r=calculate(d);assert.equal(r.total,0);assert.ok(r.people.every(p=>p.owed===0));d.discount='139';assert.throws(()=>calculate(d),/优惠/)});
test('08 service allocation equal vs proportional',()=>{const d=demo();d.service='0.04';d.serviceMode='equal';const r=calculate(d);assert.deepEqual(r.people.map(p=>p.service),[2,1,1]);d.serviceMode='proportional';assert.equal(calculate(d).people.reduce((n,p)=>n+p.service,0),4)});
test('09 tax retained and reconciled',()=>{let d=demo();d.tax='0.01';d.taxMode='equal';let r=calculate(d);assert.equal(r.total,13501);assert.equal(r.people.reduce((n,p)=>n+p.owed,0),13501);assert.deepEqual(r.people.map(p=>p.tax),[1,0,0])});
test('10 full synthetic receipt exact and mismatch detection',()=>{let d=demo();const r=calculate(d);assert.equal(r.total,13500);assert.equal(r.difference,0);d.expected='134.99';assert.equal(calculate(d).difference,1);d.expected='';assert.equal(calculate(d).difference,null)});
test('11 receipt parser treats amount as total and flags unknown lines',()=>{const p=parseReceipt('Fish 86.00\nTea x2 25.00\nDiscount -12.00\nService 9.00\nTotal 108.00\nPaid 108.00\nUnclear');assert.equal(p.rows.length,2);assert.equal(p.rows[1].quantity,2);assert.equal(p.rows[1].mode,'total');assert.equal(p.fees.discount,'12.00');assert.equal(p.fees.expected,'108.00');assert.ok(p.skipped.includes('Unclear'))});
test('12 Chinese lines and negative food row deferred for review',()=>{const p=parseReceipt('酸菜鱼 86.00\n优惠 -12.00\n服务费 9.00\n实付 83.00\n退菜 -3.00');assert.equal(p.rows.length,1);assert.equal(p.fees.expected,'83.00');assert.ok(p.skipped.includes('退菜 -3.00'))});
test('13 draft round-trip retains amounts and weights without trusting extra fields',()=>{const d=demo();d.secret='discard';let round=validateDraft(JSON.parse(JSON.stringify(d)));assert.equal(round.secret,undefined);assert.equal(calculate(round).total,13500);assert.throws(()=>validateDraft({...d,people:[]}))});
test('14 partial draft with empty name/amount is preserved',()=>{const d=demo();d.items[0].name='';d.items[0].amount='';assert.equal(validateDraft(d).items[0].amount,'');assert.throws(()=>calculate(validateDraft(d)))});
test('15 CSV injection protection and quotes',()=>{assert.equal(csvCell('=1+1'),'"\'=1+1"');assert.equal(csvCell('a"b'),'"a""b"');assert.ok(csvReport(demo(),calculate(demo())).startsWith('\ufeff'))});
test('16 privacy-safe share text includes reconciliation',()=>{let d=demo();let r=calculate(d);let t=shareText(d,r,false);assert.match(t,/已与输入的实付金额一致/);assert.ok(!t.includes('招牌酸菜鱼'));assert.ok(shareText(d,r,true).includes('招牌酸菜鱼'))});
test('17 allocation stress conserves exact cents',()=>{for(let c=0;c<1000;c+=7){const v=allocate(c,[{id:'a',weight:3},{id:'b',weight:0},{id:'c',weight:29},{id:'d',weight:11}]);assert.equal(Object.values(v).reduce((n,p)=>n+p,0),c);assert.equal(v.b,0)}});
test('18 zero subtotal prohibits proportional nonzero extras',()=>{const d=demo();d.discount='138';assert.throws(()=>calculate(d),/均分/);d.serviceMode='equal';assert.equal(calculate(d).total,900)});

test('19 reserved object-property IDs and inherited weights rejected',()=>{const d=demo();d.people[0].id='__proto__';assert.throws(()=>validateDraft(d),/编号/);d.people[0].id='constructor';assert.throws(()=>validateDraft(d),/编号/);const good=demo();good.items[0].shares=Object.create({a:999});assert.throws(()=>calculate(good),/请选择/);});
test('20 negative service, tax, total lines stay in review instead of becoming charges',()=>{const p=parseReceipt('Fish 10.00\nService -1.00\nTax -0.50\nTotal -8.00\nDiscount -2.00');assert.equal(p.fees.discount,'2.00');assert.equal(p.fees.service,'');assert.equal(p.fees.tax,'');assert.equal(p.fees.expected,'');assert.equal(p.skipped.length,3)});

test('21 OCR spaced Chinese summary labels recognized instead of duplicating receipts',()=>{const p=parseReceipt('酸菜 鱼 86.00\n小 计 86.00\n优惠 -12.00\n服务 费 9.00\n实 付 83.00');assert.equal(p.rows.length,1);assert.equal(p.rows[0].name,'酸菜鱼');assert.equal(p.fees.service,'9.00');assert.equal(p.fees.expected,'83.00');assert.ok(p.skipped.includes('小 计 86.00'))});

import {settlement,singlePayer,settlementText,validateCandidate,isSimilarCandidate,readDraftEnvelope} from './core.js';
test('22 one payer settlement, receipts reconciled, exact balance',()=>{
 const d=demo();const plan=settlement(d);assert.equal(plan.status,'ready');assert.equal(plan.paidTotal,13500);
 assert.deepEqual(plan.transfers.map(t=>[t.from,t.to,t.cents]),[['小雨','小林',4858],['阿杰','小林',4321]]);
 assert.match(settlementText(d,plan),/小雨 → 小林 48.58/);assert.match(settlementText(d,plan),/不执行付款/);
});
test('23 incomplete zero versus unknown and invalid paid amount does not break bill',()=>{
 const d=demo();d.people[1].paid='';assert.equal(settlement(d).status,'incomplete');assert.equal(calculate(d).total,13500);
 d.people[1].paid='nope';assert.equal(settlement(d).status,'invalid');
 d.people[1].paid='0.00';assert.equal(settlement(d).status,'ready');
});
test('24 prevents settlement before receipt and restaurant payment reconcile',()=>{
 let d=demo();d.expected='';assert.equal(settlement(d).status,'unreconciled');
 d.expected='134.99';assert.equal(settlement(d).status,'receipt-mismatch');
 d.expected='135.00';d.people[0].paid='134.99';assert.equal(settlement(d).status,'underpaid');
 d.people[0].paid='135.01';assert.equal(settlement(d).status,'overpaid');assert.equal(settlement(d).transfers.length,0);
 assert.throws(()=>settlementText(d,settlement(d)));
});
test('25 multiple creditors and deterministic exact cents',()=>{
 const d=demo();d.people[0].paid='80.00';d.people[1].paid='55.00';d.people[2].paid='0.00';
 const p=settlement(d);assert.equal(p.status,'ready');assert.equal(p.transfers.length,2);
 for(const row of p.rows){const got=p.transfers.filter(t=>t.toId===row.id).reduce((s,t)=>s+t.cents,0);const sent=p.transfers.filter(t=>t.fromId===row.id).reduce((s,t)=>s+t.cents,0);assert.equal(row.paid+sent-got,row.owed);}
 assert.deepEqual(p,settlement(d));
});
test('26 no transfers when everyone paid exactly owed, including 0-total bill',()=>{
 let d=demo();d.people.forEach((p,i)=>p.paid=['43.21','43.21','48.58'][i]);assert.deepEqual(settlement(d).transfers,[]);
 d.discount='138';d.service='0';d.expected='0.00';d.people.forEach(p=>p.paid='0');assert.equal(settlement(d).status,'ready');assert.deepEqual(settlement(d).transfers,[]);
});
test('27 quick payer is explicit and validates IDs and totals',()=>{
 const d=demo();d.people=singlePayer(d.people,'b',13500);assert.deepEqual(d.people.map(p=>p.paid),['0.00','135.00','0.00']);assert.equal(settlement(d).status,'ready');
 assert.throws(()=>singlePayer(d.people,'unknown',13500));assert.throws(()=>singlePayer(d.people,'b',-1));
});
test('28 new paid amounts persist, old backup stays unknown and new schema accepted',()=>{
 let d=demo();assert.equal(validateDraft(d).people[0].paid,'135.00');
 const old=JSON.parse(JSON.stringify(d));old.people.forEach(p=>delete p.paid);
 assert.equal(readDraftEnvelope({schema:1,draft:old}).people[0].paid,'');
 assert.equal(readDraftEnvelope({schema:2,draft:d}).people[0].paid,'135.00');assert.deepEqual(readDraftEnvelope({schema:3,draft:d}).peerPayments,[]);assert.throws(()=>readDraftEnvelope({schema:4,draft:d}));
});
test('29 edited candidates validate atomically and similar existing dishes are detected',()=>{
 const r=validateCandidate({name:' 柠檬茶 ',quantity:'2',amount:'２５．００'});assert.deepEqual(r,{name:'柠檬茶',quantity:2,amount:'25.00',mode:'total'});
 assert.throws(()=>validateCandidate({name:'',quantity:1,amount:'1'}));assert.throws(()=>validateCandidate({name:'x',quantity:0,amount:'1'}));assert.throws(()=>validateCandidate({name:'x',quantity:1,amount:'-1'}));
 assert.equal(isSimilarCandidate({name:'柠檬茶',amount:'12.50',quantity:2,mode:'unit'},r),true);
 assert.equal(isSimilarCandidate({name:'柠檬茶',amount:'25',quantity:1,mode:'total'},r),false);
});
test('30 settlement conservation stress across 1000 paid patterns',()=>{
 const d=demo();for(let n=0;n<1000;n++){const a=(n*137)%13501;const b=Math.floor((13500-a)/3);d.people[0].paid=fmt(a);d.people[1].paid=fmt(b);d.people[2].paid=fmt(13500-a-b);const s=settlement(d);assert.equal(s.status,'ready');for(const r of s.rows){const sent=s.transfers.filter(t=>t.fromId===r.id).reduce((x,t)=>x+t.cents,0),got=s.transfers.filter(t=>t.toId===r.id).reduce((x,t)=>x+t.cents,0);assert.equal(r.paid+sent-got,r.owed);}}
});


import {appendPeerPayment,removePeerPayment,validatePeerPayments,personHasPeerPayments,makeArchiveRecord,validateArchive,mergeArchive,archiveSearch,templateFromArchive} from './core.js';
const NOW='2026-12-29T00:00:00.000Z';
const PAYMENT=(fromId,toId,cents,id='peer1')=>({id,fromId,toId,cents,confirmedAt:NOW});
test('31 confirming a suggested actual peer transfer prevents suggesting it again',()=>{
 const d=demo();const plan=settlement(d);d.peerPayments=appendPeerPayment(d,PAYMENT(plan.transfers[0].fromId,plan.transfers[0].toId,plan.transfers[0].cents),{suggestionOnly:true});
 const next=settlement(d);assert.equal(next.confirmed.length,1);assert.equal(next.confirmedTotal,4858);assert.deepEqual(next.transfers.map(t=>[t.fromId,t.toId,t.cents]),[['b','a',4321]]);
 assert.throws(()=>appendPeerPayment(d,PAYMENT('c','a',4858,'dup'),{suggestionOnly:true}),/变化/);assert.match(settlementText(d,next),/不要重复付/);
 d.peerPayments=appendPeerPayment(d,PAYMENT('b','a',4321,'peer2'),{suggestionOnly:true});assert.equal(settlement(d).transfers.length,0);
});
test('32 partial and already-overpaid peer transfers adjust current net exactly',()=>{
 const d=demo();d.peerPayments=appendPeerPayment(d,PAYMENT('b','a',1000));const p=settlement(d);assert.ok(p.transfers.some(t=>t.fromId==='b'&&t.cents===3321));assert.equal(p.rows.find(r=>r.id==='b').net,-3321);
 d.peerPayments=appendPeerPayment(d,PAYMENT('b','a',4000,'peer2'));assert.equal(settlement(d).rows.find(r=>r.id==='b').net,679);
 const s=settlement(d);for(const r of s.rows){const sent=s.transfers.filter(t=>t.fromId===r.id).reduce((x,t)=>x+t.cents,0),got=s.transfers.filter(t=>t.toId===r.id).reduce((x,t)=>x+t.cents,0);assert.equal(r.paid+r.sent-r.received+sent-got,r.owed);}
});
test('33 peer history stays during restaurant mismatch and effective after repair',()=>{
 const d=demo();d.peerPayments=appendPeerPayment(d,PAYMENT('b','a',4321));d.expected='134.99';const mismatch=settlement(d);assert.equal(mismatch.status,'receipt-mismatch');assert.equal(mismatch.confirmed.length,1);assert.equal(mismatch.transfers.length,0);assert.throws(()=>appendPeerPayment(d,PAYMENT('c','a',1000,'peer2')));
 d.expected='135.00';assert.deepEqual(settlement(d).transfers.map(t=>t.cents),[4858]);assert.equal(personHasPeerPayments(d,'a'),true);assert.equal(personHasPeerPayments(d,'c'),false);
});
test('34 peer ledger rejects wrong currency, unknown or same party, bad time, duplicate ID, zero and unsafe values',()=>{
 const d=demo(),valid={...PAYMENT('b','a',1000),currency:'CNY'};
 const check=bad=>assert.throws(()=>validatePeerPayments([bad],d.people,'CNY'));
 check({...valid,currency:'USD'});check({...valid,fromId:'unknown'});check({...valid,toId:'b'});check({...valid,cents:0});check({...valid,cents:1.1});check({...valid,cents:Number.MAX_SAFE_INTEGER});check({...valid,confirmedAt:'2026-02-30T00:00:00.000Z'});
 assert.throws(()=>validatePeerPayments([valid,valid],d.people,'CNY'));d.peerPayments=[valid];assert.throws(()=>validateDraft({...d,currency:'USD'}));assert.deepEqual(removePeerPayment(d,'peer1'),[]);assert.throws(()=>removePeerPayment(d,'fake'));
});
test('35 schema 3 retains validated ledger, old schemas disregard stray peer history',()=>{
 const d=demo();d.peerPayments=appendPeerPayment(d,PAYMENT('b','a',1000));assert.equal(readDraftEnvelope({schema:3,draft:d}).peerPayments[0].cents,1000);assert.deepEqual(readDraftEnvelope({schema:2,draft:d}).peerPayments,[]);
 const snapshot=makeArchiveRecord(d,'演示档案','snapshot1',NOW);d.people[0].name='changed';d.peerPayments[0].cents=1;assert.equal(snapshot.draft.people[0].name,'小林');assert.equal(snapshot.draft.peerPayments[0].cents,1000);
});
const archive=records=>({schema:'dinner-archive/1',records});
test('36 archive creation deep-copy/title/date validation and search',()=>{
 const d=demo();const r=makeArchiveRecord(d,' 周末聚会 ','r1',NOW);const r2=makeArchiveRecord({...d,title:'美元演示',currency:'USD'},'工作午餐','r2','2026-12-29T01:00:00.000Z');
 assert.equal(r.name,'周末聚会');assert.deepEqual(archiveSearch(archive([r,r2]),'').map(x=>x.id),['r2','r1']);assert.deepEqual(archiveSearch(archive([r,r2]),'工作').map(x=>x.id),['r2']);
 assert.equal(archiveSearch(archive([r,r2]),'小林').length,2);assert.throws(()=>makeArchiveRecord(d,'测试','constructor',NOW));assert.throws(()=>validateArchive(archive([{...r,savedAt:'bad'}])));
});
test('37 merge archive preserves same-ID conflicts and identical records, adds only new records',()=>{
 const d=demo(),r1=makeArchiveRecord(d,'same','r1',NOW),r2=makeArchiveRecord(d,'new','r2',NOW),r3=makeArchiveRecord(d,'conflict','r3',NOW);
 const original=archive([r1,r3]);const incoming=archive([r1,r2,{...r3,name:'overwrite?'}]);const m=mergeArchive(original,incoming);
 assert.equal(m.added,1);assert.equal(m.duplicate,1);assert.equal(m.conflict,1);assert.equal(m.archive.records.find(x=>x.id==='r3').name,'conflict');assert.equal(original.records.length,2);
});
test('38 archive import atomic limits and invalid/duplicate records',()=>{
 const d=demo(),r=makeArchiveRecord(d,'demo','r',NOW);assert.throws(()=>validateArchive({schema:'other',records:[r]}));assert.throws(()=>validateArchive(archive([r,r])));
 const all=Array.from({length:60},(_,i)=>({...r,id:'r'+i}));assert.throws(()=>mergeArchive(archive(all),archive([{...r,id:'extra'}])),/60/);
 const bad={...r,draft:{...d,peerPayments:[{...PAYMENT('b','a',1000),currency:'USD'}]}};assert.throws(()=>mergeArchive(archive([r]),archive([{...bad,id:'r2'}])));
});
test('39 copied archive becomes new bill with no prior settlement data or fees',()=>{
 const d=demo();d.peerPayments=appendPeerPayment(d,PAYMENT('b','a',1000));const r=makeArchiveRecord(d,'demo','r',NOW),copy=templateFromArchive(r);
 assert.match(copy.title,/新账单/);assert.equal(copy.items.length,4);assert.deepEqual(copy.items,d.items);assert.equal(copy.expected,'');assert.equal(copy.discount,'');assert.equal(copy.service,'');assert.deepEqual(copy.peerPayments,[]);assert.ok(copy.people.every(p=>p.paid===''));assert.equal(r.draft.peerPayments.length,1);
});
test('40 settlement with confirmed peers conserves exact net across 1000 varied histories',()=>{
 const d=demo();
 for(let i=1;i<=1000;i++){d.peerPayments=[];d.peerPayments=appendPeerPayment(d,PAYMENT(i%2?'b':'c','a',(i*57)%10000+1));const plan=settlement(d);assert.equal(plan.status,'ready');for(const r of plan.rows){const out=plan.transfers.filter(t=>t.fromId===r.id).reduce((n,t)=>n+t.cents,0);const inc=plan.transfers.filter(t=>t.toId===r.id).reduce((n,t)=>n+t.cents,0);assert.equal(r.paid+r.sent-r.received+out-inc,r.owed);}}
});

import {personalStatement} from './core.js';
import {encryptArchive,decryptArchive,isEncryptedArchive} from './backup.js';
test('41 personal statement excludes unrelated dishes, peers, aggregate data and raw identifiers',()=>{
 const d=demo(),s=personalStatement(d,'b');
 assert.match(s,/阿杰/);assert.match(s,/本人应分摊：43.21/);assert.match(s,/建议付给 小林 43.21/);
 for(const forbidden of ['小雨','鲜榨果汁','135.00','48.58','周末小聚','i1'])assert.ok(!s.includes(forbidden),forbidden);
 assert.doesNotMatch(personalStatement(d,'b',{includeItems:false}),/酸菜鱼|优惠：/);
 assert.throws(()=>personalStatement(d,'nobody'));d.people[0].paid='';assert.throws(()=>personalStatement(d,'b'),/核对/);
});
test('42 personal statement reflects only own confirmed and remaining transactions',()=>{
 const d=demo();d.peerPayments=[{id:'paid-c',fromId:'c',toId:'a',cents:4858,currency:'CNY',confirmedAt:'2026-12-28T00:00:00.000Z'},{id:'paid-b',fromId:'b',toId:'a',cents:1000,currency:'CNY',confirmedAt:'2026-12-28T00:01:00.000Z'}];
 const s=personalStatement(d,'b');assert.match(s,/付给 小林 10.00/);assert.match(s,/建议付给 小林 33.21/);assert.doesNotMatch(s,/小雨|48.58|paid-b/);
 const c=personalStatement(d,'c');assert.match(c,/本人账目已平衡/);assert.match(c,/无需再互相转账/);assert.doesNotMatch(c,/阿杰|33.21/);
});
test('43 personal statement neutralizes injected control characters',()=>{
 const d=demo();d.people[0].name='小林\n伪记录';d.items[0].name='鱼\u202e隐藏';const s=personalStatement(d,'b');assert.match(s,/小林 伪记录/);assert.match(s,/鱼 隐藏/);assert.doesNotMatch(s,/小林\n伪记录|\u202e/);
});
const encryptionFixture=()=>({schema:'dinner-archive/1',records:[{id:'snapshot-1',name:'虚构私密账单',savedAt:'2026-12-28T00:00:00.000Z',draft:validateDraft(demo())}]});
const password='示例密码 · 12 words! not real';
test('44 encrypted local archive round trip, randomized salt/IV and no plaintext metadata',async()=>{
 const source=encryptionFixture(),one=await encryptArchive(source,password),two=await encryptArchive(source,password);
 assert.ok(isEncryptedArchive(one));assert.notEqual(one.salt,two.salt);assert.notEqual(one.iv,two.iv);assert.notEqual(one.data,two.data);assert.equal(one.iterations,600000);
 assert.doesNotMatch(JSON.stringify(one),/小林|135.00|虚构私密账单|示例密码/);assert.deepEqual(await decryptArchive(one,password),source);
});
test('45 encrypted backup rejects wrong password, mutated ciphertext/IV and unsupported parameters',async()=>{
 const one=await encryptArchive(encryptionFixture(),password);
 await assert.rejects(decryptArchive(one,'a different password!'),/密码不正确/);
 const flip=s=>(s[0]==='A'?'B':'A')+s.slice(1);
 await assert.rejects(decryptArchive({...one,data:flip(one.data)},password),/密码不正确/);
 await assert.rejects(decryptArchive({...one,iv:flip(one.iv)},password),/密码不正确/);
 await assert.rejects(decryptArchive({...one,iterations:1},password),/参数/);
 await assert.rejects(decryptArchive({...one,salt:'AAAA'},password),/格式/);
 await assert.rejects(decryptArchive({...one,data:'===='},password),/编码/);
 await assert.rejects(encryptArchive(encryptionFixture(),'short'),/12/);
});
test('46 encrypted backup remains compatible with previously validated draft and archive schema',async()=>{
 const v3=encryptionFixture();const v2=structuredClone(v3);delete v2.records[0].draft.peerPayments;const enc=await encryptArchive(v2,password);
 assert.deepEqual(await decryptArchive(enc,password),v3);
 await assert.rejects(encryptArchive({schema:'dinner-archive/1',records:[v3.records[0],v3.records[0]]},password),/编号重复/);
});
