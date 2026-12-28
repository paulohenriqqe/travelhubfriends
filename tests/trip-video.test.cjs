const {test}=require('node:test'),assert=require('node:assert/strict');
const search=require('../assets/city-search.js');Object.assign(global,search,{isBrazilCountry:name=>search.countryIso(name)==='BR'});
const {TripVideo}=require('../assets/trip-video.js');
const at=(city,region,lat,lng,more={})=>({city,region,country:'Brasil',lat,lng,...more}),home=at('Campinas','SP',-22.9,-47.06),rio=at('Rio de Janeiro','RJ',-22.9,-43.2),maceio=at('Maceió','AL',-9.65,-35.7),salvador=at('Salvador','BA',-12.97,-38.5),ouro=at('Ouro Preto','MG',-20.38,-43.5),bh=at('Belo Horizonte','MG',-19.92,-43.94);
const m=(id,name,startDate,endDate,...locations)=>({id,name,startDate,endDate,locations,tags:[],status:'concluida'});
test('goes and comes back, sails in a cruise, and joins moments that follow each other',()=>{
 const p=TripVideo.plan([m('c','MSC','2025-12-07','2025-12-14',maceio,salvador),m('a','Show','2025-05-01','',rio),m('b','Aqui','2025-06-01','',home),m('d','Visita','2026-01-10','2026-01-11',ouro),m('e','Visita','2026-01-12','',bh)],home,{});
 assert.deepEqual(p.steps.map(s=>[s.kind,s.to.city,s.way||'']),[['go','Rio de Janeiro','car'],['stay','Rio de Janeiro',''],['back','Campinas','car'],['stay','Campinas',''],['go','Maceió','plane'],['stay','Maceió',''],['go','Salvador','ship'],['stay','Salvador',''],['back','Campinas','plane'],['go','Ouro Preto','car'],['stay','Ouro Preto',''],['go','Belo Horizonte','car'],['stay','Belo Horizonte',''],['back','Campinas','car']]);
 assert.equal(p.cities,6);assert.equal(p.ufs,5);assert.equal(TripVideo.plan([m('a','Show','2025-05-01','',rio)],home,{'a|0':'bus'}).steps[2].way,'bus');
});
test('many moments still fit in a minute and places without a position are left out',()=>{
 const many=Array.from({length:80},(_,i)=>m(`x${i}`,'X',`2024-${String(1+i%12).padStart(2,'0')}-01`,'',i%2?rio:maceio));
 assert.ok(TripVideo.plan(many,home).length<60);assert.equal(TripVideo.plan([m('z','Z','2024-01-01','',at('X','SP',null,null))],home).steps.length,0);
});
