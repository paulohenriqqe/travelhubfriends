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

/* The picture of a kind, in its own colour: the same in the plan, in the bookings and in the costs. */
const kindTile = kind => tile(icon((CATEGORIES[kind] || CATEGORIES.passeio)[1]), `is-${CATEGORIES[kind] ? kind : 'passeio'}`);

const Plan = (() => {
  const ITEM = 'id, trip_id, title, category, item_date, item_time, end_date, end_time, city, address, lat, lng, estimated_cost, currency, booked, is_shared, paid_by, paid_to, paid_rate, shares, share_how, url, notes, created_by, created_at';
  /* The payments between two people are apart: they are not of a day, nor a cost of the trip. */
  const settled = new Map(), isSettled = item => item.category === 'acerto';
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
  /* The first day in a city, and the plan open on it. */
  const firstDay = (journey, stop) => calendar(journey).find(day => day.stay?.id === stop.id)?.date || '';
  function show(journey, date) { if (!clean()) return false; shut(); chosen.set(journey.id, date); draw(journey.id, true); return true; }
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
    const known = place => Number.isFinite(place?.lat) && Number.isFinite(place?.lng), home = Ways.homeAt(journey.startDate) || Ways.home(), first = groups.find(group => group.stay)?.stay;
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

  /* A cost is of who was chosen or, without a choice, of who is in that city: by its name or, without it, by the day. */
  function sharers(journey, item, everyone = Social.participants(journey)) {
    const chosen = Object.keys(item.shares || {});
    if (chosen.length) return everyone.filter(person => chosen.some(id => Split.is(person, id)));
    if (item.is_shared === false) return everyone.filter(person => person.user && person.user === item.created_by);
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
  /* A cost without a day, or already paid, is only in Custos. */
  const isIdea = item => !item.item_date && item.category !== 'custo' && !item.paid_by;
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
    if (sleeps(item)) return nightsOf(item) ? plural(nightsOf(item), 'noite', 'noites') : '';
    return moves(item) && (item.end_time || item.end_date) ? `chega ${[item.end_date && item.end_date !== item.item_date ? shortDay(item.end_date) : '', item.end_time ? `às ${hour(item.end_time)}` : ''].filter(Boolean).join(' ')}` : '';
  }
  /* A flight, a transport or a stay is an idea until somebody says that it is booked. */
  const books = item => moves(item) || sleeps(item), stateOf = (journey, item) => !books(item) || journey.status !== 'planejada' ? '' : item.booked ? '<span class="booked">reservado</span>' : '<span class="to-book">a reservar</span>';
  /* The first name is enough, unless two people have the same one. */
  function called(person, everyone) {
    const first = name => name.split(' ')[0];
    return everyone.some(other => Split.ref(other) !== Split.ref(person) && M.key(first(other.name)) === M.key(first(person.name))) ? person.name : first(person.name);
  }
  const mine = person => Boolean(person.user) && person.user === Account.me();
  /* The people of the moment to choose from, by their names. */
  const people = everyone => everyone.map(person => [Split.ref(person), `${called(person, everyone)}${mine(person) ? ' (eu)' : ''}`]);
  /* Who paid, in two words. Nothing for who travels alone. */
  function payerOf(item, everyone) {
    if (everyone.length < 2 || !item.paid_by) return '';
    if (item.paid_by === Split.EACH) return 'cada um pagou o seu';
    const person = everyone.find(one => Split.is(one, item.paid_by));
    return `pago por ${person ? called(person, everyone) : 'quem saiu'}`;
  }
  /* A line says one thing: what it is, the hour, and what is still to do. The rest opens with a tap. */
  function line(journey, { item, ends }, dated = true) {
    const at = hour(ends ? item.end_time : item.item_time), picture = ends ? tile(icon(sleeps(item) ? 'log-out' : CATEGORIES[item.category][1])) : kindTile(item.category), time = dated ? `<span class="at">${at}</span>` : '';
    if (!ends && editing?.item?.id === item.id && editing.place !== 'custos') return `<li class="open">${slot}</li>`;
    if (ends) return `<li class="ends">${act('item', item.id, `${time}${picture}<span class="row-text"><strong>${sleeps(item) ? 'Saída de ' : ''}${esc(item.title)}</strong>${sleeps(item) ? '' : '<small>Chegada</small>'}</span>`, 'row')}</li>`;
    const place = [item.address, item.address && M.key(item.address).includes(M.key(item.city)) ? '' : item.city].filter(Boolean).join(', '), cost = Money.of(item), first = detailOf(item) || (item.address ? place : ''), about = [stateOf(journey, item), first && esc(first)].filter(Boolean).join(', ') || esc(item.notes);
    return `<li>${act('item', item.id, `${time}${picture}<span class="row-text"><strong>${esc(item.title)}</strong>${about ? `<small class="one-line up">${about}</small>` : ''}</span>${cost ? `<span class="row-side">${Money.brief(cost)}</span>` : ''}`, 'row')}</li>`;
  }
  const adder = (place, text) => editing && !editing.item && !editing.want && editing.place === place ? slot : act('new', place, `${icon('plus')}${text}`, 'plan-add');
  const wantId = gap => `${gap.date}|${gap.category}|${gap.city}`;
  const want = (gap, dated) => dated && editing?.want === wantId(gap) ? slot : act('gap', wantId(gap), `${dated ? '<span class="at"></span>' : ''}${tile(icon(CATEGORIES[gap.category][1]))}<span class="row-text">${esc(gap.text)}</span>${icon('plus')}`, 'row want');
  function dayMarkup(journey, list, days, date) {
    const i = days.findIndex(day => day.date === date), day = days[i], entries = dayList(list, date), missing = gaps(journey, list).filter(gap => gap.nights ? date >= gap.date && date < gap.end : gap.date === date).sort((a, b) => Boolean(a.nights) - Boolean(b.nights));
    const spent = entries.filter(entry => !entry.ends).reduce((sum, entry) => sum + Money.of(entry.item), 0), same = days.filter(one => one.stay?.id === day.stay?.id && !one.out), several = blocks(days.filter(one => !one.out)).length > 1;
    const where = day.out ? 'Fora das datas da viagem' : day.cities.length > 1 ? day.cities.join(', depois ') : day.stay ? `${day.stay.city}${same.length > 1 ? `, dia ${same.indexOf(day) + 1} de ${same.length}` : ''}` : several ? dayList(list, day.date).some(({ item }) => moves(item)) ? 'Dia de viagem' : 'Sem cidade definida' : '';
    const bed = list.find(item => sleeps(item) && item.item_date && item.item_date < date && date < (item.end_date || ''));
    return `<header class="day-head"><div><h3>${date === now().day ? 'Hoje, ' : ''}${date === now().day ? title(date).toLowerCase() : title(date)}</h3>${where ? `<p>${esc(where)}</p>` : ''}</div>${spent && entries.filter(entry => !entry.ends && Money.of(entry.item)).length > 1 ? `<b aria-label="Custos do dia">${Money.brief(spent)}</b>` : ''}</header>
      <ol class="agenda" data-day="${date}">${entries.map(entry => line(journey, entry)).join('')}${missing.map(gap => `<li${editing?.want === wantId(gap) ? ' class="open"' : ''}>${want(gap, true)}</li>`).join('')}${bed && editing?.item?.id !== bed.id ? `<li class="bed">${act('item', bed.id, `<span class="at"></span>${tile(icon('bed-double'))}<span class="row-text"><strong>${esc(bed.title)}</strong><small>Noite ${nights(bed.item_date, date) + 1} de ${nightsOf(bed)}</small></span>`, 'row')}</li>` : ''}</ol>
      ${bed && editing?.item?.id === bed.id && editing.place !== 'custos' ? slot : ''}`;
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
      <ol class="agenda loose">${loose.map(item => line(journey, { item }, false)).join('')}</ol>`;
  }
  function markup(journey) {
    const list = items.get(journey.id);
    if (!list) return '<p class="empty">Carregando…</p>';
    const days = strip(journey, list), open = dayOf(journey, list, days), route = open === 'ideias' ? '' : Streets.route(dayList(list, open).filter(entry => !entry.ends && !moves(entry.item)).map(entry => entry.item));
    const add = adder(open, open === 'ideias' ? 'Adicionar uma ideia' : 'Adicionar neste dia'), hint = text => ` aria-label="${text}" title="${text}"`;
    return `${stripMarkup(journey, list, days, open)}${open === 'ideias' ? ideasMarkup(journey, list, days) : dayMarkup(journey, list, days, open)}
      ${add === slot ? add : `<div class="plan-foot">${add}${route ? `<a class="icon-button" href="${esc(route)}" target="_blank" rel="noopener"${hint('Caminho do dia no Google Maps')}>${icon('route')}</a>` : ''}${list.some(item => item.item_date) ? act('share', journey.id, icon('share-2'), 'icon-button', hint('Mandar o roteiro para o grupo')) : ''}</div>`}`;
  }

  /* ---- The summary: what is booked and what is missing ---- */
  /* How many of the trips and beds are ready, for the bar, and what is still to book: the ideas and what nobody wrote yet. */
  function status(journey) {
    const list = items.get(journey.id);
    if (!list) return null;
    const missing = gaps(journey, list), written = list.filter(item => books(item) && item.item_date), done = written.filter(item => item.booked).length;
    return { all: written.length + missing.length, done, missing, ideas: written.filter(item => !item.booked) };
  }
  function needsMarkup(journey) {
    const now = status(journey);
    if (!now?.all) return '';
    const idea = item => act('item', item.id, `${kindTile(item.category)}<span class="row-text">${esc(item.title)}</span><span class="row-side">${dayMonth(item.item_date)}</span>`, 'row');
    const first = matchMedia('(min-width: 769px)').matches ? Math.max(3, Math.min(9, Math.floor((innerHeight - 350) / 51))) : 3, order = [...now.missing.map(gap => ({ date: gap.date, last: Boolean(gap.nights), text: want(gap) })), ...now.ideas.map(item => ({ date: item.item_date, last: sleeps(item), text: idea(item) }))].sort((a, b) => a.date.localeCompare(b.date) || a.last - b.last).map(one => one.text);
    return `<section class="part">${heading('Reservas', `<span class="note">${now.done} de ${now.all} ${now.all === 1 ? 'feita' : 'feitas'}</span>`)}<div class="ready-bar" role="img" aria-label="${now.done} de ${now.all} prontas"><span style="width:${now.done / now.all * 100}%"></span></div>
      ${order.length ? `<div class="rows needs">${order.slice(0, first).join('')}</div>${order.length > first ? `<details class="needs-more"><summary>Ver mais ${order.length - first}${icon('chevron-down')}</summary><div class="rows needs">${order.slice(first).join('')}</div></details>` : ''}` : '<p class="empty">Tudo pronto.</p>'}</section>`;
  }

  /* ---- The costs: what was spent, and who owes whom ---- */
  /* The kinds that are open in the list, the side that the phone shows, whose expenses are in the list and whose account is open. */
  const unfolded = new Set(); let side = 'gastos', only = '', whose = '';
  /* Each person has a colour here, by the order in the moment. */
  const TONES = ['voo', 'action', 'violet', 'teal', 'rose', 'ochre', 'leaf', 'slate'];
  const mark = (id, everyone) => {
    if (!id) return '<span class="who none"></span>';
    if (id === Split.EACH) return `<span class="who" style="--tone:var(--slate)">${icon('users')}</span>`;
    const i = everyone.findIndex(person => Split.is(person, id));
    return `<span class="who" style="--tone:var(--${i < 0 ? 'slate' : TONES[i % TONES.length]})">${i < 0 ? '?' : Social.initials(everyone[i].name)}</span>`;
  };
  function costsMarkup(journey) {
    const list = items.get(journey.id);
    if (!list) return '<p class="empty">Carregando…</p>';
    const everyone = Social.participants(journey), done = settled.get(journey.id) || [], sum = Split.sums(list, everyone, item => sharers(journey, item, everyone), done), several = everyone.length > 1, me = sum.people.find(mine);
    const costs = list.filter(item => Number(item.estimated_cost) || item.category === 'custo').sort((a, b) => Money.of(b) - Money.of(a)), kindOf = item => CATEGORIES[item.category] ? item.category : 'custo', told = list.some(item => item.paid_by) || done.length > 0;
    const inShown = cents => Money.show(Money.turn(cents, 'BRL')), name = person => esc(called(person, everyone)), byKind = own => Object.keys(CATEGORIES).map(kind => ({ kind, own: own.filter(item => kindOf(item) === kind) })).filter(({ own }) => own.length).map(one => ({ ...one, sum: one.own.reduce((sum, item) => sum + Money.of(item), 0) })).sort((a, b) => b.sum - a.sum);
    // One choice in the list says which expenses are seen. A choice that no longer has any goes back to all.
    const views = [['', 'Todos os gastos'], ['falta', 'A pagar'], ...everyone.map(person => [Split.ref(person), `Pagos por ${called(person, everyone)}`]), [Split.EACH, 'Cada um pagou o seu']], fits = (item, view) => !view || (view === 'falta' ? !item.paid_by : view === Split.EACH ? item.paid_by === view : Split.is(everyone.find(person => Split.ref(person) === view) || {}, item.paid_by)), open = views.filter(([view]) => !view || costs.some(item => fits(item, view)));
    const view = open.some(([key]) => key === only) ? only : '', seen = costs.filter(item => fits(item, view)), kinds = byKind(seen);
    const cost = item => { const who = several ? sharers(journey, item, everyone) : [], few = who.length && who.length < everyone.length ? who.length > 2 ? `para ${who.length}` : `${who.length === 1 ? 'só ' : 'para '}${andList(who.map(one => called(one, everyone)))}` : '', payer = payerOf(item, everyone) || 'a pagar';
      return editing?.place === 'custos' && editing.item?.id === item.id ? slot : act('cost', item.id, `${several ? mark(item.paid_by, everyone) : ''}<span class="row-text">${esc(item.title)}${several ? `<span class="sr-only">, ${esc(payer)}</span>` : ''}<small class="one-line">${esc([item.item_date && dayMonth(item.item_date), few].filter(Boolean).join(', '))}</small></span><span class="row-side">${Money.brief(Money.of(item))}</span>`, 'row', several ? ` title="${esc(payer[0].toUpperCase() + payer.slice(1))}"` : ''); };
    const group = ({ kind, own, sum }) => `<details class="cost-kind" data-kind="${kind}"${kinds.length === 1 || view || unfolded.has(kind) ? ' open' : ''}><summary class="row">${kindTile(kind)}<span class="row-text">${GROUPS[kind] || CATEGORIES[kind][0]}</span><span class="row-side">${Money.brief(sum)}</span>${icon('chevron-down')}</summary>${own.map(cost).join('')}</details>`;
    const whole = byKind(costs), bar = whole.length > 1 ? `<div class="cost-bar" aria-hidden="true">${whole.map(({ kind, sum }) => `<i class="is-${kind}" style="flex-grow:${sum}" title="${GROUPS[kind] || CATEGORIES[kind][0]}, ${Money.brief(sum)}"></i>`).join('')}</div>` : '';
    const filter = several && open.length > 2 ? `<select class="control cost-view" data-spent aria-label="Quais gastos">${open.map(([key, text]) => `<option value="${key}"${key === view ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>` : '';
    const spent = `<section class="part spent">
      <header class="cost-sums"><p><small>${several ? 'Total do grupo' : 'Total'}</small><b>${inWhole(sum.total)}</b></p>${several && me ? `<p><small>Minha parte</small><b>${inWhole(me.share)}</b></p>` : ''}${Money.picker(Money.shown, 'data-shown aria-label="Mostrar os valores em"')}</header>${bar}
      <div class="cost-tools">${adder('custos', 'Novo gasto')}${filter}</div>${seen.length ? `<div class="rows costs-list">${kinds.map(group).join('')}</div>${several && told ? '<p class="key"><span><i class="who" style="--tone:var(--ink)"></i>quem pagou</span><span><i class="who none"></i>a pagar</span></p>' : ''}` : ''}${ratesText(journey, costs)}</section>`;
    if (!several) return spent;
    /* One person at a time: how it stands, what was paid beside the own part, and with whom to settle. */
    const person = sum.people.find(one => Split.ref(one) === whose) || me || sum.people[0], even = Math.abs(person.balance) < Split.SMALL, self = mine(person), most = Math.max(person.paid, person.share, 1), moves = Split.transfers(sum.people);
    const move = ({ from, to, cents }) => { const id = `${Split.ref(from)}|${Split.ref(to)}|${cents}`, pays = from === person, other = pays ? to : from; return editing?.want === id ? slot : `<div class="plan-item"><p class="row">${mark(Split.ref(other), everyone)}<span class="row-text"><span>${pays ? 'para' : 'de'} <strong>${name(other)}</strong></span></span><b class="row-side">${inShown(cents)}</b></p>${act('settle', id, pays ? self ? 'Já paguei' : 'Já pagou' : self ? 'Já recebi' : 'Já recebeu')}</div>`; };
    const measure = (label, cents, kind) => `<p class="${kind}"><span>${label}</span><i style="width:${Math.round(cents / most * 100)}%"></i><b>${inWhole(cents)}</b></p>`;
    const measures = `<div class="measures">${told ? measure('Pagou', person.paid, 'paid') : ''}${measure('Parte', person.share, 'share')}</div>`;
    const known = id => name(sum.people.find(one => Split.is(one, id)) || { name: 'Quem saiu' });
    const past = item => `<div class="plan-item"><p class="row"><span class="row-text">${known(item.paid_by)} pagou ${Money.brief(Money.cents(item.estimated_cost), item.currency || 'BRL')} para ${known(item.paid_to)}<small>${formatDateShort(item.created_at.slice(0, 10))}</small></span></p>${act('delete', item.id, icon('trash'), 'icon-button', ' aria-label="Apagar este pagamento" title="Apagar este pagamento"')}</div>`;
    const state = one => Math.abs(one.balance) < Split.SMALL ? '<span class="row-side">em dia</span>' : `<span class="row-side ${one.balance > 0 ? 'gets' : 'owes'}">${one.balance > 0 ? 'recebe' : 'deve'} ${inShown(Math.abs(one.balance))}</span>`;
    const fold = (text, rows) => `<details class="needs-more"><summary>${text}${icon('chevron-down')}</summary><div class="rows">${rows}</div></details>`;
    const settle = `<section class="part balances">
      <label class="who-pick">${mark(Split.ref(person), everyone)}<select class="control" data-whose aria-label="Conta de quem">${sum.people.filter(one => !one.gone || Math.abs(one.balance) >= Split.SMALL).map(one => `<option value="${Split.ref(one)}"${one === person ? ' selected' : ''}>${name(one)}${mine(one) ? ' (eu)' : ''}</option>`).join('')}</select></label>
      ${told ? `<p class="verdict${even ? '' : person.balance > 0 ? ' gets' : ' owes'}">${even ? 'Em dia' : `${person.balance > 0 ? 'Tem a receber' : 'Deve'} <b>${inShown(Math.abs(person.balance))}</b>`}</p>${measures}
      <div class="rows debts">${moves.filter(({ from, to }) => from === person || to === person).map(move).join('')}</div>` : `${measures}<p class="empty">Diga quem pagou cada gasto e o acerto aparece aqui.</p>`}
      ${sum.lost ? `<p class="empty">${Money.show(sum.lost)} são de quem já saiu.</p>` : ''}
      ${editing?.want && editing.want !== 'rates' && editing.place === 'custos' && !moves.some(({ from, to }) => (from === person || to === person) && editing.want.startsWith(`${Split.ref(from)}|${Split.ref(to)}|`)) ? slot : act('settle', 'pay', `${icon('plus')}Registrar um pagamento`)}
      ${moves.length && everyone.length > 2 ? fold('Todo o grupo', sum.people.filter(one => !one.gone || Math.abs(one.balance) >= Split.SMALL).map(one => `<div class="row">${mark(Split.ref(one), everyone)}<span class="row-text">${name(one)}</span>${state(one)}</div>`).join('')) : ''}
      ${done.length ? fold(plural(done.length, 'pagamento feito', 'pagamentos feitos'), done.map(past).join('')) : ''}</section>`;
    const badge = !told || !me || Math.abs(me.balance) < Split.SMALL ? '' : `<b class="${me.balance > 0 ? 'gets' : 'owes'}">${me.balance > 0 ? '+' : '−'} ${inWhole(Money.turn(Math.abs(me.balance), 'BRL'))}</b>`;
    return `<nav class="segmented cost-tabs" aria-label="Partes dos custos">${[['gastos', 'Gastos'], ['acerto', `Acerto${badge}`]].map(([key, text]) => `<button type="button" data-plan="side" data-id="${key}"${side === key ? ' class="active" aria-current="true"' : ''}>${text}</button>`).join('')}</nav><div class="cost-sides" data-side="${side}">${spent}${settle}</div>`;
  }
  const GROUPS = { restaurante: 'Comida', transporte: 'Trajeto', custo: 'Outros' };
  const inWhole = cents => Money.brief(Math.round(cents / 100) * 100);
  /* The rates of the currencies in use, always in reais. The group may write its own: the one of the exchange office, of the card. */
  const foreign = paid => [...new Set([...paid.map(item => item.currency || 'BRL'), Money.shown])].filter(code => code !== 'BRL' && Money.rates[code]);
  const unit = code => Money.brief(Money.lot(code) * 100, code);
  function ratesText(journey, paid) {
    if (editing?.want === 'rates') return slot;
    const codes = foreign(paid);
    if (!codes.length) return '';
    const own = codes.filter(code => Money.own[code]).length;
    return `<div class="rate"><p>${codes.map(code => `${unit(code)} = R$ ${Money.tell(Money.rate(code) * Money.lot(code))}`).join('<br>')}<small>${own === codes.length ? 'Cotação que vocês escreveram' : `Cotação do dia ${dayMonth(Money.rates.date)}${own ? ', menos a que vocês escreveram' : ''}`}</small></p>${act('rates', journey.id, `${icon('pencil')}Mudar`, 'link', ' aria-label="Mudar a cotação"')}</div>`;
  }
  const rateLine = (code, name, value) => `<label class="rate-line"><span>${unit(code)} = R$</span><input class="form-input" name="${name}" inputmode="decimal" autocomplete="off" value="${value}"></label>`;
  function ratesForm(journey) {
    const codes = foreign(items.get(journey.id) || []), node = document.createElement('form'), day = code => Money.tell(Money.rates.BRL / Money.rates[code] * Money.lot(code)), start = codes.map(code => Money.tell(Money.rate(code) * Money.lot(code)).replace(/\./g, ''));
    node.className = 'plan-edit'; node.noValidate = true; node.setAttribute('aria-label', 'Cotação');
    node.innerHTML = `${codes.map((code, i) => rateLine(code, code, start[i])).join('')}<p class="empty">Vale para o grupo, nos gastos a pagar. O que já foi pago não muda.</p>
      <p class="error" role="alert"></p><footer>${codes.some(code => Money.own[code]) ? '<button type="button" class="link" data-day-rate>Usar a do dia</button>' : ''}<button type="button" class="link quiet" data-plan="close">Cancelar</button><button class="button">Salvar</button></footer>`;
    const save = async rates => {
      const send = node.querySelector('footer .button'); if (send.disabled) return;
      send.disabled = true; shut(); await Journeys.setRates(journey.id, rates); draw(journey.id, true);
    };
    node.querySelector('[data-day-rate]')?.addEventListener('click', () => save(Object.fromEntries(Object.entries(Money.own).filter(([code]) => !codes.includes(code)))));
    node.addEventListener('submit', event => {
      event.preventDefault();
      const rates = { ...Money.own }, wrong = codes.find((code, i) => { const text = node.elements[code].value, value = Money.hear(text); if (text !== start[i]) rates[code] = value && value / Money.lot(code); return !value; });
      if (wrong) { node.querySelector('.error').textContent = `Confira a cotação. Exemplo: ${day(wrong)}`; return; }
      save(rates);
    });
    shut(); editing = { id: journey.id, item: null, place: 'custos', want: 'rates', node }; editing.before = written();
    draw(journey.id, true); node.elements[codes[0]].select(); node.scrollIntoView({ block: 'nearest' });
  }

  /* The panes are drawn apart from the rest, so new items never move the page. What is being written is never thrown away. */
  function draw(id, force = false) {
    const journey = Journeys.find(id);
    if (!journey || Journeys.current() !== id || !$('trip-plan')) return;
    Money.own = journey.rates || {};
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
  const query = () => db().from('itinerary_items').select(ITEM), sort = (id, list) => { items.set(id, list.filter(item => !isSettled(item))); settled.set(id, list.filter(isSettled)); }, keep = (id, list) => { sort(id, list); Cache.write(`plan:${id}`, list); };
  async function load(id) {
    const kept = Cache.read('currency');
    Money.use(Cache.read('rates')); if (Money.rates[kept]) Money.shown = kept;
    if (!items.has(id)) { const kept = Cache.read(`plan:${id}`); if (kept) { sort(id, kept); draw(id); } }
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
    const entries = dayList(items.get(journey.id) || (Cache.read(`plan:${journey.id}`) || []).filter(item => !isSettled(item)), day), at = entry => hour(entry.ends ? entry.item.end_time : entry.item.item_time), next = entries.findIndex(entry => !at(entry) || at(entry) >= time), left = next < 0 ? [] : entries.slice(next);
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
    const choices = (name, list, chosen, kind = '', type = 'radio') => `<div class="choices ${kind}">${list.map(([value, text, picture]) => `<label><input type="${type}" name="${name}" value="${value}"${[].concat(chosen).includes(value) ? ' checked' : ''}><span>${picture ? icon(picture) : ''}${text}</span></label>`).join('')}</div>`;
    // The days of the trip are chosen by name; any other one opens the calendar of the phone.
    const dayField = (name, value) => { const other = Boolean(value) && !days.some(day => day.date === value);
      return `<div class="field"><label class="label" for="plan-${name}"></label>${listed ? `<select class="control" id="plan-${name}" data-day-of="${name}"><option value="">Sem dia ainda</option>${days.map(day => `<option value="${day.date}"${day.date === value ? ' selected' : ''}>${shortDay(day.date)}${stays.length > 1 && day.stay ? `, ${esc(day.stay.city)}` : ''}</option>`).join('')}<option value="other"${other ? ' selected' : ''}>Outra data…</option></select>` : ''}<input class="form-input" ${listed ? 'aria-label="Outra data"' : `id="plan-${name}"`} name="${name}" type="date" value="${esc(value)}"${listed && !other ? ' hidden' : ''}></div>`; };
    const quick = place === 'custos', several = everyone.length > 1, names = people(everyone), self = everyone.find(mine);
    const payer = !item ? quick && self ? Split.ref(self) : '' : everyone.some(person => Split.is(person, item.paid_by)) ? Split.ref(everyone.find(person => Split.is(person, item.paid_by))) : item.paid_by;
    if (payer && payer !== Split.EACH && !names.some(([id]) => id === payer)) names.push([payer, 'Quem saiu']);
    const category = from.category || (quick ? 'custo' : 'passeio');
    const about = item ? [quick ? '' : Number(item.estimated_cost) ? Money.brief(Money.cents(item.estimated_cost), item.currency || 'BRL') : '', quick ? '' : payerOf(item, everyone), item.address, item.notes, item.url ? 'com link' : ''].filter(Boolean).join(', ') : '';
    let cityTouched = Boolean(item?.city && item.city !== cityOf(item.item_date)), endTouched = Boolean(from.end_date), kindTouched = Boolean(item || from.category), bookTouched = Boolean(item?.booked), shareTouched = Boolean(Object.keys(item?.shares || {}).length || item?.is_shared === false), timeTouched = Boolean(item?.item_time);
    const node = document.createElement('form');
    node.className = 'plan-edit'; node.noValidate = true; node.setAttribute('aria-label', item ? 'Editar item' : 'Adicionar');
    const kinds = choices('category', Object.entries(CATEGORIES).map(([value, [, picture]]) => [value, KINDS[value], picture]), category, 'kinds');
    const day = dayField('item_date', from.item_date || ''), clock = field('Hora', 'item_time', 'type="time"', hour(from.item_time));
    const when = `${quick ? `<div id="plan-start">${clock}</div>` : `<div class="pair when" id="plan-start">${day}${clock}</div>`}
      <div class="pair when" id="plan-end">${dayField('end_date', from.end_date || '')}${field('Hora', 'end_time', 'type="time"', hour(from.end_time))}</div>
      <label class="check-line" id="plan-booked"><input type="checkbox" name="booked" value="1"${item?.booked ? ' checked' : ''}><span class="knob" aria-hidden="true"></span><span class="row-text">Já está reservado</span></label>`;
    const options = (list, chosen) => list.map(([value, text]) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${esc(text)}</option>`).join(''), how = item?.share_how || '';
    const payers = several ? `<label class="field"><span class="label">Pago por</span><span class="who-pick">${mark(payer, everyone)}<select class="control" name="paid_by">${options([...names, [Split.EACH, 'Cada um pagou o seu'], ['', 'Ninguém ainda']], payer)}</select></span></label>` : '';
    const spent = `<div class="field"><label class="label" for="plan-cost">Valor</label><div class="money">${Money.picker(item?.currency || Cache.read('spend') || 'BRL', 'name="currency" aria-label="Moeda"')}<input class="form-input" id="plan-cost" name="cost" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${item && Number(item.estimated_cost) ? Money.plain(Money.cents(item.estimated_cost)) : ''}"></div><div id="money-rate" hidden></div><p class="empty" id="money-note" role="status"></p></div>
      ${quick ? `<div class="pair${several ? '' : ' alone'}">${payers}${day}</div>` : payers}
      ${several ? `<fieldset class="field split"><label class="label" for="plan-share">Dividir</label><select class="control" id="plan-share" name="share_how">${options([['todos', 'Entre todos, por igual'], ['', 'Só entre algumas pessoas'], ['partes', 'Por partes'], ['valores', 'Por valor']], how || (shareTouched ? '' : 'todos'))}</select>
        ${everyone.map((person, i) => `<div class="split-row"><label><input type="checkbox" name="share" value="${names[i][0]}">${mark(names[i][0], everyone)}<span>${esc(names[i][1])}</span></label><input class="form-input" data-weight="${i}" inputmode="decimal" autocomplete="off" aria-label="Quanto de ${esc(names[i][1])}"><output></output></div>`).join('')}<p class="empty" id="share-note" role="status"></p></fieldset>` : ''}`;
    const where = `<div class="pair">${field('Endereço ou lugar', 'address', 'maxlength="200" autocomplete="off"', from.address)}${field('Cidade', 'city', 'maxlength="120" autocomplete="off" list="plan-cities"', from.city ?? (cityOf(from.item_date) || (stays.length === 1 ? stays[0].city : '')))}<datalist id="plan-cities">${[...new Set(stays.map(stop => stop.city))].map(city => `<option value="${esc(city)}">`).join('')}</datalist></div>
        ${field('Link', 'url', 'inputmode="url" maxlength="500" autocomplete="off" autocapitalize="none" placeholder="https://"', item?.url)}
        <label class="field"><span class="label">Anotações</span><textarea class="control" name="notes" rows="2" maxlength="1000">${esc(item?.notes)}</textarea></label>`;
    // In Custos the value comes first; in the plan, the day.
    node.innerHTML = `<input class="form-input plan-title" name="title" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="O que é" value="${esc(from.title)}">
      ${quick ? spent : `${kinds}${when}`}
      ${item?.url || item?.address ? `<p class="plan-links">${item.address ? `<a class="link" href="${esc(Streets.link(item))}" target="_blank" rel="noopener">${icon('map-pin')}Ver no Google Maps</a>` : ''}${item.url ? `<a class="link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${icon('external-link')}Abrir o link</a>` : ''}</p>` : ''}
      <details class="more-fields"${!quick && category === 'custo' ? ' open' : ''}><summary><span>${quick ? 'Tipo, hora, lugar e anotações' : 'Valor, lugar e anotações'}${about ? `<small>${esc(about)}</small>` : ''}</span>${icon('chevron-down')}</summary>
        ${quick ? `${kinds}${when}` : spent}${where}</details>
      <p class="error" role="alert"></p><footer>${item ? act('delete', item.id, `${icon('trash')}Apagar`, 'link danger') : ''}<button type="button" class="link quiet" data-plan="close">Cancelar</button><button class="button">${item ? 'Salvar' : 'Adicionar'}</button></footer>`;
    const find = selector => node.querySelector(selector), fields = node.elements;
    async function save() {
      const values = Object.fromEntries(new FormData(node)), cost = Money.read(values.cost), spans = Boolean(WORDS[values.category][1]), name = !item && !timeTouched ? understand(values.title).title : values.title.trim();
      let url = values.url.trim(), endDate = spans && values.end_date !== values.item_date ? values.end_date : '';
      const endTime = spans ? values.end_time : '';
      if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
      if (!name) return values.category === 'hospedagem' ? 'Escreva o nome da hospedagem.' : 'Escreva o que é.';
      // "Jantar 20h" as a cost, without a day, is only a cost.
      if (quick && !values.item_date && !timeTouched) values.item_time = '';
      if ((values.item_time || endDate || endTime) && !values.item_date) return 'Escolha também o dia.';
      if (endDate && endDate < values.item_date) return values.category === 'hospedagem' ? 'A saída vem depois da entrada.' : 'A chegada vem depois da saída.';
      if (cost === null) return 'Confira o valor. Exemplo: 1.250,50';
      if (url && !/^https?:\/\/\S+$/i.test(url)) return 'O link precisa começar com https://';
      const spot = { city: values.city.trim(), item_date: values.item_date }, all = sharers(journey, spot, everyone).map(Split.ref), who = several ? new FormData(node).getAll('share') : [], payer = cost && values.paid_by || '', by = values.share_how === 'todos' ? '' : values.share_how || '';
      if (cost && several && !who.length) return 'Escolha entre quem divide.';
      const parts = weights(); if (cost && several && by && parts.some(one => one === null)) return by === 'partes' ? 'Confira as partes. Exemplo: 1 ou 2' : 'Confira os valores de cada um.';
      if (cost && by === 'valores' && parts.reduce((sum, one) => sum + Money.cents(one), 0) !== Money.cents(cost)) return 'Os valores de cada um precisam somar o total.';
      if (cost && by === 'partes' && !parts.some(Boolean)) return 'Alguém precisa ter pelo menos uma parte.';
      // By the same for everybody of that part of the trip, nothing is kept: who arrives later is counted too.
      const auto = !cost || !several || !by && (!shareTouched || who.length === all.length && all.every(id => who.includes(id))), shares = auto ? {} : Object.fromEntries(everyone.map((person, i) => [Split.ref(person), parts[i]]).filter(([id, weight]) => who.includes(id) && (!by || weight)));
      const rate = !payer || values.currency === 'BRL' ? null : item?.paid_by && item.currency === values.currency && Number(item.paid_rate) || Money.rate(values.currency), paidRate = rate && find('#money-rate input') ? rateOf() : rate;
      if (rate && !paidRate) return 'Confira a cotação. Exemplo: 6,05';
      const next = { title: name, category: values.category, item_date: values.item_date || null, item_time: values.item_time || null, end_date: endDate || null, end_time: endTime || null, city: values.city.trim(), address: values.address.trim(), estimated_cost: cost, currency: values.currency, booked: spans && Boolean(values.booked), is_shared: true, paid_by: payer, paid_rate: paidRate, shares, share_how: auto ? '' : by, url, notes: values.notes.trim() };
      // The old point on the map is not of the new address.
      if (item && item.lat !== null && (next.address !== item.address || next.city !== item.city)) Object.assign(next, { lat: null, lng: null });
      if (cost && !item) Cache.write('spend', values.currency);
      if (place === 'custos') unfolded.add(next.category);
      if (item) {
        const tidy = shares => JSON.stringify(Object.entries(shares || {}).sort());
        // Only what changed goes, so two people can work on the same item.
        const same = (field, value) => field.endsWith('_time') ? hour(item[field]) === hour(value) : field === 'estimated_cost' ? Number(item[field]) === value : field === 'paid_rate' ? Number(item[field] || 0) === Number(value || 0) : field === 'shares' ? tidy(item[field]) === tidy(value) : (item[field] ?? null) === value, edits = Object.fromEntries(Object.entries(next).filter(([field, value]) => !same(field, value)));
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
      find('[for="plan-item_date"]').textContent = quick ? 'Quando' : first; fields.title.placeholder = example; find('#plan-end').hidden = find('#plan-booked').hidden = !second;
      // What starts and ends in the open day only asks the hour.
      find('#plan-start').classList.toggle('only-hour', !quick && !item && !second && days.some(day => day.date === date) && date === place);
      if (second) { find('[for="plan-end_date"]').textContent = second; const empty = find('#plan-end_date option[value=""]'); if (empty) empty.textContent = none; }
      if (!endTouched) { const leave = kind === 'hospedagem' && blockOf(date)?.leave; setDay('end_date', leave && leave > date ? leave : ''); }
      if (!cityTouched && cityOf(date)) fields.city.value = cityOf(date);
      if (kind === 'custo' && !quick) find('.more-fields').open = true;
    }
    let rateWas = '';
    /* The rate of the field; the exact one while nobody touched it. */
    const rateOf = () => { const text = find('#money-rate input').value, code = fields.currency.value, value = Money.hear(text); return text === rateWas ? item?.paid_by && item.currency === code && Number(item.paid_rate) || Money.rate(code) : value && value / Money.lot(code); };
    const boxes = [...node.querySelectorAll('[name="share"]')], fills = [...node.querySelectorAll('[data-weight]')], typed = new Set();
    /* How much each one counts: 1 for all, or what is written. Null when it is not a number. */
    const weights = () => boxes.map((box, i) => !box.checked ? 0 : !['partes', 'valores'].includes(fields.share_how.value) ? 1 : Money.read(fills[i].value));
    /* Until somebody is chosen, who shares is who is in that city on that day. The amount of each one follows the value. */
    const note = () => {
      const value = Money.read(fields.cost.value), code = fields.currency.value;
      // What was paid in another currency has the rate of that payment, which can be the one of the card.
      const paid = several ? fields.paid_by.value : '', box = find('#money-rate'); box.hidden = code === 'BRL' || !paid;
      if (code !== 'BRL' && box.dataset.code !== code) { box.dataset.code = code; box.innerHTML = rateLine(code, 'rate', Money.tell((item?.paid_by && item.currency === code && Number(item.paid_rate) || Money.rate(code)) * Money.lot(code)).replace(/\./g, '')); rateWas = box.querySelector('input').value; }
      const reais = value && code !== 'BRL' ? Math.round(Money.cents(value) * (paid && rateOf() || Money.rate(code))) : 0;
      find('#money-note').textContent = reais ? `Dá ${Money.brief(reais, 'BRL')}.` : '';
      if (!several) return;
      const here = shareTouched ? null : sharers(journey, item?.is_shared === false ? item : { city: fields.city.value.trim(), item_date: fields.item_date.value }, everyone), by = fields.share_how.value, cents = Money.cents(value);
      if (here) boxes.forEach((box, i) => { box.checked = here.includes(everyone[i]); });
      find('.split').dataset.how = by;
      // By value, who was not written yet shares what is left.
      if (by === 'valores') { const open = boxes.map((box, i) => i).filter(i => boxes[i].checked && !typed.has(i)), rest = cents - boxes.reduce((sum, box, i) => sum + (box.checked && typed.has(i) ? Money.cents(Money.read(fills[i].value)) : 0), 0); Split.deal(Math.max(rest, 0), open.map(() => 1)).forEach((part, k) => { fills[open[k]].value = Money.plain(part); }); }
      fills.forEach((fill, i) => { fill.disabled = !boxes[i].checked; if (!boxes[i].checked) { fill.value = ''; typed.delete(i); } else if (by === 'partes' && !fill.value && document.activeElement !== fill) fill.value = '1'; });
      const parts = weights().map(one => one || 0), dealt = parts.some(Boolean) ? Split.deal(cents, parts) : parts.map(() => 0), missing = cents - parts.reduce((sum, one) => sum + Money.cents(one), 0);
      node.querySelectorAll('.split-row output').forEach((out, i) => { out.textContent = value && boxes[i].checked && by !== 'valores' ? Money.brief(dealt[i], code) : ''; });
      // For everybody, one line says it; who is not in that city is left out, and then the names are said.
      const those = boxes.map((box, i) => i).filter(i => boxes[i].checked), each = value && those.length ? `Fica ${Money.brief(dealt[those[0]], code)} para ${those.length === everyone.length ? 'cada um' : andList(those.map(i => called(everyone[i], everyone)))}.` : '';
      find('#share-note').textContent = by === 'valores' && value && missing ? `${missing > 0 ? 'Falta dividir' : 'Passou do total em'} ${Money.brief(Math.abs(missing), code)}.` : by === 'todos' ? each : ''; find('#share-note').classList.toggle('wrong', by === 'valores'); };
    node.addEventListener('change', event => {
      const name = event.target.dataset.dayOf;
      if (name) { const other = event.target.value === 'other'; fields[name].hidden = !other; if (!other) fields[name].value = event.target.value; else if (!fields[name].value) fields[name].value = journey.startDate; }
      if ((name || event.target.name) === 'end_date') endTouched = true;
      if (event.target.name === 'category') kindTouched = true;
      if (event.target.name === 'item_time') timeTouched = true;
      if (event.target.name === 'booked') bookTouched = true;
      // Who paid has it booked.
      if (event.target.name === 'share_how') { shareTouched = event.target.value !== 'todos'; typed.clear(); fills.forEach(fill => { fill.value = ''; }); }
      if (event.target.name === 'paid_by') find('.who-pick .who').outerHTML = mark(event.target.value, everyone), refreshIcons();
      if (event.target.name === 'paid_by' && fields.paid_by.value && !bookTouched) fields.booked.checked = true;
      follow(); note();
    });
    node.addEventListener('input', event => {
      if (event.target.name === 'city') cityTouched = true;
      if (event.target.name === 'share') shareTouched = true;
      if (event.target.dataset.weight) typed.add(Number(event.target.dataset.weight));
      if (event.target.name === 'title' && !item) {
        const said = understand(event.target.value);
        if (!timeTouched) fields.item_time.value = said.time;
        if (!kindTouched) { fields.category.value = said.category || (quick ? 'custo' : 'passeio'); follow(); }
      }
      note();
    });
    // What was chosen before stays chosen.
    if (shareTouched) { const chosenOnes = sharers(journey, item, everyone); boxes.forEach((box, i) => { box.checked = chosenOnes.includes(everyone[i]); const weight = Object.entries(item.shares || {}).find(([id]) => Split.is(everyone[i], id))?.[1]; if (how && weight) { fills[i].value = how === 'valores' ? Money.plain(Money.cents(weight)) : String(weight).replace('.', ','); typed.add(i); } }); }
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

  /* ---- One person pays the other back ---- */
  function settleForm(journey, id) {
    const [from, to, cents] = id === 'pay' ? ['', '', 0] : id.split('|'), everyone = Social.participants(journey), names = people(everyone), node = document.createElement('form');
    [from, to].forEach(ref => { if (ref && !names.some(([id]) => id === ref)) names.push([ref, 'Quem saiu']); });
    const pick = (label, name, chosen) => `<label class="field"><span class="label">${label}</span><select class="control" name="${name}">${chosen ? '' : '<option value="">Escolha</option>'}${names.map(([value, text]) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
    node.className = 'plan-edit settle'; node.noValidate = true; node.setAttribute('aria-label', 'Registrar um pagamento');
    node.innerHTML = `<div class="pair">${pick('Quem pagou', 'from', from)}${pick('Para quem', 'to', to)}</div><div class="money">${Money.picker('BRL', 'name="currency" aria-label="Moeda"')}<input class="form-input" name="cost" inputmode="decimal" autocomplete="off" aria-label="Valor" placeholder="0,00" value="${cents ? Money.plain(Number(cents)) : ''}"></div>
      <p class="error" role="alert"></p><footer><button type="button" class="link quiet" data-plan="close">Cancelar</button><button class="button">Já foi pago</button></footer>`;
    const fields = node.elements; let code = 'BRL';
    fields.currency.addEventListener('change', () => { const value = Money.read(fields.cost.value); if (value) fields.cost.value = Money.plain(Money.turn(Money.cents(value), code, fields.currency.value)); code = fields.currency.value; });
    node.addEventListener('submit', async event => {
      event.preventDefault();
      const send = node.querySelector('footer .button'), message = node.querySelector('.error'), value = Money.read(fields.cost.value), currency = fields.currency.value;
      if (send.disabled) return;
      message.textContent = !fields.from.value || !fields.to.value ? 'Escolha quem pagou e para quem.' : fields.from.value === fields.to.value ? 'Escolha duas pessoas diferentes.' : value ? '' : 'Confira o valor. Exemplo: 1.250,50'; if (message.textContent) return;
      send.disabled = true;
      try {
        await Account.run(db().from('itinerary_items').insert({ trip_id: journey.id, title: 'Pagamento', category: 'acerto', estimated_cost: value, currency, paid_by: fields.from.value, paid_to: fields.to.value, paid_rate: currency === 'BRL' ? null : Money.rate(currency) }));
        await load(journey.id); shut(); Journeys.renderTrip();
      } catch (error) { message.textContent = Account.explain(error); }
      send.disabled = false;
    });
    shut(); editing = { id: journey.id, item: null, place: 'custos', want: id, node }; editing.before = written();
    draw(journey.id, true); node.scrollIntoView({ block: 'nearest' });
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
    if (action === 'delete') { if (!confirm(settled.get(journey.id)?.some(one => one.id === id) ? 'Apagar este pagamento? A dívida volta.' : 'Apagar este item?')) return; await Social.changed(db().from('itinerary_items').delete().eq('id', id).select('id')); await load(journey.id); shut(); Journeys.renderTrip(); return; }
    if (action === 'close') { const stale = editing?.stale; shut(); Journeys.renderTrip(); if (stale) await load(journey.id); return; }
    // Going to the other side changes nothing of what is being written.
    if (action === 'side') { side = id; document.querySelector('.cost-sides').dataset.side = id; document.querySelectorAll('.cost-tabs button').forEach(tab => { tab.classList.toggle('active', tab.dataset.id === id); tab.toggleAttribute('aria-current', tab.dataset.id === id); }); return; }
    if (!clean()) return;
    if (action === 'day' && id) { shut(); chosen.set(journey.id, id); draw(journey.id, true); }
    if (action === 'new') form(journey, { place: id, start: { item_date: id === 'custos' ? calendar(journey).some(day => day.date === now().day) ? now().day : '' : id === 'ideias' ? '' : id } });
    if (action === 'settle') settleForm(journey, id);
    if (action === 'rates') ratesForm(journey);
    if (action === 'gap') { const gap = gaps(journey, list).find(one => wantId(one) === id); if (gap) form(journey, { place: gap.date, gap: id, start: { category: gap.category, title: gap.title, item_date: gap.date, end_date: gap.end || '', city: gap.city } }); }
    if (action === 'item' && item) { const open = dayOf(journey, list); form(journey, { item, place: item.item_date ? open === item.item_date || item.end_date > open && item.item_date < open && sleeps(item) ? open : item.item_date : 'ideias' }); }
    if (action === 'cost' && item) unfolded.add(CATEGORIES[item.category] ? item.category : 'custo');
    if (action === 'cost' && item) form(journey, { item, place: 'custos' });
  }
  if (typeof document !== 'undefined') document.addEventListener('change', event => {
    const { target } = event, kind = ['shown', 'spent', 'whose'].find(key => key in target.dataset);
    if (!kind) return;
    if (!clean()) { draw(Journeys.current(), true); return; }
    shut();
    if (kind === 'shown') { Money.shown = target.value; Cache.write('currency', Money.shown); } else if (kind === 'spent') only = target.value; else whose = target.value;
    draw(Journeys.current(), true);
    document.querySelector(`#trip-costs [data-${kind}]`)?.focus({ preventScroll: true });
  });
  let running = false;
  if (typeof document !== 'undefined') document.addEventListener('click', async event => {
    const button = event.target.closest('[data-plan]');
    if (!button || running ) return;
    running = true;
    try { await run(button.dataset.plan, button.dataset.id); } catch (error) { showToast(Account.explain(error), 'error'); }
    running = false;
  });
  return { firstDay, show, following, carry, fixed: id => (items.get(id) || []).some(item => item.item_date && moves(item)), ITEM, calendar, blocks, gaps, dayList, status, understand, draw, settle, busy, shut, load, gather, todayMarkup, asText };
})();
if (typeof module !== 'undefined') module.exports = { Plan, Streets };
