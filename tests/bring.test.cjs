const {test}=require('node:test'),assert=require('node:assert/strict');
global.TravelHubModel=require('../assets/journey-model.js');global.escapeHtml=text=>text;global.Journeys={today:()=>'2026-12-29'};
global.state={ibgeUFs:[{sigla:'PR',nome:'Paraná'},{sigla:'SP',nome:'São Paulo'},{sigla:'BA',nome:'Bahia'}]};
const Bring=require('../assets/bring.js'),model=Bring.PROMPT.slice(Bring.PROMPT.indexOf('MODELO'));
test('the example of the prompt is read by the app, also with words and marks around it',()=>{
 const data=Bring.parse(`Aqui está:\n\`\`\`json\n${model.slice(6,model.indexOf('Agora leia'))}\n\`\`\`\nPronto!`);assert.ok(Bring.is(data));
 const [show,trip]=data.momentos.map(Bring.row);
 assert.deepEqual([show.name,show.start,show.cities[0].uf,show.go],['Show em Curitiba','2024-05-18','PR',undefined]);
 assert.deepEqual([trip.cities.length,trip.cities[1].country,trip.go,trip.from.uf,trip.people],[2,'Portugal','plane','SP',['Bia','Caio']]);
 const [hotel,castle]=data.momentos[1].roteiro.map(Bring.item);
 assert.deepEqual([hotel.category,hotel.end_date,hotel.currency,hotel.estimated_cost,hotel.booked],['hospedagem','2025-07-08','EUR',540,true]);
 assert.deepEqual([castle.category,castle.item_time,castle.end_date],['passeio','10:00',null]);
});
test('what is required is said in words, and the rest may be missing',()=>{
 assert.equal(Bring.row({nome:'Um dia talvez'}).cities.length,0);
 assert.equal(Bring.row({nome:'Curitiba',inicio:'2024-01-02',cidades:[{cidade:'Curitiba',uf:'paraná'}]}).cities[0].uf,'PR');
 assert.throws(()=>Bring.row({inicio:'2024-01-02'}),/nome/);
 assert.throws(()=>Bring.row({nome:'Já foi',inicio:'2024-01-02'}),/pelo menos uma cidade/);
 assert.throws(()=>Bring.row({nome:'Só ano',inicio:'2024',cidades:[{cidade:'Salvador',uf:'BA'}]}),/Data inválida/);
 assert.throws(()=>Bring.row({nome:'A pé',ida:'a pé'}),/transporte/);
 assert.throws(()=>Bring.item({titulo:'Jantar',moeda:'reais'}),/moeda/);assert.throws(()=>Bring.item({data:'2024-01-02'}),/título/);
 assert.equal(Bring.parse('não consegui'),null);assert.equal(Bring.is({journeys:[]}),false);
});
