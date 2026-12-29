const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.document={addEventListener(){}};global.TravelHubModel=require('../assets/journey-model.js');
const Money=require('../assets/money.js'),Split=require('../assets/split.js'),root=path.join(__dirname,'..');
test('values are read as people write them',()=>{
 for(const [text,value] of [['1.250,50',1250.5],['1250,5',1250.5],['1250.50',1250.5],['1.250',1250],['R$ 80',80],['',0],['abc',null],['-5',null]])assert.equal(Money.read(text),value,text);
});
global.Money=Money;
const three=[{user:'a',person:'',name:'Ana'},{user:'b',person:'nb',name:'Bia'},{user:null,person:'nc',name:'Caio'}],all=()=>three;
test('the split never loses a cent and counts who has no account',()=>{
 const own=item=>item.is_shared===false?three.filter(person=>person.user===item.created_by):three;
 const sum=Split.sums([{estimated_cost:'100.00'},{estimated_cost:'30',is_shared:false,created_by:'b'},{estimated_cost:'7',is_shared:false,created_by:'saiu'}],three,own);
 assert.deepEqual(sum.people.map(person=>person.share),[3334,6333,3333]);assert.deepEqual([sum.total,sum.lost,sum.done],[13700,700,0]);
 assert.ok(sum.people.every(person=>person.balance===0));assert.deepEqual(Split.transfers(sum.people),[]);
});
const flat=sum=>Split.transfers(sum.people).map(one=>[one.from.name,one.to.name,one.cents]);
test('who paid receives from the others, and one payment cancels another',()=>{
 let sum=Split.sums([{estimated_cost:90,paid_by:'a'}],three,all);assert.deepEqual(flat(sum),[['Bia','Ana',3000],['Caio','Ana',3000]]);
 sum=Split.sums([{estimated_cost:90,paid_by:'a'},{estimated_cost:60,paid_by:'nb'}],three,all);assert.deepEqual(flat(sum),[['Caio','Ana',4000],['Caio','Bia',1000]]);
 // The account and the fixed name are the same person.
 assert.deepEqual(flat(Split.sums([{estimated_cost:90,paid_by:'b'}],three,all)),[['Ana','Bia',3000],['Caio','Bia',3000]]);
 sum=Split.sums([{estimated_cost:'10691.52',paid_by:'cada'}],three,all);assert.deepEqual(flat(sum),[]);assert.deepEqual(sum.people.map(one=>[one.share,one.paid]),[[356384,356384],[356384,356384],[356384,356384]]);
});
test('by parts or by value, each one has the own weight',()=>{
 const by=shares=>Split.sums([{estimated_cost:'100.01',paid_by:'a',shares}],three,item=>three.filter(one=>Object.keys(item.shares).some(id=>Split.is(one,id)))).people.map(one=>one.share);
 assert.deepEqual(by({a:2,nb:1,nc:1}),[5001,2500,2500]);assert.deepEqual(by({nb:40.01,nc:60}),[0,4001,6000]);assert.deepEqual(by({b:1}),[0,10001,0]);
 assert.equal(Money.turn(100,'VND','BRL'),0);assert.equal(Money.turn(100,'XXX','BRL'),0);
});
test('a payment between two people is not a cost, and closes the debt',()=>{
 const items=[{estimated_cost:90,paid_by:'a'}],sum=Split.sums(items,three,all,[{estimated_cost:30,paid_by:'nb',paid_to:'a'},{estimated_cost:10,paid_by:'nc',paid_to:'a'}]);
 assert.equal(sum.total,9000);assert.deepEqual(flat(sum),[['Caio','Ana',2000]]);
 // Who left the moment and paid is still counted.
 const left=Split.sums(items,three,all,[{estimated_cost:30,paid_by:'saiu',paid_to:'a'}]).people;assert.deepEqual([left.length,left[3].name,left[3].balance],[4,'Quem saiu',3000]);
});
test('the rate written by the group counts before the one of the day',()=>{
 Money.own={EUR:7};assert.equal(Money.of({estimated_cost:10,currency:'EUR'},'BRL'),7000);assert.equal(Money.turn(7000,'BRL','EUR'),1000);
 assert.equal(Money.of({estimated_cost:10,currency:'EUR',paid_rate:6},'BRL'),6000);Money.own={};
 assert.deepEqual([Money.hear('6,35'),Money.hear('6.0478'),Money.hear('0'),Money.hear('seis')],[6.35,6.0478,null,null]);
});
test('a debt stays in the rate of its day, and always adds up to zero',()=>{
 const item={estimated_cost:100,currency:'EUR',paid_by:'a',paid_rate:6},was=Money.rates;
 const before=Split.sums([item],three,all).people.map(one=>one.balance);Money.rates={...was,BRL:9};assert.deepEqual(Split.sums([item],three,all).people.map(one=>one.balance),before);Money.rates=was;assert.deepEqual(before,[40000,-20000,-20000]);
 let seed=7;const next=n=>(seed=seed*16807%2147483647)%n;
 for(let round=0;round<300;round++){
  const items=Array.from({length:1+next(12)},()=>({estimated_cost:next(99999)/100,currency:['BRL','EUR','USD'][next(3)],paid_by:['','cada','a','nb','nc'][next(5)],paid_rate:5+next(200)/100,who:three.filter(()=>next(3))})),sum=Split.sums(items,three,item=>item.who);
  assert.equal(sum.people.reduce((total,one)=>total+one.balance,0),0);assert.equal(sum.people.reduce((total,one)=>total+one.share,0)+sum.lost,sum.total);
  const left=new Map(sum.people.map(one=>[one.name,one.balance])),list=Split.transfers(sum.people);list.forEach(one=>{left.set(one.from.name,left.get(one.from.name)+one.cents);left.set(one.to.name,left.get(one.to.name)-one.cents);});
  assert.ok([...left.values()].every(value=>Math.abs(value)<Split.SMALL*3),JSON.stringify([...left]));assert.ok(list.length<three.length);
 }
});
test('no secret key, no sheet address and nothing of TravelHub is written',()=>{
 const files=['config.js','index.html','sw.js',...fs.readdirSync(path.join(root,'assets')).map(name=>`assets/${name}`)].map(name=>fs.readFileSync(path.join(root,name),'utf8')).join('\n');
 assert.doesNotMatch(files.replace(/\(sb_secret_\.\.\.\)/,''),/sb_secret_|script\.google\.com|docs\.google\.com/);
 assert.doesNotMatch(files,/setItem\(['"`]travelhub/);
});
test('every file of the page is kept for offline use',()=>{
 const page=fs.readFileSync(path.join(root,'index.html'),'utf8'),worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
 for(const [,file] of page.matchAll(/(?:src|href)="((?:assets|icons)\/[^"]+|config\.js|manifest\.json)"/g))assert.ok(worker.includes(`'${file}'`),file);
});
test('a cost of one part is only of who was there, without losing a cent',()=>{
 const sum=Split.sums([{estimated_cost:'100',city:'Roma'},{estimated_cost:'10.01',city:'Nice'}],three,item=>item.city==='Roma'?three:three.slice(0,2));
 assert.deepEqual(sum.people.map(person=>person.share),[3835,3833,3333]);assert.equal(sum.people.reduce((all,person)=>all+person.share,0),11001);
});
