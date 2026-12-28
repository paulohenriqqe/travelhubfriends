/* The plan of a moment, day by day: what is booked, what is still missing, where it is on the map and what each one pays. */
const CATEGORIES = { passeio: ['Passeio', 'footprints'], restaurante: ['Restaurante', 'utensils'], evento: ['Evento', 'ticket'], hospedagem: ['Hospedagem', 'bed-double'], voo: ['Voo', 'plane'], transporte: ['Transporte', 'train-front'], custo: ['Custo', 'wallet'] };

/* The street map of the plan, the search of an address and the Google Maps links. */
const Streets = (() => {
  const CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', found = new Map();
  let shown = null, last = 0;
  function base(node) {
    const map = L.map(node, { scrollWheelZoom: false, zoomControl: false });
    L.control.zoom({ position: 'topright', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(map);
    map.attributionControl.setPosition('bottomleft').setPrefix('');
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: CREDIT }).addTo(map);
    return map;
  }
  const pin = (name, title = '') => L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -32], html: `<span class="street-pin" title="${escapeHtml(title)}">${icon(name)}</span>` });
  /* Written address first, because it shows the name of the place; without it, the point of the map. */
  function link(item) {
    const text = [item.address, item.city].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.address ? text : item.lat !== null ? `${item.lat},${item.lng}` : text)}`;
  }
  /* The places of one day, in order, as a route in Google Maps, which takes at most nine stops on the way. */
  function route(items) {
    const at = item => item.address ? [item.address, item.city].filter(Boolean).join(', ') : `${item.lat},${item.lng}`, places = items.filter(item => item.address || item.lat !== null).map(at).filter((place, i, all) => place !== all[i - 1]).slice(0, 11);
    if (places.length < 2) return '';
    return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', origin: places[0], destination: places.at(-1), ...(places.length > 2 ? { waypoints: places.slice(1, -1).join('|') } : {}) })}`;
  }
  function show(node, items) {
    shown?.remove(); shown = null;
    const places = items.filter(item => item.lat !== null);
    if (!node || !places.length) return;
    shown = base(node);
    places.forEach(item => L.marker([item.lat, item.lng], { icon: pin(CATEGORIES[item.category][1], item.title), alt: item.title }).addTo(shown)
      .bindPopup(`<strong>${escapeHtml(item.title)}</strong><br>${escapeHtml([item.address, item.city].filter(Boolean).join(', '))}<br><a href="${link(item)}" target="_blank" rel="noopener">Abrir no Google Maps</a>`));
    shown.fitBounds(places.map(item => [item.lat, item.lng]), { padding: [40, 40], maxZoom: 14 });
    refreshIcons();
  }
  function picker(node, point, onPick) {
    const map = base(node).setView(point || [-15.8, -47.9], point ? 15 : 3);
    let marker = null;
    const tell = at => { const place = at.wrap(); onPick([place.lat, place.lng]); };
    const put = (at, zoom) => {
      if (marker) marker.setLatLng(at); else marker = L.marker(at, { icon: pin('map-pin', 'Lugar escolhido'), draggable: true }).addTo(map).on('dragend', () => tell(marker.getLatLng()));
      if (zoom) map.setView(at, zoom);
      refreshIcons();
    };
    if (point) put(point);
    map.on('click', event => { put(event.latlng); tell(event.latlng); });
    return { put, remove: () => map.remove() };
  }
  /* Nominatim allows one search per second for the whole app, never while typing. The place is kept in the item. */
  async function find(text) {
    const key = text.toLowerCase();
    if (found.has(key)) return found.get(key);
    const wait = last + 1100 - Date.now();
    last = Math.max(Date.now(), last + 1100);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    const response = await fetch(`${GEOCODER_URL}?${new URLSearchParams({ q: text, format: 'jsonv2', limit: '5', 'accept-language': 'pt-BR' })}`);
    if (!response.ok) throw new Error('geocoder');
    const places = (await response.json()).map(place => ({ label: place.display_name, point: [Number(place.lat), Number(place.lon)] }));
    found.set(key, places);
    return places;
  }
  return { show, picker, find, link, route };
})();

