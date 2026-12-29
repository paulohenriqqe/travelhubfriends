const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,'assets',file),'utf8');
global.document={addEventListener(){}};global.TravelHubModel=require('../assets/journey-model.js');
global.Holidays=vm.runInThisContext(`${read('holidays.js')};Holidays`);
global.plural=(n,one,many)=>`${n} ${n===1?one:many}`;
const SP={lat:-23.5,lng:-46.6},paris={id:'p',city:'Paris',region:'IDF',country:'França',lat:48.8,lng:2.3,startDate:'2027-06-15',endDate:'2027-06-18'},nice={id:'n',city:'Nice',region:'PAC',country:'França',lat:43.7,lng:7.2,startDate:'2027-06-18',endDate:'2027-06-20'};
let home=SP;let tickets=null;global.Ways={tickets:()=>tickets,homeAt:()=>home,home:()=>home,flat:(a,b)=>Math.hypot(a.lat-b.lat,a.lng-b.lng)*111};
global.Money=require('../assets/money.js');
global.Split=require('../assets/split.js');
const {Plan,Streets}=require('../assets/plan.js'),euro={status:'planejada',startDate:'2027-06-15',endDate:'2027-06-20',locations:[paris,nice]};
const it=(category,item_date,more={})=>({category,item_date,item_time:null,end_date:null,end_time:null,title:category,city:'',address:'',lat:null,lng:null,created_at:'1',...more});
test('each day has its city, and the day of a change is of the next one',()=>{
 const days=Plan.calendar(euro),blocks=Plan.blocks(days);
 assert.equal(days.length,6);assert.deepEqual(days[3].cities,['Paris','Nice']);assert.deepEqual(blocks.map(b=>[b.stay.city,b.days.length,b.leave]),[['Paris',3,'2027-06-18'],['Nice',3,'2027-06-20']]);
 assert.deepEqual(Plan.calendar({locations:[paris]}),[]);
 assert.deepEqual(Plan.calendar({startDate:'2027-01-23',locations:[{city:'Campinas'}]}).map(d=>[d.date,d.stay.city]),[['2027-01-23','Campinas']]);
});
test('what is missing goes away when it is written',()=>{
 const text=list=>Plan.gaps(euro,list,undefined,'2027-01-01').map(g=>g.text);
 assert.deepEqual(text([]).sort(),['Ida para Paris','Onde dormir em Nice, 2 noites','Onde dormir em Paris, 3 noites','Paris para Nice','Volta para casa'].sort());
 assert.deepEqual(text([it('voo','2027-06-14',{end_date:'2027-06-15'}),it('hospedagem','2027-06-15',{end_date:'2027-06-17'}),it('transporte','2027-06-18'),it('voo','2027-06-20')]).sort(),['Onde dormir em Nice, 2 noites','Onde dormir em Paris, 1 noite'].sort());
 const sleep=Plan.gaps(euro,[],undefined,'2027-01-01').find(g=>g.city==='Paris'&&g.nights);assert.deepEqual([sleep.date,sleep.end],['2027-06-15','2027-06-18']);
 assert.equal(Plan.gaps(euro,[],undefined,'2027-01-01').find(g=>g.title==='Ida para Paris').category,'voo');
 assert.deepEqual(Plan.gaps({...euro,status:'concluida'},[]),[]);assert.deepEqual(Plan.gaps({...euro,endDate:euro.startDate},[],undefined,'2027-01-01'),[]);
 assert.ok(Plan.gaps(euro,[],undefined,'2027-06-19').every(g=>g.date>='2027-06-19'));
 home=paris;assert.deepEqual(Plan.gaps({...euro,endDate:'2027-06-18',locations:[paris]},[],undefined,'2027-01-01'),[]);home=SP;
});
test('the day is in order, and a stay shows its way out',()=>{
 const list=[it('hospedagem','2027-06-15',{end_date:'2027-06-18',end_time:'11:00:00',title:'Hotel'}),it('passeio','2027-06-18',{title:'Livre'}),it('restaurante','2027-06-18',{item_time:'20:00:00',title:'Jantar'}),it('transporte','2027-06-18',{item_time:'09:00:00',title:'Trem'})];
 assert.deepEqual(Plan.dayList(list,'2027-06-18').map(e=>(e.ends?'fim ':'')+e.item.title),['Trem','fim Hotel','Jantar','Livre']);
 assert.equal(Plan.dayList(list,'2027-06-16').length,0);
});
test('the route of the day needs two places',()=>{
 assert.equal(Streets.route([it('passeio','',{address:'Louvre',city:'Paris'})]),'');
 const url=new URL(Streets.route([it('passeio','',{address:'Louvre',city:'Paris'}),it('passeio','',{lat:1,lng:2}),it('passeio','',{address:'Torre',city:'Paris'})]));
 assert.deepEqual([url.searchParams.get('origin'),url.searchParams.get('waypoints'),url.searchParams.get('destination')],['Louvre, Paris','1,2','Torre, Paris']);
});

