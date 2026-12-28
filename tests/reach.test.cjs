const {test}=require('node:test'),assert=require('node:assert/strict');
global.document={addEventListener(){}};
const {Reach}=require('../assets/reach.js');
test('27 UFs, each in its own place, and 195 countries without repeating',()=>{
 assert.equal(Object.keys(Reach.UFS).length,27);assert.equal(new Set(Object.values(Reach.UFS).map(String)).size,27);
 assert.equal(Reach.COUNTRIES.size,195);
 const each={};for(const name of Reach.COUNTRIES.values())each[name]=(each[name]||0)+1;
 assert.deepEqual(each,{Américas:35,Europa:44,África:54,Ásia:48,Oceania:14});
});
test('a place already lived is not counted again as ahead',()=>{
 const {countryIso}=require('../assets/city-search.js');global.countryIso=countryIso;global.isBrazilCountry=name=>countryIso(name)==='BR';
 const stop=(country,region='')=>({country,region}),found=Reach.count([{status:'concluida',locations:[stop('Brasil','SP'),stop('França')]},{status:'planejada',locations:[stop('Brasil','SP'),stop('Brasil','RS'),stop('França'),stop('Itália')]},{status:'cancelada',locations:[stop('Brasil','AC')]}]);
 assert.deepEqual([...found.ufs],['SP']);assert.deepEqual([...found.nextUfs],['RS']);assert.deepEqual([...found.countries].sort(),['BR','FR']);assert.deepEqual([...found.nextCountries],['IT']);
 assert.equal(Reach.percent(9,27),'33%');assert.equal(Reach.percent(1,195),'0,5%');
});
test('one name for each country, and every way of writing it finds the same one',()=>{
 const {countryIso,countryName,learnCountry}=require('../assets/city-search.js');
 for(const iso of Reach.COUNTRIES.keys())assert.equal(countryIso(countryName(iso)),iso,iso);
 assert.deepEqual(['Holanda','Países Baixos','EUA','Estados Unidos','Tchéquia','República Tcheca','Inglaterra','',undefined].map(countryIso),['NL','NL','US','US','CZ','CZ','GB','BR','BR']);
 assert.equal(countryIso('Atlântida'),'');learnCountry('Netherlands','NL');assert.equal(countryIso('netherlands'),'NL');
});
