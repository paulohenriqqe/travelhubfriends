/* What changes when a moment has more people: who takes part, invites, the shared plan, its costs and the moments brought from TravelHub. */
const Panel = (() => {
  let dialog, closed;
  function build() {
    dialog = document.createElement('dialog');
    dialog.className = 'th-sheet th-panel'; dialog.setAttribute('aria-labelledby', 'th-panel-title');
    document.body.appendChild(dialog);
    dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-panel-close]')) dialog.close(); });
    dialog.addEventListener('close', () => { const ended = closed; closed = null; dialog.innerHTML = ''; ended?.(); });
  }
  /* "submit" gets the form and answers with what is wrong, or nothing when it worked. */
  function open({ title, body, button = '', danger = false, submit, onClose }) {
    if (!dialog) build();
    closed?.(); closed = onClose || null;
    dialog.innerHTML = `<form class="th-sheet-box" novalidate><header class="th-sheet-head"><h2 id="th-panel-title">${escapeHtml(title)}</h2><button type="button" class="icon-button" data-panel-close aria-label="Fechar">${icon('x')}</button></header>
      <div class="th-panel-body">${body}</div>${button ? `<footer class="th-sheet-foot"><p class="error" role="alert"></p><button class="button${danger ? ' danger' : ''}">${button}</button></footer>` : ''}</form>`;
    const form = dialog.querySelector('form');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!submit) return;
      const send = form.querySelector('.th-sheet-foot .button'), message = form.querySelector('.th-sheet-foot .error');
      message.textContent = ''; send.disabled = true;
      try { const wrong = await submit(form); if (wrong) message.textContent = wrong; else if (form.isConnected) dialog.close(); } catch (error) { message.textContent = Account.explain(error); }
      send.disabled = false;
    });
    refreshIcons();
    if (!dialog.open) dialog.showModal();
    return form;
  }
  return { open, close: () => dialog?.open && dialog.close() };
})();

/* The street map of the plan, the search of an address and the Google Maps link. */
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
  return { show, picker, find, link };
})();

const CATEGORIES = { voo: ['Voo', 'plane'], hospedagem: ['Hospedagem', 'bed-double'], passeio: ['Passeio', 'footprints'], restaurante: ['Restaurante', 'utensils'], evento: ['Evento', 'ticket'], custo: ['Custo', 'wallet'] };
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

