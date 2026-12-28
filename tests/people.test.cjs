const {test}=require('node:test'),assert=require('node:assert/strict'),M=require('../assets/journey-model.js');
const stop=(id,city,more={})=>({id,city,country:'Itália',...more}),trip=(locations,travelers=['Ana','Léo'])=>M.normalize({id:'j',name:'Verão',status:'planejada',locations,travelers});
test('old records with the same people in every city mean everyone',()=>{
 const j=trip([stop('1','Roma',{travelers:['Ana','Léo']}),stop('2','Nice',{travelers:[]}),stop('3','Paris',{travelers:['Ana']})]);
 assert.ok(j.locations.every(l=>!l.onlySome && !('travelers' in l)));
});
test('people of one city stay in it and are also in the moment',()=>{
 const j=trip([stop('1','Roma',{onlySome:true,travelers:['Ana','Nina']}),stop('2','Nice'),stop('3','Paris',{onlySome:true,travelers:[]})]);
 assert.deepEqual(j.travelers,['Ana','Léo','Nina']);assert.deepEqual(j.locations[0].travelers,['Ana','Nina']);assert.deepEqual(j.locations[2].travelers,[]);
 assert.deepEqual(M.normalize(j),j);
});
test('naming everyone, a single city and a connection need no list',()=>{
 assert.ok(!trip([stop('1','Roma',{onlySome:true,travelers:['Léo','ana']}),stop('2','Nice')]).locations[0].onlySome);
 assert.ok(!trip([stop('1','Roma',{onlySome:true,travelers:['Ana']})]).locations[0].onlySome);
 assert.ok(!trip([stop('1','Roma',{onlySome:true,travelers:['Ana'],connection:true}),stop('2','Nice'),stop('3','Paris')]).locations[0].onlySome);
});
