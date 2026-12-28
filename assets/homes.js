/* Where the person lived at each time: the trips leave from there. Kept as places = [{ city, region, country, lat, lng, since }], today's first;
   "since" is "2024-07" or only "2024", and is empty in the oldest one, which counts for everything before. Only the person reads the list. */
const Homes = (() => {
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const root = () => document.getElementById('view-homes'), esc = value => escapeHtml(value ?? '');
  let places = null, loaded = false, list = [], first = false, found = false, next = null, busy = false;
  const label = place => `${place.city}, ${isBrazilCountry(place.country) && place.region || place.country}`;
  function use(value) { if (value === undefined) return; places = value?.length ? value : null; loaded = true; Ways.live(places || []); }
  /* The year of the first moment, also counting the ones that wait for an answer: the question goes back only as far as that. */
  function firstYear() { return [...Journeys.records(), ...Social.toAnswer().map(item => item.journey)].filter(journey => journey.startDate && journey.startDate <= Journeys.today() && journey.status !== 'cancelada').map(journey => journey.startDate.slice(0, 4)).sort()[0] || ''; }
  /* The moments that already say where they left from tell the story by themselves. */
  function suggestion() {
    const said = Journeys.records().filter(journey => Social.owns(journey) && journey.startDate && Ways.known(journey.ways?.start) && journey.ways.end !== 'stay' && Ways.flat(journey.ways.start, journey.ways.end || journey.ways.start) < Ways.NEAR).sort((a, b) => a.startDate.localeCompare(b.startDate));
    const runs = [], join = (start, date, count = 1) => { const run = runs.at(-1); if (run && Ways.flat(run.start, start) < Ways.NEAR) run.count += count; else runs.push({ start, date, count }); };
    said.forEach(journey => join(journey.ways.start, journey.startDate));
    // One trip from somewhere else, between two of the same place, is not a move.
    const kept = runs.filter((run, i) => !(run.count === 1 && runs[i - 1] && runs[i + 1] && Ways.flat(runs[i - 1].start, runs[i + 1].start) < Ways.NEAR)); runs.length = 0;
    kept.forEach(run => join(run.start, run.date, run.count));
    return runs.map((run, i) => ({ ...run.start, since: i ? run.date.slice(0, 7) : '' })).reverse();
  }
  const unknown = () => loaded && !places;
  const waiting = () => unknown() && !Cache.read('homes-later') && Journeys.records().length > 0;
  function go(asking, then) {
    first = asking; next = then; const guess = places ? [] : suggestion(); found = !places && guess.length > 0;
    list = (places || (found ? guess : [{ since: '' }])).map(place => ({ ...place }));
    render(); switchView('homes');
    // The city written in the profile is a good first answer.
    if (!list[0].city) Ways.findHome().then(place => { if (place && list.length === 1 && !list[0].city) { list[0] = { ...place, since: '' }; render(); } }).catch(() => {});
  }
  const begin = then => { Cache.write('homes-asked', true); go(true, then); }, open = () => go(!places && !suggestion().length, null);
  function render(wrong = '') {
    const year = firstYear(), now = Number(Journeys.today().slice(0, 4)), last = list.at(-1), more = Social.toAnswer().length && first, back = Math.min(Number(year) || now - 15, ...list.map(home => Number(home.since.slice(0, 4)) || now));
    const when = (home, index) => { const [y = '', m = ''] = home.since.split('-'), option = (value, text, on) => `<option value="${value}"${value === on ? ' selected' : ''}>${text}</option>`;
      return `<div class="base-since"><span>${index ? 'Morei aqui desde' : 'Moro aqui desde'}</span><select class="control" data-since="month" data-index="${index}" aria-label="Mês em que mudou para ${esc(home.city)}">${option('', 'Mês, se lembrar', m)}${MONTHS.map((name, i) => option(String(i + 1).padStart(2, '0'), name, m)).join('')}</select><select class="control" data-since="year" data-index="${index}" aria-label="Ano em que mudou para ${esc(home.city)}">${option('', 'Ano', y)}${Array.from({ length: now - back + 1 }, (_, i) => String(now - i)).map(value => option(value, value, y)).join('')}</select></div>`; };
    const row = (home, index) => `<li class="base${index ? '' : ' today'}"><small>${index ? 'Antes' : 'Hoje'}</small><div class="base-city"><button type="button" class="field-box" data-homes="city" data-index="${index}">${icon('map-pin')}<span class="${home.city ? '' : 'is-empty'}">${home.city ? esc(label(home)) : 'Escolher a cidade'}</span></button>${index ? `<button type="button" class="icon-button" data-homes="drop" data-index="${index}" aria-label="Tirar ${esc(home.city || 'esta cidade')}">${icon('x')}</button>` : ''}</div>${index < list.length - 1 ? when(home, index) : ''}</li>`;
    const settled = last.city && list.slice(0, -1).every(home => home.since), question = first && settled ? `<div class="base-ask"><p>${year ? `Seus momentos começam em ${year}. Nessa época você já morava em ${esc(last.city)}?` : list.length > 1 ? `Antes de ${esc(last.city)}, morou em outra cidade?` : 'Você já morou em outra cidade?'}</p><div>${(year ? [['save', 'Sim, já morava'], ['more', 'Não, mudei depois']] : [['save', 'Não'], ['more', 'Sim, mudei']]).map(([action, text]) => `<button type="button" class="button outlined" data-homes="${action}">${text}</button>`).join('')}</div></div>` : '';
    root().innerHTML = `<div class="homes">${more ? '<p class="note">Passo 1 de 2</p>' : ''}<h2>${first ? 'De onde você sai para ' : 'Local de '}<span class="together">${first ? 'viajar?' : 'partida'}${info('Suas viagens partem daqui no vídeo. A cidade de hoje aparece no seu perfil; a lista das antigas, só você vê.')}</span></h2>
      ${found ? '<p>Tirei dos seus momentos. Confira se é isso.</p>' : ''}
      <ol class="bases">${list.map(row).join('')}</ol>${question}
      ${first ? '' : `<button type="button" class="link" data-homes="more">${icon('plus')}Morei em outra cidade antes</button>`}
      <p class="error" role="alert">${wrong}</p>
      <div class="form-buttons">${first ? '<button type="button" class="link quiet" data-homes="later">Agora não</button>' : `<button type="button" class="button" data-homes="save"${settled ? '' : ' disabled'}>Salvar</button>`}</div></div>`;
    refreshIcons();
  }
  function pick(index, title) { CityPicker.open({ title, trigger: root().querySelector(`[data-homes="city"][data-index="${index}"]`), onPick: place => { if (!Ways.known(place)) { showToast('Escolha uma cidade da lista, para eu saber onde ela fica.', 'error'); return; } list[index] = { ...place, since: list[index].since }; render(); } }); }
  function leave() { const then = next; next = null; if (then) then(); else Pages.back(); }
  async function save() {
    if (busy) return;
    if (list.some((home, i) => i && list[i - 1].since <= home.since && home.since)) { render('As datas estão fora de ordem.'); return; }
    if (list.some((home, i) => i && Ways.flat(home, list[i - 1]) < 1)) { render('Tem a mesma cidade duas vezes seguidas.'); return; }
    busy = true;
    try {
      const kept = list.map(({ city, region, country, lat, lng, since }, i) => ({ city, region: region || '', country, lat, lng, since: i === list.length - 1 ? '' : since }));
      await Account.run(Account.db().rpc('save_homes', { p_places: kept }));
      use(kept); await Social.company(); showToast('Local de partida salvo.', 'success'); leave();
    } catch (error) { render(esc(Account.explain(error))); } finally { busy = false; }
  }
  document.addEventListener('click', event => {
    const { homes: action, index } = event.target.closest('[data-homes]')?.dataset || {}, at = Number(index);
    if (action === 'open') open();
    if (action === 'city') pick(at, at ? 'Onde você morava antes' : 'Onde você mora hoje');
    if (action === 'more') { list.at(-1).since = ''; list.push({ since: '' }); render(); pick(list.length - 1, 'Onde você morava antes'); }
    if (action === 'drop') { list.splice(at, 1); list.at(-1).since = ''; render(); }
    if (action === 'later') { Cache.write('homes-later', true); Social.renderPending(); leave(); }
    if (action === 'save') save();
  });
  document.addEventListener('change', event => {
    const { since, index } = event.target.dataset || {};
    if (!since) return;
    const home = list[Number(index)], pair = root().querySelectorAll(`[data-since][data-index="${index}"]`), month = pair[0].value, year = pair[1].value;
    home.since = year ? year + (month ? `-${month}` : '') : ''; render();
    if (!year && month) root().querySelector(`[data-since="month"][data-index="${index}"]`).value = month;
    root().querySelector(`[data-since="${since}"][data-index="${index}"]`)?.focus({ preventScroll: true });
  });
  return { use, unknown, waiting, begin, open, now: () => places?.[0] ? label(places[0]) : '', known: () => Boolean(places), guessed: () => suggestion().length > 0 };
})();
