const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.document={addEventListener(){}};global.TravelHubModel=require('../assets/journey-model.js');
const {Money}=require('../assets/plan.js'),root=path.join(__dirname,'..');
test('values are read as people write them',()=>{
 for(const [text,value] of [['1.250,50',1250.5],['1250,5',1250.5],['1250.50',1250.5],['1.250',1250],['R$ 80',80],['',0],['abc',null],['-5',null]])assert.equal(Money.read(text),value,text);
});
test('the split never loses a cent and counts who has no account',()=>{
 const people=[{user:'a',name:'Ana'},{user:'b',name:'Bia'},{user:null,name:'Caio'}];
 const sum=Money.split([{estimated_cost:'100.00',is_shared:true,created_by:'a'},{estimated_cost:'30',is_shared:false,created_by:'b'},{estimated_cost:'7',is_shared:false,created_by:'saiu'}],people);
 assert.deepEqual(sum.people.map(person=>person.total),[3334,6333,3333]);
 assert.equal(sum.total,13700);assert.equal(sum.gone,700);
 assert.equal(sum.people.reduce((all,person)=>all+person.total,0)+sum.gone,sum.total);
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
 const people=[{user:'a',name:'Ana'},{user:null,name:'Caio'},{user:null,name:'Duda'}];
 const sum=Money.split([{estimated_cost:'100',is_shared:true,city:'Roma'},{estimated_cost:'10.01',is_shared:true,city:'Nice'}],people,item=>item.city==='Roma'?people:people.slice(0,2));
 assert.deepEqual(sum.people.map(person=>person.total),[3834,3834,3333].map((value,index)=>[3835,3833,3333][index]));
 assert.equal(sum.people.reduce((all,person)=>all+person.total,0),11001);
});