test('a line says the hour and the kind by itself',()=>{
 const said=(text)=>{const u=Plan.understand(text);return[u.title,u.time,u.category]};
 assert.deepEqual(said('Jantar 20h no mercado'),['Jantar no mercado','20:00','restaurante']);assert.deepEqual(said('Louvre às 9h30'),['Louvre','09:30','']);assert.deepEqual(said('10:15 Trem para Nice'),['Trem para Nice','10:15','transporte']);
 assert.deepEqual(said('Hotel do Lago'),['Hotel do Lago','','hospedagem']);assert.deepEqual(said('Museu dos 100 anos'),['Museu dos 100 anos','','passeio']);assert.deepEqual(said('Passeio de barco 14h'),['Passeio de barco','14:00','passeio']);assert.deepEqual(said('Barra da Tijuca'),['Barra da Tijuca','','']);assert.deepEqual(said('Almoço em Belém'),['Almoço em Belém','','restaurante']);assert.deepEqual(said('Ver o show'),['Ver o show','','evento']);assert.deepEqual(said('20h'),['20h','20:00','']);
});

test('with the way said, each ticket has its name and the car needs none',()=>{
 const {Ways}=require('../assets/ways.js');global.isBrazilCountry=c=>c==='Brasil';global.newestFirst=()=>0;global.Social={owns:()=>true};global.Journeys={records:()=>[]};global.Cache={read:()=>null};
 const at=(city,lat,lng,country='Brasil')=>({city,region:'',country,lat,lng}),mogi=at('Mogi',-22.37,-46.94),sp=at('São Paulo',-23.55,-46.64);
 const euro={id:'e',name:'Euro',tags:[],status:'planejada',startDate:'2027-06-15',endDate:'2027-06-20',locations:[{...at('Madrid',40.4,-3.7,'Espanha'),id:'m',connection:true},{...paris,startDate:'2027-06-15',endDate:'2027-06-17'},{...nice,startDate:'2027-06-18',endDate:'2027-06-20'}],
  ways:{start:mogi,in:{m:{way:'plane',via:[{...sp,way:'car'}]},n:{way:'car'}},back:{way:'car',via:[{...sp,way:'plane'}]},end:mogi}};
 tickets=Ways.tickets(euro);
 const moves=Plan.gaps(euro,[]).filter(gap=>!gap.nights);
 assert.deepEqual(moves.map(gap=>[gap.date,gap.text,gap.title,gap.category]),[['2027-06-15','São Paulo para Paris, por Madrid','São Paulo para Paris','voo'],['2027-06-20','Nice para São Paulo','Nice para São Paulo','voo']]);
 assert.equal(Plan.gaps(euro,[{category:'voo',item_date:'2027-06-14',end_date:'2027-06-15'}]).filter(gap=>!gap.nights).length,1);
 assert.equal(Ways.tickets({...euro,ways:undefined}),null);tickets=null;
});
