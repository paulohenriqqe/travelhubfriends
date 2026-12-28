const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
/* The screens share one page: the files are read in it, in the order of index.html, without drawing anything. */
const read=name=>fs.readFileSync(path.join(__dirname,'../assets',name),'utf8'),context=vm.createContext({Intl,console,records:[]});
vm.runInContext(['journey-model.js','cities-pt.js','city-search.js','app.js'].map(read).join('\n')+'\nconst Journeys={records:()=>records};globalThis.build=buildPlaces;',context);
const stop=(id,city,region,country,more={})=>({id,city,region,country,lat:1,lng:1,...more});
const moment=(id,status,startDate,endDate,locations)=>context.TravelHubModel.normalize({id,name:id,status,startDate,endDate,tags:[],artists:[],travelers:[],locations});
test('each moment and each day counts once in a place, also with a connection in the same country',()=>{
 context.records=[
  moment('Natal','concluida','2026-08-30','2026-09-06',[stop('a','Brasília','DF','Brasil',{connection:true}),stop('b','Natal','RN','Brasil',{destinationDays:8})]),
  moment('Rio','concluida','2026-01-10','2026-01-12',[stop('a','Rio de Janeiro','RJ','Brasil')]),
  moment('Euro','planejada','2027-06-15','2027-06-20',[stop('a','Roma','Roma','Itália'),stop('b','Rio de Janeiro','RJ','Brasil')]),
  moment('Não foi','cancelada','2026-03-01','',[stop('a','Rio Branco','AC','Brasil')])];
 const {countries,states,cities}=context.build(),brazil=countries.get('BR');
 assert.deepEqual([brazil.trips.length,brazil.days,brazil.plans.length,brazil.connection],[2,11,1,false]);
 assert.deepEqual([...states.keys()].sort(),['DF','RJ','RN']);
 assert.equal(states.get('DF').connection,true);assert.equal(states.get('DF').days,0);
 assert.deepEqual([countries.get('IT').trips.length,countries.get('IT').plans.length],[0,1]);
 assert.equal(cities.get('BR|rn|natal').label,'Natal, RN');assert.equal(cities.get('IT|roma|roma').label,'Roma, Itália');
});
