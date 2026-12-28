const {test}=require('node:test'),assert=require('node:assert/strict');
const search=require('../assets/city-search.js');Object.assign(global,search,{isBrazilCountry:name=>search.countryIso(name)==='BR'});global.TravelHubModel=require('../assets/journey-model.js');
global.Ways=require('../assets/ways.js').Ways;global.Globe=require('../assets/globe.js').Globe;global.TripVideo=require('../assets/trip-video.js').TripVideo;const {ShowVideo}=require('../assets/show-video.js');
const at=(city,region,lat,lng)=>({id:city,city,region,country:'Brasil',lat,lng}),home=at('Mogi Guaçu','SP',-22.37,-46.94),camp=at('Campinas','SP',-22.9,-47.06),rio=at('Rio de Janeiro','RJ',-22.9,-43.2),maceio=at('Maceió','AL',-9.65,-35.7),salvador=at('Salvador','BA',-12.97,-38.5),ouro=at('Ouro Preto','MG',-20.38,-43.5),bh=at('Belo Horizonte','MG',-19.92,-43.94);
const m=(id,name,startDate,endDate,locations,more={})=>({id,name,startDate,endDate,locations,tags:[],artists:[],travelers:[],status:'concluida',...more}),told=script=>script.steps.map(s=>s.kind==='stay'?s.to.city:`${s.way}>${s.to.city}`);
test('what was not said is guessed: a cruise sails and moments in a row are one trip',()=>{
 assert.deepEqual(told(TripVideo.plan([m('c','MSC','2025-12-07','',[maceio,salvador]),m('b','Aqui','2025-06-01','',[home]),m('d','Visita','2026-01-10','2026-01-11',[ouro]),m('e','Visita','2026-01-12','',[bh])],home)),
 ['Mogi Guaçu','plane>Maceió','Maceió','ship>Salvador','Salvador','plane>Mogi Guaçu','car>Ouro Preto','Ouro Preto','car>Belo Horizonte','Belo Horizonte','car>Mogi Guaçu']);
});
test('the way said in the moment is followed, and the way back mirrors it until it is said',()=>{
 const via=[{...camp,way:'bus'}],ways={start:home,in:{[rio.id]:{way:'plane',via}}};
 assert.deepEqual(told(TripVideo.plan([m('a','Show','2025-05-01','',[rio],{ways})],home)),['bus>Campinas','plane>Rio de Janeiro','Rio de Janeiro','plane>Campinas','bus>Mogi Guaçu']);
 assert.deepEqual(told(TripVideo.plan([m('a','Show','2025-05-01','',[rio],{ways:{...ways,back:{way:'car',via:[]}}})],home)).slice(-1),['car>Mogi Guaçu']);
 assert.deepEqual(told(TripVideo.plan([m('a','Show','2025-05-01','',[rio],{ways})],home,{brief:true})),['plane>Rio de Janeiro','Rio de Janeiro','plane>Mogi Guaçu']);
 const joined=[m('d','OP','2026-01-10','',[ouro],{ways:{start:home,in:{[ouro.id]:{way:'bus',via:[]}},end:'stay'}}),m('e','BH','2026-01-12','',[bh],{ways:{start:ouro,in:{[bh.id]:{way:'bus',via:[]}},back:{way:'bus',via},end:home}})];
 assert.deepEqual(told(TripVideo.plan(joined,home)),['bus>Ouro Preto','Ouro Preto','bus>Belo Horizonte','Belo Horizonte','bus>Campinas','bus>Mogi Guaçu']);
});
test('many moments still fit, and the model keeps only the ways of the cities that remain',()=>{
 const many=Array.from({length:80},(_,i)=>m(`x${i}`,'X',`2024-${String(1+i%12).padStart(2,'0')}-01`,'',[i%2?rio:maceio]));assert.ok(TripVideo.plan(many,home).length<75);
 const kept=TravelHubModel.normalize(m('a','Show','2025-05-01','',[rio],{ways:{in:{[rio.id]:{way:'bus',via:[]},gone:{way:'car'}}}}));assert.deepEqual(Object.keys(kept.ways.in),[rio.id]);assert.equal('ways' in TravelHubModel.normalize(m('a','Show','2025-05-01','',[rio])),false);
});
test('the camera sees the two ends of a stretch in the middle of the picture',()=>{
 for(const [a,b] of [[home,camp],[camp,maceio],[camp,{lat:40.4,lng:-3.7}]]){const view=Globe.frame([0,.25,.5,.75,1].map(t=>Globe.between(a,b,t)),1080,1920),eye=Globe.lens(view,1080,1920);for(const place of [a,b]){const p=eye.project(Globe.point(place));assert.ok(p.seen&&p.x>150&&p.x<930&&p.y>420&&p.y<1420,JSON.stringify(p));const back=eye.ground(p.x,p.y);assert.ok(Math.abs(back.lat-place.lat)<.01);}}
});
test('the poster of the shows counts who was seen more often',()=>{
 const p=ShowVideo.plan([m('a','X','2025-01-01','',[rio],{artists:['Anitta','Dua Lipa']}),m('b','Y','2024-01-01','',[rio],{artists:['Anitta']}),m('c','Z','2024-01-01','',[rio])]);assert.equal(p.list.length,2);assert.deepEqual(p.artists.map(a=>[a.name,a.count]),[['Anitta',2],['Dua Lipa',1]]);assert.equal(p.steps[0].journey.id,'b');
});
test('without a word, a moment starts where the nearest one did; after the last one, from the chosen city',()=>{
 const said=(id,date,start)=>m(id,id,date,'',[bh],{ways:{start,in:{[bh.id]:{way:'bus',via:[]}},end:start}}),list=[said('a','2023-05-01',camp),said('b','2026-05-01',home)];
 const base=(date)=>Ways.baseOf(m('x','X',date,'',[rio]),list,salvador).city;assert.deepEqual([base('2023-10-11'),base('2026-01-01'),base('2027-01-01')],['Campinas','Mogi Guaçu','Salvador']);
 assert.equal(TripVideo.plan([list[0]],home).home.city,'Campinas');
 const plan=TravelHubModel.normalize(m('p','P','2027-01-01','',[rio],{status:'planejada',unlisted:true}));assert.equal(plan.unlisted,true);assert.equal('unlisted' in TravelHubModel.normalize({...plan,status:'concluida'}),false);
});
test('in the video of all the years a ship still leaves from its port',()=>{
 const santos=at('Santos','SP',-23.96,-46.33),p=TripVideo.plan([m('c','MSC','2025-12-07','',[maceio],{ways:{start:home,in:{[maceio.id]:{way:'ship',via:[{...santos,way:'car'}]}},back:{way:'car',via:[{...santos,way:'ship'}]},end:home}})],home,{brief:true});
 assert.deepEqual(told(p),['car>Santos','ship>Maceió','Maceió','ship>Santos','car>Mogi Guaçu']);
});
test('the way back runs over the way there, and a city written with two positions is one point',()=>{
 const other=[m('a','Show','2025-05-01','',[rio]),m('b','Praia','2025-06-01','',[{...rio,lat:rio.lat+.05,lng:rio.lng-.04}],{ways:{start:home,in:{[rio.id]:{way:'bus',via:[]}},back:{way:'plane',via:[]},end:home}})],rides=TripVideo.plan(other,home).steps.filter(s=>s.kind==='go');
 TripVideo.roads(rides,()=>false);assert.equal(rides.length,4);const [go,back,bus,plane]=rides;assert.equal(go.road,back.road);assert.equal(bus.road,go.road);assert.notEqual(plane.road,go.road);assert.deepEqual(back.line,go.line.slice().reverse());assert.deepEqual([bus.to.lat,bus.to.lng],[rio.lat,rio.lng]);
 for(const p of go.line)assert.ok(Math.abs(Math.hypot(...p)-1)<1e-9);
 const near=(p,q)=>assert.ok(Math.hypot(...p.map((v,i)=>v-q[i]))<1e-9);near(go.line[0],Globe.point(go.from));near(back.line[0],Globe.point(back.from));near(back.line[48],Globe.point(back.to));
});
test('a place behind the Earth is not seen, and one on this side is',()=>{
 const eye=Globe.lens({lat:0,lng:0,high:3},1080,1920);assert.ok(eye.project(Globe.point({lat:10,lng:60})).seen);assert.ok(!eye.project(Globe.point({lat:0,lng:85})).seen);assert.ok(!eye.project(Globe.point({lat:0,lng:180})).seen);assert.ok(eye.project(Globe.point({lat:0,lng:78}).map(v=>v*1.09)).seen);
});
