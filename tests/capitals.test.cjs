const {test}=require('node:test'),assert=require('node:assert/strict');
global.document={createElement:()=>({getContext:()=>({})}),addEventListener(){}};
const search=require('../assets/city-search.js');Object.assign(global,search,{isBrazilCountry:name=>search.countryIso(name)==='BR'});
const {Capitals}=require('../assets/capitals.js'),CITIES=require('../assets/cities-pt.js');
test('27 capitals, each near the city of the search with the same name',()=>{
 assert.deepEqual(Object.keys(Capitals.ALL).sort(),Object.keys(Capitals.PLACES).sort());assert.equal(Object.keys(Capitals.ALL).length,27);
 let checked=0;for(const [uf,name] of Object.entries(Capitals.ALL)){const row=CITIES.find(item=>item[0]==='BR'&&item[2]===uf&&search.cityKey(item[1])===search.cityKey(name));if(!row)continue;checked++;assert.ok(Math.abs(row[3]-Capitals.PLACES[uf][0])<.3&&Math.abs(row[4]-Capitals.PLACES[uf][1])<.3,name);}
 assert.ok(checked>20,`${checked}`);
});
test('only the capital of its own UF counts, in the order of the first visit',()=>{
 const m=(name,status,startDate,...stops)=>({name,status,startDate,locations:stops.map(([city,region])=>({city,region,country:'Brasil'}))});
 const found=Capitals.count([m('B','concluida','2025-01-01',['Salvador','BA'],['Campinas','SP']),m('A','concluida','2023-01-01',['sao paulo','SP']),m('C','planejada','2024-01-01',['Porto Alegre','RS'],['São Paulo','SP']),m('D','cancelada','2022-01-01',['Manaus','AM']),m('E','concluida','2026-01-01',['Salvador','BA'],['Palmas','PR'])]);
 assert.deepEqual([...found.keys()],['SP','BA','RS']);assert.equal(found.get('BA').moments.length,2);assert.equal(found.get('SP').moments.length,1);assert.equal(found.get('RS').next,true);
});