const Social = (() => {
  const ITEM = 'id, trip_id, title, category, item_date, item_time, city, address, lat, lng, estimated_cost, is_shared, url, notes, created_by, created_at';
  const items = new Map(), $ = id => document.getElementById(id), esc = value => escapeHtml(value ?? ''), db = () => Account.db();
  const owns = journey => !journey.share || journey.share.role === 'dono';
  let profiles = new Map(), prepared = [], waiting = [], asked = [], linked = [], helpers = [], notices = [], section = '', shownPerson = '', fresh = new Set();
  /* The photo of the account or, without one, the first letters of the name. Who has an account is in a bright colour; who is only a name is grey. */
  const initials = name => { const words = name.trim().split(/\s+/); return esc([words[0], words.length > 1 ? words.at(-1) : ''].map(word => [...word.replace(/[^\p{L}\p{N}]/gu, '')][0] || '').join('').toUpperCase() || '?'); };
  const face = (name, user, kind = '') => { const photo = profiles.get(user)?.avatar, tone = user && user === Account.me() ? '' : user ? ' on' : ' off'; return `<span class="tile avatar ${kind}${tone}">${photo ? `<img src="${esc(photo)}" alt="">` : initials(name)}</span>`; };
  const act = (action, id, text, kind = 'link') => `<button type="button" class="${kind}" data-social="${action}" data-id="${esc(id)}">${text}</button>`;
  const row = (name, detail, end = '', user = '') => `<div class="row">${face(name, user)}<span class="row-text"><strong>${esc(name)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</span>${end}</div>`;
  const datesOf = journey => journey.startDate ? formatDateRange(journey.startDate, journey.endDate) : 'Sem data';
  /* The picture, the name and one line about a moment: the start of every list of moments in this file. */
  const momentLine = (journey, detail = datesOf(journey), more = '') => `${tile(icon(tripIcon(journey)))}<span class="row-text"><strong>${secretMark(journey)}${esc(journey.name)}</strong><small>${esc(detail)}</small>${more}</span>`;
  const fail = error => showToast(Account.explain(error), 'error');
  /* Something changed only if a row comes back: without permission the database answers "nothing", not an error. */
  const changed = async query => { if (!(await Account.run(query)).length) throw new Error('not_allowed'); };

  /* The name of an account, as seen in any moment we share. */
  function accountName(user) { const known = profiles.get(user)?.display_name; if (known) return known; for (const journey of Journeys.records()) { const member = journey.share?.members.find(item => item.id === user); if (member) return member.name; } return ''; }
  /* The account behind a written name: one of mine or somebody of this moment. */
  function userOf(name, journey) {
    const key = TravelHubModel.key(name), same = item => TravelHubModel.key(item.name) === key;
    return linked.find(same)?.user_id || journey?.share?.people.find(person => person.user && same(person))?.user || journey?.share?.members.find(same)?.id || '';
  }
  const askOf = (journey, user, person = '') => asked.find(row => row.trip_id === journey.id && (user && row.user_id === user || person && row.person_id === person));
  const toggle = (action, id, on, title, detail) => `<button type="button" class="check-line" role="switch" aria-checked="${on}" data-social="${action}" data-id="${esc(id)}"><span class="knob" aria-hidden="true"></span><span class="row-text"><strong>${title}</strong>${detail ? `<small>${detail}</small>` : ''}</span></button>`;
  function secretSwitch(journey) {
    const others = participants(journey).filter(person => person.sees && person.user !== Account.me()).map(person => esc(person.name));
    return toggle('secret', journey.id, Boolean(journey.secret), 'Em sigilo', !journey.secret ? 'Some do seu perfil, e ninguém é chamado sozinho' : others.length ? `Só você e ${others.length > 3 ? `${others.length} pessoas` : andList(others)} veem` : 'Só você vê');
  }
  /* The fixed names and the accounts of a moment, each person once. "ask" is the invite that waits for an answer, or was refused. */
  function participants(journey) {
    const { members = [], people = [] } = journey.share || {};
    return [
      ...members.map(member => { const person = people.find(item => item.user === member.id); return { user: member.id, account: member.name, name: person?.name || member.name, person: person?.id || '', owner: member.role === 'dono', sees: true }; }),
      ...people.filter(person => !members.some(member => member.id === person.user)).map(person => { const ask = askOf(journey, person.user, person.id), user = person.user || ask?.user_id || null; return { user, account: user ? accountName(user) : '', name: person.name, person: person.id, owner: false, sees: false, ask }; })
    ];
  }
  /* My list of names, with the moments of each one. */
  function people() {
    const list = new Map();
    Journeys.records().filter(owns).forEach(journey => journey.share?.people.filter(person => person.mine).forEach(person => {
      if (!list.has(person.id)) list.set(person.id, { ...person, account: person.user ? accountName(person.user) : '', moments: [], seen: 0 });
      const item = list.get(person.id); item.moments.push(journey);
      if (person.user && journey.share.members.some(member => member.id === person.user)) item.seen += 1;
    }));
    return [...list.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /* "joao" and "João" are one person: the spelling already in use wins, then the one with accents. */
  function speller(journeys, current) {
    // In the moment of a friend, the spelling is the one of its list.
    const names = new Map([...people(), ...(current && !owns(current) ? current.share.people : [])].map(person => [TravelHubModel.key(person.name), person.name])), { accents } = TravelHubModel, found = new Map();
    journeys.flatMap(TravelHubModel.parts).flatMap(part => part.travelers || []).forEach(name => { const key = TravelHubModel.key(name), now = found.get(key); if (key && (!now || accents(name) > accents(now) || accents(name) === accents(now) && now === now.toLowerCase())) found.set(key, name); });
    const spell = list => list && [...new Set(list.map(name => names.get(TravelHubModel.key(name)) || found.get(TravelHubModel.key(name)) || name))];
    return journey => { const next = { ...journey, travelers: spell(journey.travelers) || [] }; next.locations = (journey.locations || []).map(stop => stop.travelers ? { ...stop, travelers: spell(stop.travelers) } : stop); return next; };
  }

  /* ---- The page of a moment ---- */
  /* Who made the moment, and who came in without a name on the list, count in every city. */
  const isHere = (person, stop) => !stop.onlySome || person.owner || !person.person || stop.travelers.some(name => TravelHubModel.key(name) === TravelHubModel.key(person.name));
  function hereMarkup(journey, stop) {
    if (!stop.onlySome) return '';
    const here = participants(journey).filter(person => isHere(person, stop)).map(person => person.user === Account.me() ? 'você' : person.name).sort((a, b) => Number(b === 'você') - Number(a === 'você')), text = here.length === 1 ? `só ${here[0]}` : andList(here);
    return `<small class="stop-who">${icon('users')}${esc(text[0].toUpperCase() + text.slice(1))}</small>`;
  }
  /* "Só em Roma" or "Menos em Nice", whichever is shorter; nothing for who goes to all of it. */
  function partText(journey, person) {
    const stays = TravelHubModel.stays(journey), cities = list => andList([...new Set(list.map(stop => stop.city))]), away = stays.filter(stop => !isHere(person, stop)), here = stays.filter(stop => isHere(person, stop));
    return !away.length ? '' : !here.length ? 'Em nenhuma cidade' : away.length < here.length ? `Menos em ${cities(away)}` : `Só em ${cities(here)}`;
  }
  /* A shared cost is of who is in that city: by its name or, without it, by the day. */
  function sharers(journey, item, everyone = participants(journey)) {
    const stays = TravelHubModel.stays(journey), at = stop => item.item_date && stop.startDate && item.item_date >= stop.startDate && item.item_date <= (stop.endDate || stop.startDate);
    let where = stays.filter(stop => item.city && TravelHubModel.key(stop.city) === TravelHubModel.key(item.city));
    if (where.length > 1 && where.some(at)) where = where.filter(at);
    if (!where.length) where = stays.filter(at);
    return where.length ? everyone.filter(person => where.some(stop => isHere(person, stop))) : everyone;
  }
  function participantsMarkup(journey) {
    const mine = owns(journey), me = Account.me();
    const rows = participants(journey).map(person => {
      const self = person.user === me, other = person.account && TravelHubModel.key(person.account) !== TravelHubModel.key(person.name) ? person.account : '';
      const detail = person.owner ? (self ? 'Você, criou o momento' : other ? `${other}, criou o momento` : 'Criou o momento') : self ? 'Você' : person.sees ? other : person.user ? (person.ask?.refused_at ? 'Não aceitou' : person.ask ? 'Falta aceitar' : 'Ainda não foi chamado') : 'Sem conta';
      const end = self ? '' : person.ask && !person.ask.refused_at && (mine || person.ask.from_id === me) ? act('unask', person.user, 'Desfazer', 'link quiet') : !mine ? '' : person.sees ? act('expel', person.user, 'Tirar', 'link quiet') : person.user ? act('show-one', person.person, person.ask ? 'Chamar de novo' : 'Chamar') : act('invite', person.person, `${icon('send')}Convidar`);
      const part = partText(journey, person), inside = `${face(person.name, person.user)}<span class="row-text"><strong>${esc(person.name)}</strong>${part ? `<small class="part-of">${esc(part)}</small>` : ''}${detail ? `<small>${esc(detail)}</small>` : ''}</span>`, open = self ? ['profile', ''] : person.user ? ['person', `c-${person.user}`] : people().some(item => item.id === person.person) ? ['person', `n-${person.person}`] : null;
      return `<div class="plan-item">${open ? `<button type="button" class="row" data-social="${open[0]}" data-id="${open[1]}">${inside}</button>` : `<div class="row">${inside}</div>`}${end}</div>`;
    }).join('');
    return `<section class="part">${heading('users', journey.status === 'planejada' ? 'Quem vai' : 'Quem foi', mine ? act('invite-any', journey.id, `${icon('user-plus')}Convidar outra pessoa`) : `<button type="button" class="link" data-journey-action="edit" data-id="${esc(journey.id)}">${icon('user-plus')}Adicionar</button>`)}<div class="rows">${rows}</div>${mine ? secretSwitch(journey) : ''}</section>`;
  }
  const author = (journey, item) => participants(journey).find(person => person.user === item.created_by)?.name || '';
  function planMarkup(journey) {
    const list = items.get(journey.id), groups = new Map();
    (list || []).slice().sort((a, b) => (a.item_date || '9').localeCompare(b.item_date || '9') || (a.item_time || '99').localeCompare(b.item_time || '99') || a.created_at.localeCompare(b.created_at))
      .forEach(item => { const key = item.item_date || ''; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); });
    const line = item => {
      const place = [item.address, item.city].filter(Boolean).join(', '), cost = Money.cents(item.estimated_cost), who = author(journey, item);
      return `<div class="plan-item"><button type="button" class="row" data-social="item" data-id="${item.id}">${tile(icon(CATEGORIES[item.category][1]))}<span class="row-text"><strong>${esc(item.title)}</strong>${item.item_time || place ? `<small>${esc([item.item_time?.slice(0, 5), place].filter(Boolean).join(', '))}</small>` : ''}${who && participants(journey).length > 1 ? `<small>Por ${esc(who)}</small>` : ''}</span>${cost ? `<span class="row-side">${Money.show(cost)}${item.is_shared ? sharers(journey, item).length < participants(journey).length ? `<small>dividido por ${sharers(journey, item).length}</small>` : '' : '<small>individual</small>'}</span>` : ''}</button>
        ${item.url ? `<a class="icon-button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir o link de ${esc(item.title)}" title="Abrir link">${icon('external-link')}</a>` : ''}${place || item.lat !== null ? `<a class="icon-button" href="${Streets.link(item)}" target="_blank" rel="noopener" aria-label="Abrir ${esc(item.title)} no Google Maps" title="Abrir no Google Maps">${icon('map-pin')}</a>` : ''}</div>`;
    };
    const body = !list ? '<p class="empty">Carregando…</p>' : !list.length ? '<p class="empty">Voos, hospedagem, passeios e contas, num lugar só. Todos daqui podem adicionar.</p>'
      : [...groups].map(([date, group]) => `<h3 class="plan-day">${longDay(date)}</h3><div class="rows">${group.map(line).join('')}</div>`).join('') + (list.some(item => item.lat !== null) ? '<div id="plan-map" class="plan-map"></div>' : '');
    return `${heading('calendar-range', 'Roteiro', list ? act('item-new', journey.id, `${icon('plus')}Adicionar`) : '')}${body}`;
  }
  function costsMarkup(journey) {
    const everyone = participants(journey), sum = Money.split(items.get(journey.id) || [], everyone, item => sharers(journey, item, everyone));
    if (!sum.total) return '';
    const several = sum.people.length > 1;
    return `<section class="part">${heading('wallet', 'Custos', `<span class="note">${Money.show(sum.total)}</span>`)}<div class="rows">${sum.people.map(person => row(person.name, several && person.own ? `${Money.show(person.shared)} da divisão e ${Money.show(person.own)} individual` : '', `<span class="row-side">${Money.show(person.total)}</span>`, person.user)).join('')}</div>${sum.gone ? `<p class="empty">${Money.show(sum.gone)} são de quem já saiu.</p>` : ''}</section>`;
  }
  /* The plan is drawn apart from the rest, so new items never move the page. */
  function drawPlan(id) {
    const journey = Journeys.find(id);
    if (!journey || Journeys.current() !== id || !$('trip-plan')) return;
    $('trip-plan').innerHTML = planMarkup(journey); $('trip-costs').innerHTML = costsMarkup(journey);
    refreshIcons();
    if (state.activeView === 'trip') Streets.show($('plan-map'), items.get(id) || []);
  }
  async function loadPlan(id) {
    if (!items.has(id)) { const kept = Cache.read(`plan:${id}`); if (kept) { items.set(id, kept); drawPlan(id); } }
    try {
      const fresh = await allRows(() => db().from('itinerary_items').select(ITEM).eq('trip_id', id).order('created_at').order('id'));
      items.set(id, fresh); Cache.write(`plan:${id}`, fresh); drawPlan(id);
    } catch (error) { if (!items.has(id) && $('trip-plan') && Journeys.current() === id) $('trip-plan').innerHTML = `${heading('calendar-range', 'Roteiro')}<p class="empty">${esc(Account.explain(error))}</p>`; refreshIcons(); }
  }
  function itemForm(journey, item) {
    const field = (label, name, attributes = '', value = '') => `<label class="field"><span class="label">${label}</span><input class="form-input" name="${name}" value="${esc(value)}" ${attributes}></label>`;
    const choices = (name, list, chosen, kind = '') => `<div class="choices ${kind}">${list.map(([value, text, picture]) => `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? ' checked' : ''}><span>${picture ? icon(picture) : ''}${text}</span></label>`).join('')}</div>`;
    const writer = item && item.created_by !== Account.me() ? author(journey, item) : '', first = TravelHubModel.stays(journey)[0];
    let point = item?.lat != null ? [item.lat, item.lng] : null, picker = null;
    const form = Panel.open({
      title: item ? 'Editar item' : 'Adicionar ao roteiro', button: item ? 'Salvar' : 'Adicionar', onClose: () => picker?.remove(),
      body: `<fieldset class="field"><legend class="label">Categoria</legend>${choices('category', Object.entries(CATEGORIES).map(([value, [text, picture]]) => [value, text, picture]), item?.category || 'passeio', 'three')}</fieldset>
        ${field('Título', 'title', 'maxlength="120" autocomplete="off" placeholder="Ex: Jantar no Mercado"', item?.title)}
        <div class="pair">${field('Data', 'item_date', 'type="date"', item ? item.item_date : journey.startDate)}${field('Hora', 'item_time', 'type="time"', item?.item_time?.slice(0, 5))}</div>
        <div class="pair">${field('Cidade', 'city', 'maxlength="120" autocomplete="off"', item ? item.city : first?.city)}${field('Endereço ou lugar', 'address', 'maxlength="200" autocomplete="off"', item?.address)}</div>
        <div class="place"><div>${act('place-find', '', `${icon('search')}Achar no mapa`)}${act('place-mark', '', `${icon('map-pin')}Marcar no mapa`)}<button type="button" class="link danger" data-social="place-clear" hidden>Tirar do mapa</button></div><p class="empty" id="place-status" role="status"></p><div id="place-results" class="rows"></div><div id="place-map" class="plan-map" hidden></div></div>
        <div class="pair">${field('Valor (R$)', 'cost', 'inputmode="decimal" autocomplete="off" placeholder="0,00"', item && Number(item.estimated_cost) ? Number(item.estimated_cost).toFixed(2).replace('.', ',') : '')}
          <fieldset class="field"><legend class="label">Quem paga</legend>${choices('is_shared', [['1', 'Todos'], ['', writer ? `Só ${esc(writer)}` : 'Só eu']], (item?.is_shared ?? true) ? '1' : '')}</fieldset></div><p class="empty" id="share-note" role="status"></p>
        ${field('Link', 'url', 'inputmode="url" maxlength="500" autocomplete="off" autocapitalize="none" placeholder="https://"', item?.url)}
        <label class="field"><span class="label">Anotações</span><textarea class="control" name="notes" rows="2" maxlength="1000">${esc(item?.notes)}</textarea></label>
        ${item ? `<button type="button" class="link danger" data-social="item-delete" data-id="${item.id}">${icon('trash')}Apagar item</button>` : ''}`,
      async submit(sent) {
        const values = Object.fromEntries(new FormData(sent)), cost = Money.read(values.cost);
        let url = values.url.trim();
        if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
        if (!values.title.trim()) return 'Escreva o título.';
        if (values.item_time && !values.item_date) return 'Escolha também a data.';
        if (cost === null) return 'Confira o valor. Exemplo: 1.250,50';
        if (url && !/^https?:\/\/\S+$/i.test(url)) return 'O link precisa começar com https://';
        const next = { title: values.title.trim(), category: values.category, item_date: values.item_date || null, item_time: values.item_time || null, city: values.city.trim(), address: values.address.trim(), lat: point?.[0] ?? null, lng: point?.[1] ?? null, estimated_cost: cost, is_shared: Boolean(values.is_shared), url, notes: values.notes.trim() };
        if (item) await changed(db().from('itinerary_items').update(next).eq('id', item.id).select('id')); else await Account.run(db().from('itinerary_items').insert({ trip_id: journey.id, ...next }));
        await loadPlan(journey.id); showToast(item ? 'Item salvo.' : 'Item adicionado.', 'success');
      }
    });
    const find = selector => form.querySelector(selector), status = find('#place-status'), results = find('#place-results'), area = find('#place-map'), clear = find('[data-social="place-clear"]');
    const tell = text => { clear.hidden = !point; status.textContent = text ?? (point ? 'Está no mapa. Toque ou arraste o pino para ajustar.' : ''); };
    /* Says who shares, when not everyone is in that city. */
    const note = () => { const { city, item_date: date, is_shared: all } = form.elements, everyone = participants(journey), who = sharers(journey, { city: city.value.trim(), item_date: date.value }, everyone); find('#share-note').textContent = all.value && who.length < everyone.length ? `Divide entre quem está nessa parte: ${andList(who.map(person => person.user === Account.me() ? 'você' : person.name))}.` : ''; };
    form.addEventListener('input', note); note();
    const openMap = zoom => { area.hidden = false; picker ||= Streets.picker(area, point, value => { point = value; tell(); }); if (point) picker.put(point, zoom); };
    if (point) { openMap(); tell(); }
    form.addEventListener('click', async event => {
      const action = event.target.closest('[data-social]')?.dataset.social, choice = event.target.closest('[data-point]');
      if (choice) { point = JSON.parse(choice.dataset.point); results.innerHTML = ''; openMap(15); tell(); }
      if (action === 'place-mark') { results.innerHTML = ''; openMap(); tell(point ? undefined : 'Aproxime e toque no lugar.'); }
      if (action === 'place-clear') { point = null; picker?.remove(); picker = null; area.hidden = true; tell(''); }
      if (action !== 'place-find') return;
      const text = [form.elements.address.value, form.elements.city.value].map(value => value.trim()).filter(Boolean).join(', ');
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

  /* ---- Invites ---- */
  /* The person's own link brings every moment with them, and they choose which ones to enter. */
  const sending = (text, more = '') => `<p class="invite-text">${esc(text)}</p><div class="stack"><a class="button" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${icon('send')}Mandar no WhatsApp</a>
    <button type="button" class="button outlined" data-social="send" data-text="${esc(text)}">${icon(navigator.share ? 'share-2' : 'copy')}${navigator.share ? 'Mandar de outro jeito' : 'Copiar a mensagem'}</button>${more}</div>`;
  async function invitePerson(id) {
    const item = connections().find(other => other.person === id && !other.user), mine = item.moments.filter(owns).sort(newestFirst);
    const ready = preparedFor(id).length, ask = more => Account.run(db().rpc('person_link', { p_person: id, ...more }));
    let { code, skip } = await ask({});
    const draw = () => {
      const count = mine.filter(journey => !skip.includes(journey.id)).length, together = count === 1 ? 'temos um momento juntos' : `temos ${count} momentos juntos`;
      return `<p>${count ? `Quando ${esc(item.name)} abrir o link, já encontra <b>${plural(count, 'momento', 'momentos')}</b> com você${ready ? ` e <b>${ready}</b> que você preparou` : ''}, e escolhe em quais entrar.` : `O link liga ${esc(item.name)} a você, sem nenhum momento.`} Mande só para ${esc(item.name)}.</p>
        ${sending(`${item.name}, ${count ? `${together} no TravelHub Friends. Entra aqui que já está tudo lá` : 'entra comigo no TravelHub Friends'}: ${Account.link(code)}`)}`;
    };
    const line = journey => `<label class="tick"><input type="checkbox" value="${esc(journey.id)}"${skip.includes(journey.id) ? '' : ' checked'}><span class="row-text"><strong>${secretMark(journey)}${esc(journey.name)}</strong><small>${datesOf(journey)}</small></span></label>`;
    Panel.open({ title: `Convidar ${item.name}`, body: `<div id="invite-ready">${draw()}</div>${mine.length > 1 ? `<details class="invite-choose"><summary>Escolher os momentos${icon('chevron-down')}</summary>${mine.map(line).join('')}</details>` : ''}` });
    refreshIcons();
    const list = document.querySelector('.invite-choose');
    list?.addEventListener('change', async event => {
      const before = skip;
      skip = [...list.querySelectorAll('input:not(:checked)')].map(box => box.value);
      try { await ask({ p_skip: skip }); } catch (error) { skip = before; event.target.checked = !event.target.checked; fail(error); }
      if ($('invite-ready')) { $('invite-ready').innerHTML = draw(); refreshIcons(); }
    });
  }
  async function share(text) {
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); showToast('Mensagem copiada.', 'success'); } } catch (error) { if (error.name !== 'AbortError') showToast('Não deu para copiar. Selecione o texto e copie.', 'error'); }
  }
  async function general(journey) {
    const code = await Account.run(db().rpc('trip_code', { p_trip: journey.id }));
    Panel.open({ title: 'Convidar outra pessoa', body: `<p>Quem abrir este link entra em ${esc(journey.name)}.</p>${sending(`Entra em "${journey.name}" no TravelHub Friends: ${Account.link(code)}`, act('renew', journey.id, 'Trocar o link'))}` });
  }
  /* The invite was used: what it brought waits for a yes or a no. */
  function welcome(from) {
    const go = () => {
      if (toAnswer().length) { open('notices', 'pendentes'); showToast(`Agora escolha os seus momentos com ${from}.`, 'success'); }
      else { switchView('dashboard'); showToast(`Pronto! Você e ${from} estão ligados.`, 'success'); }
    };
    if (Homes.unknown()) Homes.begin(go); else go();
  }

  /* ---- Moments prepared for somebody: they lived them without me, told me, and keep them in their own account ---- */
  const preparedFor = person => prepared.filter(row => row.person_id === person && row.from_id === Account.me()).map(row => ({ ...row.journey, id: row.id }));
  const preparedForMe = () => prepared.filter(row => row.from_id !== Account.me());
  /* I let them put moments straight in my account, or they let me. */
  const letIn = user => helpers.some(row => row.owner_id === Account.me() && row.helper_id === user), letsMe = user => Boolean(user) && helpers.some(row => row.owner_id === user && row.helper_id === Account.me());
  const personNamed = name => { const item = connections().find(other => other.person && TravelHubModel.key(other.name) === TravelHubModel.key(name)); return item && { id: item.person, name: item.name, moments: item.moments, prepared: preparedFor(item.person), direct: letsMe(item.user) }; };
  async function prepare(person, moments) { const total = await Account.run(db().rpc('prepare_moments', { p_person: person, p_moments: moments })); await company(); return total; }
  /* The ones we lived together are already theirs by my own moments. */
  function together(person, next) {
    const item = connections().find(other => other.person === person), twin = [...item.moments, ...preparedFor(person)].find(other => other.id !== next.id && Feed.same(other, next));
    return !twin || confirm(`${item.name} já tem “${twin.name}” nesses dias e nessa cidade. Preparar mesmo assim?`);
  }
  /* What to say after saving: who was just called. */
  function calledIn(journey, before) {
    const had = new Set((before?.share.people || []).map(person => person.id)), names = journey.secret ? [] : participants(journey).filter(person => !person.sees && person.user && (!had.has(person.person) || before?.secret)).map(person => person.name);
    return names.length ? `Momento salvo. ${andList(names)} ${names.length === 1 ? 'recebeu' : 'receberam'} o convite para aceitar.` : 'Momento salvo.';
  }
  const openPerson = person => { const item = connections().find(other => other.person === person); open(item ? 'person' : 'profile', item ? item.key : 'conexoes'); };
  const ASK = name => `${name}, me manda suas viagens, shows e passeios que eu coloco no TravelHub Friends para você. Os que a gente fez junto eu já tenho.

De cada um eu preciso de:
1. Nome (ex.: Carnaval em Salvador)
2. Cidade e estado, ou o país. Se foram várias, na ordem
3. Dia que começou e dia que terminou
4. Quem foi com você

Se lembrar, ajuda:
5. Artistas, se foi show ou festival
6. Quantos dias em cada cidade
7. De onde saiu e como foi e voltou (carro, ônibus, avião...)

Exemplo: Carnaval 2024, Salvador BA, 09/02 a 14/02/2024, com Bia e Léo. Saí de São Paulo, fui e voltei de avião.`;
  const askFor = item => Panel.open({ title: `Pedir para ${item.name}`, body: sending(ASK(item.name)) });
  const when = journey => [andList([...new Set(journey.locations.map(stop => stop.city))].slice(0, 3)), datesOf(journey)].filter(Boolean).join(', ');
  function preparedMarkup(item) {
    const list = preparedFor(item.person);
    return list.length ? `<section class="part">${heading('gift', `Prontos para ${item.name}`, info(item.user ? 'Entram na conta quando a pessoa aceitar, em Pendentes. Depois disso, só ela vê e muda.' : 'Entram na conta quando a pessoa abrir o convite e aceitar. Depois disso, só ela vê e muda.'))}<div class="rows">${list.sort(newestFirst).map(journey => `<div class="plan-item"><div class="row">${momentLine(journey, when(journey))}</div>${act('unprepare', journey.id, 'Tirar', 'link quiet')}</div>`).join('')}</div></section>` : '';
  }

  /* ---- Pending: the moments I was called to, and the ones a friend prepared for me. Nothing enters without a yes ---- */
  const toAnswer = () => [...waiting.map(row => ({ id: row.id, from: row.from_id, name: accountName(row.from_id) || row.from_name || 'Alguém', journey: row.journey })), ...preparedForMe().map(row => ({ id: row.id, from: row.from_id, name: accountName(row.from_id) || 'Alguém', journey: row.journey, own: true }))]
    .map(item => ({ ...item, twin: Journeys.records().find(other => Feed.same(other, item.journey)) }));
  const later = () => asked.map(row => ({ ...row, journey: Journeys.find(row.trip_id) })).filter(row => row.journey && row.journey.status !== 'cancelada' && (row.from_id === Account.me() || owns(row.journey)));
  function renderPending() {
    const list = toAnswer(), root = $('home-pending');
    if (root) root.innerHTML = list.length ? `<div class="notice"><span>${list.length === 1 ? `${esc(list[0].name)} te chamou para ${esc(list[0].journey.name)}` : `${list.length} momentos esperam você aceitar`}</span><button type="button" data-social="notices" data-id="pendentes">Ver</button></div>`
      : Homes.waiting() ? `<div class="notice"><span>De onde você sai para viajar?</span><button type="button" data-homes="open">${Homes.guessed() ? 'Conferir' : 'Dizer'}</button></div>` : '';
  }
  function pendingMarkup() {
    const list = toAnswer(), groups = new Map(), sent = later();
    list.forEach(item => { if (!groups.has(item.from)) groups.set(item.from, []); groups.get(item.from).push(item); });
    const company = journey => { const names = (journey.travelers || []).filter(name => TravelHubModel.key(name) !== TravelHubModel.key(Account.name())); return names.length ? `Com ${names.length > 3 ? `${names.slice(0, 2).join(', ')} e mais ${names.length - 2}` : andList(names)}` : ''; };
    const line = ({ id, journey, own, twin }) => `<div class="ask"><div class="row">${momentLine(journey, when(journey), twin ? `<small class="part-of">Parece ${esc(twin.name)}, que você já tem</small>` : own ? '<small>Só seu</small>' : company(journey) ? `<small>${esc(company(journey))}</small>` : '')}</div>
      <div class="ask-buttons"><button type="button" class="button soft" data-social="refuse" data-id="${esc(id)}" aria-label="Recusar ${esc(journey.name)}">Recusar</button><button type="button" class="button outlined" data-social="accept" data-id="${esc(id)}" aria-label="Aceitar ${esc(journey.name)}">${icon('check')}Aceitar</button></div></div>`;
    const group = ([from, items]) => { const fresh = items.filter(item => !item.twin).length; return `<section class="part"><div class="ask-head">${face(items[0].name, from)}<h3>${esc(items[0].name)} te chamou</h3>${fresh > 1 ? `<button type="button" class="button" data-social="accept-all" data-id="${esc(from)}">Aceitar ${fresh === items.length ? `todos os ${fresh}` : fresh}</button>` : ''}</div>${items.map(line).join('')}${items.some(item => item.own) && !letIn(from) ? toggle('helper', from, false, `${esc(items[0].name)} pode colocar direto`, 'Os próximos só seus entram sem você aceitar') : ''}</section>`; };
    const wait = row => { const name = participants(row.journey).find(person => person.user === row.user_id)?.name || accountName(row.user_id) || 'Alguém'; return `<div class="plan-item"><button type="button" class="row" data-journey-action="detail" data-id="${esc(row.trip_id)}">${face(name, row.user_id)}<span class="row-text"><strong>${esc(name)}</strong><small>${esc(row.journey.name)}${row.refused_at ? ', não aceitou' : ''}</small></span></button>${row.refused_at ? '' : `<button type="button" class="link quiet" data-social="unask" data-id="${esc(row.user_id)}" data-trip="${esc(row.trip_id)}">Desfazer</button>`}</div>`; };
    return `${[...groups].map(group).join('') || '<p class="empty">Quando alguém te chamar para um momento, você aceita ou recusa aqui.</p>'}${sent.length ? `<section class="part"><h3>Esperando os amigos</h3><div class="rows">${sent.map(wait).join('')}</div></section>` : ''}`;
  }
  async function answer(yes, no = []) {
    const ids = (list, own) => list.filter(item => Boolean(item.own) === own).map(item => item.id), call = (name, args) => Account.run(db().rpc(name, args));
    let total = 0;
    if (ids(yes, false).length || ids(no, false).length) total += await call('answer_pending', { p_yes: ids(yes, false), p_no: ids(no, false) });
    if (ids(yes, true).length) total += await call('keep_prepared', { p_ids: ids(yes, true) });
    if (ids(no, true).length) await call('drop_prepared', { p_ids: ids(no, true) });
    await Promise.all([Journeys.load(true), company()]);
    if (total < yes.length) showToast(`${plural(yes.length - total, 'momento não entrou', 'momentos não entraram')}. Tente de novo.`, 'error');
    else showToast(!yes.length ? 'Recusado.' : total === 1 ? `${yes[0].journey.name} já está no seu mapa.` : `${total} momentos já estão no seu mapa.`, 'success');
    // The last answer leads to what was accepted.
    if (yes.length && !toAnswer().length) { if (yes.length === 1 && Journeys.find(yes[0].id)) Journeys.detail(yes[0].id); else switchView('dashboard'); }
  }

  /* ---- Connections: every person I share moments with, with or without an account ---- */
  function connections(journeys = Journeys.records()) {
    const me = Account.me(), mine = people(), byUser = new Map(mine.filter(person => person.user).map(person => [person.user, person])), list = new Map();
    const add = (key, start, journey) => { if (!list.has(key)) list.set(key, { key, moments: [], ...start }); const item = list.get(key); if (!item.moments.includes(journey)) item.moments.push(journey); };
    journeys.filter(journey => journey.status !== 'cancelada').forEach(journey => {
      journey.share?.members.filter(member => member.id !== me).forEach(member => { const person = byUser.get(member.id); add(`c-${member.id}`, { user: member.id, person: person?.id || '', name: person?.name || member.name, account: accountName(member.id) }, journey); });
      journey.share?.people.filter(person => person.mine && person.user !== me).forEach(person => add(person.user ? `c-${person.user}` : `n-${person.id}`, { user: person.user, person: person.id, name: person.name, account: person.user ? accountName(person.user) : '' }, journey));
    });
    return [...list.values()].sort((a, b) => b.moments.length - a.moments.length || a.name.localeCompare(b.name, 'pt-BR'));
  }
  const sees = (item, journey) => journey.share.members.some(member => member.id === item.user);
  const hiddenFrom = item => item.user && item.person ? item.moments.filter(journey => owns(journey) && !sees(item, journey)) : [];
  const uncalled = item => hiddenFrom(item).filter(journey => !askOf(journey, item.user));
  const accountOf = item => item.account && TravelHubModel.key(item.account) !== TravelHubModel.key(item.name) ? item.account : '';
  const connectionCard = item => `<button type="button" class="person-card" data-social="person" data-id="${item.key}">${face(item.name, item.user, 'big')}<strong>${esc(item.name)}</strong><small>${plural(item.moments.length, 'momento', 'momentos')}</small></button>`;

  /* ---- The profile, with its sections in the side as pages of their own ---- */
  const SECTIONS = { '': ['Sobre mim', 'circle-user-round'], conexoes: ['Conexões', 'users'], tags: ['Tags', 'hash'], privacidade: ['Privacidade', 'lock'], conta: ['Conta', 'settings'] };
  function profilePage() {
    const active = section === 'editar' ? '' : section, nav = Object.entries(SECTIONS).map(([key, [text, picture]]) => `<button type="button" class="${key === active ? 'active' : ''}" ${key === active ? 'aria-current="page"' : ''} data-social="profile" data-id="${key}">${icon(picture)}${text}</button>`).join('');
    $('view-profile').innerHTML = `<div class="profile"><nav class="profile-nav" aria-label="Perfil">${nav}</nav><div class="profile-body">${!Journeys.ready() ? '<p class="empty">Carregando…</p>' : { '': aboutMarkup, editar: editMarkup, conexoes: connectionsMarkup, tags: tagsMarkup, privacidade: privacyMarkup, conta: accountMarkup }[section]()}</div></div>`;
    refreshIcons();
  }
  function aboutMarkup() {
    const mine = profiles.get(Account.me()), done = Journeys.records().filter(journey => journey.status === 'concluida'), list = connections(), first = done.map(journey => journey.startDate).sort()[0], days = done.reduce((sum, journey) => sum + TravelHubModel.travelDays(journey), 0), latest = Retro.latest();
    const said = done.length ? `Desde ${first.slice(0, 4)}, ${plural(done.length, 'momento', 'momentos')} e ${daysText(days)} por aí${list.length ? `, com ${plural(list.length, 'pessoa', 'pessoas')}` : ''}.` : 'Seus momentos começam a contar aqui.';
    return `<header class="me">${face(Account.name(), Account.me(), 'huge')}<div><h2>${esc(Account.name())}</h2><button type="button" class="link me-city" data-homes="open" aria-label="Local de partida: ${esc(mine?.city || 'dizer onde você mora')}">${icon('map-pin')}${esc(mine?.city || 'Dizer onde você mora')}</button><p class="me-said">${said}</p></div><button type="button" class="button soft" data-social="profile" data-id="editar">Editar</button></header>
      ${Reach.markup(Journeys.records())}
      <div class="me-links">${list.length ? `<button type="button" class="me-link" data-social="profile" data-id="conexoes"><span class="pile">${list.slice(0, 6).map(item => face(item.name, item.user)).join('')}</span><span class="row-text"><strong>Quem esteve comigo</strong><small>${plural(list.length, 'pessoa', 'pessoas')}</small></span>${icon('chevron-right')}</button>` : ''}
      ${latest ? `<button type="button" class="me-link" data-retro="year" data-value="${latest}"><span class="tile">${icon('sparkles')}</span><span class="row-text"><strong>Retrospectiva de ${latest}</strong><small>O ano em números, artistas e gente</small></span>${icon('chevron-right')}</button>` : ''}</div>`;
  }
  function connectionsMarkup() {
    const list = connections(), linked = list.filter(item => item.user), free = list.filter(item => !item.user), block = (title, items, hint = '') => items.length ? `<section class="profile-part"><h3>${title}<small>${items.length}</small>${hint ? info(hint) : ''}</h3><div class="people-cards">${items.map(connectionCard).join('')}</div></section>` : '';
    return `<div class="profile-head"><h2>Conexões</h2><button type="button" class="button soft" data-social="code">Recebi um convite</button></div>
      ${list.length ? '' : '<p class="empty">Coloque quem foi com você nos momentos, e as pessoas aparecem aqui para convidar.</p>'}${block('No TravelHub Friends', linked)}${block('Ainda sem conta', free, 'Toque em alguém para convidar.')}`;
  }
  /* ---- Tags and artists: change the name, delete or put another in the place ---- */
  const KINDS = { tags: ['Tags', 'hash', 'tag', 'esta tag', 'outra tag'], artists: ['Artistas', 'mic-vocal', 'artista', 'este artista', 'outro artista'] };
  let kind = 'tags', openLabel = '', step = '';
  function labels(field = kind) {
    const list = new Map(), add = (name, journey) => { const key = TravelHubModel.key(name); if (!key || field === 'tags' && TravelHubModel.isMark(name)) return; if (!list.has(key)) list.set(key, { key, name, names: new Set(), moments: new Set() }); const item = list.get(key); item.names.add(name); if (journey) item.moments.add(journey); };
    const all = Journeys.records(), others = new Set(all.filter(journey => !owns(journey)).flatMap(journey => journey[field].map(TravelHubModel.key)));
    all.filter(owns).forEach(journey => TravelHubModel.parts(journey).forEach(part => (part[field] || []).forEach(name => add(name, journey))));
    // Suggestions that no moment uses; the ones of a friend's moment are not mine to change.
    state.lists[field].forEach(name => { if (!others.has(TravelHubModel.key(name))) add(name); });
    return [...list.values()].sort((a, b) => b.moments.size - a.moments.size || a.name.localeCompare(b.name, 'pt-BR'));
  }
  function tagsMarkup() {
    const list = labels(), [title, picture, , , other] = KINDS[kind], tab = key => `<button type="button" class="${key === kind ? 'active' : ''}" aria-pressed="${key === kind}" data-social="label-kind" data-id="${key}">${KINDS[key][0]}</button>`;
    const body = item => {
      const count = item.moments.size, names = [...item.moments].sort(newestFirst).map(journey => journey.name), rest = list.filter(option => option !== item), buttons = text => `<p class="error" role="alert"></p><div class="form-buttons"><button type="button" class="button outlined" data-social="label-step" data-id="">Cancelar</button>${text}</div>`;
      if (step === 'rename') return `<form class="label-form" data-label="rename" novalidate><label class="field"><span class="label">Nome</span><input class="form-input" name="to" maxlength="80" autocomplete="off" value="${esc(item.name)}"></label>${buttons('<button class="button">Salvar</button>')}</form>`;
      if (step === 'delete') return `<form class="label-form" data-label="delete" novalidate><fieldset class="pick-one"><legend>${count === 1 ? 'O que fazer com o momento que usa' : `O que fazer com os ${count} momentos que usam`} “${esc(item.name)}”?</legend>
        <label><input type="radio" name="how" value="drop" checked><span><strong>Só apagar</strong><small>${count === 1 ? 'Ele fica' : 'Eles ficam'} sem ${KINDS[kind][3]}</small></span></label>
        ${rest.length ? `<label><input type="radio" name="how" value="swap"><span><strong>Trocar por ${other}</strong><small>${count === 1 ? 'Ele passa' : 'Eles passam'} a usar a que você escolher</small></span></label><div class="swap-to"><select class="form-input" name="to" aria-label="Trocar por">${rest.slice().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(option => `<option>${esc(option.name)}</option>`).join('')}</select></div>` : ''}</fieldset>${buttons('<button class="button danger"><span class="drop-word">Apagar</span><span class="swap-word">Trocar</span></button>')}</form>`;
      return `${count ? `<p class="empty">${esc(names.slice(0, 5).join(', '))}${names.length > 5 ? ` e mais ${names.length - 5}` : ''}</p>` : ''}<div class="label-actions">${count ? `<button type="button" class="link" data-social="label-step" data-id="rename">${icon('pencil')}Mudar nome</button>` : ''}<button type="button" class="link danger" data-social="${count ? 'label-step' : 'label-forget'}" data-id="delete">${icon('trash')}Apagar</button></div>`;
    };
    return `<div class="profile-head"><h2>Tags</h2></div><div class="segmented label-kinds" role="group" aria-label="O que organizar">${Object.keys(KINDS).map(tab).join('')}</div>
      ${list.length ? `<div class="labels">${list.map(item => { const open = item.key === openLabel; return `<div class="label-item${open ? ' open' : ''}"><button type="button" class="row" aria-expanded="${open}" data-social="label" data-id="${esc(item.key)}">${tile(icon(picture))}<span class="row-text"><strong>${esc(item.name)}</strong><small>${item.moments.size ? plural(item.moments.size, 'momento', 'momentos') : 'Em nenhum momento'}</small></span>${icon('chevron-down')}</button>${open ? `<div class="label-body">${body(item)}</div>` : ''}</div>`; }).join('')}</div>` : `<p class="empty">${title === 'Tags' ? 'As tags' : 'Os artistas'} dos seus momentos aparecem aqui.</p>`}`;
  }
  function drawLabels(focus) { const top = document.querySelector('.content').scrollTop; profilePage(); document.querySelector('.content').scrollTop = top; if (focus) document.querySelector(focus)?.focus({ preventScroll: true }); }
  async function changeLabel(item, to) {
    const field = kind;
    await Account.run(db().rpc('change_label', { p_field: field, p_from: [...item.names], p_to: to || null }));
    item.names.forEach(name => removeFromList(field, name)); if (to) addToList(field, to);
    openLabel = to ? TravelHubModel.key(to) : ''; step = '';
    await Journeys.load(true); drawLabels();
  }
  async function submitLabel(form) {
    const item = labels().find(label => label.key === openLabel), message = form.querySelector('.error'), send = form.querySelector('.button:not([type])'), renaming = form.dataset.label === 'rename';
    const to = renaming || form.elements.how.value === 'swap' ? form.elements.to.value.trim() : '', same = labels().find(label => label !== item && label.key === TravelHubModel.key(to));
    message.textContent = renaming && !to ? 'Escreva o nome.' : kind === 'tags' && /[,;]/.test(to) ? 'Escreva uma tag só, sem vírgula.' : '';
    if (message.textContent) return;
    if (renaming && to === item.name) { step = ''; drawLabels(); return; }
    if (renaming && same && !confirm(`“${same.name}” já existe. Juntar as duas?`)) return;
    send.disabled = true;
    try {
      const where = plural(item.moments.size, 'momento', 'momentos');
      await changeLabel(item, same && !renaming ? same.name : to);
      showToast(renaming ? `Nome mudado em ${where}.` : to ? `${item.name} virou ${same?.name || to} em ${where}.` : `${item.name} saiu de ${where}.`, 'success');
    } catch (error) { message.textContent = Account.explain(error); send.disabled = false; }
  }
  document.addEventListener('submit', event => { if (event.target.dataset.label) { event.preventDefault(); submitLabel(event.target); } });

  /* ---- Privacy: who sees what, in one page ---- */
  const isOpen = () => profiles.get(Account.me())?.is_private === false;
  let choosing = false, preview = null;
  function privacyMarkup() {
    const mine = Journeys.records().filter(owns).sort(newestFirst), secret = mine.filter(journey => journey.secret), open = isOpen(), known = profiles.has(Account.me());
    const line = journey => toggle('secret', journey.id, Boolean(journey.secret), esc(journey.name), datesOf(journey));
    const fact = (picture, title, text) => `<div class="row">${tile(icon(picture))}<span class="row-text"><strong>${title}</strong><small>${text}</small></span></div>`;
    return `<div class="profile-head"><h2>Privacidade</h2></div>${known ? toggle('private', '', !open, 'Conta privada', open ? 'Desligada: quem está ligado a você vê o seu perfil' : 'Cada pessoa vê só os momentos em que está') : ''}
      <section class="profile-part"><h3>Quem vê o quê${open ? info('Está ligado a você quem entrou num momento seu ou chamou você para um. Na página de cada pessoa dá para esconder só dela.') : ''}</h3><div class="rows">
        ${fact('users', 'Quem participa de um momento', 'Vê e edita aquele momento: cidades, quem foi, roteiro, custos e anotações')}
        ${open ? fact('circle-user-round', 'Quem está ligado a você', 'Vê sua cidade, quanto do Brasil e do mundo você já fez, e o nome, as datas e as cidades dos momentos que você criou. Não vê quem foi, roteiro, custos nem anotações') : ''}
        ${fact('lock', 'Qualquer outra pessoa', 'Não vê nada')}</div>
        ${act('preview', '', `${icon('eye')}${preview ? 'Fechar' : open ? 'Ver como me veem' : 'Ver como ficaria aberta'}`)}${preview ? `<div class="preview">${face(Account.name(), Account.me(), 'big')}<strong>${esc(Account.name())}</strong>${profiles.get(Account.me())?.city ? `<small>${esc(profiles.get(Account.me()).city)}</small>` : ''}${openMoments(preview, true)}</div>` : ''}</section>
      <section class="profile-part"><h3>Momentos em sigilo${secret.length ? `<small>${secret.length}</small>` : ''}${info('Não aparecem no seu perfil, nem com a conta aberta, e ninguém é chamado sozinho ao ser marcado. Quem está no momento vê quando você chamar ou mandar o convite.')}</h3>
        <div class="check-list">${(choosing ? mine : secret).map(line).join('')}</div>${mine.length ? act('choose', '', choosing ? 'Pronto' : `${icon('plus')}Escolher momentos`) : ''}</section>`;
  }
  /* What somebody's open profile shows: how much of Brazil and of the world, and the list. A moment I am in too opens; of the others there is nothing more to see. */
  function openMoments(journeys, mine = false) {
    const line = journey => {
      const ours = !mine && Journeys.find(journey.id), text = `${tile(icon(ours ? tripIcon(ours) : 'map-pin'))}<span class="row-text"><strong>${esc(journey.name)}</strong><small>${esc([[...new Set(journey.locations.map(stop => stop.city))].join(', '), datesOf(journey)].filter(Boolean).join(', '))}</small></span>`;
      return ours ? `<button type="button" class="row" data-journey-action="detail" data-id="${esc(journey.id)}">${text}<span class="row-side seen">${ours.status === 'concluida' ? 'Você também foi' : 'Você também vai'}</span>${icon('chevron-right')}</button>` : `<div class="row">${text}</div>`;
    };
    return journeys.length ? `${Reach.markup(journeys)}
      <div class="rows">${journeys.map(line).join('')}</div>` : '<p class="empty">Nenhum momento.</p>';
  }
  const profileMoments = user => Account.run(db().rpc('profile_moments', { p_user: user }));
  async function setPrivate() {
    const open = isOpen();
    if (!open) {
      const shown = await profileMoments(Account.me());
      if (!confirm(`Abrir a conta? Quem está ligado a você passa a ver sua cidade e ${plural(shown.length, 'momento', 'momentos')}: nome, datas e cidades. Os em sigilo ficam de fora.`)) return;
    }
    await changed(db().from('profiles').update({ is_private: open }).eq('id', Account.me()).select('id'));
    await company(); profilePage(); showToast(open ? 'Sua conta está privada.' : 'Sua conta está aberta para quem está ligado a você.', 'success');
  }
  async function setSecret(journey) {
    const on = !journey.secret, seen = participants(journey).filter(person => person.sees && person.user !== Account.me()).map(person => person.name);
    if (on && seen.length && !confirm(`${seen.join(', ')} já ${seen.length === 1 ? 'vê' : 'veem'} este momento e ${seen.length === 1 ? 'continua' : 'continuam'} vendo. Para mudar isso, toque em Tirar ao lado do nome. Pôr em sigilo?`)) return;
    if (!on && isOpen() && !confirm(`Tirar "${journey.name}" do sigilo? Ele volta a aparecer no seu perfil para quem está ligado a você.`)) return;
    preview = null;
    await saveJourney(journey, { ...journey, secret: on }, crypto.randomUUID()); await Journeys.load(true);
    showToast(on ? 'Em sigilo.' : 'Não está mais em sigilo.', 'success');
  }
  function accountMarkup() {
    const waiting = importable(), line = (action, picture, text, kind = 'social') => `<button type="button" class="row" data-${kind}="${action}">${tile(icon(picture))}<span class="row-text"><strong>${text}</strong></span>${icon('chevron-right')}</button>`;
    return `<div class="profile-head"><h2>Conta</h2></div>${waiting.length ? importMarkup(waiting) : ''}<div class="rows">${Install.installed() ? '' : line('open', Install.phone ? 'smartphone' : 'monitor-down', `Instalar no ${Install.phone ? 'celular' : 'computador'}`, 'install')}${line('backup', 'download', 'Baixar uma cópia dos momentos')}${line('restore', 'upload', 'Trazer momentos de uma cópia')}${line('leave', 'log-out', 'Sair da conta')}</div><button type="button" class="link danger" data-social="delete-me">${icon('trash')}Apagar minha conta</button>`;
  }
  /* What goes and what stays, said before the password. */
  function deleteMe() {
    const mine = Journeys.records().filter(owns), shared = mine.filter(journey => journey.share.members.length > 1).length, alone = mine.length - shared;
    const lines = [alone && `${alone === 1 ? 'O momento que é só seu some' : `Os ${alone} momentos que são só seus somem`}.`, shared && `${shared === 1 ? 'O momento que você criou e tem amigos fica' : `Os ${shared} momentos que você criou e têm amigos ficam`} com eles, com o seu nome.`, 'Seu perfil, suas conexões e seus avisos somem.'].filter(Boolean);
    Panel.open({
      title: 'Apagar minha conta', button: 'Apagar para sempre', danger: true,
      body: `<ul class="plain-list">${lines.map(text => `<li>${text}</li>`).join('')}</ul>${mine.length ? act('backup', '', `${icon('download')}Baixar uma cópia antes`) : ''}
        <label class="field"><span class="label">Sua senha, para confirmar</span><input class="form-input" name="password" type="password" autocomplete="current-password"></label>`,
      async submit(form) { const { password } = form.elements; if (!password.value) return 'Escreva a senha.'; await Account.erase(password.value); }
    });
  }
  let photo = null;
  function editMarkup() {
    photo = null;
    const mine = profiles.get(Account.me());
    return `<div class="profile-head"><h2>Editar perfil</h2></div><form id="profile-form" class="profile-form" novalidate>
      <div class="photo-pick"><span id="photo-now">${face(Account.name(), Account.me(), 'huge')}</span><div><button type="button" class="button outlined" data-social="photo">${icon('camera')}Escolher foto</button><button type="button" class="link danger" data-social="photo-clear"${mine?.avatar ? '' : ' hidden'}>Tirar foto</button></div></div>
      <label class="field"><span class="label">Nome</span><input class="form-input" name="name" maxlength="60" autocomplete="name" value="${esc(Account.name())}"></label>
      <p class="error" role="alert"></p><div class="form-buttons"><button type="button" class="button outlined" data-social="profile" data-id="">Cancelar</button><button class="button">Salvar</button></div></form>`;
  }
  /* The photo is cut in a small square on the device, so it never weighs on the free plan. */
  function pickPhoto() {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    input.addEventListener('change', async () => {
      try {
        const picture = await createImageBitmap(input.files[0], { imageOrientation: 'from-image' }), side = Math.min(picture.width, picture.height), canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 320 });
        const pen = canvas.getContext('2d'); pen.fillStyle = '#fff'; pen.fillRect(0, 0, 320, 320); pen.imageSmoothingQuality = 'high';
        pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 320, 320);
        let quality = .85; photo = canvas.toDataURL('image/jpeg', quality);
        while (photo.length > 58000 && quality > .3) { quality -= .1; photo = canvas.toDataURL('image/jpeg', quality); }
        showPhoto();
      } catch { showToast('Não consegui abrir esta foto. Tente outra.', 'error'); }
    });
    input.click();
  }
  function showPhoto() { $('photo-now').innerHTML = `<span class="tile avatar huge">${photo ? `<img src="${photo}" alt="">` : initials(Account.name())}</span>`; document.querySelector('[data-social="photo-clear"]').hidden = !photo; }
  document.addEventListener('submit', async event => {
    if (event.target.id === 'person-name') { event.preventDefault(); await renamePerson(event.target); return; }
    if (event.target.id !== 'profile-form') return;
    event.preventDefault();
    const form = event.target, name = form.elements.name.value.trim(), message = form.querySelector('.error'), send = form.querySelector('.button:not([type])');
    message.textContent = name ? '' : 'Escreva seu nome.';
    if (!name) return;
    send.disabled = true;
    try {
      await Account.rename(name, photo === null ? {} : { avatar: photo });
      await company(); open('profile'); showToast('Perfil salvo.', 'success'); Journeys.load(true);
    } catch (error) { message.textContent = Account.explain(error); }
    send.disabled = false;
  });

  /* The days together: only the ones of the cities where the person was. */
  function daysWith(item, journey) {
    const person = participants(journey).find(other => other.person === item.person && item.person || other.user && other.user === item.user), stays = TravelHubModel.stays(journey);
    return !person || stays.every(stop => isHere(person, stop)) ? TravelHubModel.travelDays(journey) : stays.filter(stop => isHere(person, stop)).reduce((sum, stop) => sum + (TravelHubModel.destinationDays(journey, stop) || 0), 0);
  }

  /* ---- The page of a person ---- */
  function personPage() {
    const item = connections().find(person => person.key === shownPerson), root = $('view-person');
    if (!item) { root.innerHTML = `<div class="person"><p class="empty">${Journeys.ready() ? 'Esta pessoa não está em nenhum momento seu.' : 'Carregando…'}</p>${Journeys.ready() ? act('profile', 'conexoes', 'Ver conexões', 'button outlined') : ''}</div>`; return; }
    const sorted = item.moments.slice().sort(newestFirst), done = sorted.filter(journey => journey.status === 'concluida'), hidden = hiddenFrom(item), free = uncalled(item), theirs = profiles.get(item.user), today = Journeys.today();
    const days = done.reduce((sum, journey) => sum + daysWith(item, journey), 0), first = done.at(-1)?.startDate.slice(0, 4);
    const number = (value, text) => `<div><b>${value}</b><span>${text}</span></div>`, line = journey => {
      const ask = askOf(journey, item.user), end = !hidden.includes(journey) ? '' : ask && !ask.refused_at ? '<span class="row-side seen">Falta aceitar</span>' : `<button type="button" class="link" data-social="show-one" data-id="${item.person}" data-trip="${esc(journey.id)}">${ask ? 'Chamar de novo' : 'Chamar'}</button>`;
      return `<div class="plan-item"><button type="button" class="row" data-journey-action="detail" data-id="${esc(journey.id)}">${momentLine(journey)}</button>${end}</div>`;
    };
    root.innerHTML = `<div class="person"><button type="button" class="link person-back" data-social="profile" data-id="conexoes">${icon('arrow-left')}Conexões</button>
      <header class="person-head">${face(item.name, item.user, 'huge')}<div id="person-title"><h2>${esc(item.name)}</h2><p>${esc(item.user ? [letsMe(item.user) && 'Autorizou você a colocar momentos', accountOf(item) && `Usa o nome ${accountOf(item)} na conta`, profiles.get(item.user)?.city].filter(Boolean).join(', ') || 'Tem conta' : 'Ainda sem conta')}</p></div></header>
      <div class="trip-facts">${number(item.moments.length, item.moments.length === 1 ? 'momento' : 'momentos')}${days ? number(days, days === 1 ? 'dia' : 'dias') : ''}${first ? number(first, 'primeiro ano') : ''}</div>
      ${!item.user && sorted.some(owns) ? `<button type="button" class="button person-invite" data-social="invite" data-id="${item.person}">${icon('send')}Convidar ${esc(item.name)}</button>` : ''}
      ${free.length ? `<div class="notice"><span>${esc(item.name)} ainda não foi chamado para ${plural(free.length, 'momento', 'momentos')}</span><button type="button" data-social="show-all" data-id="${item.person}">Chamar</button></div>` : ''}
      <section class="part">${heading('tickets', 'Momentos juntos')}<div class="rows">${sorted.map(line).join('')}</div></section>
      ${item.user ? `<section class="part">${heading('circle-user-round', 'Perfil')}<div id="their-profile">${theirs?.is_open ? '<p class="empty">Carregando…</p>' : `<p class="empty closed">${icon('lock')}Conta privada</p>`}</div>${toggle('helper', item.user, letIn(item.user), 'Pode colocar momentos na minha conta', `Entram direto. ${esc(item.name)} não vê os seus outros momentos`)}${isOpen() ? toggle('hide', item.user, Boolean(theirs?.is_hidden), 'Esconder o meu perfil desta pessoa', 'Ela continua vendo os momentos em que está'.replace('Ela', esc(item.name))) : ''}</section>` : ''}
      ${item.person ? preparedMarkup(item) : ''}
      ${item.person ? `<div class="more-actions">${act('ask', item.person, `${icon('message-circle-question-mark')}Pedir os momentos`)}${act('prepare', item.person, `${icon('gift')}${letsMe(item.user) ? 'Colocar um momento' : 'Preparar um momento'}`)}<button type="button" class="link" data-social="person-edit">${icon('pencil')}Corrigir nome</button>${item.user ? `<button type="button" class="link danger" data-social="unlink" data-id="${item.person}">${icon('unlink')}Desligar esta conta</button>` : ''}</div>` : ''}</div>`;
    refreshIcons();
    if (theirs?.is_open) showProfileOf(item.user);
  }
  const seenProfiles = new Map();
  async function showProfileOf(user) {
    const draw = list => { const node = $('their-profile'); if (!node || shownPerson !== `c-${user}`) return; node.innerHTML = list ? openMoments(list) : `<p class="empty closed">${icon('lock')}Conta privada</p>`; refreshIcons(); };
    if (seenProfiles.has(user)) draw(seenProfiles.get(user));
    try { const list = await profileMoments(user); seenProfiles.set(user, list); draw(list); } catch (error) { if (!seenProfiles.has(user) && $('their-profile')) $('their-profile').innerHTML = `<p class="empty">${esc(Account.explain(error))}</p>`; }
  }
  function editPerson() {
    const item = connections().find(person => person.key === shownPerson);
    $('person-title').innerHTML = `<form id="person-name" novalidate><label class="field"><span class="label">Nome</span><input class="form-input" name="name" maxlength="80" autocomplete="off" list="person-names" value="${esc(item.name)}"></label><datalist id="person-names">${connections().filter(other => other.person && other !== item).map(other => `<option value="${esc(other.name)}">`).join('')}</datalist>
      <p class="empty">Muda em todos os seus momentos. Se já houver alguém com este nome, os dois viram uma pessoa só.</p><p class="error" role="alert"></p><div class="form-buttons"><button type="button" class="button outlined" data-social="person" data-id="${item.key}">Cancelar</button><button class="button">Salvar</button></div></form>`;
    $('person-title').querySelector('input').focus();
  }
  async function renamePerson(form) {
    const item = connections().find(person => person.key === shownPerson), name = form.elements.name.value.trim(), message = form.querySelector('.error');
    message.textContent = !name ? 'Escreva o nome.' : /[,;]/.test(name) ? 'Escreva uma pessoa só, sem vírgula.' : '';
    if (message.textContent) return;
    if (name === item.name) { personPage(); return; }
    const same = connections().find(other => other !== item && other.person && TravelHubModel.key(other.name) === TravelHubModel.key(name));
    if (same && !confirm(`Juntar ${item.name} com ${same.name}? Os momentos dos dois ficam em uma pessoa só.`)) return;
    try {
      // The spelling with accents is the same person: first one takes the spelling of the other.
      if (same && same.name.toLowerCase() !== name.toLowerCase()) await Account.run(db().rpc('rename_person', { p_person: same.person, p_name: name }));
      const kept = await Account.run(db().rpc('rename_person', { p_person: item.person, p_name: name }));
      await Journeys.load(true); shownPerson = connections().find(person => person.person === kept)?.key || shownPerson;
      open('person', shownPerson); showToast('Nome corrigido.', 'success');
    } catch (error) { message.textContent = Account.explain(error); }
  }
  /* ---- Notices ---- */
  const unread = () => notices.filter(notice => !notice.read_at && noticeText(notice));
  function ago(iso) {
    const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (minutes < 1) return 'agora'; if (minutes < 60) return `há ${minutes} min`; if (minutes < 1440) return `há ${plural(Math.round(minutes / 60), 'hora', 'horas')}`;
    return minutes < 10080 ? `há ${daysText(Math.round(minutes / 1440))}` : formatDateShort(iso.slice(0, 10));
  }
  const actorOf = notice => connections().find(item => item.user === notice.actor_id)?.name || accountName(notice.actor_id) || notice.actor_name || 'Alguém';
  /* A notice about a moment I no longer see says nothing. */
  function noticeText(notice) {
    const journey = notice.trip_id && Journeys.find(notice.trip_id), name = journey && `<strong>${esc(journey.name)}</strong>`, who = `<strong>${esc(actorOf(notice))}</strong>`;
    const called = notice.kind === 'convidou' && notice.trip_id && (name || (item => item && `<strong>${esc(item.journey.name)}</strong>`)(waiting.find(row => row.id === notice.trip_id)));
    if (notice.kind === 'convidou') return !notice.trip_id ? `${who} te chamou para ${plural(notice.amount, 'momento', 'momentos')}` : called ? `${who} te chamou para ${called}` : '';
    if (notice.kind === 'aceitou') return `${who} aceitou ${plural(notice.amount, 'momento', 'momentos')} com você`;
    if (notice.kind === 'mostrou') return !notice.trip_id ? `${who} mostrou ${plural(notice.amount, 'momento', 'momentos')} para você` : name ? `${who} mostrou ${name} para você` : '';
    if (notice.kind === 'preparou') return `${who} preparou ${plural(notice.amount, 'momento seu', 'momentos seus')}`;
    if (notice.kind === 'colocou') return `${who} colocou ${plural(notice.amount, 'momento', 'momentos')} na sua conta`;
    if (notice.kind === 'guardou') return `${who} guardou ${plural(notice.amount, 'momento', 'momentos')} que você preparou`;
    if (notice.kind === 'entrou' && !notice.trip_id) return `${who} entrou no TravelHub Friends pelo seu convite`;
    if (!name) return '';
    return { entrou: `${who} entrou em ${name}`, saiu: `${who} saiu de ${name}`, roteiro: `${who} adicionou ${notice.amount === 1 ? '1 item' : `${notice.amount} itens`} no roteiro de ${name}`, mudou: `${who} mudou ${name}` }[notice.kind] || '';
  }
  let tab = '';
  function noticesPage() {
    const late = Journeys.late(), found = importable(), free = connections().filter(item => !item.user), ready = toAnswer(), waits = ready.length;
    const todo = (attributes, picture, title, detail) => `<button type="button" class="row" ${attributes}>${tile(icon(picture), 'soon')}<span class="row-text"><strong>${title}</strong>${detail ? `<small>${detail}</small>` : ''}</span>${icon('chevron-right')}</button>`;
    const tasks = [...(Homes.unknown() ? [todo('data-homes="open"', 'house', 'Dizer de onde você sai', 'Para suas viagens partirem do lugar certo')] : []), ...(found.length ? [todo('data-social="import"', 'download', `Trazer ${plural(found.length, 'momento', 'momentos')} do TravelHub`, 'Estão neste navegador')] : []), ...late.map(journey => todo(`data-journey-action="complete" data-id="${esc(journey.id)}"`, 'circle-check', `Concluir ${esc(journey.name)}`, `Terminou em ${formatDateShort(journey.endDate || journey.startDate)}`)), ...(free.length ? [todo('data-social="profile" data-id="conexoes"', 'user-plus', `Convidar ${free.length === 1 ? esc(free[0].name) : `${free.length} pessoas`}`, 'Estão nos seus momentos e ainda não têm conta')] : [])];
    const news = notices.map(notice => { const text = noticeText(notice); return text && `<button type="button" class="row notice-row${fresh.has(notice.id) || !notice.read_at ? ' new' : ''}" ${notice.trip_id && Journeys.find(notice.trip_id) ? `data-journey-action="detail" data-id="${esc(notice.trip_id)}"` : ['convidou', 'preparou'].includes(notice.kind) && waits ? 'data-social="notices" data-id="pendentes"' : `data-social="person" data-id="c-${notice.actor_id}"`}>${face(actorOf(notice), notice.actor_id)}<span class="row-text"><span>${text}</span><small>${ago(notice.created_at)}</small></span></button>`; }).join('');
    const side = (key, text, count) => `<button type="button" class="${tab === key ? 'active' : ''}" aria-pressed="${tab === key}" data-social="notices" data-id="${key}">${text}${count ? `<b class="count">${count}</b>` : ''}</button>`;
    $('view-notices').innerHTML = `<div class="notices"><h2>Avisos</h2><div class="segmented" role="group" aria-label="O que ver">${side('', 'Avisos')}${side('pendentes', 'Pendentes', waits)}</div>${!Journeys.ready() ? '<p class="empty">Carregando…</p>' : tab ? pendingMarkup() : `${news ? `<section class="part"><div class="rows">${news}</div></section>` : '<p class="empty">Quando alguém entrar num momento seu, mudar o plano ou te chamar para um, aparece aqui.</p>'}${tasks.length ? `<section class="part"><h3>Para fazer</h3><div class="rows">${tasks.join('')}</div></section>` : ''}`}</div>`;
    refreshIcons();
    const now = unread();
    if (!tab && now.length) { now.forEach(notice => { fresh.add(notice.id); notice.read_at = new Date().toISOString(); }); drawBell(); Account.run(db().rpc('read_notices')).catch(() => {}); }
  }
  function drawBell() { const count = unread().length, bell = $('notices-button'); bell.querySelector('b').textContent = count > 9 ? '9+' : count || ''; bell.setAttribute('aria-label', count ? `Avisos, ${plural(count, 'novo', 'novos')}` : 'Avisos'); }
  /* Names, photos and notices; a moment that somebody opened to me or changed makes the list load again. */
  let met = false;
  async function company() {
    let data;
    try { data = await loadCompany(); } catch { if (!profiles.size) take(Cache.read('company')); return; }
    const before = new Set(notices.map(notice => notice.id + notice.amount)), news = met && data.notices.some(notice => !before.has(notice.id + notice.amount));
    met = true; take(data); Cache.write('company', data);
    if (news && !Journeys.isEditing()) { Journeys.load(); if (state.activeView === 'trip') loadPlan(Journeys.current()); }
  }
  function take(data) { if (!data) return; profiles = new Map(data.profiles.map(item => [item.id, item])); prepared = data.prepared || []; waiting = data.waiting || []; asked = data.asked || []; linked = data.linked || []; helpers = data.helpers || []; Homes.use(data.homes); notices = data.notices; drawAvatar(); renderPending(); drawBell(); redraw(); if (state.activeView === 'trip') Journeys.renderTrip(); }
  /* What is being written is never drawn over. */
  function redraw() {
    if (state.activeView === 'profile' && section !== 'editar' && !(section === 'tags' && step)) profilePage();
    if (state.activeView === 'person' && !$('person-name')) personPage();
    if (state.activeView === 'notices') noticesPage();
  }
  const PAGES = { profile: profilePage, person: personPage, notices: noticesPage };
  function open(view, id = '') {
    if (view === 'profile') { choosing = false; preview = null; openLabel = step = ''; }
    if (view === 'profile') section = id in SECTIONS || id === 'editar' ? id : '';
    if (view === 'person') shownPerson = id;
    if (view === 'notices') { if (tab === id || state.activeView !== 'notices') fresh = new Set(); tab = id === 'pendentes' ? id : ''; }
    PAGES[view](); switchView(view);
  }
  /* Moments with names joined in one are saved once more, already split. */
  let tidied = false;
  async function tidy() {
    if (tidied || !navigator.onLine || Journeys.isEditing()) return;
    const joined = Journeys.records().filter(journey => owns(journey) && journey.share?.joined);
    if (!joined.length) return;
    tidied = true;
    for (const journey of joined) try { await saveJourney(journey, journey, crypto.randomUUID()); } catch (error) { console.warn('Nomes não separados', error.message); }
    await Journeys.load(true);
  }

  /* ---- Moments brought from TravelHub or from a copy ---- */
  const ids = new Map();
  /* The same moment brought twice by the same person is one moment, and never the one of somebody else. */
  const newId = id => TravelHubModel.idOf(`${Account.me()}:${id}`);
  /* TravelHub keeps its last copy in this browser, at this same address. It is only read, never changed. */
  function fromTravelHub() { try { const saved = JSON.parse(localStorage.getItem('travelhub:journeys:v2')); return Array.isArray(saved?.journeys) ? saved.journeys : []; } catch { return []; } }
  const importable = () => Journeys.ready() ? fromTravelHub().filter(journey => ids.has(journey.id) && !Journeys.find(ids.get(journey.id))) : [];
  const importMarkup = list => `<div class="notice import"><span>${list.length === 1 ? 'Achei 1 momento' : `Achei ${list.length} momentos`} do TravelHub neste navegador</span><button type="button" data-social="import">Trazer para cá</button></div>`;
  async function renderImport() {
    for (const journey of fromTravelHub()) if (!ids.has(journey.id)) ids.set(journey.id, await newId(journey.id));
    const waiting = importable(), root = $('home-import');
    if (root) root.innerHTML = waiting.length ? importMarkup(waiting) : '';
  }
  async function bring(list, plans = []) {
    let saved = 0, wrong = 0, problem = '';
    list = list.flatMap(raw => { try { return [{ ...raw, ...TravelHubModel.normalize(raw) }]; } catch { wrong += 1; problem = 'O cadastro está incompleto.'; return []; } });
    const spell = speller(list);
    for (const [index, raw] of list.entries()) {
      showToast(`Trazendo ${index + 1} de ${list.length}…`);
      try {
        if (Journeys.find(raw.id)) continue;
        const { requests, lastRequestId, sourceRefs, share, version, ...journey } = raw, id = await newId(raw.id);
        if (Journeys.find(id)) continue;
        await Account.run(db().rpc('save_moment', { p_id: id, p_journey: { ...spell(journey), id }, p_expected: 0, p_request: `copia-${id}` }));
        saved += 1;
        const plan = plans.filter(item => item.trip_id === raw.id).map(({ id: old, created_by, created_at, ...item }) => ({ ...item, trip_id: id }));
        if (plan.length) await Account.run(db().from('itinerary_items').insert(plan));
      } catch (error) { wrong += 1; problem = Account.explain(error); if (Account.offline(error)) break; }
    }
    await Journeys.load(true); await renderImport();
    if (problem) showToast(`${plural(saved, 'momento veio', 'momentos vieram')}, ${wrong} não. ${problem}`, 'error');
    else showToast(saved ? `${plural(saved, 'momento veio', 'momentos vieram')} para cá.` : 'Já estava tudo aqui.', 'success');
  }
  async function backup() {
    const moments = Journeys.records().map(({ share, ...journey }) => journey), plans = await allRows(() => db().from('itinerary_items').select(ITEM).order('id'));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'travelhub-friends', savedAt: new Date().toISOString(), journeys: moments, items: plans }, null, 1)], { type: 'application/json' }));
    link.download = `travelhub-friends-${Journeys.today()}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  function restore() {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', async () => {
      let data = null;
      try { data = JSON.parse(await input.files[0].text()); } catch {}
      if (!Array.isArray(data?.journeys)) { showToast('Este arquivo não é uma cópia dos momentos.', 'error'); return; }
      Panel.close(); await bring(data.journeys, Array.isArray(data.items) ? data.items : []);
    });
    input.click();
  }

  /* ---- Taps ---- */
  let busy = false;
  async function run(action, id, button) {
    const journey = Journeys.find(id) || Journeys.find(Journeys.current());
    const again = async text => { await Journeys.load(true); if (text) showToast(text, 'success'); };
    if (['profile', 'person', 'notices'].includes(action)) open(action, id);
    if (action === 'person-edit') editPerson();
    if (action === 'photo') pickPhoto();
    if (action === 'photo-clear') { photo = ''; showPhoto(); }
    if (action === 'send') await share(button.dataset.text);
    if (action === 'label-kind') { kind = id; openLabel = step = ''; drawLabels(); }
    if (action === 'label') { openLabel = openLabel === id ? '' : id; step = ''; drawLabels(`[data-social="label"][data-id="${CSS.escape(id)}"]`); }
    if (action === 'label-step') { step = id; drawLabels(id === 'rename' ? '.label-form input' : id ? '.label-form [name="how"]' : '.label-item.open .row'); }
    if (action === 'label-forget') { const item = labels().find(label => label.key === openLabel); item.names.forEach(name => removeFromList(kind, name)); openLabel = ''; drawLabels(); showToast(`${item.name} saiu da lista.`, 'success'); }
    if (action === 'private') await setPrivate();
    if (action === 'secret') await setSecret(Journeys.find(id));
    if (action === 'choose') { choosing = !choosing; profilePage(); }
    if (action === 'preview') { preview = preview ? null : await profileMoments(Account.me()); profilePage(); }
    if (action === 'helper') { await Account.run(db().rpc('allow_helper', { p_user: id, p_on: !letIn(id) })); await company(); }
    if (action === 'hide') { await Account.run(db().rpc('hide_profile', { p_user: id, p_hidden: !profiles.get(id)?.is_hidden })); await company(); }
    if (action === 'accept') { const item = toAnswer().find(other => other.id === id); if (item) await answer([item]); }
    if (action === 'refuse') { const item = toAnswer().find(other => other.id === id); if (item && confirm(`Recusar ${item.journey.name}?`)) await answer([], [item]); }
    if (action === 'accept-all') await answer(toAnswer().filter(item => item.from === id && !item.twin));
    if (action === 'unask') { const trip = button.dataset.trip || journey.id; await changed(db().from('pending').delete().eq('trip_id', trip).eq('user_id', id).select('trip_id')); await company(); showToast('Convite desfeito.', 'success'); }
    if (action === 'ask') askFor(connections().find(item => item.person === id));
    if (action === 'prepare') Journeys.open('', 'concluida', { id, name: connections().find(item => item.person === id).name });
    if (action === 'unprepare' && confirm('Tirar da lista? Este momento ainda não entrou na conta da pessoa.')) { await Account.run(db().rpc('drop_prepared', { p_ids: [id] })); await company(); }
    if (action === 'invite') await invitePerson(id);
    if (action === 'invite-any') await general(journey);
    if (action === 'renew' && confirm('Trocar o link? O antigo para de funcionar.')) { await Account.run(db().rpc('renew_invite', { p_trip: id })); await general(journey); }
    if (action === 'show-one' || action === 'show-all') {
      const trip = action === 'show-all' ? null : button.dataset.trip || journey.id, who = connections().find(item => item.person === id), secret = trip ? [] : uncalled(who).filter(moment => moment.secret).map(moment => moment.name);
      if (secret.length && !confirm(`${andList(secret)} ${secret.length === 1 ? 'está' : 'estão'} em sigilo e também ${secret.length === 1 ? 'vai' : 'vão'} no convite. Chamar ${who.name}?`)) return;
      await Account.run(db().rpc('share_with_person', { p_person: id, p_trip: trip })); await company(); showToast(`Pronto. Falta ${who.name} aceitar.`, 'success');
    }
    if (action === 'unlink' && confirm('Desligar esta conta? A pessoa deixa de ver todos os seus momentos, e fica só o nome.')) { await Account.run(db().rpc('unlink_person', { p_person: id })); shownPerson = `n-${id}`; await again('Conta desligada.'); open('person', shownPerson); }
    if (action === 'expel') {
      const name = participants(journey).find(item => item.user === id).name;
      if (confirm(`Tirar ${name}? ${name} deixa de ver este momento, mas o que adicionou ao roteiro continua.`)) { await changed(db().from('trip_members').delete().eq('trip_id', journey.id).eq('user_id', id).select('trip_id')); await again('Não vê mais este momento.'); }
    }
    if (action === 'exit' && confirm('Sair deste momento? Para voltar, você vai precisar de outro convite.')) { await changed(db().from('trip_members').delete().eq('trip_id', journey.id).eq('user_id', Account.me()).select('trip_id')); await again('Você saiu do momento.'); switchView('journeys'); }
    if (action === 'erase' && confirm(`Apagar "${journey.name}" para todo mundo? Não dá para desfazer.`)) { await changed(db().from('trips').delete().eq('id', journey.id).select('id')); await again('Momento apagado.'); switchView('journeys'); }
    if (action === 'item-new') itemForm(journey, null);
    if (action === 'item') itemForm(journey, items.get(journey.id).find(item => item.id === id));
    if (action === 'item-delete' && confirm('Apagar este item?')) { const trip = Journeys.current(); await changed(db().from('itinerary_items').delete().eq('id', id).select('id')); Panel.close(); await loadPlan(trip); showToast('Item apagado.', 'success'); }
    if (action === 'import') { Panel.close(); await bring(importable()); }
    if (action === 'backup') await backup();
    if (action === 'restore') restore();
    if (action === 'code') Panel.open({ title: 'Recebi um convite', button: 'Entrar', body: '<label class="field"><span class="label">Cole o link que mandaram para você</span><input class="form-input" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="url"></label>', async submit(form) { const text = form.elements.code.value; if (Account.clean(text).length !== 10) return 'Este link não parece um convite. Copie inteiro, do jeito que chegou.'; await Account.join(text); } });
    if (action === 'delete-me') deleteMe();
    if (action === 'leave' && confirm('Sair da conta neste aparelho?')) await Account.leave();
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-social]');
    if (!button || busy || button.dataset.social.startsWith('place-')) return;
    busy = true; button.setAttribute('aria-busy', 'true');
    try { await run(button.dataset.social, button.dataset.id, button); } catch (error) { fail(error); }
    busy = false; button.removeAttribute('aria-busy');
  });
  function drawAvatar() { $('account-button').innerHTML = face(Account.name(), Account.me()); }
  // What friends do shows up by itself while the app is open.
  const watch = () => { company(); setInterval(() => { if (!document.hidden && navigator.onLine) company(); }, 90000); };
  return {
    peopleCards(journeys, max) { const list = connections(journeys).slice(0, max); return list.length ? `<div class="people-cards few">${list.map(connectionCard).join('')}</div>` : ''; },
    owns, welcome, toAnswer, renderPending, personNamed, letsMe, prepare, together, openPerson, calledIn, linkedNames: () => linked.map(person => person.name), userOf, face, city: () => profiles.get(Account.me())?.city || '', hereMarkup, open, watch, company, redraw, tidy, viewId: view => view === 'profile' ? section : view === 'notices' ? tab : shownPerson, titleOf: () => connections().find(item => item.key === shownPerson)?.name || 'Pessoa', speller, participants, participantsMarkup, drawAvatar, renderImport, drawPlan, loadPlan,
    names: journey => (journey.share?.members || []).map(member => member.name),
    refresh() { company(); if (state.activeView === 'trip' && Journeys.current()) loadPlan(Journeys.current()); }
  };
})();
if (typeof module !== 'undefined') module.exports = { Money };