const Money = {
  cents: value => Math.round(Number(value || 0) * 100),
  show: cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100),
  /* "1.250,50", "1250,5" and "1250.50" are 1250.5; null when it is not a value. */
  read(text) {
    let value = String(text || '').replace(/[R$\s]/g, '');
    if (!value) return 0;
    if (value.includes(',')) value = value.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '');
    return /^\d+(\.\d{1,2})?$/.test(value) && Number(value) < 1e10 ? Number(value) : null;
  },
  /* Everyone in the moment shares what is shared, with or without an account. Always in cents, so nothing is lost. */
  split(items, people, sharers = () => people) {
    const parts = people.map(person => ({ ...person, own: 0, shared: 0, total: 0 }));
    const groups = new Map();
    let shared = 0, total = 0, gone = 0;
    for (const item of items) {
      const cents = Money.cents(item.estimated_cost), author = parts.find(person => person.user && person.user === item.created_by);
      total += cents;
      if (item.is_shared) {
        shared += cents;
        const who = sharers(item).map(person => people.indexOf(person)), id = who.join();
        groups.set(id, { who, cents: (groups.get(id)?.cents || 0) + cents });
      } else if (author) author.own += cents; else gone += cents;
    }
    for (const { who, cents } of groups.values()) {
      const each = who.length ? Math.floor(cents / who.length) : 0;
      let left = cents - each * who.length;
      for (const index of who) parts[index].shared += each + (left-- > 0 ? 1 : 0);
    }
    for (const person of parts) person.total = person.own + person.shared;
    return { people: parts, shared, total, gone };
  }
};

