/* A whole history at once: the person asks any AI to turn notes, spreadsheets and messages into one file, and the app reads it.
   The prompt and the reader stay together: what one asks for is what the other understands. */
const Bring = (() => {
  const { key, date } = TravelHubModel, esc = escapeHtml, $ = id => document.getElementById(id);
  const PROMPT = `Você vai montar a minha base de momentos (viagens, shows, passeios) para eu subir no app Miliarium.

COMO TRABALHAR
1. Leia tudo o que eu colar ou anexar: planilhas, conversas, reservas, listas, anotações.
2. Antes de montar, pergunte só o que for obrigatório e estiver faltando. Junte as dúvidas em uma lista curta.
3. Nunca invente data, cidade, pessoa ou valor. O que eu não disser fica de fora.
4. No fim, responda só com o JSON, em um bloco de código, sem comentários. Se puder criar arquivos, salve como momentos.json.

O QUE É OBRIGATÓRIO
- "nome": sempre.
- "inicio" e pelo menos uma cidade: em tudo o que já aconteceu. No que ainda vai acontecer, podem faltar.
- "uf" em toda cidade do Brasil (sigla de 2 letras) ou "pais" em toda cidade de fora (nome em português).
Sem isso o momento não entra. Todo o resto é opcional: se não souber, não escreva o campo.

CAMPOS DE CADA MOMENTO
- nome: curto, como eu chamaria. Ex.: "Carnaval em Salvador".
- inicio, fim: AAAA-MM-DD. Momento de um dia só não precisa de fim.
- cidades: lista na ordem em que foram visitadas. Em cada uma: cidade; uf ou pais; de e ate (AAAA-MM-DD, dentro do momento); dias (número inteiro, se não souber as datas); conexao: true quando foi só passagem ou escala.
- pessoas: lista de nomes, sem o meu. Escreva a mesma pessoa sempre igual.
- tags: o tipo de momento. Use poucas e repita as mesmas. Ex.: "Praia", "Show", "Família".
- artistas: só quem eu vi ao vivo.
- saida: de onde saí, com cidade e uf (ou pais).
- ida, volta: "carro", "onibus", "trem", "aviao" ou "navio".
- notas: texto livre, até 1000 letras.
- roteiro: lista do que teve ou vai ter. Em cada item: titulo (obrigatório); tipo ("passeio", "restaurante", "evento", "hospedagem", "voo", "transporte" ou "custo"); data (AAAA-MM-DD); hora (HH:MM, só junto com a data); ate (dia da saída do hotel ou da chegada); cidade; valor (número, total do grupo); moeda (sigla de 3 letras, BRL se não disser); reservado (true ou false); notas.

REGRAS
- Um momento por viagem ou evento. Duas idas à mesma cidade em datas diferentes são dois momentos.
- Várias cidades na mesma viagem ficam em um momento só.
- Não repita momentos.
- Só o ano ou só o mês não serve como data: me pergunte o dia, ou deixe o momento em uma lista à parte, fora do JSON.

MODELO
{
  "momentos": [
    {
      "nome": "Show em Curitiba",
      "inicio": "2024-05-18",
      "cidades": [{ "cidade": "Curitiba", "uf": "PR" }]
    },
    {
      "nome": "Férias em Portugal",
      "inicio": "2025-07-03",
      "fim": "2025-07-12",
      "saida": { "cidade": "São Paulo", "uf": "SP" },
      "ida": "aviao",
      "volta": "aviao",
      "cidades": [
        { "cidade": "Lisboa", "pais": "Portugal", "de": "2025-07-03", "ate": "2025-07-08" },
        { "cidade": "Porto", "pais": "Portugal", "de": "2025-07-08", "ate": "2025-07-12" }
      ],
      "pessoas": ["Bia", "Caio"],
      "tags": ["Férias"],
      "roteiro": [
        { "titulo": "Hotel no centro", "tipo": "hospedagem", "data": "2025-07-03", "ate": "2025-07-08", "cidade": "Lisboa", "valor": 540, "moeda": "EUR", "reservado": true },
        { "titulo": "Castelo de São Jorge", "tipo": "passeio", "data": "2025-07-04", "hora": "10:00", "cidade": "Lisboa" }
      ]
    }
  ]
}

Agora leia o que vou mandar a seguir.`;

  const VEHICLES = { carro: 'car', onibus: 'bus', trem: 'train-front', aviao: 'plane', voo: 'plane', navio: 'ship', barco: 'ship' };
  const TYPES = { passeio: 'passeio', restaurante: 'restaurante', comida: 'restaurante', evento: 'evento', show: 'evento', hospedagem: 'hospedagem', hotel: 'hospedagem', voo: 'voo', transporte: 'transporte', custo: 'custo' };
  const listOf = value => value == null ? [] : Array.isArray(value) ? value : [value], cut = (value, most) => String(value ?? '').trim().slice(0, most);
  const momentsOf = data => Array.isArray(data) ? data : Array.isArray(data?.momentos) ? data.momentos : null;
  const is = data => Boolean(momentsOf(data)?.length);
  /* The answer of an AI may come with words around it: only the part between the first and the last bracket counts. */
  function parse(text) {
    const starts = ['{', '['].map(mark => text.indexOf(mark)).filter(at => at >= 0), end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    if (!starts.length) return null;
    const body = text.slice(Math.min(...starts), end + 1);
    // Some apps turn the straight quotes into curly ones when the text is copied.
    for (const one of [body, body.replace(/[\u201C\u201D]/g, '"')]) try { return JSON.parse(one); } catch {}
    return null;
  }
  /* "SP", "sp" and "São Paulo" are the same UF. */
  const ufOf = value => { const text = key(value); return text ? state.ibgeUFs.find(uf => [key(uf.sigla), key(uf.nome)].includes(text))?.sigla || String(value).trim().toUpperCase() : ''; };
  const placeOf = one => { const home = one.pais && key(one.pais) !== 'brasil'; return { city: cut(one.cidade, 120), ...(home ? { country: String(one.pais).trim() } : one.uf ? { uf: ufOf(one.uf) } : {}) }; };
  function vehicle(value, name) { if (!value) return undefined; const found = VEHICLES[key(value)]; if (!found) throw new Error(`não conheço o transporte “${name}”.`); return found; }
  /* One moment of the file, as Feed asks for it. */
  function row(raw) {
    if (!cut(raw?.nome, 200)) throw new Error('falta o nome.');
    const past = raw.inicio && date(raw.fim || raw.inicio) < Journeys.today();
    if (!raw.inicio && raw.fim) throw new Error('falta a data de início.');
    if (past && !listOf(raw.cidades).length) throw new Error('já aconteceu, então precisa de pelo menos uma cidade.');
    return {
      name: cut(raw.nome, 200), start: raw.inicio || '', end: raw.fim || '', people: listOf(raw.pessoas), tags: listOf(raw.tags), artists: listOf(raw.artistas), notes: cut(raw.notas, 1000),
      cities: listOf(raw.cidades).map(one => { if (!cut(one?.cidade, 120)) throw new Error('tem uma cidade sem nome.'); return { ...placeOf(one), start: one.de || '', end: one.ate || one.de || '', days: one.dias ?? null, connection: one.conexao === true }; }),
      ...(raw.saida?.cidade ? { from: placeOf(raw.saida) } : {}), go: vehicle(raw.ida, raw.ida), back: vehicle(raw.volta, raw.volta)
    };
  }
  function item(raw) {
    const title = cut(raw?.titulo, 120), day = date(raw?.data), until = date(raw?.ate), hour = String(raw?.hora || '').match(/^([01]?\d|2[0-3])[:h](\d{2})/), currency = String(raw?.moeda || 'BRL').trim().toUpperCase(), value = Number(raw?.valor || 0);
    if (!title) throw new Error('item do roteiro sem título.');
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`${title}: a moeda precisa ser uma sigla de 3 letras.`);
    if (!(value >= 0 && value < 1e10)) throw new Error(`${title}: o valor precisa ser um número.`);
    return { title, category: TYPES[key(raw.tipo)] || 'passeio', item_date: day || null, item_time: day && hour ? `${hour[1].padStart(2, '0')}:${hour[2]}` : null, end_date: day && until > day ? until : null, city: cut(raw.cidade, 120), estimated_cost: Math.round(value * 100) / 100, currency, booked: raw.reservado === true, notes: cut(raw.notas, 1000) };
  }
  let result = null;
  async function save(data) {
    const rows = [], plans = new Map(), wrong = [], add = (name, error) => wrong.push(`${name || 'Sem nome'}: ${error.message === 'Data inválida.' ? 'a data precisa ter dia, mês e ano.' : error.message}`);
    momentsOf(data).forEach(raw => {
      try {
        const next = row(raw), items = [];
        listOf(raw.roteiro).forEach(one => { try { items.push(item(one)); } catch (error) { add(raw.nome, error); } });
        rows.push(next); plans.set(`${key(next.name)}|${date(next.start)}`, items);
      } catch (error) { add(raw?.nome, error); }
    });
    const saved = rows.length ? await Feed.mine(rows) : { done: 0, skipped: [], wrong: [], ready: [] };
    const items = saved.ready.flatMap(journey => (plans.get(`${key(journey.name)}|${journey.startDate}`) || []).map(one => ({ ...one, trip_id: journey.id })));
    if (items.length) try { await Account.run(Account.db().from('itinerary_items').insert(items)); } catch (error) { wrong.push(`O roteiro não entrou: ${Account.explain(error)}`); }
    return { done: saved.done, items: items.length, skipped: saved.skipped, wrong: [...wrong, ...saved.wrong] };
  }
  /* ---- The page ---- */
  const needs = [['Nome', 'Sempre'], ['Data de início e uma cidade', 'Em tudo o que já aconteceu. No que vem aí podem faltar'], ['UF ou país', 'Em toda cidade'], ['O resto', 'Só se você souber: data final, pessoas, tags, artistas, transporte, anotações e roteiro com valores']];
  function resultMarkup() {
    if (!result) return '';
    const { done, items, skipped, wrong } = result, lines = (list, kind) => list.map(text => `<li class="${kind}">${esc(text)}</li>`).join('');
    return `<div class="brought" role="status"><h3>${done ? `${plural(done, 'momento entrou', 'momentos entraram')}${items ? `, com ${plural(items, 'item', 'itens')} no roteiro` : ''}` : 'Nenhum momento entrou'}</h3>
      ${wrong.length || skipped.length ? `<div><ul>${lines(wrong, 'wrong')}${lines(skipped, '')}</ul></div>` : ''}
      <div class="form-buttons">${wrong.length ? `<button type="button" class="button outlined" data-social="bring-copy" data-id="errors">${icon('copy')}Copiar os erros para a IA</button>` : ''}${done ? `<button type="button" class="link" data-go="journeys">Ver os momentos${icon('arrow-right')}</button>` : ''}</div></div>`;
  }
  function markup() {
    return `<div class="profile-head"><h2 class="said">Montar momentos com uma IA</h2></div><div class="bring">
      <section><h3>Peça para a IA</h3><p>Copie o pedido, cole na IA que você usa e mande suas anotações, planilhas ou conversas.</p>
        <button type="button" class="button" data-social="bring-copy" data-id="prompt">${icon('copy')}Copiar o pedido</button>
        <table class="needed"><caption class="sr-only">O que um momento precisa ter</caption>${needs.map(([name, when]) => `<tr><th scope="row">${name}</th><td>${when}</td></tr>`).join('')}</table></section>
      <section><h3>Traga a resposta</h3><p>Cole o texto que ela devolveu ou escolha o arquivo. Momento repetido não entra de novo.</p>
        <textarea class="form-input" id="bring-text" aria-label="Resposta da IA" spellcheck="false" placeholder='{ "momentos": [ … ] }'></textarea><p class="error" id="bring-error" role="alert" hidden></p>
        <div class="form-buttons"><button type="button" class="button outlined" data-social="bring-file">${icon('upload')}Escolher arquivo</button><button type="button" class="button" data-social="bring-go">Trazer</button></div><div id="bring-result">${resultMarkup()}</div></section></div>`;
  }
  const say = text => { $('bring-error').textContent = text; $('bring-error').hidden = !text; };
  async function go(data) {
    data = data || parse($('bring-text').value);
    say('');
    if (!is(data)) { say($('bring-text').value.trim() ? 'Não consegui ler. Peça para a IA responder só com o JSON do modelo.' : 'Cole a resposta ou escolha o arquivo.'); return; }
    const text = $('bring-text').value; showToast(`Trazendo ${plural(momentsOf(data).length, 'momento', 'momentos')}…`);
    result = await save(data);
    if ($('bring-result')) { $('bring-text').value = result.done && !result.wrong.length ? '' : text; $('bring-result').innerHTML = resultMarkup(); refreshIcons(); }
    showToast(result.done ? `${plural(result.done, 'momento entrou', 'momentos entraram')}.` : 'Nenhum momento entrou.', result.done ? 'success' : 'info');
  }
  function pick() {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,.txt,.md,application/json,text/plain' });
    input.addEventListener('change', async () => { const text = await input.files[0]?.text(); if (text === undefined || !$('bring-text')) return; $('bring-text').value = text; say(''); });
    input.click();
  }
  async function copy(what) {
    const text = what === 'errors' ? `O app não aceitou estas partes. Corrija só elas, me perguntando o que faltar, e mande de novo o JSON com os momentos corrigidos:\n${result.wrong.map(line => `- ${line}`).join('\n')}` : PROMPT;
    await navigator.clipboard.writeText(text); showToast(what === 'errors' ? 'Erros copiados.' : 'Pedido copiado. Cole na IA.', 'success');
  }
  return { PROMPT, markup, is, parse, row, item, save, go, pick, copy };
})();
if (typeof module !== 'undefined') module.exports = Bring;
