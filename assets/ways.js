/* How one goes and comes back: which vehicle takes to each city, the stops on the way and the way home.
   It lives in the moment, so the friends see it and it can be changed any time:
   ways = { start: place, in: { [stop id]: { way, via: [place with its way] } }, back: { way, via }, end: place or 'stay' }.
   "stay" means that the trip went on to the next moment, with no way home. What was not said is guessed, and marked as a guess. */
const Ways = (() => {
  const KINDS = { 'car': 'Carro', 'bus': 'Ônibus', 'train-front': 'Trem', 'plane': 'Avião', 'ship': 'Navio' }, BY = { 'car': 'de carro', 'bus': 'de ônibus', 'train-front': 'de trem', 'plane': 'de avião', 'ship': 'de navio' };
  const NEAR = 12, sail = /cruzeiro|navio|barco|veleiro|\bmsc\b/i;
  const flat = (a, b) => { const rad = Math.PI / 180, h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  /* By land the road is longer than the straight line, about a fifth. */
  const km = (a, b, way = 'plane') => flat(a, b) * (['car', 'bus', 'train-front'].includes(way) ? 1.2 : 1);
  const known = place => Boolean(place) && Number.isFinite(place.lat) && Number.isFinite(place.lng);
  const placeOf = ({ city, region, country, lat, lng }) => ({ city, region: region || '', country: country || 'Brasil', lat, lng });
  const stopsOf = journey => journey.locations.filter(stop => known(stop) && (stop.lat || stop.lng));
  function guess(from, to, journey, index) {
    if (index > 0 && sail.test([journey.name, ...journey.tags].join(' '))) return 'ship';
    if (flat(from, to) > 600) return 'plane';
    return index > 0 && !isBrazilCountry(to.country) ? 'train-front' : 'car';
  }
  /* Where the person leaves from: the city said for that time (see homes.js), or the one of the latest moment that says it, or the city of the profile. */
  let own = null, lived = [];
  const live = places => { lived = places.filter(known); };
  const homeAt = date => lived.length ? placeOf(lived.find(place => !date || !place.since || date >= place.since) || lived.at(-1)) : null;
  const home = () => homeAt('') || own || Cache.read('home') || Journeys.records().filter(journey => Social.owns(journey) && known(journey.ways?.start)).sort(newestFirst).map(journey => journey.ways).find(ways => ways.end !== 'stay' && flat(ways.start, ways.end || ways.start) < NEAR)?.start || null;
  async function findHome() {
    if (home()) return home();
    const written = cityKey(String(Social.city()).split(/[,/(]|\s-\s/)[0]);
    if (!written) return null;
    const found = ((await loadCountryCities('BR'))?.states || []).flatMap(uf => uf.cities).filter(city => cityKey(city.name) === written), uf = String(Social.city()).match(/\b([A-Z]{2})\b/)?.[1], city = found.find(item => item.stateCode === uf) || (found.length === 1 ? found[0] : null);
    return city ? own = placeOf({ city: city.name, region: city.stateCode, lat: city.lat, lng: city.lng }) : null;
  }
  const said = journey => Boolean(journey.ways?.in);
  /* One lives in different places over the years: a moment without a word starts where the nearest one in time did.
     After the last one that says it, the place chosen by the person is the one that counts. */
  function baseOf(journey, others, now) {
    if (lived.length) return homeAt(journey.startDate);
    const list = others.filter(other => known(other.ways?.start) && other.ways.end !== 'stay' && other.startDate && flat(other.ways.start, other.ways.end || other.ways.start) < NEAR), day = one => Date.parse(one.startDate);
    if (!journey.startDate || !list.length || list.every(other => day(other) < day(journey))) return now;
    return list.reduce((best, other) => Math.abs(day(other) - day(journey)) < Math.abs(day(best) - day(journey)) ? other : best).ways.start;
  }
  /* What is said in the moment of a friend is how the friend went. Who lives somewhere else leaves from home, and a ship still from its port. */
  function mine(journey) {
    const ways = journey.ways || {}, from = !lived.length || Social.owns(journey) ? null : homeAt(journey.startDate), stops = stopsOf(journey);
    if (!from || !stops.length || known(ways.start) && flat(ways.start, from) < NEAR) return ways;
    const entry = ways.in?.[stops[0].id], port = entry?.way === 'ship' && entry.via?.length ? entry.via : null, back = ways.back?.via?.[0]?.way === 'ship' ? ways.back.via : null, there = { ...ways.in };
    if (port) there[stops[0].id] = { ...entry, via: [{ ...port.at(-1), way: guess(from, port.at(-1), journey, 0) }] }; else delete there[stops[0].id];
    return { start: from, in: there, end: from, ...(back ? { back: { via: back.slice(0, 1), way: guess(back[0], from, journey, 0) } } : {}) };
  }
  /* The whole way as a chain of legs: { from, to, way, stop: id of the city that it reaches, turn: 'in' | 'back' }. */
  function chain(journey, base = home(), { back = true, from = null, ways = mine(journey) } = {}) {
    const stops = stopsOf(journey), legs = [], start = known(ways.start) ? ways.start : from || base;
    if (!stops.length) return legs;
    let here = start || stops[0];
    const go = (to, way, more) => { if (flat(here, to) > NEAR) legs.push({ from: here, to, way, ...more }); here = to; };
    stops.forEach((stop, index) => {
      const entry = ways.in?.[stop.id];
      (entry?.via || []).filter(known).forEach(place => go(place, place.way, { stop: '', turn: 'in' }));
      go(stop, entry?.way || guess(here, stop, journey, index), { stop: stop.id, turn: 'in' });
    });
    const end = ways.end === 'stay' ? null : known(ways.end) ? ways.end : known(ways.start) ? ways.start : base;
    if (!back || !end) return legs;
    // Without another word, one comes back the way one went.
    const first = ways.in?.[stops[0].id], mirror = !ways.back && first && flat(stops.at(-1), stops[0]) < 200 && end === start;
    const places = [stops[0], ...(first?.via || []).slice().reverse()].map((place, i, list) => ({ ...place, way: i ? list[i - 1] === stops[0] ? first.way : list[i - 1].way : '' })).slice(1);
    const via = ways.back?.via || (mirror ? places : []);
    via.filter(known).forEach(place => go(place, place.way, { stop: '', turn: 'back' }));
    go(end, ways.back?.way || (mirror ? first.via?.[0]?.way || first.way : guess(here, end, journey, 0)), { stop: '', turn: 'back' });
    return legs;
  }
  /* What there is to book on the way there and back, once it is said: one ticket for the legs in a row with the same vehicle, and none for the car. */
  function tickets(journey) {
    const stops = stopsOf(journey), stays = stops.filter(stop => !stop.connection);
    if (!stays.length || !mine(journey).in?.[stops[0].id]) return null;
    const legs = chain(journey), at = id => legs.findIndex(leg => leg.stop === id), join = list => list.reduce((all, leg) => {
      const last = all.at(-1);
      if (last?.way === leg.way) { last.via.push(leg.from.city); last.to = leg.to; } else all.push({ from: leg.from, to: leg.to, way: leg.way, via: [] });
      return all;
    }, []).filter(ticket => ticket.way !== 'car');
    return { there: join(legs.slice(0, at(stays[0].id) + 1)), back: join(legs.slice(at(stays.at(-1).id) + 1)) };
  }
  const icons = legs => legs.map(leg => leg.way).filter((way, i, list) => way !== list[i - 1]).map(icon).join('');
  /* On the page of the moment. */
  function markup(journey) {
    const own = Social.owns(journey), planned = journey.status === 'planejada';
    if (!stopsOf(journey).length || journey.status === 'cancelada' || (!said(journey) && !own)) return '';
    const legs = said(journey) ? chain(journey, home(), { ways: journey.ways }) : [], boss = own ? '' : journey.share?.members.find(member => member.role === 'dono')?.name || '', line = (title, list) => list.length ? `<div class="way-line"><small>${title}</small><p><b>${escapeHtml(list[0].from.city)}</b>${list.map(leg => `<span><i data-tip="${KINDS[leg.way]}">${icon(leg.way)}<span class="sr-only">${BY[leg.way]} até</span></i><b>${escapeHtml(leg.to.city)}</b></span>`).join('')}</p></div>` : '';
    return `<section class="part">${heading('signpost', `Ida e volta${boss ? ` de ${boss}` : ''}`, own ? `<button type="button" class="link" data-ways="${escapeHtml(journey.id)}">${legs.length ? `${icon('pencil')}Mudar` : `${icon('plus')}${planned ? 'Dizer como vai ser' : 'Dizer como foi'}`}</button>` : '')}${line('Ida', legs.filter(leg => leg.turn === 'in'))}${line('Volta', legs.filter(leg => leg.turn === 'back'))}</section>`;
  }
  /* ---- The window that changes it ---- */
  let dialog = null, journey = null, nodes = [], stay = false, done = null, busy = false, backSaid = false;
  /* Each node is a place and the vehicle that takes to it: start, cities, stops on the way, end. */
  function read() {
    const stops = stopsOf(journey), ways = journey.ways || {}, start = known(ways.start) ? ways.start : baseOf(journey, Journeys.records(), home()) || null, legs = chain(journey, start);
    stay = ways.end === 'stay'; nodes = [{ kind: 'start', place: start }];
    const from = start || stops[0];
    stops.forEach((stop, index) => { const entry = ways.in?.[stop.id]; (entry?.via || []).forEach(place => nodes.push({ kind: 'via', turn: 'in', place, way: place.way })); nodes.push({ kind: 'stop', turn: 'in', id: stop.id, place: stop, way: entry?.way || guess(index ? stops[index - 1] : from, stop, journey, index) }); });
    const home2 = legs.filter(leg => leg.turn === 'back');
    home2.slice(0, -1).forEach(leg => nodes.push({ kind: 'via', turn: 'back', place: leg.to, way: leg.way }));
    nodes.push({ kind: 'end', turn: 'back', place: known(ways.end) ? ways.end : start, way: home2.at(-1)?.way || guess(stops.at(-1), from, journey, 0) });
  }
  /* Until the person touches the way back, it follows what is said about the way there. */
  function follow() {
    if (backSaid) return;
    const { start, in: there } = write(), legs = chain({ ...journey, ways: { start, in: there } }, start).filter(leg => leg.turn === 'back'), end = nodes.at(-1);
    nodes = nodes.filter(node => node.turn !== 'back');
    legs.slice(0, -1).forEach(leg => nodes.push({ kind: 'via', turn: 'back', place: leg.to, way: leg.way }));
    nodes.push({ ...end, way: legs.at(-1)?.way || end.way });
  }
  function write() {
    const ways = { start: nodes[0].place && placeOf(nodes[0].place), in: {} }; let via = [];
    nodes.slice(1).forEach(node => {
      if (node.kind === 'via') { via.push({ ...placeOf(node.place), way: node.way }); return; }
      if (node.kind === 'stop') ways.in[node.id] = { way: node.way, via }; else if (stay) ways.end = 'stay'; else { ways.back = { way: node.way, via }; ways.end = node.place && placeOf(node.place); }
      via = [];
    });
    return ways;
  }
  function render() {
    const place = (node, index) => node.kind === 'stop' ? `<strong>${escapeHtml(node.place.city)}</strong>` : node.kind === 'via' ? `<strong>${escapeHtml(node.place.city)}</strong><small>parada</small><button type="button" class="icon-button" data-way="drop" data-index="${index}" aria-label="Tirar a parada ${escapeHtml(node.place.city)}">${icon('x')}</button>` : `<button type="button" class="link" data-way="place" data-index="${index}">${node.place ? escapeHtml(node.place.city) : node.kind === 'start' ? 'De onde você saiu?' : 'Para onde voltou?'}${icon('pencil')}</button>`;
    const leg = (node, index) => `<li class="way-leg"><span role="group" aria-label="Como foi até ${escapeHtml(node.place?.city || 'a volta')}">${Object.entries(KINDS).map(([value, word]) => `<button type="button" data-way="kind" data-index="${index}" data-value="${value}" aria-pressed="${value === node.way}" aria-label="${word}" data-tip="${word}">${icon(value)}</button>`).join('')}</span><button type="button" class="link quiet" data-way="add" data-index="${index}">${icon('plus')}Parada</button></li>`;
    const shown = nodes.filter(node => !(stay && node.turn === 'back')), turn = nodes.findIndex(node => node.turn === 'back');
    dialog.innerHTML = `<header><h2>Ida e volta</h2><button type="button" class="icon-button" data-way="close" aria-label="Fechar">${icon('x')}</button></header><p class="way-name">${escapeHtml(journey.name)}</p>
      <ol class="way-road">${shown.map(node => { const index = nodes.indexOf(node); return `${index === 1 ? '<li class="way-turn">Ida</li>' : index === turn ? '<li class="way-turn">Volta</li>' : ''}${index ? leg(node, index) : ''}<li class="way-place ${node.kind}">${place(node, index)}</li>`; }).join('')}</ol>
      <label class="way-stay"><input type="checkbox" data-way="stay" ${stay ? 'checked' : ''}><span>Não voltei: segui dali para o próximo momento</span></label>
      <footer><button type="button" class="button" data-way="save"${nodes[0].place ? '' : ' disabled'}>Salvar</button></footer>`;
    refreshIcons();
  }
  function pick(title, index, then) { CityPicker.open({ title, trigger: dialog.querySelector(`[data-index="${index}"]`), onPick: found => { if (!known(found)) { showToast('Escolha uma cidade da lista, para eu saber onde ela fica.', 'error'); return; } then(placeOf(found)); render(); } }); }
  function build() {
    dialog = Object.assign(document.createElement('dialog'), { className: 'way-box' }); dialog.setAttribute('aria-label', 'Ida e volta'); document.body.appendChild(dialog);
    dialog.addEventListener('click', async event => {
      if (event.target === dialog) { dialog.close(); return; }
      const target = event.target.closest('[data-way]'), { way: action, value } = target?.dataset || {}, index = Number(target?.dataset.index), node = nodes[index];
      if (action === 'close') dialog.close();
      if (action === 'kind') { node.way = value; if (node.turn === 'back') backSaid = true; else follow(); const top = dialog.scrollTop; render(); dialog.scrollTop = top; dialog.querySelector(`[data-way="kind"][data-index="${index}"][data-value="${value}"]`)?.focus({ preventScroll: true }); }
      if (action === 'drop') { nodes.splice(index, 1); if (node.turn === 'back') backSaid = true; else follow(); render(); }
      if (action === 'stay') { stay = target.checked; render(); }
      if (action === 'add') pick('Parada no caminho', index, place => { const before = nodes[index - 1].place; nodes.splice(index, 0, { kind: 'via', turn: node.turn, place, way: before ? guess(before, place, journey, 0) : node.way }); if (node.turn === 'back') backSaid = true; else follow(); });
      if (action === 'place') pick(node.kind === 'start' ? 'De onde você saiu' : 'Para onde você voltou', index, place => { const both = node.kind === 'start' && (!nodes.at(-1).place || flat(nodes.at(-1).place, node.place || place) < NEAR); node.place = place; if (both) nodes.at(-1).place = place; if (!home()) { own = placeOf(place); Cache.write('home', own); } if (node.kind === 'start' && !said(journey)) { journey = { ...journey, ways: { start: place } }; read(); } else if (node.kind === 'end') backSaid = true; });
      if (action === 'save' && !busy) {
        busy = true; target.disabled = true; target.textContent = 'Salvando…';
        const saved = await Journeys.setWays(journey.id, write()); busy = false;
        if (saved) { dialog.close(); done?.(); } else render();
      }
    });
    dialog.addEventListener('close', () => { dialog.innerHTML = ''; });
  }
  async function edit(id, after) {
    if (!dialog) build();
    await findHome();
    journey = Journeys.find(id); done = after;
    if (!journey) return;
    backSaid = Boolean(journey.ways?.back || journey.ways?.end); read(); render(); dialog.showModal();
  }
  if (typeof document !== 'undefined') document.addEventListener('click', event => { const target = event.target.closest('[data-ways]'); if (target) edit(target.dataset.ways); });
  return { tickets, KINDS, BY, NEAR, km, flat, known, stopsOf, chain, said, baseOf, icons, home, homeAt, live, findHome, markup, edit };
})();
if (typeof module !== 'undefined') module.exports = { Ways };