const Plan = (() => {
  const ITEM = 'id, trip_id, title, category, item_date, item_time, end_date, end_time, city, address, lat, lng, estimated_cost, is_shared, url, notes, created_by, created_at';
  const items = new Map(), opened = new Map(), $ = id => document.getElementById(id), esc = value => escapeHtml(value ?? ''), M = TravelHubModel, db = () => Account.db();
  const shift = (...day) => Holidays.shift(...day), hour = time => time ? time.slice(0, 5) : '', moves = item => ['voo', 'transporte'].includes(item.category), sleeps = item => item.category === 'hospedagem';
  const act = (action, id, text, kind = 'link', more = '') => `<button type="button" class="${kind}" data-plan="${action}" data-id="${esc(id)}"${more}>${text}</button>`;
  /* The day where the person is, by the clock of the device: during the trip it is the one of there. */
  const now = () => { const date = new Date(), two = value => String(value).padStart(2, '0'); return { day: `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`, time: `${two(date.getHours())}:${two(date.getMinutes())}` }; };
  const shortDay = day => `${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][Holidays.weekday(day)]}, ${dayMonth(day)}`;

  /* ---- The days ---- */
  /* Every day of the moment with its city. On the day of a change, the day is of the city where one arrives. */
  function calendar(journey) {
    if (!journey.startDate) return [];
    const stays = M.stays(journey), last = journey.endDate || journey.startDate, days = [];
    for (let date = journey.startDate; date <= last && days.length < 400; date = shift(date, 1)) {
      const here = stays.length === 1 ? stays : stays.filter(stop => stop.startDate && date >= stop.startDate && date <= (stop.endDate || stop.startDate)).sort((a, b) => a.startDate.localeCompare(b.startDate));
      days.push({ date, stay: here.at(-1) || null, cities: [...new Set(here.map(stop => stop.city))] });
    }
    return days;
  }
  /* The days in a row in one city. "leave" is the day of going to the next one. */
  function blocks(days) {
    const list = [];
    days.forEach(day => { const block = list.at(-1); if (block && block.stay?.id === day.stay?.id) block.days.push(day); else list.push({ stay: day.stay, days: [day] }); });
    list.forEach((block, i) => { block.leave = (list[i + 1]?.days[0] || block.days.at(-1)).date; });
    return list;
  }
  /* What a trip needs and nobody wrote yet: how to get to each city, how to come back and where to sleep. */
  function gaps(journey, list, days = calendar(journey), today = now().day) {
    const found = [], groups = blocks(days);
    if (journey.status !== 'planejada' || days.length < 2) return found;
    const known = place => Number.isFinite(place?.lat) && Number.isFinite(place?.lng), home = Ways.homeAt(journey.startDate) || Ways.home(), first = groups[0].stay;
    // Who stays in the city where one lives needs none of it.
    if (known(home) && groups.every(({ stay }) => known(stay) && Ways.flat(home, stay) < 30)) return found;
    const kind = (from, to) => { const said = journey.ways?.in?.[to?.id]?.way; return said ? said === 'plane' ? 'voo' : 'transporte' : known(from) && known(to) ? Ways.flat(from, to) > 600 ? 'voo' : 'transporte' : to?.country && M.key(to.country) !== 'brasil' ? 'voo' : 'transporte'; };
    const free = list.filter(moves), taken = date => { const i = free.findIndex(item => item.item_date === date || item.end_date === date); if (i >= 0) free.splice(i, 1); return i >= 0; };
    const move = (date, title, category, city) => { if (!taken(date) && date >= today) found.push({ date, title, category, city, text: title }); };
    if (first) move(days[0].date, `Ida para ${first.city}`, kind(home, first), first.city);
    groups.slice(1).forEach((block, i) => { const from = groups[i].stay; if (from && block.stay && M.key(from.city) !== M.key(block.stay.city)) move(block.days[0].date, `${from.city} para ${block.stay.city}`, kind(from, block.stay), block.stay.city); });
    if (first && journey.ways?.end !== 'stay') move(days.at(-1).date, 'Volta para casa', kind(home, groups.at(-1).stay || first), groups.at(-1).stay?.city || '');
    const covered = date => list.some(item => item.item_date && item.item_date <= date && (sleeps(item) ? date < (item.end_date || shift(item.item_date, 1)) : moves(item) && item.end_date && date < item.end_date));
    const end = days.at(-1).date;
    groups.forEach(({ stay, days: own }) => {
      let run = null;
      own.forEach(({ date }) => {
        if (date >= end || date < today || covered(date)) { run = null; return; }
        if (run) { run.nights += 1; run.end = shift(date, 1); return; }
        found.push(run = { date, category: 'hospedagem', title: '', city: stay?.city || '', nights: 1, end: shift(date, 1) });
      });
    });
    found.filter(gap => gap.nights).forEach(gap => { gap.text = `Onde dormir${gap.city ? ` em ${gap.city}` : ''}, ${plural(gap.nights, 'noite', 'noites')}`; });
    return found;
  }
  /* What happens in a day, in order. A stay and a trip that ends on another day show up again when they end. */
  function dayList(list, date) {
    const order = entry => entry.ends ? hour(entry.item.end_time) || (sleeps(entry.item) ? '00:01' : '00:00') : hour(entry.item.item_time) || (sleeps(entry.item) ? '99' : '98');
    return [...list.filter(item => item.item_date === date).map(item => ({ item })), ...list.filter(item => item.end_date === date && item.end_date !== item.item_date).map(item => ({ item, ends: true }))]
      .sort((a, b) => order(a).localeCompare(order(b)) || a.item.created_at.localeCompare(b.item.created_at));
  }

  /* ---- The costs ---- */
  /* A shared cost is of who is in that city: by its name or, without it, by the day. */
  function sharers(journey, item, everyone = Social.participants(journey)) {
    const stays = M.stays(journey), at = stop => item.item_date && stop.startDate && item.item_date >= stop.startDate && item.item_date <= (stop.endDate || stop.startDate);
    let where = stays.filter(stop => item.city && M.key(stop.city) === M.key(item.city));
    if (where.length > 1 && where.some(at)) where = where.filter(at);
    if (!where.length) where = stays.filter(at);
    return where.length ? everyone.filter(person => where.some(stop => Social.isHere(person, stop))) : everyone;
  }
  function costsMarkup(journey) {
    const everyone = Social.participants(journey), sum = Money.split(items.get(journey.id) || [], everyone, item => sharers(journey, item, everyone));
    if (!sum.total) return '';
    const several = sum.people.length > 1, line = person => `<div class="row">${Social.face(person.name, person.user)}<span class="row-text"><strong>${esc(person.name)}</strong>${several && person.own ? `<small>${Money.show(person.shared)} da divisão e ${Money.show(person.own)} individual</small>` : ''}</span><span class="row-side">${Money.show(person.total)}</span></div>`;
    return `<section class="part">${heading('wallet', 'Custos', `<span class="note">${Money.show(sum.total)}</span>`)}<div class="rows">${sum.people.map(line).join('')}</div>${sum.gone ? `<p class="empty">${Money.show(sum.gone)} são de quem já saiu.</p>` : ''}</section>`;
  }

  /* ---- On the page ---- */
  const author = (journey, item) => Social.participants(journey).find(person => person.user === item.created_by)?.name || '';
  const nightsOf = item => item.end_date ? Math.round((Date.parse(item.end_date) - Date.parse(item.item_date)) / 864e5) : 0;
  function timing(item) {
    if (sleeps(item)) return [nightsOf(item) ? plural(nightsOf(item), 'noite', 'noites') : '', item.item_time ? `entrada às ${hour(item.item_time)}` : ''].filter(Boolean).join(', ');
    const end = moves(item) && (item.end_time || item.end_date) ? `chega ${[item.end_date && item.end_date !== item.item_date ? shortDay(item.end_date) : '', item.end_time ? `às ${hour(item.end_time)}` : ''].filter(Boolean).join(' ')}` : '';
    return [hour(item.item_time), end].filter(Boolean).join(', ');
  }
  function line(journey, { item, ends }) {
    const several = Social.participants(journey), place = [item.address, item.address && M.key(item.address).includes(M.key(item.city)) ? '' : item.city].filter(Boolean).join(', '), cost = Money.cents(item.estimated_cost), who = author(journey, item);
    if (ends) return `<div class="plan-item ends">${act('item', item.id, `${tile(icon(sleeps(item) ? 'log-out' : CATEGORIES[item.category][1]))}<span class="row-text"><span>${sleeps(item) ? 'Saída de ' : ''}${esc(item.title)}</span>${sleeps(item) ? item.end_time ? `<small>até ${hour(item.end_time)}</small>` : '' : `<small>chega${item.end_time ? ` às ${hour(item.end_time)}` : ' neste dia'}</small>`}</span>`, 'row')}</div>`;
    const share = item.is_shared ? sharers(journey, item, several).length : 0;
    return `<div class="plan-item">${act('item', item.id, `${tile(icon((CATEGORIES[item.category] || CATEGORIES.passeio)[1]))}<span class="row-text"><strong>${esc(item.title)}</strong>${timing(item) ? `<small class="plan-time">${esc(timing(item))}</small>` : ''}${item.address ? `<small>${esc(place)}</small>` : ''}${item.notes ? `<small class="plan-note">${esc(item.notes)}</small>` : ''}${who && several.length > 1 && item.created_by !== Account.me() ? `<small>Por ${esc(who)}</small>` : ''}</span>${cost ? `<span class="row-side">${Money.show(cost)}${!item.is_shared ? '<small>individual</small>' : share < several.length ? `<small>dividido por ${share}</small>` : ''}</span>` : ''}`, 'row')}
      ${item.url ? `<a class="icon-button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir o link de ${esc(item.title)}" title="Abrir link">${icon('external-link')}</a>` : ''}${item.address || item.lat !== null ? `<a class="icon-button" href="${Streets.link(item)}" target="_blank" rel="noopener" aria-label="Abrir ${esc(item.title)} no Google Maps" title="Abrir no Google Maps">${icon('map-pin')}</a>` : ''}</div>`;
  }
  function dayMarkup(journey, day, list, missing, { full = true, today = '' } = {}) {
    const entries = dayList(list, day.date), route = Streets.route(entries.filter(entry => !entry.ends && !moves(entry.item)).map(entry => entry.item)), wants = missing.filter(gap => gap.date === day.date);
    if (!full && !entries.length) return '';
    return `<div class="plan-date${day.date === today ? ' today' : ''}" data-day="${day.date}"><div class="plan-date-head"><h4>${day.date === today ? 'Hoje, ' : ''}${shortDay(day.date)}</h4>${day.cities.length > 1 ? `<small>${esc(day.cities.join(', depois '))}</small>` : ''}<span>${route ? `<a class="icon-button" href="${esc(route)}" target="_blank" rel="noopener" aria-label="Ver o caminho de ${shortDay(day.date)} no Google Maps" title="Caminho do dia no Google Maps">${icon('route')}</a>` : ''}${act('new', day.date, icon('plus'), 'icon-button', ` aria-label="Adicionar em ${shortDay(day.date)}" title="Adicionar"`)}</span></div>
      ${entries.length ? `<div class="rows">${entries.map(entry => line(journey, entry)).join('')}</div>` : ''}${wants.length ? `<div class="plan-wants">${wants.map(gap => act('gap', `${gap.date}|${gap.category}`, `${icon(CATEGORIES[gap.category][1])}${esc(gap.text)}`, 'want')).join('')}</div>` : ''}</div>`;
  }
  function markup(journey) {
    const list = items.get(journey.id), title = more => heading('calendar-range', 'Roteiro', more);
    if (!list) return `${title('')}<p class="empty">Carregando…</p>`;
    const today = now().day, days = calendar(journey), planned = journey.status === 'planejada', full = planned && days.length <= 62, missing = gaps(journey, list, days), groups = blocks(days), dates = new Set(days.map(day => day.date));
    const tools = `<span class="plan-tools">${list.some(item => item.item_date) ? act('share', journey.id, icon('share-2'), 'icon-button', ' aria-label="Mandar o roteiro" title="Mandar o roteiro"') : ''}${act('new', '', `${icon('plus')}Adicionar`)}</span>`;
    if (!opened.has(journey.id) && days.length) opened.set(journey.id, new Set(days.length <= 8 ? groups.map(block => block.days[0].date) : [(groups.find(block => block.days.some(day => day.date === today)) || groups[0]).days[0].date]));
    const single = groups.length < 2, open = opened.get(journey.id);
    const body = groups.map(block => {
      const inside = block.days.map(day => dayMarkup(journey, day, list, missing, { full, today })).join('');
      if (single || !inside) return inside;
      const key = block.days[0].date, amount = list.filter(item => block.days.some(day => day.date === item.item_date)).length, wants = missing.filter(gap => block.days.some(day => day.date === gap.date)), sleep = wants.some(gap => gap.nights), move = wants.some(gap => !gap.nights);
      // The same dashed line of the buttons inside: what is missing in this city.
      const lack = (on, name, text) => on ? `<span class="lack" title="Falta ${text}">${icon(name)}<span class="sr-only">Falta ${text}</span></span>` : '';
      return `<details class="plan-city" data-block="${key}"${open.has(key) ? ' open' : ''}><summary><span class="row-text"><strong>${esc(block.stay?.city || 'Sem cidade definida')}</strong><small>${shortPeriod(key, block.days.at(-1).date)}${amount ? `, ${plural(amount, 'item', 'itens')}` : ''}</small></span>${lack(move, 'plane', 'como ir')}${lack(sleep, 'bed-double', 'onde dormir')}${icon('chevron-down')}</summary>${inside}</details>`;
    }).join('');
    const loose = list.filter(item => !item.item_date), out = [...new Set(list.filter(item => item.item_date && !dates.has(item.item_date)).map(item => item.item_date))].sort();
    const rest = (name, inside) => inside ? `<div class="plan-rest"><h3>${name}</h3>${inside}</div>` : '';
    return `${title(tools)}${!days.length && planned ? `<p class="empty">Com as datas da viagem, os dias aparecem aqui.</p><button type="button" class="link" data-journey-action="edit" data-id="${esc(journey.id)}">${icon('calendar')}Escolher as datas</button>` : ''}
      <div class="plan-days">${body}</div>${rest(days.length ? 'Fora das datas da viagem' : 'Com dia', out.map(date => dayMarkup(journey, { date, cities: [] }, list, [], { today })).join(''))}${rest('Ideias, ainda sem dia', loose.length ? `<div class="rows">${loose.map(item => line(journey, { item })).join('')}</div>` : '')}
      ${list.some(item => item.lat !== null) ? '<div id="plan-map" class="plan-map"></div>' : ''}`;
  }
  /* The plan is drawn apart from the rest, so new items never move the page. */
  function draw(id) {
    const journey = Journeys.find(id);
    if (!journey || Journeys.current() !== id || !$('trip-plan')) return;
    $('trip-plan').innerHTML = markup(journey); $('trip-costs').innerHTML = costsMarkup(journey);
    refreshIcons();
    if (state.activeView === 'trip') Streets.show($('plan-map'), items.get(id) || []);
  }
  /* An answer that left before a newer one is not used. */
  let turn = 0;
  const query = () => db().from('itinerary_items').select(ITEM), keep = (id, list) => { items.set(id, list); Cache.write(`plan:${id}`, list); };
  async function load(id) {
    if (!items.has(id)) { const kept = Cache.read(`plan:${id}`); if (kept) { items.set(id, kept); draw(id); } }
    turn += 1;
    try {
      const fresh = await allRows(() => query().eq('trip_id', id).order('created_at').order('id'));
      keep(id, fresh); draw(id); Social.renderPending();
    } catch (error) { if (!items.has(id) && $('trip-plan') && Journeys.current() === id) $('trip-plan').innerHTML = `${heading('calendar-range', 'Roteiro')}<p class="empty">${esc(Account.explain(error))}</p>`; refreshIcons(); }
  }
  /* The plans of what is ahead stay on the device before the trip, for the days without internet. */
  async function gather() {
    const ahead = Journeys.records().filter(journey => journey.status === 'planejada' && journey.startDate && (journey.endDate || journey.startDate) >= now().day).map(journey => journey.id), mine = ++turn;
    if (!ahead.length) return;
    try {
      const fresh = await allRows(() => query().in('trip_id', ahead).order('created_at').order('id'));
      if (mine !== turn) return;
      ahead.forEach(id => keep(id, fresh.filter(item => item.trip_id === id))); Social.renderPending();
    } catch { /* the copy of this device is used */ }
  }
  /* For Início, during a trip: what comes next today. */
  function todayMarkup() {
    const { day, time } = now(), journey = Journeys.records().find(one => one.status === 'planejada' && one.startDate && one.startDate <= day && (one.endDate || one.startDate) >= day);
    if (!journey) return '';
    const entries = dayList(items.get(journey.id) || Cache.read(`plan:${journey.id}`) || [], day), at = entry => hour(entry.ends ? entry.item.end_time : entry.item.item_time), next = entries.findIndex(entry => !at(entry) || at(entry) >= time), left = next < 0 ? [] : entries.slice(next);
    if (!left.length) return '';
    const { item, ends } = left[0], city = calendar(journey).find(one => one.date === day)?.stay?.city;
    return `<div class="notice"><span>Hoje${city ? ` em ${esc(city)}` : ''}: ${[at(left[0]), ends ? `${sleeps(item) ? 'saída de' : 'fim de'} ${esc(item.title)}` : esc(item.title)].filter(Boolean).join(' ')}${left.length > 1 ? ` e mais ${left.length - 1}` : ''}</span>${act('today', journey.id, 'Ver', '')}</div>`;
  }
  /* The plan as a message, for who has no account. */
  function asText(journey) {
    const list = items.get(journey.id) || [], dates = [...new Set(list.flatMap(item => [item.item_date, item.end_date]).filter(Boolean))].sort(), days = calendar(journey);
    const text = ({ item, ends }) => `${hour(ends ? item.end_time : item.item_time) ? `${hour(ends ? item.end_time : item.item_time)} ` : ''}${ends && sleeps(item) ? 'Saída de ' : ''}${item.title}${ends && !sleeps(item) ? ' (chegada)' : ''}${!ends && item.address ? ` (${item.address})` : ''}`;
    return [`${journey.name}, ${formatDateRange(journey.startDate, journey.endDate)}`, ...dates.map(date => { const city = days.find(day => day.date === date)?.cities.join(', depois '); return `*${shortDay(date)}${city ? `, ${city}` : ''}*\n${dayList(list, date).map(text).join('\n')}`; })].join('\n\n');
  }

  /* ---- Writing an item ---- */
  const WORDS = {
    hospedagem: ['Entrada', 'Saída', 'Nome do hotel ou de quem recebe', 'Ainda não sei'], voo: ['Sai', 'Chega', 'Ex: São Paulo para Paris', 'No mesmo dia'], transporte: ['Sai', 'Chega', 'Ex: Trem para Nice', 'No mesmo dia'],
    restaurante: ['Dia', '', 'Ex: Jantar no Mercado'], evento: ['Dia', '', 'Ex: Show, jogo ou festa'], custo: ['Dia', '', 'Ex: Seguro viagem'], passeio: ['Dia', '', 'Ex: Museu do Louvre'] };
  function form(journey, item, start = {}) {
    const from = item || start, days = calendar(journey), listed = days.length > 0 && days.length <= 62, everyone = Social.participants(journey), stays = M.stays(journey), blocksNow = blocks(days);
    const cityOf = date => days.find(day => day.date === date)?.stay?.city || '', blockOf = date => blocksNow.find(block => block.days.some(day => day.date === date));
    const field = (label, name, attributes = '', value = '') => `<label class="field"><span class="label">${label}</span><input class="form-input" name="${name}" value="${esc(value)}" ${attributes}></label>`;
    const choices = (name, list, chosen, kind = '') => `<div class="choices ${kind}">${list.map(([value, text, picture]) => `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? ' checked' : ''}><span>${picture ? icon(picture) : ''}${text}</span></label>`).join('')}</div>`;
    // The days of the trip are chosen by name; any other one opens the calendar of the phone.
    const dayField = (name, value) => { const other = Boolean(value) && !days.some(day => day.date === value);
      return `<div class="field"><label class="label" for="plan-${name}"></label>${listed ? `<select class="control" id="plan-${name}" data-day-of="${name}"><option value="">Sem dia ainda</option>${days.map(day => `<option value="${day.date}"${day.date === value ? ' selected' : ''}>${shortDay(day.date)}${stays.length > 1 && day.stay ? `, ${esc(day.stay.city)}` : ''}</option>`).join('')}<option value="other"${other ? ' selected' : ''}>Outra data…</option></select>` : ''}<input class="form-input" ${listed ? 'aria-label="Outra data"' : `id="plan-${name}"`} name="${name}" type="date" value="${esc(value)}"${listed && !other ? ' hidden' : ''}></div>`; };
    const writer = item && item.created_by !== Account.me() ? author(journey, item) : '', category = from.category || 'passeio', extra = item && (Number(item.estimated_cost) || item.url || item.notes) || category === 'custo';
    let point = item?.lat != null ? [item.lat, item.lng] : null, picker = null, cityTouched = Boolean(item?.city && item.city !== cityOf(item.item_date)), endTouched = Boolean(from.end_date);
    const sheet = Panel.open({
      title: item ? 'Editar item' : 'Adicionar ao roteiro', button: item ? 'Salvar' : 'Adicionar', onClose: () => picker?.remove(),
      body: `<fieldset class="field"><legend class="label">O que é</legend>${choices('category', Object.entries(CATEGORIES).map(([value, [text, picture]]) => [value, text, picture]), category, 'four')}</fieldset>
        ${field('Título', 'title', 'maxlength="120" autocomplete="off"', from.title)}
        <div class="pair when">${dayField('item_date', from.item_date || '')}${field('Hora', 'item_time', 'type="time"', hour(from.item_time))}</div>
        <div class="pair when" id="plan-end">${dayField('end_date', from.end_date || '')}${field('Hora', 'end_time', 'type="time"', hour(from.end_time))}</div>
        <div class="pair">${field('Endereço ou lugar', 'address', 'maxlength="200" autocomplete="off"', from.address)}${field('Cidade', 'city', 'maxlength="120" autocomplete="off" list="plan-cities"', from.city ?? (cityOf(from.item_date) || (stays.length === 1 ? stays[0].city : '')))}<datalist id="plan-cities">${[...new Set(stays.map(stop => stop.city))].map(city => `<option value="${esc(city)}">`).join('')}</datalist></div>
        <div class="place"><div>${act('place-find', '', `${icon('search')}Achar no mapa`)}${act('place-mark', '', `${icon('map-pin')}Marcar no mapa`)}<button type="button" class="link danger" data-plan="place-clear" hidden>Tirar do mapa</button></div><p class="empty" id="place-status" role="status"></p><div id="place-results" class="rows"></div><div id="place-map" class="plan-map" hidden></div></div>
        <details class="more-fields"${extra ? ' open' : ''}><summary>Valor, link e anotações${icon('chevron-down')}</summary>
        <div class="pair">${field('Valor (R$)', 'cost', 'inputmode="decimal" autocomplete="off" placeholder="0,00"', item && Number(item.estimated_cost) ? Number(item.estimated_cost).toFixed(2).replace('.', ',') : '')}
          <fieldset class="field"><legend class="label">Quem paga</legend>${choices('is_shared', [['1', 'Todos'], ['', writer ? `Só ${esc(writer)}` : 'Só eu']], (item?.is_shared ?? true) ? '1' : '')}</fieldset></div><p class="empty" id="share-note" role="status"></p>
        ${field('Link', 'url', 'inputmode="url" maxlength="500" autocomplete="off" autocapitalize="none" placeholder="https://"', item?.url)}
        <label class="field"><span class="label">Anotações</span><textarea class="control" name="notes" rows="2" maxlength="1000">${esc(item?.notes)}</textarea></label></details>
        ${item ? act('delete', item.id, `${icon('trash')}Apagar item`, 'link danger') : ''}`,
      async submit(sent) {
        const values = Object.fromEntries(new FormData(sent)), cost = Money.read(values.cost), spans = Boolean(WORDS[values.category][1]);
        let url = values.url.trim(), endDate = spans && values.end_date !== values.item_date ? values.end_date : '';
        const endTime = spans ? values.end_time : '';
        if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
        if (!values.title.trim()) return values.category === 'hospedagem' ? 'Escreva o nome da hospedagem.' : 'Escreva o título.';
        if ((values.item_time || endDate || endTime) && !values.item_date) return 'Escolha também o dia.';
        if (endDate && endDate < values.item_date) return values.category === 'hospedagem' ? 'A saída vem depois da entrada.' : 'A chegada vem depois da saída.';
        if (cost === null) return 'Confira o valor. Exemplo: 1.250,50';
        if (url && !/^https?:\/\/\S+$/i.test(url)) return 'O link precisa começar com https://';
        const next = { title: values.title.trim(), category: values.category, item_date: values.item_date || null, item_time: values.item_time || null, end_date: endDate || null, end_time: endTime || null, city: values.city.trim(), address: values.address.trim(), lat: point?.[0] ?? null, lng: point?.[1] ?? null, estimated_cost: cost, is_shared: Boolean(values.is_shared), url, notes: values.notes.trim() };
        if (item) {
          // Only what changed goes, so two people can work on the same item.
          const same = (field, value) => field.endsWith('_time') ? hour(item[field]) === hour(value) : field === 'estimated_cost' ? Number(item[field]) === value : (item[field] ?? null) === value, edits = Object.fromEntries(Object.entries(next).filter(([field, value]) => !same(field, value)));
          if (Object.keys(edits).length) await Social.changed(db().from('itinerary_items').update(edits).eq('id', item.id).select('id'));
        } else await Account.run(db().from('itinerary_items').insert({ trip_id: journey.id, ...next }));
        if (next.item_date) opened.get(journey.id)?.add(blockOf(next.item_date)?.days[0].date);
        await load(journey.id); showToast(item ? 'Item salvo.' : 'Item adicionado.', 'success');
        if (next.item_date !== item?.item_date) document.querySelector(`#trip-plan [data-day="${next.item_date}"]`)?.scrollIntoView({ block: 'center' });
      }
    });
    const find = selector => sheet.querySelector(selector), fields = sheet.elements, status = find('#place-status'), results = find('#place-results'), area = find('#place-map'), clear = find('[data-plan="place-clear"]');
    const setDay = (name, value) => { fields[name].value = value; const pick = find(`[data-day-of="${name}"]`); if (pick) { pick.value = !value || days.some(day => day.date === value) ? value : 'other'; fields[name].hidden = pick.value !== 'other'; } };
    /* The words, the second date and the city follow what is chosen, until the person writes another one. */
    function follow() {
      const kind = fields.category.value, [first, second, example, none] = WORDS[kind], date = fields.item_date.value;
      find('[for="plan-item_date"]').textContent = first; fields.title.placeholder = example; find('#plan-end').hidden = !second;
      if (second) { find('[for="plan-end_date"]').textContent = second; const empty = find('#plan-end_date option[value=""]'); if (empty) empty.textContent = none; }
      if (!endTouched) { const leave = kind === 'hospedagem' && blockOf(date)?.leave; setDay('end_date', leave && leave > date ? leave : ''); }
      if (!cityTouched && cityOf(date)) fields.city.value = cityOf(date);
      if (kind === 'custo') find('.more-fields').open = true;
    }
    sheet.addEventListener('change', event => {
      const name = event.target.dataset.dayOf;
      if (name) { const other = event.target.value === 'other'; fields[name].hidden = !other; if (!other) fields[name].value = event.target.value; else if (!fields[name].value) fields[name].value = journey.startDate; }
      if ((name || event.target.name) === 'end_date') endTouched = true;
      follow(); note();
    });
    const tell = text => { clear.hidden = !point; status.textContent = text ?? (point ? 'Está no mapa. Toque ou arraste o pino para ajustar.' : ''); };
    /* Says who shares, when not everyone is in that city. */
    const note = () => { const who = sharers(journey, { city: fields.city.value.trim(), item_date: fields.item_date.value }, everyone); find('#share-note').textContent = fields.is_shared.value && who.length < everyone.length ? `Divide entre quem está nessa parte: ${andList(who.map(person => person.user === Account.me() ? 'você' : person.name))}.` : ''; };
    sheet.addEventListener('input', event => { if (event.target.name === 'city') cityTouched = true; note(); }); follow(); note();
    const openMap = zoom => { area.hidden = false; picker ||= Streets.picker(area, point, value => { point = value; tell(); }); if (point) picker.put(point, zoom); };
    if (point) { openMap(); tell(); }
    sheet.addEventListener('click', async event => {
      const action = event.target.closest('[data-plan]')?.dataset.plan, choice = event.target.closest('[data-point]');
      if (choice) { point = JSON.parse(choice.dataset.point); results.innerHTML = ''; openMap(15); tell(); }
      if (action === 'place-mark') { results.innerHTML = ''; openMap(); tell(point ? undefined : 'Aproxime e toque no lugar.'); }
      if (action === 'place-clear') { point = null; picker?.remove(); picker = null; area.hidden = true; tell(''); }
      if (action !== 'place-find') return;
      const text = [fields.address.value.trim() || (fields.category.value === 'hospedagem' ? fields.title.value.trim() : ''), fields.city.value.trim()].filter(Boolean).join(', ');
      results.innerHTML = '';
      if (!text) { status.textContent = 'Escreva a cidade ou o endereço primeiro.'; return; }
      status.textContent = 'Procurando…';
      try {
        const places = await Streets.find(text);
        status.textContent = places.length ? 'Qual destes?' : 'Não achei. Tente o nome do lugar com a cidade ou marque no mapa.';
        results.innerHTML = places.map(place => `<button type="button" class="row" data-point="${esc(JSON.stringify(place.point))}">${icon('map-pin')}<span class="row-text">${esc(place.label)}</span></button>`).join('');
        refreshIcons();
      } catch { status.textContent = 'A busca não respondeu. Tente de novo ou marque no mapa.'; }
    });
  }

  /* ---- Taps ---- */
  async function run(action, id) {
    if (action === 'today') { Journeys.detail(id); return; }
    const journey = Journeys.find(Journeys.current()), list = items.get(journey?.id) || [];
    if (!journey) return;
    if (action === 'new') { const first = calendar(journey)[0]?.date || '', today = now().day; form(journey, null, { item_date: id || (list.length || !first ? '' : first < today && calendar(journey).some(day => day.date === today) ? today : first) }); }
    if (action === 'gap') { const [date, category] = id.split('|'), gap = gaps(journey, list).find(one => one.date === date && one.category === category); if (gap) form(journey, null, { category, title: gap.title, item_date: date, end_date: gap.end || '', city: gap.city }); }
    if (action === 'item') { const item = list.find(one => one.id === id); if (item) form(journey, item); }
    if (action === 'share') await Social.share(asText(journey));
    if (action === 'delete' && confirm('Apagar este item?')) { await Social.changed(db().from('itinerary_items').delete().eq('id', id).select('id')); Panel.close(); await load(journey.id); showToast('Item apagado.', 'success'); }
  }
  let busy = false;
  if (typeof document !== 'undefined') {
    document.addEventListener('click', async event => {
      const button = event.target.closest('[data-plan]');
      if (!button || busy || button.dataset.plan.startsWith('place-')) return;
      busy = true;
      try { await run(button.dataset.plan, button.dataset.id); } catch (error) { showToast(Account.explain(error), 'error'); }
      busy = false;
    });
    // The cities left open stay open when the plan is drawn again.
    document.addEventListener('toggle', event => { const block = event.target.dataset?.block, open = opened.get(Journeys.current()); if (block && open) open[event.target.open ? 'add' : 'delete'](block); }, true);
  }
  return { ITEM, calendar, blocks, gaps, dayList, draw, load, gather, todayMarkup, asText };
})();
if (typeof module !== 'undefined') module.exports = { Money, Plan, Streets };
