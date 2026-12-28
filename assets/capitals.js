/* The capitals of Brazil as a night sky: each one a star in its place. The visited ones are lit, bigger with more visits,
   and joined in the order they were first seen; the ones ahead are orange. */
const Capitals = (() => {
  const REGIONS = {
    Norte: { AC: 'Rio Branco', AP: 'Macapá', AM: 'Manaus', PA: 'Belém', RO: 'Porto Velho', RR: 'Boa Vista', TO: 'Palmas' },
    Nordeste: { AL: 'Maceió', BA: 'Salvador', CE: 'Fortaleza', MA: 'São Luís', PB: 'João Pessoa', PE: 'Recife', PI: 'Teresina', RN: 'Natal', SE: 'Aracaju' },
    'Centro-Oeste': { DF: 'Brasília', GO: 'Goiânia', MT: 'Cuiabá', MS: 'Campo Grande' },
    Sudeste: { ES: 'Vitória', MG: 'Belo Horizonte', RJ: 'Rio de Janeiro', SP: 'São Paulo' },
    Sul: { PR: 'Curitiba', RS: 'Porto Alegre', SC: 'Florianópolis' }
  };
  const PLACES = { AC: [-9.97, -67.81], AP: [.03, -51.07], AM: [-3.1, -60.02], PA: [-1.46, -48.49], RO: [-8.76, -63.9], RR: [2.82, -60.67], TO: [-10.18, -48.33], AL: [-9.65, -35.73], BA: [-12.97, -38.5], CE: [-3.73, -38.53], MA: [-2.53, -44.3], PB: [-7.12, -34.86], PE: [-8.05, -34.88], PI: [-5.09, -42.8], RN: [-5.79, -35.21], SE: [-10.91, -37.07], DF: [-15.79, -47.88], GO: [-16.68, -49.25], MT: [-15.6, -56.1], MS: [-20.45, -54.62], ES: [-20.32, -40.34], MG: [-19.92, -43.94], RJ: [-22.91, -43.17], SP: [-23.55, -46.63], PR: [-25.43, -49.27], RS: [-30.03, -51.23], SC: [-27.6, -48.55] };
  const ALL = Object.values(REGIONS).reduce((list, region) => ({ ...list, ...region }), {});
  let watcher = null;
  /* Each capital with its moments, in the order they were first seen; the lived ones first. */
  function count(journeys) {
    const found = new Map(), ahead = journey => journey.status === 'planejada';
    journeys.filter(journey => journey.startDate && ['concluida', 'planejada'].includes(journey.status)).sort((a, b) => ahead(a) - ahead(b) || a.startDate.localeCompare(b.startDate)).forEach(journey => journey.locations.forEach(stop => {
      const uf = isBrazilCountry(stop.country) && cityKey(ALL[stop.region]) === cityKey(stop.city) && ALL[stop.region] ? stop.region : '';
      if (!uf) return;
      if (!found.has(uf)) found.set(uf, { uf, name: ALL[uf], next: ahead(journey), moments: [] });
      const item = found.get(uf);
      if (ahead(journey) === item.next && !item.moments.includes(journey)) item.moments.push(journey);
    }));
    return found;
  }
  function about(uf, item) {
    if (!item) return `${ALL[uf]}, ainda não`;
    return `${item.name}, ${item.next ? 'vem aí em' : 'em'} ${andList([...new Set(item.moments.map(journey => journey.startDate.slice(0, 4)))])}`;
  }
  const opens = item => `data-retro="capital" data-value="${escapeHtml(item.name)}" data-uf="${item.uf}" data-status="${item.next ? 'planejada' : 'concluida'}" data-tip="${escapeHtml(about(item.uf, item))}"`;
  function markup(journeys) {
    const found = count(journeys), lit = [...found.values()].filter(item => !item.next).length;
    if (!found.size) return '';
    const region = ([name, ufs]) => { const here = [...found.values()].filter(item => ufs[item.uf]), been = here.filter(item => !item.next).length; return `<li><span>${name}</span><b>${been} de ${Object.keys(ufs).length}</b>${here.length ? `<p>${here.map(item => `<button type="button" class="${item.next ? 'next' : ''}" ${opens(item)}>${escapeHtml(item.name)}</button>`).join('')}</p>` : ''}</li>`; };
    return `<div class="sky"><div class="sky-side"><p class="sky-count"><b>${lit}</b> de 27 capitais</p><ul>${Object.entries(REGIONS).map(region).join('')}</ul></div><div class="sky-map" role="group" aria-label="Capitais do Brasil"></div></div>`;
  }
  const pen = document.createElement('canvas').getContext('2d');
  function draw(node, journeys, shapes) {
    const size = node.clientWidth, found = count(journeys), pad = size < 420 ? 14 : 24;
    if (!size) return;
    const squeeze = Math.cos(14 * Math.PI / 180), scale = (size - pad * 2) / 39.3, x = lng => pad + (lng + 74) * squeeze * scale + (39.3 - 39.3 * squeeze) * scale / 2, y = lat => pad + (5.4 - lat) * scale;
    const at = uf => ({ x: x(PLACES[uf][1]), y: y(PLACES[uf][0]) }), path = points => { let d = ''; for (let i = 0; i < points.length; i += 2) d += `${i ? 'L' : 'M'}${x(points[i]).toFixed(1)} ${y(points[i + 1]).toFixed(1)}`; return `${d}Z`; };
    const land = shapes.filter(shape => shape.place.startsWith('BR-')).flatMap(shape => shape.rings.map(ring => path(ring.points))).join('');
    const stars = [...found.values()].map(item => ({ ...item, ...at(item.uf), r: item.next ? 9 : Math.min(3.5 + item.moments.length * .9, 8) })), line = (list, kind) => list.length > 1 ? `<polyline class="${kind}" points="${list.map(star => `${star.x.toFixed(1)},${star.y.toFixed(1)}`).join(' ')}"/>` : '';
    const lit = stars.filter(star => !star.next), next = stars.filter(star => star.next), type = size < 420 ? 12 : 14;
    pen.font = `600 ${type}px 'DM Sans', sans-serif`;
    // The names go where they fit beside their stars; the list beside the map has them all.
    const spots = Cover.placeNames(stars.map(star => ({ x: star.x, y: star.y, r: star.r, w: pen.measureText(star.name).width, h: type + 2 })), size, size, 2);
    const dark = Object.keys(ALL).filter(uf => !found.has(uf)).map(uf => { const { x: cx, y: cy } = at(uf); return `<g data-tip="${ALL[uf]}, ainda não"><circle class="hit" cx="${cx}" cy="${cy}" r="10"/><circle class="dark" cx="${cx}" cy="${cy}" r="2.4"/></g>`; }).join('');
    const star = item => { const shape = item.next ? `<path class="next" transform="translate(${item.x - 9} ${item.y - 9}) scale(.75)" d="M12 1Q13.9 10.1 23 12 13.9 13.9 12 23 10.1 13.9 1 12 10.1 10.1 12 1Z"/>` : `<circle class="glow" cx="${item.x}" cy="${item.y}" r="${item.r * 2.4}"/><circle class="lit" cx="${item.x}" cy="${item.y}" r="${item.r}"/>`; return `<g tabindex="0" role="button" ${opens(item)} aria-label="${escapeHtml(about(item.uf, item))}"><circle class="hit" cx="${item.x}" cy="${item.y}" r="12"/>${shape}</g>`; };
    node.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><path class="land" d="${land}"/>${line(lit, 'trail')}${line([...lit.slice(-1), ...next], 'trail next')}${dark}${stars.map(star).join('')}${stars.map((item, index) => spots[index] ? `<text class="${item.next ? 'next' : ''}" font-size="${type}" x="${spots[index].left.toFixed(1)}" y="${(spots[index].top + type).toFixed(1)}">${escapeHtml(item.name)}</text>` : '').join('')}</svg>`;
  }
  /* Drawn when its place is on the page, and again when the page changes its width. */
  function paint(journeys) {
    const node = document.querySelector('.sky-map');
    watcher?.disconnect();
    if (!node) return;
    Cover.load().then(shapes => { if (!node.isConnected) return; watcher = new ResizeObserver(() => draw(node, journeys, shapes)); watcher.observe(node); });
  }
  return { ALL, PLACES, REGIONS, count, markup, paint };
})();
if (typeof module !== 'undefined') module.exports = { Capitals };
