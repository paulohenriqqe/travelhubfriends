/* Retrospectiva: all the years side by side and, inside, one year at a time. Only what has something to show is shown. */
const Retro = (() => {
  let year = '', every = false, tab = 0;
  const root = () => document.getElementById('view-retro'), esc = escapeHtml, key = TravelHubModel.key;
  const listed = () => Journeys.records().filter(journey => !journey.unlisted);
  const lived = () => listed().filter(journey => journey.status === 'concluida' && journey.startDate).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const yearOf = journey => journey.startDate.slice(0, 4), daysOf = list => list.reduce((sum, journey) => sum + TravelHubModel.travelDays(journey), 0);
  const years = () => [...new Set(lived().map(yearOf))].sort();
  const length = of => JourneyRoute.span(`${of}-01-01`, `${of}-12-31`), dayOfYear = iso => JourneyRoute.span(`${iso.slice(0, 4)}-01-01`, iso);
  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  /* How many moments have each tag or artist, once per moment; the same word with another accent or case is the same. */
  function tally(list, field) {
    const found = new Map();
    list.forEach(journey => new Map(TravelHubModel.parts(journey).flatMap(part => part[field] || []).filter(name => field !== 'tags' || !TravelHubModel.isMark(name)).map(name => [key(name), name])).forEach((name, id) => { if (!found.has(id)) found.set(id, { id, name, list: [] }); found.get(id).list.push(journey); }));
    return [...found.values()].sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name, 'pt-BR'));
  }
  const placesOf = journey => journey.locations.map(stop => isBrazilCountry(stop.country) ? { id: `BR-${stop.region}`, name: stateName(stop.region), uf: stop.region, city: stop.city } : { id: key(stop.country), name: stop.country, uf: '', city: stop.city });
  /* The year each place was first seen. */
  function firsts(pick) { const found = new Map(); lived().forEach(journey => placesOf(journey).forEach(place => { const id = pick(place); if (id && !found.has(id)) found.set(id, { place, year: yearOf(journey) }); })); return found; }
  const open = journey => `data-journey-action="detail" data-id="${esc(journey.id)}"`;
  const tipOf = journey => esc(`${journey.name}, ${shortPeriod(journey.startDate, journey.endDate)}`);
  const part = (title, note, body, about = '') => `<section class="retro-part"><h3>${title}${about ? info(about) : ''}</h3>${note ? `<p>${note}</p>` : ''}${body}</section>`;
  const chips = () => `<div class="chips retro-years" role="group" aria-label="Ano">${['', ...years().reverse()].map(item => `<button type="button" class="${item === year ? 'active' : ''}" aria-pressed="${item === year}" data-retro="year" data-value="${item}">${item || 'Todos os anos'}</button>`).join('')}</div>`;

  /* ---- All the years ---- */
  /* One line per year, from January to December: what repeats every year lines up. */
  function timeline() {
    const all = [...lived(), ...listed().filter(journey => journey.status === 'planejada' && journey.startDate)], list = [...new Set(all.map(yearOf))].sort().reverse(), best = years().map(item => [item, daysOf(lived().filter(journey => yearOf(journey) === item))]).sort((a, b) => b[1] - a[1])[0];
    const pill = (journey, of) => {
      const start = dayOfYear(journey.startDate), end = journey.endDate && yearOf({ startDate: journey.endDate }) === of ? dayOfYear(journey.endDate) : journey.endDate ? length(of) : start;
      return `<button type="button" class="${journey.status === 'planejada' ? 'next' : ''}" style="left:min(${((start - 1) / length(of) * 100).toFixed(2)}%, calc(100% - 9px));width:${((end - start + 1) / length(of) * 100).toFixed(2)}%" ${open(journey)} data-tip="${tipOf(journey)}" aria-label="${tipOf(journey)}"></button>`;
    };
    const row = of => { const mine = all.filter(journey => yearOf(journey) === of), done = mine.filter(journey => journey.status === 'concluida'), days = daysOf(done.length ? done : mine); return `<div class="lane">${done.length ? `<button type="button" class="lane-year" data-retro="year" data-value="${of}">${of}</button>` : `<span class="lane-year">${of}</span>`}<div class="lane-track">${mine.map(journey => pill(journey, of)).join('')}</div><span class="lane-side"><b>${plural(done.length || mine.length, 'momento', 'momentos')}</b>${daysText(days)}</span></div>`; };
    return part('Seus anos, lado a lado', best && years().length > 1 ? `O mais cheio foi ${best[0]}, com ${daysText(best[1])} de momentos.` : '', `<div class="lanes" style="--n:${list.length + 1}"><div class="lane lane-months" aria-hidden="true"><span></span><div class="lane-track">${MONTHS.map((name, index) => `<span style="left:${(index / 12 * 100).toFixed(2)}%">${name.slice(0, 3).toLowerCase()}</span>`).join('')}</div><span></span></div>${list.map(row).join('')}</div>${all.some(journey => journey.status === 'planejada') ? '<p class="retro-legend"><span><i class="been"></i>Já foi</span><span><i class="next"></i>Vem aí</span></p>' : ''}`);
  }
  /* The artists as the poster of a festival: who was seen more comes bigger. */
  function lineUp(list, title) {
    const artists = tally(list, 'artists');
    if (!artists.length) return '';
    const max = artists[0].list.length, size = count => max === 1 ? 1 : (count - 1) / (max - 1);
    const seen = item => year ? '' : `, ${andList([...new Set(item.list.map(yearOf))])}`;
    return part(title, '', `<div class="poster">${artists.map(item => `<button type="button" style="--size:${size(item.list.length).toFixed(2)}" data-retro="artist" data-value="${esc(item.name)}" data-tip="${esc(`${plural(item.list.length, 'vez', 'vezes')}${seen(item)}`)}">${esc(item.name)}${item.list.length > 1 ? `<small>${item.list.length}×</small>` : ''}</button>`).join('')}</div><button type="button" class="link retro-shows" data-retro="video" data-value="shows">${icon('clapperboard')}Gerar vídeo dos shows</button>`, 'Quanto maior o nome, mais vezes você viu.');
  }
  function tagGrid(list) {
    const tags = tally(list, 'tags'), columns = years(), max = Math.max(...tags.flatMap(tag => columns.map(of => tag.list.filter(journey => yearOf(journey) === of).length)), 1);
    if (!tags.length || columns.length < 2) return tags.length ? tagTiles(list, []) : '';
    const cell = (tag, of) => { const count = tag.list.filter(journey => yearOf(journey) === of).length; return `<td>${count ? `<button type="button" style="--dot:${Math.sqrt(count / max).toFixed(3)}" data-retro="tag" data-value="${esc(tag.name)}" data-year="${of}" data-tip="${esc(`${tag.name} em ${of}: ${andList(tag.list.filter(journey => yearOf(journey) === of).map(journey => journey.name))}`)}"><i></i><b>${count}</b></button>` : '<span aria-label="nenhum"></span>'}</td>`; };
    const line = (tag, index) => `<tr${index > 7 ? ' class="extra"' : ''}><th scope="row">${esc(tag.name)}</th>${columns.map(of => cell(tag, of)).join('')}</tr>`;
    return part('O que mais teve', '', `<div class="bubbles-box"><table class="bubbles${every ? ' all' : ''}"><thead><tr><th><span class="sr-only">Tag</span></th>${columns.map(of => `<th scope="col">${of}</th>`).join('')}</tr></thead><tbody>${tags.map(line).join('')}</tbody></table></div>${tags.length > 8 && !every ? `<button type="button" class="link" data-retro="more">Ver as ${tags.length} tags${icon('chevron-down')}</button>` : ''}`, 'Quantos momentos com cada tag, ano a ano.');
  }
  /* 27 squares per year, always in the order the UFs were first seen: the new ones, the ones seen again that year and, in grey, the known ones left for another year. The years ahead come too. */
  function growth() {
    const visits = new Map(), order = new Map(), soon = journey => journey.status === 'planejada';
    listed().filter(journey => journey.startDate && ['concluida', 'planejada'].includes(journey.status)).sort((a, b) => soon(a) - soon(b) || a.startDate.localeCompare(b.startDate)).forEach(journey => new Set(placesOf(journey).map(place => place.uf).filter(Boolean)).forEach(uf => {
      const of = yearOf(journey), id = `${of}|${uf}`;
      if (!order.has(uf)) order.set(uf, of);
      if (!visits.has(id)) visits.set(id, []); visits.get(id).push(journey);
    }));
    const columns = [...new Set([...visits.keys()].map(id => id.slice(0, 4)))].sort(), shown = new Set();
    if (columns.length < 2) return '';
    const words = { been: 'Primeira vez', again: 'Voltei', idle: 'Não fui neste ano', next: 'Primeira vez que vem aí', back: 'Vou voltar' };
    const cell = (uf, of) => {
      const all = visits.get(`${of}|${uf}`) || [], done = all.filter(journey => !soon(journey)), list = done.length ? done : all, first = order.get(uf) === of;
      const kind = !all.length ? 'idle' : done.length ? first ? 'been' : 'again' : first ? 'next' : 'back';
      shown.add(kind);
      if (kind === 'idle') return `<i class="idle" data-tip="${esc(stateName(uf))}, ${years().includes(of) ? 'não fui neste ano' : 'nada marcado neste ano'}">${uf}</i>`;
      const tip = esc(`${stateName(uf)}, ${words[kind].toLowerCase()}`);
      return `<button type="button" class="${kind}" data-retro="uf" data-value="${uf}" data-year="${of}" data-status="${done.length ? 'concluida' : 'planejada'}" data-tip="${tip}" aria-label="${tip}, ${plural(list.length, 'momento', 'momentos')}">${uf}${list.length > 1 ? `<small>${list.length}×</small>` : ''}</button>`;
    };
    const rows = columns.map(of => {
      const known = [...order].filter(([, year]) => year <= of).sort((a, b) => a[1].localeCompare(b[1])).map(([uf]) => uf), name = years().includes(of) ? `<button type="button" class="lane-year" data-retro="year" data-value="${of}">${of}</button>` : `<span class="lane-year">${of}</span>`;
      return `<div class="grow">${name}<div class="grow-cells" role="group" aria-label="${known.length} de 27 UFs">${known.map(uf => cell(uf, of)).join('')}${'<i></i>'.repeat(27 - known.length)}</div><span class="lane-side"><b>${Reach.percent(known.length, 27)}</b>do Brasil</span></div>`;
    }).join('');
    return part('Minhas UFs, ano a ano', '', `<div class="grows" style="--n:${columns.length}">${rows}</div><p class="retro-legend">${Object.entries(words).filter(([kind]) => shown.has(kind)).map(([kind, text]) => `<span><i class="${kind}">${kind === 'idle' ? 'UF' : ''}</i>${text}</span>`).join('')}</p>`);
  }
  function capitals() { const night = Capitals.markup(listed()); return night && part('Cidades acesas', '', night, 'Só as cidades do Brasil em que você já esteve. As capitais são as maiores, com o nome.'); }
  /* On the computer one subject at a time, in the height of the window; the phone reads them one after the other. */
  function panes(list) {
    const some = list.filter(([, body]) => body);
    if (tab >= some.length) tab = 0;
    return `${some.length > 1 ? `<nav class="segmented retro-tabs" aria-label="Partes da retrospectiva">${some.map(([title], index) => `<button type="button" class="${index === tab ? 'active' : ''}" ${index === tab ? 'aria-current="true"' : ''} data-retro="tab" data-value="${index}">${title}</button>`).join('')}</nav>` : ''}${some.map(([, body], index) => `<div class="retro-pane${index === tab ? ' on' : ''}">${body}</div>`).join('')}`;
  }
  const pair = (...parts) => parts.some(Boolean) ? `<div class="retro-pair">${parts.join('')}</div>` : '';
  function overview() {
    const list = lived();
    return panes([['Anos', timeline()], ['Artistas e tags', pair(lineUp(list, 'Seu line-up'), tagGrid(list))], ['UFs', growth()], ['Cidades', capitals()]]);
  }

  /* ---- One year ---- */
  /* The year as a ring, January on top; every arc is a moment. */
  function ring(list, of, days) {
    const point = (day, radius) => { const angle = (day / length(of)) * 2 * Math.PI - Math.PI / 2; return `${(160 + Math.cos(angle) * radius).toFixed(1)} ${(160 + Math.sin(angle) * radius).toFixed(1)}`; };
    const arc = (from, to, radius) => `M${point(from, radius)}A${radius} ${radius} 0 ${to - from > length(of) / 2 ? 1 : 0} 1 ${point(to, radius)}`;
    const marks = list.map(journey => { const start = dayOfYear(journey.startDate) - 1, end = journey.endDate ? journey.endDate.slice(0, 4) === of ? dayOfYear(journey.endDate) : length(of) : start + 1, wide = Math.max(end - start, 2.4); return `<path d="${arc(start, start + wide, 116)}" class="${journey.status === 'planejada' ? 'next' : 'been'}" tabindex="0" role="button" ${open(journey)} data-tip="${tipOf(journey)}" aria-label="${tipOf(journey)}"/>`; }).join('');
    const months = MONTHS.map((name, index) => { const day = dayOfYear(`${of}-${String(index + 1).padStart(2, '0')}-01`) - 1, [x, y] = point(day + 15, 146).split(' '); return `<path class="tick" d="M${point(day, 104)}L${point(day, 128)}"/><text x="${x}" y="${y}">${name.slice(0, 3).toLowerCase()}</text>`; }).join('');
    return `<svg class="ring" viewBox="0 0 320 320" role="group" aria-label="${daysText(days)} de momentos em ${of}"><circle cx="160" cy="160" r="116"/>${months}${marks}<text class="ring-number" x="160" y="168">${days}</text><text class="ring-word" x="160" y="194">${days === 1 ? 'dia' : 'dias'}</text></svg>`;
  }
  function tagTiles(list, before) {
    const tags = tally(list, 'tags'), old = new Map(tally(before, 'tags').map(tag => [tag.id, tag.list.length])), previous = String(Number(year) - 1);
    if (!tags.length) return '';
    const look = tag => tripIcon({ name: '', tags: [tag.name], artists: [], locations: [] });
    return part('O que teve', '', `<div class="tag-tiles">${tags.map(tag => `<button type="button" style="flex-grow:${tag.list.length}" data-retro="tag" data-value="${esc(tag.name)}" data-year="${year}" data-tip="${esc(andList(tag.list.map(journey => journey.name)))}">${icon(look(tag) === 'luggage' ? 'hash' : look(tag))}<b>${tag.list.length}</b><span>${esc(tag.name)}</span>${before.length ? `<small>${old.get(tag.id) || 'nenhum'} em ${previous}</small>` : ''}</button>`).join('')}</div>`);
  }
  function records(list) {
    const longest = list.slice().sort((a, b) => TravelHubModel.travelDays(b) - TravelHubModel.travelDays(a))[0], months = Array(12).fill(0), rows = [];
    list.forEach(journey => { months[Number(journey.startDate.slice(5, 7)) - 1] += 1; });
    const row = (picture, title, detail, side, attrs = '') => `<${attrs ? 'button type="button"' : 'div'} class="row" ${attrs}>${tile(icon(picture))}<span class="row-text"><small>${title}</small><strong>${esc(detail)}</strong></span><span class="row-side">${side}</span></${attrs ? 'button' : 'div'}>`;
    if (TravelHubModel.travelDays(longest) > 1) rows.push(row('trophy', 'O mais longo', longest.name, daysText(TravelHubModel.travelDays(longest)), open(longest)));
    const top = Math.max(...months), full = months.flatMap((count, index) => count === top ? [MONTHS[index]] : []);
    if (top > 1 && full.length < 3) rows.push(row('flame', full.length > 1 ? 'Os meses mais cheios' : 'O mês mais cheio', andList(full), `${top} momentos`));
    const gap = list.slice(1).map((journey, index) => ({ before: list[index], after: journey, days: JourneyRoute.span(list[index].endDate || list[index].startDate, journey.startDate) - 2 })).sort((a, b) => b.days - a.days)[0];
    if (gap?.days > 20) rows.push(row('hourglass', 'A maior pausa', `Entre ${gap.before.name} e ${gap.after.name}`, `${gap.days} dias`));
    return rows.length ? part('Recordes do ano', '', `<div class="rows">${rows.join('')}</div>`) : '';
  }
  function firstTimes(of) {
    const news = pick => [...firsts(pick).values()].filter(item => item.year === of).map(item => item.place), ufs = news(place => place.uf), abroad = news(place => place.uf ? '' : place.id), cities = news(place => `${place.id}|${key(place.city)}`);
    if (!cities.length || of === years()[0]) return '';
    const big = [...ufs, ...abroad];
    return part('Pela primeira vez', '', `${big.length ? `<p class="new-places">${big.map(place => `<b>${esc(place.name)}</b>`).join('')}</p>` : ''}<p class="new-cities">${cities.length === 1 ? 'Uma cidade nova' : `${cities.length} cidades novas`}: ${esc(andList(cities.map(place => place.city)))}</p>`);
  }
  function oneYear() {
    const all = lived(), list = all.filter(journey => yearOf(journey) === year), before = all.filter(journey => yearOf(journey) === String(Number(year) - 1)), days = daysOf(list), ahead = listed().filter(journey => journey.status === 'planejada' && journey.startDate && yearOf(journey) === year);
    const cities = new Set(list.flatMap(placesOf).map(place => `${place.id}|${key(place.city)}`)).size, more = list.length - before.length, people = Social.peopleCards(list, 5);
    const facts = [plural(list.length, 'momento', 'momentos'), plural(cities, 'cidade', 'cidades'), `${Reach.percent(days, length(year))} do ano em momentos`];
    return panes([['O ano', `<header class="retro-hero"><div><b class="retro-number">${year}</b><p class="retro-say">${andList(facts)}.</p>${before.length ? `<p class="retro-than">${more ? `${plural(Math.abs(more), 'momento', 'momentos')} a ${more > 0 ? 'mais' : 'menos'} que em ${Number(year) - 1}` : `O mesmo tanto que em ${Number(year) - 1}`}</p>` : ''}${ahead.length ? `<p class="retro-than next">Ainda ${ahead.length === 1 ? 'vem' : 'vêm'} ${plural(ahead.length, 'momento', 'momentos')}</p>` : ''}</div>${ring([...list, ...ahead], year, days)}</header>`],
      ['Artistas e tags', pair(tagTiles(list, before), lineUp(list, `O line-up de ${year}`))], ['Pessoas e recordes', pair(people ? part('Quem mais esteve', '', people) : '', firstTimes(year), records(list))]]);
  }

  function render() {
    if (!root()) return;
    if (year && Journeys.ready() && !years().includes(year)) year = '';
    const some = Journeys.ready() && lived().length;
    root().innerHTML = `<div class="retro"><div class="retro-head"><h2>Retrospectiva</h2>${some ? `${chips()}<button type="button" class="button outlined retro-video" data-retro="video">${icon('clapperboard')}Gerar vídeo</button>` : ''}</div>${some ? year ? oneYear() : overview() : `<p class="empty">${Journeys.ready() ? 'Conclua um momento para a sua retrospectiva começar.' : 'Carregando…'}</p>`}</div>`;
    refreshIcons(); Capitals.paint(listed());
    // The year chosen is always in sight, even when the years do not fit.
    requestAnimationFrame(() => { const strip = root().querySelector('.retro-years'), picked = strip?.querySelector('.active'); if (picked) strip.scrollLeft = picked.offsetLeft - (strip.clientWidth - picked.offsetWidth) / 2; });
  }
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-retro]'), { retro: action, value } = target?.dataset || {};
    if (action === 'year') api.open(value);
    if (action === 'tab') { tab = Number(value); render(); document.querySelector('.content').scrollTop = 0; root().querySelector('.retro-tabs .active').focus({ preventScroll: true }); }
    if (action === 'video') Videos.open(value || 'trips', year);
    if (action === 'uf') Journeys.show({ status: target.dataset.status, year: target.dataset.year, place: { uf: value, name: stateName(value) } });
    if (action === 'artist') Journeys.show({ query: value, year });
    if (action === 'tag') Journeys.show({ tag: value, year: target.dataset.year });
    if (action === 'more') { every = true; root().querySelector('.bubbles').classList.add('all'); target.remove(); }
  });
  document.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches?.('.ring path')) event.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  const api = {
    open(value = '') { if (value !== year) tab = 0; year = value; render(); switchView('retro'); },
    current: () => year, latest: () => years().at(-1) || '',
    redraw() { if (state.activeView === 'retro') render(); }
  };
  return api;
})();
