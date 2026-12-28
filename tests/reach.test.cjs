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
 global.isBrazilCountry=name=>name==='Brasil';global.getPlaceCountryCode=name=>({França:'FR',Itália:'IT'})[name]||'';
 const stop=(country,region='')=>({country,region}),found=Reach.count([{status:'concluida',locations:[stop('Brasil','SP'),stop('França')]},{status:'planejada',locations:[stop('Brasil','SP'),stop('Brasil','RS'),stop('França'),stop('Itália')]},{status:'cancelada',locations:[stop('Brasil','AC')]}]);
 assert.deepEqual([...found.ufs],['SP']);assert.deepEqual([...found.nextUfs],['RS']);assert.deepEqual([...found.countries].sort(),['BR','FR']);assert.deepEqual([...found.nextCountries],['IT']);
 assert.equal(Reach.percent(9,27),'33%');assert.equal(Reach.percent(1,195),'0,5%');
});
