/* Every screen is a page: the browser's back button and the phone's back gesture work, and #mapa, #momentos and #momento/id open directly (the old #viagens and #viagem/id too). */
const Pages = (() => {
  const names = { dashboard: '', journeys: 'momentos', map: 'mapa', calendar: 'calendario', trip: 'momento', 'journey-editor': 'editar', profile: 'perfil', person: 'pessoa', notices: 'avisos', homes: 'partida', retro: 'retrospectiva' };
  const looks = { dashboard: ['Início', 'house'], journeys: ['Momentos', 'tickets'], map: ['Mapa', 'map'], calendar: ['Calendário', 'calendar-days'], trip: ['Momento', 'route'], profile: ['Perfil', 'circle-user-round'], person: ['Pessoa', 'users'], homes: ['Local de partida', 'house'], notices: ['Avisos', 'bell'], retro: ['Retrospectiva', 'sparkles'] };
  const trail = [{ view: 'dashboard', id: '', scroll: 0 }];
  let at = 0, moving = false, ignore = 0, wanted = '', wantedPart = '';
  const scroller = () => document.querySelector('.content');
  const same = (a, b) => a && a.view === b.view && a.id === b.id;
  const address = page => location.pathname + location.search + (page.id ? `#${names[page.view]}/${encodeURIComponent(page.id)}${page.view === 'trip' && !['', 'resumo'].includes(Journeys.part(page.id)) ? `/${Journeys.part(page.id)}` : ''}` : names[page.view] ? `#${names[page.view]}` : '');
  function leave() { if (!moving) trail[at].scroll = scroller().scrollTop; }
  /* The page before this one: the list offers the way back to the retrospective it came from. */
  function from() { document.body.dataset.from = trail[at - 1]?.view || ''; }
  /* Called after a page is on the screen. */
  function arrive(view, id = '') {
    document.body.dataset.page = view;
    if (looks[view]) {
      // The page of a moment says its situation; its name is right below.
      const moment = view === 'trip' && Journeys.find(id), title = moment ? `Momento ${{ planejada: 'planejado', concluida: 'concluído', cancelada: 'cancelado' }[moment.status]}` : looks[view][0];
      document.getElementById('page-title').innerHTML = view === 'dashboard' ? '<span class="on-computer">Início</span><span class="on-phone">TravelHub Friends</span>' : title;
      document.title = view === 'dashboard' ? 'TravelHub Friends' : `${moment ? moment.name : view === 'person' ? Social.titleOf() : title}, TravelHub Friends`;
      document.getElementById('page-icon').innerHTML = view === 'dashboard' ? '<img src="icons/icon-192.png" alt="">' : `<i data-lucide="${looks[view][1]}"></i>`;
      refreshIcons();
    }
    document.querySelector('.nav-item[data-view="journeys"]').classList.toggle('active', view === 'journeys' || view === 'trip');
    if (moving) { from(); return; }
    const page = { view, id, scroll: 0 };
    if (same(trail[at], page)) return;
    if (trail[at].view === 'journey-editor') {
      // The form is not a place to come back to.
      if (same(trail[at - 1], page)) { at -= 1; ignore += 1; history.back(); scroller().scrollTop = trail[at].scroll; from(); return; }
      trail[at] = page; history.replaceState({ step: at }, '', address(page)); from(); return;
    }
    at += 1; trail.length = at; trail.push(page); from();
    history.pushState({ step: at }, '', address(page));
  }
  function show(view, id = '') {
    if (view === 'trip' && Journeys.find(id)) Journeys.detail(id);
    else if (['profile', 'person', 'notices'].includes(view)) Social.open(view, id);
    else if (view === 'homes') Homes.open();
    else if (view === 'retro') Retro.open(id);
    else switchView(view in looks && view !== 'trip' ? view : 'journeys');
  }
  function open(page) {
    moving = true;
    try { show(page.view, page.id); } finally { moving = false; }
    scroller().scrollTop = page.scroll;
  }
  function stay(step) { ignore += 1; history.go(at - step); }
  function moved(event) {
    if (ignore) { ignore -= 1; return; }
    const step = event.state?.step ?? 0, page = trail[step];
    if (!page) { read(); return; }
    // Back closes what is on top before it changes the page.
    const dialog = document.querySelector('dialog[open]');
    if (dialog) { dialog.close(); stay(step); return; }
    if (Journeys.isEditing()) {
      moving = true;
      const closed = Journeys.closeEditor();
      moving = false;
      if (!closed) { stay(step); return; }
    } else leave();
    at = step; open(page);
  }
  function read() {
    const [name, id = '', part = ''] = location.hash.slice(1).split('/').map(decodeURIComponent), view = { viagens: 'journeys', viagem: 'trip' }[name] || Object.keys(names).find(key => name && names[key] === name);
    if (view === 'trip') { wanted = id; wantedPart = part; loaded(); } else if (view in looks) show(view, id);
  }
  /* A trip opened by its address waits for the data. */
  function loaded() { if (wanted && Journeys.find(wanted)) { const id = wanted; wanted = ''; Journeys.detail(id, wantedPart); } }
  return {
    start() { const hash = location.hash; history.replaceState({ step: 0 }, '', location.pathname + location.search); window.addEventListener('popstate', moved); if (hash) { history.replaceState({ step: 0 }, '', location.pathname + location.search + hash); read(); } },
    leave, arrive, loaded,
    /* The part of a moment stays in the address, but going back leaves the moment at once. */
    part() { if (trail[at].view === 'trip') history.replaceState({ step: at }, '', address(trail[at])); },
    back() { if (at) history.back(); else switchView('journeys'); }
  };
})();
