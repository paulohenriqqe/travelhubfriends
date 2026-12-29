/* The plan of a moment, day by day: what is booked, what is still missing, where it is on the map and what each one pays. */
const CATEGORIES = { passeio: ['Passeio', 'footprints'], restaurante: ['Restaurante', 'utensils'], evento: ['Evento', 'ticket'], hospedagem: ['Hospedagem', 'bed-double'], voo: ['Voo', 'plane'], transporte: ['Transporte', 'train-front'], custo: ['Custo', 'wallet'] };

/* The places of the plan, as links to Google Maps. */
const Streets = (() => {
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
  return { link, route };
})();

const CURRENCIES = { BRL: ['R$', 'real'], EUR: ['€', 'euro'], USD: ['US$', 'dólar'] };
const Money = {
  /* How much of each one makes a euro. The ones of the day come from the European Central Bank; these are for a first time without internet. */
  rates: { date: '2026-12-28', EUR: 1, BRL: 6.0621, USD: 1.0677 }, shown: 'BRL',
  /* The cost of an item, in cents of the currency on the screen. */
  of(item, to = Money.shown) { const from = item.currency || 'BRL', cents = Money.cents(item.estimated_cost); return from === to ? cents : Math.round(cents * Money.rates[to] / Money.rates[from]); },
  /* Once a day. True when the values changed. */
  async refresh() {
    const kept = Cache.read('rates');
    if (kept?.BRL && kept.USD) Money.rates = kept;
    if (kept && Date.now() - kept.read < 432e5) return false;
    try {
      const response = await fetch(RATES_URL), { date, rates } = response.ok ? await response.json() : {};
      if (!(rates?.BRL > 0 && rates.USD > 0)) return false;
      Money.rates = { date, EUR: 1, BRL: rates.BRL, USD: rates.USD, read: Date.now() }; Cache.write('rates', Money.rates);
      return true;
    } catch { return false; }
  },
  cents: value => Math.round(Number(value || 0) * 100),
  show: (cents, currency = Money.shown) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(cents / 100),
  /* In a column, only the cents that exist. */
  brief: (cents, currency = Money.shown) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100),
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
      const cents = Money.of(item), author = parts.find(person => person.user && person.user === item.created_by);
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
  const ITEM = 'id, trip_id, title, category, item_date, item_time, end_date, end_time, city, address, lat, lng, estimated_cost, currency, booked, is_shared, url, notes, created_by, created_at';
  const items = new Map(), $ = id => document.getElementById(id), esc = value => escapeHtml(value ?? ''), M = TravelHubModel, db = () => Account.db();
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
    const move = (date, title, category, city, via = []) => { if (!taken(date) && date >= today) found.push({ date, title, category, city, text: title + (via.length ? `, por ${via.join(' e ')}` : '') }); };
    // With the way there and back said, each ticket by its name.
    const said = Ways.tickets(journey), book = (date, list) => list.forEach(({ from, to, way, via }) => move(date, `${from.city} para ${to.city}`, way === 'plane' ? 'voo' : 'transporte', to.city, via));
    if (first && said) book(days[0].date, said.there); else if (first) move(days[0].date, `Ida para ${first.city}`, kind(home, first), first.city);
    groups.slice(1).forEach((block, i) => { const from = groups[i].stay; if (from && block.stay && M.key(from.city) !== M.key(block.stay.city) && journey.ways?.in?.[block.stay.id]?.way !== 'car') move(block.days[0].date, `${from.city} para ${block.stay.city}`, kind(from, block.stay), block.stay.city); });
    if (first && said) book(days.at(-1).date, said.back); else if (first && journey.ways?.end !== 'stay') move(days.at(-1).date, 'Volta para casa', kind(home, groups.at(-1).stay || first), groups.at(-1).stay?.city || '');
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

  /* A shared cost is of who is in that city: by its name or, without it, by the day. */
  function sharers(journey, item, everyone = Social.participants(journey)) {
    const stays = M.stays(journey), at = stop => item.item_date && stop.startDate && item.item_date >= stop.startDate && item.item_date <= (stop.endDate || stop.startDate);
    let where = stays.filter(stop => item.city && M.key(stop.city) === M.key(item.city));
    if (where.length > 1 && where.some(at)) where = where.filter(at);
    if (!where.length) where = stays.filter(at);
    return where.length ? everyone.filter(person => where.some(stop => Social.isHere(person, stop))) : everyone;
  }

  /* ---- On the page: one day at a time ---- */
  const author = (journey, item) => Social.participants(journey).find(person => person.user === item.created_by)?.name || '';
  const nights = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5), nightsOf = item => item.end_date ? nights(item.item_date, item.end_date) : 0;
  const title = day => { const text = longDay(day).replace('-feira', ''); return text[0].toUpperCase() + text.slice(1); };
  const slot = '<div data-editor></div>';
  /* A cost without a day is only in Custos. */
  const isIdea = item => !item.item_date && item.category !== 'custo';
  /* The day of the strip that is open and what is being written: { id, item, place, node, before, stale }. "place" is where the form stands: a day, "ideias" or "custos". */
  const chosen = new Map();
  let editing = null;
  /* The days of the moment and, around them, the ones with something written: the flight that leaves the night before. */
  function strip(journey, list) {
    const days = calendar(journey), dates = new Set(days.map(day => day.date)), extra = [...new Set(list.flatMap(item => [item.item_date, item.end_date]).filter(date => date && !dates.has(date)))];
    return [...days, ...extra.map(date => ({ date, cities: [], out: true, stay: { id: date < journey.startDate ? 'antes' : 'depois', city: !journey.startDate ? '' : date < journey.startDate ? 'Antes' : 'Depois' } }))].sort((a, b) => a.date.localeCompare(b.date));
  }
  function dayOf(journey, list, days = strip(journey, list)) {
    const kept = chosen.get(journey.id), today = now().day, there = date => days.some(day => day.date === date);
    return kept === 'ideias' || there(kept) ? kept : there(today) ? today : (days.find(day => !day.out) || days[0])?.date || 'ideias';
  }
  function detailOf(item) {
    if (sleeps(item)) return [nightsOf(item) ? plural(nightsOf(item), 'noite', 'noites') : '', item.end_date ? `até ${shortDay(item.end_date)}` : ''].filter(Boolean).join(', ');
    return moves(item) && (item.end_time || item.end_date) ? `Chega ${[item.end_date && item.end_date !== item.item_date ? shortDay(item.end_date) : '', item.end_time ? `às ${hour(item.end_time)}` : ''].filter(Boolean).join(' ')}` : '';
  }
  /* A flight, a transport or a stay is an idea until somebody says that it is booked. */
  const books = item => moves(item) || sleeps(item), stateOf = (journey, item) => !books(item) || journey.status !== 'planejada' ? '' : item.booked ? `<small class="booked">${icon('check')}Reservado</small>` : '<small class="to-book">A reservar</small>';
  const original = item => (item.currency || 'BRL') === Money.shown ? '' : `<small>${Money.brief(Money.cents(item.estimated_cost), item.currency || 'BRL')}</small>`;
  function line(journey, { item, ends }, dated = true) {
    const at = hour(ends ? item.end_time : item.item_time), picture = tile(icon(ends && sleeps(item) ? 'log-out' : (CATEGORIES[item.category] || CATEGORIES.passeio)[1])), time = dated ? `<span class="at">${at}</span>` : '';
    if (!ends && editing?.item?.id === item.id && editing.place !== 'custos') return `<li class="open">${slot}</li>`;
    if (ends) return `<li class="ends">${act('item', item.id, `${time}${picture}<span class="row-text"><strong>${sleeps(item) ? 'Saída de ' : ''}${esc(item.title)}</strong>${sleeps(item) ? '' : '<small>Chegada</small>'}</span>`, 'row')}</li>`;
    const several = Social.participants(journey), place = [item.address, item.address && M.key(item.address).includes(M.key(item.city)) ? '' : item.city].filter(Boolean).join(', '), cost = Money.of(item), who = author(journey, item), share = item.is_shared ? sharers(journey, item, several).length : 0;
    return `<li>${act('item', item.id, `${time}${picture}<span class="row-text"><strong>${esc(item.title)}</strong>${detailOf(item) ? `<small>${esc(detailOf(item))}</small>` : ''}${item.address ? `<small>${esc(place)}</small>` : ''}${item.notes ? `<small class="plan-note">${esc(item.notes)}</small>` : ''}${who && several.length > 1 && item.created_by !== Account.me() ? `<small>Por ${esc(who)}</small>` : ''}${stateOf(journey, item)}</span>${cost ? `<span class="row-side">${Money.brief(cost)}${original(item)}${!item.is_shared && several.length > 1 ? '<small>individual</small>' : item.is_shared && share < several.length ? `<small>${plural(share, 'pessoa', 'pessoas')}</small>` : ''}</span>` : ''}`, 'row')}</li>`;
  }
  const adder = (place, text) => editing && !editing.item && !editing.want && editing.place === place ? slot : act('new', place, `${icon('plus')}${text}`, 'plan-add');
  const wantId = gap => `${gap.date}|${gap.category}|${gap.city}`;
  const want = (gap, dated) => dated && editing?.want === wantId(gap) ? slot : act('gap', wantId(gap), `${dated ? '<span class="at"></span>' : ''}${tile(icon(CATEGORIES[gap.category][1]))}<span class="row-text">${esc(gap.text)}</span>${icon('plus')}`, 'row want');
  function dayMarkup(journey, list, days, date) {
    const i = days.findIndex(day => day.date === date), day = days[i], entries = dayList(list, date), missing = gaps(journey, list).filter(gap => gap.nights ? date >= gap.date && date < gap.end : gap.date === date).sort((a, b) => Boolean(a.nights) - Boolean(b.nights));
    const spent = entries.filter(entry => !entry.ends).reduce((sum, entry) => sum + Money.of(entry.item), 0), same = days.filter(one => one.stay?.id === day.stay?.id && !one.out), several = blocks(days.filter(one => !one.out)).length > 1;
    const where = day.out ? 'Fora das datas da viagem' : day.cities.length > 1 ? day.cities.join(', depois ') : day.stay ? `${day.stay.city}${same.length > 1 ? `, dia ${same.indexOf(day) + 1} de ${same.length}` : ''}` : several ? 'Sem cidade definida' : '';
    const bed = list.find(item => sleeps(item) && item.item_date && item.item_date < date && date < (item.end_date || ''));
    const step = (to, name, text) => days.length > 1 ? `<button type="button" class="icon-button" data-plan="day" data-id="${to?.date || ''}" aria-label="${text}" title="${text}"${to ? '' : ' disabled'}>${icon(name)}</button>` : '';
    return `<header class="day-head"><div><h3>${date === now().day ? 'Hoje, ' : ''}${date === now().day ? title(date).toLowerCase() : title(date)}</h3>${where ? `<p>${esc(where)}</p>` : ''}</div><span>${step(days[i - 1], 'chevron-left', 'Dia anterior')}${step(days[i + 1], 'chevron-right', 'Próximo dia')}</span></header>
      <ol class="agenda" data-day="${date}">${entries.map(entry => line(journey, entry)).join('')}${missing.map(gap => `<li${editing?.want === wantId(gap) ? ' class="open"' : ''}>${want(gap, true)}</li>`).join('')}${bed && editing?.item?.id !== bed.id ? `<li class="bed">${act('item', bed.id, `<span class="at"></span>${tile(icon('bed-double'))}<span class="row-text"><strong>${esc(bed.title)}</strong><small>Noite ${nights(bed.item_date, date) + 1} de ${nightsOf(bed)}</small></span>`, 'row')}</li>` : ''}</ol>
      ${bed && editing?.item?.id === bed.id && editing.place !== 'custos' ? slot : ''}${spent ? `<p class="day-total"><span>Custos do dia</span><b>${Money.brief(spent)}</b></p>` : ''}${adder(date, 'Adicionar neste dia')}`;
  }
  function stripMarkup(journey, list, days, open) {
    const loose = list.filter(isIdea).length, today = now().day;
    if (days.length < 2 && !loose && open !== 'ideias') return '';
    const chip = ({ date, stay }) => { const amount = dayList(list, date).length; return `<button type="button" class="day-chip${date === open ? ' on' : ''}${date === today ? ' today' : ''}" data-plan="day" data-id="${date}" aria-pressed="${date === open}" aria-label="${shortDay(date)}${stay?.city ? `, ${esc(stay.city)}` : ''}${amount ? `, ${plural(amount, 'item', 'itens')}` : ''}"><small>${shortDay(date).slice(0, 3)}</small><b>${Number(date.slice(8))}</b>${amount ? '<i></i>' : ''}</button>`; };
    return `<div class="day-scroll"><div class="day-strip" role="group" aria-label="Dias">${blocks(days).map(block => `<div class="day-group"><span>${esc(block.stay?.city || '')}</span><div>${block.days.map(chip).join('')}</div></div>`).join('')}<div class="day-group"><span></span><div><button type="button" class="day-chip idea${open === 'ideias' ? ' on' : ''}" data-plan="day" data-id="ideias" aria-pressed="${open === 'ideias'}">${icon('lightbulb')}<small>Ideias</small>${loose ? '<i></i>' : ''}</button></div></div></div>${[['back', 'chevron-left', 'Dias anteriores'], ['on', 'chevron-right', 'Próximos dias']].map(([way, picture, text]) => `<button type="button" class="day-more ${way}" data-plan="slide" data-id="${way}" aria-label="${text}" title="${text}" hidden>${icon(picture)}</button>`).join('')}</div>`;
  }
  function ideasMarkup(journey, list, days) {
    const loose = list.filter(isIdea);
    return `<header class="day-head"><div><h3>Ideias</h3><p>${days.length ? 'O que ainda não tem dia' : 'Com as datas da viagem, os dias aparecem aqui'}</p></div>${days.length ? '' : `<button type="button" class="link" data-journey-action="edit" data-id="${esc(journey.id)}">${icon('calendar')}Escolher as datas</button>`}</header>
      <ol class="agenda loose">${loose.map(item => line(journey, { item }, false)).join('')}</ol>${adder('ideias', 'Adicionar uma ideia')}`;
  }
  function markup(journey) {
    const list = items.get(journey.id);
    if (!list) return '<p class="empty">Carregando…</p>';
    const days = strip(journey, list), open = dayOf(journey, list, days), route = open === 'ideias' ? '' : Streets.route(dayList(list, open).filter(entry => !entry.ends && !moves(entry.item)).map(entry => entry.item));
    return `${stripMarkup(journey, list, days, open)}${open === 'ideias' ? ideasMarkup(journey, list, days) : dayMarkup(journey, list, days, open)}
      ${list.some(item => item.item_date) ? `<div class="plan-foot">${route ? `<a class="link" href="${esc(route)}" target="_blank" rel="noopener">${icon('route')}Caminho do dia no Google Maps</a>` : ''}${act('share', journey.id, `${icon('share-2')}Mandar o roteiro para o grupo`)}</div>` : ''}`;
  }

  /* ---- The summary: what is booked and what is missing ---- */
  /* How many of the trips and beds are ready, for the bar, and what each city still needs. */
  function status(journey) {
    const list = items.get(journey.id);
    if (!list) return null;
    const none = gaps(journey, []), missing = gaps(journey, list), beds = gap => gap.nights ? blocks(calendar(journey)).filter(block => block.days.some(day => day.date >= gap.date && day.date < gap.end)).map(block => `b${block.days[0].date}`) : [`m${gap.date}|${gap.title}`];
    // An idea keeps the place of what is missing, but only what is booked counts as ready.
    const all = new Set(none.flatMap(beds)), left = new Set(gaps(journey, list.filter(item => !books(item) || item.booked)).flatMap(beds));
    return { all: all.size, done: [...all].filter(key => !left.has(key)).length, missing, ideas: list.filter(item => books(item) && !item.booked && item.item_date) };
  }
  function needsMarkup(journey) {
    const now = status(journey);
    if (!now?.all) return '';
    const idea = item => act('item', item.id, `${tile(icon(CATEGORIES[item.category][1]))}<span class="row-text"><strong>${esc(item.title)}</strong><small>${esc([shortDay(item.item_date), sleeps(item) ? detailOf(item) : hour(item.item_time)].filter(Boolean).join(', '))}</small></span>${Number(item.estimated_cost) ? `<span class="row-side">${Money.brief(Money.of(item))}${original(item)}</span>` : ''}`, 'row');
    const order = [...now.missing.map(gap => ({ date: gap.date, last: Boolean(gap.nights), text: want(gap) })), ...now.ideas.map(item => ({ date: item.item_date, last: sleeps(item), text: idea(item) }))].sort((a, b) => a.date.localeCompare(b.date) || a.last - b.last).map(one => one.text);
    return `<section class="part">${heading('ticket-check', 'Reservas', `<span class="note">${now.done} de ${now.all} ${now.all === 1 ? 'feita' : 'feitas'}</span>`)}<div class="ready-bar" role="img" aria-label="${now.done} de ${now.all} prontas"><span style="width:${now.done / now.all * 100}%"></span></div>
      ${order.length ? `<div class="rows needs">${order.slice(0, 3).join('')}</div>${order.length > 3 ? `<details class="needs-more"><summary>Ver mais ${order.length - 3}${icon('chevron-down')}</summary><div class="rows needs">${order.slice(3).join('')}</div></details>` : ''}` : '<p class="empty">Tudo pronto.</p>'}</section>`;
  }

  /* ---- The costs ---- */
  /* The kinds that are open in the list. */
  const unfolded = new Set();
  function costsMarkup(journey) {
    const list = items.get(journey.id);
    if (!list) return '<p class="empty">Carregando…</p>';
    const everyone = Social.participants(journey), sum = Money.split(list, everyone, item => sharers(journey, item, everyone)), several = everyone.length > 1, paid = list.filter(item => Number(item.estimated_cost) || item.category === 'custo').sort((a, b) => Money.of(b) - Money.of(a));
    const person = one => `<div class="row">${Social.face(one.name, one.user)}<span class="row-text"><strong>${esc(one.name)}</strong>${one.own ? `<small>${Money.show(one.shared)} da divisão e ${Money.show(one.own)} individual</small>` : ''}</span><span class="row-side">${Money.show(one.total)}</span></div>`;
    const cost = item => editing?.place === 'custos' && editing.item?.id === item.id ? slot : act('cost', item.id, `<span class="row-text">${esc(item.title)}<small>${[item.item_date && shortDay(item.item_date), !several ? '' : !item.is_shared ? `só ${item.created_by === Account.me() ? 'você' : esc(author(journey, item) || 'uma pessoa')}` : sharers(journey, item, everyone).length < everyone.length ? `dividido por ${sharers(journey, item, everyone).length}` : ''].filter(Boolean).join(', ')}</small></span><span class="row-side">${Money.show(Money.of(item))}${original(item)}</span>`, 'row');
    // One line for each kind, the biggest first; its items are inside.
    const kinds = Object.keys(CATEGORIES).map(kind => ({ kind, own: paid.filter(item => (CATEGORIES[item.category] ? item.category : 'custo') === kind) })).filter(({ own }) => own.length).map(one => ({ ...one, sum: one.own.reduce((sum, item) => sum + Money.of(item), 0) })).sort((a, b) => b.sum - a.sum);
    const group = ({ kind, own, sum }) => `<details class="cost-kind" data-kind="${kind}"${kinds.length === 1 || unfolded.has(kind) ? ' open' : ''}><summary class="row">${tile(icon(CATEGORIES[kind][1]))}<span class="row-text"><strong>${{ restaurante: 'Comida', transporte: 'Trajeto', custo: 'Outros' }[kind] || CATEGORIES[kind][0]}</strong><small>${plural(own.length, 'item', 'itens')}</small></span><span class="row-side">${Money.show(sum)}</span>${icon('chevron-down')}</summary>${own.map(cost).join('')}</details>`;
    return `<header class="cost-total"><b>${Money.show(sum.total)}</b>${sum.total ? '' : '<span>Nenhum custo ainda</span>'}<div class="currency" role="group" aria-label="Mostrar em">${Object.entries(CURRENCIES).map(([code, [sign, word]]) => `<button type="button" data-plan="currency" data-id="${code}" aria-pressed="${code === Money.shown}" aria-label="Mostrar em ${word}">${sign}</button>`).join('')}</div>${Money.shown !== 'BRL' || paid.some(item => (item.currency || 'BRL') !== 'BRL') ? `<p>Cotação de ${dayMonth(Money.rates.date)}: euro a ${Money.show(Math.round(Money.rates.BRL * 100), 'BRL')} e dólar a ${Money.show(Math.round(Money.rates.BRL / Money.rates.USD * 100), 'BRL')}.</p>` : ''}</header>
      ${several && sum.total ? `<section class="part">${heading('users', 'Quanto fica para cada um')}<div class="rows costs-people">${sum.people.map(person).join('')}</div>${sum.gone ? `<p class="empty">${Money.show(sum.gone)} são de quem já saiu.</p>` : ''}</section>` : ''}
      <section class="part">${paid.length ? `${heading('wallet', 'Por tipo')}<div class="rows costs-list">${kinds.map(group).join('')}</div>` : ''}${adder('custos', 'Adicionar um custo')}</section>`;
  }

  /* The panes are drawn apart from the rest, so new items never move the page. What is being written is never thrown away. */
  function draw(id, force = false) {
    const journey = Journeys.find(id);
    if (!journey || Journeys.current() !== id || !$('trip-plan')) return;
    if ($('trip-needs')) $('trip-needs').innerHTML = needsMarkup(journey);
    if (!force && editing?.id === id && editing.node.isConnected) { editing.stale = true; refreshIcons(); return; }
    const at = document.querySelector('.day-strip')?.scrollLeft, page = document.querySelector('.content'), top = page.scrollTop, pane = $('trip-plan');
    pane.style.minHeight = ''; pane.innerHTML = markup(journey); $('trip-costs').innerHTML = costsMarkup(journey);
    if (editing?.id === id) document.querySelector('[data-editor]')?.replaceWith(editing.node);
    // A day with less in it never pulls the page: what is on the screen stays at the same height.
    if (top && pane.offsetWidth) { pane.style.minHeight = `${top + page.clientHeight - (pane.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop)}px`; page.scrollTop = top; }
    refreshIcons(); settle(id, at);
  }
  /* The arrows say that there are more days to that side, and go away at the end of it. */
  function edges() {
    const row = document.querySelector('.day-strip'); if (!row) return;
    row.parentElement.querySelector('.day-more.back').hidden = row.scrollLeft < 8;
    row.parentElement.querySelector('.day-more.on').hidden = row.scrollLeft + row.clientWidth > row.scrollWidth - 8;
  }
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof window !== 'undefined') { document.addEventListener('scroll', event => { if (event.target.classList?.contains('day-strip')) edges(); }, true); window.addEventListener('resize', edges); document.addEventListener('toggle', event => { const kind = event.target.dataset?.kind; if (kind) unfolded[event.target.open ? 'add' : 'delete'](kind); }, true); }
  /* Only what is on the screen has a size: the strip shows the open day in the middle. */
  function settle(id, from) {
    if (state.activeView !== 'trip' || !$('trip-plan')?.offsetWidth) return;
    const row = document.querySelector('.day-strip'), day = row?.querySelector('.on');
    if (day) {
      const left = day.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft - (row.clientWidth - day.offsetWidth) / 2;
      if (from !== undefined) row.scrollLeft = from;
      row.scrollTo({ left, behavior: from === undefined || calm() ? 'auto' : 'smooth' });
    }
    edges();
  }
  /* An answer that left before a newer one is not used. */
  let turn = 0;
  const query = () => db().from('itinerary_items').select(ITEM), keep = (id, list) => { items.set(id, list); Cache.write(`plan:${id}`, list); };
  async function load(id) {
    const kept = Cache.read('currency'), rates = Cache.read('rates');
    if (kept in CURRENCIES) Money.shown = kept;
    if (rates?.BRL && rates.USD) Money.rates = rates;
    if (!items.has(id)) { const kept = Cache.read(`plan:${id}`); if (kept) { items.set(id, kept); draw(id); } }
    turn += 1;
    try {
      const fresh = await allRows(() => query().eq('trip_id', id).order('created_at').order('id'));
      keep(id, fresh); draw(id); Social.renderPending();
      Money.refresh().then(changed => { if (changed) draw(id); });
    } catch (error) { if (!items.has(id) && $('trip-plan') && Journeys.current() === id) $('trip-plan').innerHTML = $('trip-costs').innerHTML = `<p class="empty">${esc(Account.explain(error))}</p>`; refreshIcons(); }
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

  /* ---- Writing an item, right where it goes ---- */
  const KINDS = { passeio: 'Passeio', restaurante: 'Comida', evento: 'Evento', hospedagem: 'Dormir', voo: 'Voo', transporte: 'Trajeto', custo: 'Custo' };
  const WORDS = {
    hospedagem: ['Entrada', 'Saída', 'Nome do hotel ou de quem recebe', 'Ainda não sei'], voo: ['Sai', 'Chega', 'Voo São Paulo para Paris', 'No mesmo dia'], transporte: ['Sai', 'Chega', 'Trem para Nice', 'No mesmo dia'],
    restaurante: ['Dia', '', 'Jantar 20h no mercado'], evento: ['Dia', '', 'Show 21h'], custo: ['Dia', '', 'Seguro viagem'], passeio: ['Dia', '', 'Museu 10h'] };
  const SIGNS = [['passeio', 'passeio|tour|museu|visita|praia|trilha'], ['hospedagem', 'hotel|hostel|pousada|airbnb|resort|hospedagem|check-?in'], ['voo', 'voo|aviao'], ['transporte', 'trem|onibus|metro|carro|balsa|ferry|barco|uber|taxi|transfer'], ['restaurante', 'jantar|almoco|almocar|cafe|restaurante|bar|brunch|lanche|pizza|pizzaria|sorvete'], ['evento', 'show|jogo|festa|festival|teatro|concerto|opera|balada'], ['custo', 'seguro|visto|taxa|chip|gorjeta']];
  /* "Jantar 20h no mercado" says the hour and the kind by itself. */
  function understand(text) {
    const found = text.match(/(?:^|\s)(?:[àa]s\s+)?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))(?=$|[\s,.])/i), words = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const rest = found ? text.replace(found[0], ' ').replace(/\s+/g, ' ').replace(/^[\s,-]+|[\s,-]+$/g, '') : text.trim();
    return { time: found ? `${found[1].padStart(2, '0')}:${found[2] || found[3] || '00'}` : '', title: rest || text.trim(), category: SIGNS.find(([, list]) => new RegExp(`(^|[^a-z])(${list})($|[^a-z])`).test(words))?.[0] || '' };
  }
  const written = () => editing ? JSON.stringify([...new FormData(editing.node)]) : '';
  const clean = () => !editing || !editing.node.isConnected || written() === editing.before || confirm('Descartar o que você escreveu?');
  function shut() { editing = null; }
  /* While something is being written the page is not drawn again; it waits here. */
  const busy = id => Boolean(editing && editing.id === id && editing.node.isConnected);
  function form(journey, { item = null, start = {}, place, gap = '' }) {
    const from = item || start, days = calendar(journey), listed = days.length > 0 && days.length <= 62, everyone = Social.participants(journey), stays = M.stays(journey), blocksNow = blocks(days);
    const cityOf = date => days.find(day => day.date === date)?.stay?.city || '', blockOf = date => blocksNow.find(block => block.days.some(day => day.date === date));
    const field = (label, name, attributes = '', value = '') => `<label class="field"><span class="label">${label}</span><input class="form-input" name="${name}" value="${esc(value)}" ${attributes}></label>`;
    const choices = (name, list, chosen, kind = '') => `<div class="choices ${kind}">${list.map(([value, text, picture]) => `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? ' checked' : ''}><span>${picture ? icon(picture) : ''}${text}</span></label>`).join('')}</div>`;
    // The days of the trip are chosen by name; any other one opens the calendar of the phone.
    const dayField = (name, value) => { const other = Boolean(value) && !days.some(day => day.date === value);
      return `<div class="field"><label class="label" for="plan-${name}"></label>${listed ? `<select class="control" id="plan-${name}" data-day-of="${name}"><option value="">Sem dia ainda</option>${days.map(day => `<option value="${day.date}"${day.date === value ? ' selected' : ''}>${shortDay(day.date)}${stays.length > 1 && day.stay ? `, ${esc(day.stay.city)}` : ''}</option>`).join('')}<option value="other"${other ? ' selected' : ''}>Outra data…</option></select>` : ''}<input class="form-input" ${listed ? 'aria-label="Outra data"' : `id="plan-${name}"`} name="${name}" type="date" value="${esc(value)}"${listed && !other ? ' hidden' : ''}></div>`; };
    const writer = item && item.created_by !== Account.me() ? author(journey, item) : '', category = from.category || (place === 'custos' ? 'custo' : 'passeio');
    const about = item ? [item.address, Number(item.estimated_cost) ? Money.brief(Money.cents(item.estimated_cost), item.currency || 'BRL') : '', item.notes, item.url ? 'com link' : ''].filter(Boolean).join(', ') : '';
    let cityTouched = Boolean(item?.city && item.city !== cityOf(item.item_date)), endTouched = Boolean(from.end_date), kindTouched = Boolean(item || from.category || place === 'custos'), timeTouched = Boolean(item?.item_time);
    const node = document.createElement('form');
    node.className = 'plan-edit'; node.noValidate = true; node.setAttribute('aria-label', item ? 'Editar item' : 'Adicionar');
    node.innerHTML = `<input class="form-input plan-title" name="title" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="O que é" value="${esc(from.title)}">
      ${choices('category', Object.entries(CATEGORIES).map(([value, [, picture]]) => [value, KINDS[value], picture]), category, 'kinds')}
      <div class="pair when" id="plan-start">${dayField('item_date', from.item_date || '')}${field('Hora', 'item_time', 'type="time"', hour(from.item_time))}</div>
      <div class="pair when" id="plan-end">${dayField('end_date', from.end_date || '')}${field('Hora', 'end_time', 'type="time"', hour(from.end_time))}</div>
      <label class="check-line" id="plan-booked"><input type="checkbox" name="booked" value="1"${item?.booked ? ' checked' : ''}><span class="knob" aria-hidden="true"></span><span class="row-text">Já está reservado</span></label>
      ${item?.url || item?.address ? `<p class="plan-links">${item.address ? `<a class="link" href="${esc(Streets.link(item))}" target="_blank" rel="noopener">${icon('map-pin')}Ver no Google Maps</a>` : ''}${item.url ? `<a class="link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${icon('external-link')}Abrir o link</a>` : ''}</p>` : ''}
      <details class="more-fields"${category === 'custo' ? ' open' : ''}><summary><span>Lugar, valor e anotações${about ? `<small>${esc(about)}</small>` : ''}</span>${icon('chevron-down')}</summary>
        <div class="pair">${field('Endereço ou lugar', 'address', 'maxlength="200" autocomplete="off"', from.address)}${field('Cidade', 'city', 'maxlength="120" autocomplete="off" list="plan-cities"', from.city ?? (cityOf(from.item_date) || (stays.length === 1 ? stays[0].city : '')))}<datalist id="plan-cities">${[...new Set(stays.map(stop => stop.city))].map(city => `<option value="${esc(city)}">`).join('')}</datalist></div>
        <div class="pair"><div class="field"><label class="label" for="plan-cost">Valor total</label><div class="money"><select class="control" name="currency" aria-label="Moeda">${Object.entries(CURRENCIES).map(([code, [sign]]) => `<option value="${code}"${code === (item?.currency || Cache.read('spend') || 'BRL') ? ' selected' : ''}>${sign}</option>`).join('')}</select><input class="form-input" id="plan-cost" name="cost" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${item && Number(item.estimated_cost) ? Number(item.estimated_cost).toFixed(2).replace('.', ',') : ''}"></div></div>
          <fieldset class="field"><legend class="label">Quem paga</legend>${choices('is_shared', [['1', 'Todos'], ['', writer ? `Só ${esc(writer)}` : 'Só eu']], (item?.is_shared ?? true) ? '1' : '')}</fieldset></div><p class="empty" id="money-note" role="status"></p><p class="empty" id="share-note" role="status"></p>
        ${field('Link', 'url', 'inputmode="url" maxlength="500" autocomplete="off" autocapitalize="none" placeholder="https://"', item?.url)}
        <label class="field"><span class="label">Anotações</span><textarea class="control" name="notes" rows="2" maxlength="1000">${esc(item?.notes)}</textarea></label></details>
      <p class="error" role="alert"></p><footer>${item ? act('delete', item.id, `${icon('trash')}Apagar`, 'link danger') : ''}<button type="button" class="link quiet" data-plan="close">Cancelar</button><button class="button">${item ? 'Salvar' : 'Adicionar'}</button></footer>`;
    const find = selector => node.querySelector(selector), fields = node.elements;
    async function save() {
      const values = Object.fromEntries(new FormData(node)), cost = Money.read(values.cost), spans = Boolean(WORDS[values.category][1]), name = !item && !timeTouched ? understand(values.title).title : values.title.trim();
      let url = values.url.trim(), endDate = spans && values.end_date !== values.item_date ? values.end_date : '';
      const endTime = spans ? values.end_time : '';
      if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
      if (!name) return values.category === 'hospedagem' ? 'Escreva o nome da hospedagem.' : 'Escreva o que é.';
      if ((values.item_time || endDate || endTime) && !values.item_date) return 'Escolha também o dia.';
      if (endDate && endDate < values.item_date) return values.category === 'hospedagem' ? 'A saída vem depois da entrada.' : 'A chegada vem depois da saída.';
      if (cost === null) return 'Confira o valor. Exemplo: 1.250,50';
      if (url && !/^https?:\/\/\S+$/i.test(url)) return 'O link precisa começar com https://';
      const next = { title: name, category: values.category, item_date: values.item_date || null, item_time: values.item_time || null, end_date: endDate || null, end_time: endTime || null, city: values.city.trim(), address: values.address.trim(), estimated_cost: cost, currency: values.currency, booked: spans && Boolean(values.booked), is_shared: Boolean(values.is_shared), url, notes: values.notes.trim() };
      // The old point on the map is not of the new address.
      if (item && item.lat !== null && (next.address !== item.address || next.city !== item.city)) Object.assign(next, { lat: null, lng: null });
      if (cost) Cache.write('spend', values.currency);
      if (place === 'custos') unfolded.add(next.category);
      if (item) {
        // Only what changed goes, so two people can work on the same item.
        const same = (field, value) => field.endsWith('_time') ? hour(item[field]) === hour(value) : field === 'estimated_cost' ? Number(item[field]) === value : (item[field] ?? null) === value, edits = Object.fromEntries(Object.entries(next).filter(([field, value]) => !same(field, value)));
        if (Object.keys(edits).length) await Social.changed(db().from('itinerary_items').update(edits).eq('id', item.id).select('id'));
      } else await Account.run(db().from('itinerary_items').insert({ trip_id: journey.id, ...next }));
      if (place !== 'custos' && (!item || next.item_date !== item.item_date)) chosen.set(journey.id, next.item_date || (next.category === 'custo' ? place : 'ideias'));
      await load(journey.id); shut(); Journeys.renderTrip();
      return '';
    }
    node.addEventListener('submit', async event => {
      event.preventDefault();
      const send = find('footer .button'), message = find('.error');
      if (send.disabled) return;
      message.textContent = ''; send.disabled = true;
      try { message.textContent = await save(); } catch (error) { message.textContent = Account.explain(error); }
      send.disabled = false;
    });
    const setDay = (name, value) => { fields[name].value = value; const pick = find(`[data-day-of="${name}"]`); if (pick) { pick.value = !value || days.some(day => day.date === value) ? value : 'other'; fields[name].hidden = pick.value !== 'other'; } };
    /* The words, the second date and the city follow what is chosen, until the person writes another one. */
    function follow() {
      const kind = fields.category.value, [first, second, example, none] = WORDS[kind], date = fields.item_date.value;
      find('[for="plan-item_date"]').textContent = first; fields.title.placeholder = example; find('#plan-end').hidden = find('#plan-booked').hidden = !second;
      // What starts and ends in the open day only asks the hour.
      find('#plan-start').classList.toggle('only-hour', !item && !second && days.some(day => day.date === date) && date === place);
      if (second) { find('[for="plan-end_date"]').textContent = second; const empty = find('#plan-end_date option[value=""]'); if (empty) empty.textContent = none; }
      if (!endTouched) { const leave = kind === 'hospedagem' && blockOf(date)?.leave; setDay('end_date', leave && leave > date ? leave : ''); }
      if (!cityTouched && cityOf(date)) fields.city.value = cityOf(date);
      if (kind === 'custo') find('.more-fields').open = true;
    }
    /* Says who shares, when not everyone is in that city. */
    const note = () => { const who = sharers(journey, { city: fields.city.value.trim(), item_date: fields.item_date.value }, everyone); find('#share-note').textContent = fields.is_shared.value && who.length < everyone.length ? `Divide entre quem está nessa parte: ${andList(who.map(person => person.user === Account.me() ? 'você' : person.name))}.` : '';
      const value = Money.read(fields.cost.value), code = fields.currency.value;
      find('#money-note').textContent = value && code !== 'BRL' ? `Dá ${Money.brief(Money.of({ estimated_cost: value, currency: code }, 'BRL'), 'BRL')} pela cotação de ${dayMonth(Money.rates.date)}.` : ''; };
    node.addEventListener('change', event => {
      const name = event.target.dataset.dayOf;
      if (name) { const other = event.target.value === 'other'; fields[name].hidden = !other; if (!other) fields[name].value = event.target.value; else if (!fields[name].value) fields[name].value = journey.startDate; }
      if ((name || event.target.name) === 'end_date') endTouched = true;
      if (event.target.name === 'category') kindTouched = true;
      if (event.target.name === 'item_time') timeTouched = true;
      follow(); note();
    });
    node.addEventListener('input', event => {
      if (event.target.name === 'city') cityTouched = true;
      if (event.target.name === 'title' && !item) {
        const said = understand(event.target.value);
        if (!timeTouched) fields.item_time.value = said.time;
        if (!kindTouched) { fields.category.value = said.category || 'passeio'; follow(); }
      }
      note();
    });
    follow(); note();
    shut();
    editing = { id: journey.id, item, place, want: gap, node };
    editing.before = written();
    if (place !== 'custos') chosen.set(journey.id, place);
    Journeys.tab(place === 'custos' ? 'custos' : 'roteiro'); draw(journey.id, true);
    if (!item) fields.title.focus({ preventScroll: true });
    const box = node.getBoundingClientRect(), page = document.querySelector('.content').getBoundingClientRect();
    if (box.top < page.top + 8 || box.bottom > page.bottom) node.scrollIntoView({ block: box.height > page.height ? 'start' : 'nearest' });
  }

  /* ---- The cities changed places ---- */
  /* What was written in a city goes with it to its new days. Flights and transports stay: they join two cities, on a date of their own. */
  function following(before, after) {
    const days = calendar(before), stays = M.stays(before);
    return (items.get(before.id) || []).filter(item => item.item_date && !moves(item)).flatMap(item => {
      const day = days.find(one => one.date === item.item_date), old = stays.find(stop => stop.startDate && item.item_date >= stop.startDate && item.item_date <= (stop.endDate || stop.startDate) && M.key(stop.city) === M.key(item.city)) || day?.stay;
      const now = old && after.locations.find(stop => stop.id === old.id), by = now?.startDate && old.startDate ? nights(old.startDate, now.startDate) : 0;
      return by ? [{ id: item.id, from: { item_date: item.item_date, end_date: item.end_date }, to: { item_date: shift(item.item_date, by), end_date: item.end_date && shift(item.end_date, by) } }] : [];
    });
  }
  async function carry(id, changes) {
    const groups = new Map();
    changes.forEach(({ id: item, to }) => { const key = JSON.stringify(to); groups.set(key, [...groups.get(key) || [], item]); });
    try { await Promise.all([...groups].map(([dates, ids]) => Account.run(db().from('itinerary_items').update(JSON.parse(dates)).in('id', ids)))); } finally { await load(id); }
  }

  /* ---- Taps ---- */
  async function run(action, id) {
    if (action === 'slide') { const row = document.querySelector('.day-strip'); row.scrollBy({ left: row.clientWidth * (id === 'on' ? .75 : -.75), behavior: calm() ? 'auto' : 'smooth' }); return; }
    if (action === 'today') { Journeys.detail(id, 'roteiro'); return; }
    const journey = Journeys.find(Journeys.current()), list = items.get(journey?.id) || [], item = list.find(one => one.id === id);
    if (!journey) return;
    if (action === 'share') { await Social.share(asText(journey)); return; }
    if (action === 'delete') { if (!confirm('Apagar este item?')) return; await Social.changed(db().from('itinerary_items').delete().eq('id', id).select('id')); await load(journey.id); shut(); Journeys.renderTrip(); return; }
    if (action === 'close') { const stale = editing?.stale; shut(); Journeys.renderTrip(); if (stale) await load(journey.id); return; }
    if (!clean()) return;
    if (action === 'currency') { Money.shown = id; Cache.write('currency', id); draw(journey.id, true); return; }
    if (action === 'day' && id) { shut(); chosen.set(journey.id, id); draw(journey.id, true); }
    if (action === 'new') form(journey, { place: id, start: { item_date: ['ideias', 'custos'].includes(id) ? '' : id } });
    if (action === 'gap') { const gap = gaps(journey, list).find(one => wantId(one) === id); if (gap) form(journey, { place: gap.date, gap: id, start: { category: gap.category, title: gap.title, item_date: gap.date, end_date: gap.end || '', city: gap.city } }); }
    if (action === 'item' && item) { const open = dayOf(journey, list); form(journey, { item, place: item.item_date ? open === item.item_date || item.end_date > open && item.item_date < open && sleeps(item) ? open : item.item_date : 'ideias' }); }
    if (action === 'cost' && item) unfolded.add(CATEGORIES[item.category] ? item.category : 'custo');
    if (action === 'cost' && item) form(journey, { item, place: 'custos' });
  }
  let running = false;
  if (typeof document !== 'undefined') document.addEventListener('click', async event => {
    const button = event.target.closest('[data-plan]');
    if (!button || running ) return;
    running = true;
    try { await run(button.dataset.plan, button.dataset.id); } catch (error) { showToast(Account.explain(error), 'error'); }
    running = false;
  });
  return { following, carry, fixed: id => (items.get(id) || []).some(item => item.item_date && moves(item)), ITEM, calendar, blocks, gaps, dayList, status, understand, draw, settle, busy, shut, load, gather, todayMarkup, asText };
})();
if (typeof module !== 'undefined') module.exports = { Money, Plan, Streets };
