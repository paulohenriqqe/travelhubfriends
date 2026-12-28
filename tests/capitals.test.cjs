const {test}=require('node:test'),assert=require('node:assert/strict');
global.document={createElement:()=>({getContext:()=>({})}),addEventListener(){}};
const search=require('../assets/city-search.js');Object.assign(global,search,{isBrazilCountry:name=>search.countryIso(name)==='BR'});
const {Capitals}=require('../assets/capitals.js'),CITIES=require('../assets/cities-pt.js');
test('27 capitals, each near the city of the search with the same name',()=>{
 assert.equal(Object.keys(Capitals.ALL).length,27);
 let checked=0;for(const [uf,[name,lat,lng]] of Object.entries(Capitals.ALL)){const row=CITIES.find(item=>item[0]==='BR'&&item[2]===uf&&search.cityKey(item[1])===search.cityKey(name));if(!row)continue;checked++;assert.ok(Math.abs(row[3]-lat)<.3&&Math.abs(row[4]-lng)<.3,name);}
 assert.ok(checked>20,`${checked}`);
});
test('every visited city is lit; the capital of its own UF has the name',()=>{
 const m=(name,status,startDate,...stops)=>({name,status,startDate,locations:stops.map(([city,region,lat=-20,lng=-45])=>({city,region,lat,lng,country:'Brasil'}))});
 const found=[...Capitals.count([m('B','concluida','2025-01-01',['Salvador','BA'],['Campinas','SP']),m('A','concluida','2023-01-01',['sao paulo','SP',null,null]),m('C','planejada','2024-01-01',['Porto Alegre','RS'],['São Paulo','SP']),m('D','cancelada','2022-01-01',['Manaus','AM']),m('E','concluida','2026-01-01',['Salvador','BA'],['Palmas','PR'])]).values()];
 assert.deepEqual(found.map(item=>[item.name,item.uf,item.moments.length,item.next]),[['São Paulo','SP',1,false],['Salvador','BA',2,false],['Campinas','',1,false],['Palmas','',1,false],['Porto Alegre','RS',1,true]]);
});
