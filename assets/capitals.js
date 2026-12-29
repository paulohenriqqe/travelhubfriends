/* Brazil at night, seen from above, with a light in each city already visited. The capitals are bigger and have their names.
   Nothing to click: it is only to look at. */
const Capitals = (() => {
  const ALL = { AC: ['Rio Branco', -9.97, -67.81], AP: ['Macapá', .03, -51.07], AM: ['Manaus', -3.1, -60.02], PA: ['Belém', -1.46, -48.49], RO: ['Porto Velho', -8.76, -63.9], RR: ['Boa Vista', 2.82, -60.67], TO: ['Palmas', -10.18, -48.33],
    AL: ['Maceió', -9.65, -35.73], BA: ['Salvador', -12.97, -38.5], CE: ['Fortaleza', -3.73, -38.53], MA: ['São Luís', -2.53, -44.3], PB: ['João Pessoa', -7.12, -34.86], PE: ['Recife', -8.05, -34.88], PI: ['Teresina', -5.09, -42.8], RN: ['Natal', -5.79, -35.21], SE: ['Aracaju', -10.91, -37.07],
    DF: ['Brasília', -15.79, -47.88], GO: ['Goiânia', -16.68, -49.25], MT: ['Cuiabá', -15.6, -56.1], MS: ['Campo Grande', -20.45, -54.62], ES: ['Vitória', -20.32, -40.34], MG: ['Belo Horizonte', -19.92, -43.94], RJ: ['Rio de Janeiro', -22.91, -43.17], SP: ['São Paulo', -23.55, -46.63],
    PR: ['Curitiba', -25.43, -49.27], RS: ['Porto Alegre', -30.03, -51.23], SC: ['Florianópolis', -27.6, -48.55] };
  // These have the sea on their right: the name goes there.
  const COAST = ['RN', 'PB', 'PE', 'AL', 'SE', 'BA', 'ES', 'RJ', 'SC', 'RS'];
  const BOX = { west: -74, east: -34.8, north: 5.4, south: -33.8 }, squeeze = Math.cos(14 * Math.PI / 180);
  let watcher = null, seen = false;
  /* Each city of Brazil with its moments, in the order they were first seen; the lived ones first. "uf" is only for a capital. */
  function count(journeys) {
    const found = new Map(), ahead = journey => journey.status === 'planejada';
    journeys.filter(journey => journey.startDate && ['concluida', 'planejada'].includes(journey.status)).sort((a, b) => ahead(a) - ahead(b) || a.startDate.localeCompare(b.startDate)).forEach(journey => journey.locations.forEach(stop => {
      if (!isBrazilCountry(stop.country)) return;
      const capital = ALL[stop.region] && cityKey(ALL[stop.region][0]) === cityKey(stop.city) ? stop.region : '', id = `${stop.region}|${cityKey(stop.city)}`, lat = capital ? ALL[capital][1] : stop.lat, lng = capital ? ALL[capital][2] : stop.lng;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (!found.has(id)) found.set(id, { uf: capital, name: capital ? ALL[capital][0] : stop.city, lat, lng, next: ahead(journey), moments: [] });
      const item = found.get(id);
      if (ahead(journey) === item.next && !item.moments.includes(journey)) item.moments.push(journey);
    }));
    return found;
  }
  function markup(journeys) {
    const found = [...count(journeys).values()], lit = found.filter(item => !item.next), capitals = lit.filter(item => item.uf), next = found.find(item => item.next && item.uf);
    if (!found.length) return '';
    return `<div class="night"><div class="night-side"><p class="night-count"><b>${lit.length}</b>${lit.length === 1 ? 'cidade acesa' : 'cidades acesas'}</p><p class="night-capitals"><b>${capitals.length}</b> de 27 capitais</p>${next ? `<p class="night-next">A próxima capital é <span>${escapeHtml(next.name)},</span> <span>em ${next.moments[0].startDate.slice(0, 4)}</span></p>` : ''}</div>
      <canvas class="night-map" role="img" aria-label="Cidades visitadas no Brasil: ${escapeHtml(andList(lit.map(item => item.name)) || 'nenhuma ainda')}"></canvas></div>`;
  }
  /* The names of the coast stand in a column over the sea, pushed apart when their cities are too close; the others look for a free side. */
  function names(all, pen, type) {
    const stars = all.filter(star => star.uf), line = type * 1.32, side = stars.filter(star => COAST.includes(star.uf)).sort((a, b) => a.y - b.y), rows = side.map(star => star.y);
    for (let turn = 0; turn < 40; turn++) for (let i = 1; i < rows.length; i++) { const lack = line - (rows[i] - rows[i - 1]); if (lack > 0) { rows[i] += lack / 2; rows[i - 1] -= lack / 2; } }
    const list = side.map((star, i) => ({ star, x: star.x + type * .95 + Math.min(Math.abs(rows[i] - star.y), type * 1.4) * .8, y: rows[i], w: pen.measureText(star.name).width }));
    const taken = [...all.map(star => [star.x - 6, star.y - 6, star.x + 6, star.y + 6]), ...list.map(({ x, y, w }) => [x, y - line / 2, x + w, y + line / 2])];
    stars.filter(star => !COAST.includes(star.uf)).forEach(star => {
      const w = pen.measureText(star.name).width, spots = [[star.x - w / 2, star.y - type * 1.15], [star.x - w - type * .8, star.y], [star.x + type * .8, star.y], [star.x - w / 2, star.y + type * 1.2], [star.x - w - type * 1.6, star.y], [star.x - w - type * 1.6, star.y + type * .8]];
      const spot = spots.find(([x, y]) => x > 0 && !taken.some(([a, b, c, d]) => x < c && x + w > a && y - line / 2 < d && y + line / 2 > b)) || spots[0];
      list.push({ star, x: spot[0], y: spot[1], w }); taken.push([spot[0], spot[1] - line / 2, spot[0] + w, spot[1] + line / 2]);
    });
    return list;
  }
  /* Everything that does not change is drawn once; the lights go over it. */
  function scene(node, journeys, shapes, cities) {
    const width = node.clientWidth, height = node.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2), type = width < 460 ? 12.5 : 15;
    node.width = width * ratio; node.height = height * ratio;
    const pen = node.getContext('2d'), font = `600 ${type}px 'Fira Sans', sans-serif`;
    pen.font = font;
    const found = [...count(journeys).values()], margin = 14, room = Math.max(40, ...found.filter(item => COAST.includes(item.uf) && item.lng > -40).map(item => pen.measureText(item.name).width)) + type * 2.4;
    const scale = Math.min((width - margin - room) / ((BOX.east - BOX.west) * squeeze), (height - margin * 2) / (BOX.north - BOX.south));
    const left = Math.max(margin, (width - room - (BOX.east - BOX.west) * squeeze * scale) / 2), top = (height - (BOX.north - BOX.south) * scale) / 2;
    const x = lng => left + (lng - BOX.west) * squeeze * scale, y = lat => top + (BOX.north - lat) * scale;
    const land = new Path2D(), dots = cities.map(city => [x(city.lng), y(city.lat)]);
    shapes.filter(shape => shape.place.startsWith('BR-')).forEach(shape => shape.rings.forEach(({ points }) => { for (let i = 0; i < points.length; i += 2) land[i ? 'lineTo' : 'moveTo'](x(points[i]), y(points[i + 1])); land.closePath(); }));
    const stars = found.map(item => ({ ...item, x: x(item.lng), y: y(item.lat), reach: scale * (item.uf ? 1.35 : .55) }));
    const labels = names(stars, pen, type), ground = Object.assign(document.createElement('canvas'), { width: node.width, height: node.height }), under = ground.getContext('2d');
    under.scale(ratio, ratio);
    under.fillStyle = '#103955'; under.fill(land); under.strokeStyle = '#1b4a69'; under.lineWidth = .8; under.lineJoin = 'round'; under.stroke(land);
    const dot = width < 460 ? .8 : 1.1;
    under.fillStyle = 'rgba(150, 192, 220, .26)'; dots.forEach(([a, b]) => under.fillRect(a - dot / 2, b - dot / 2, dot, dot));
    // "power" says how lit each capital is, from 0 to 1.
    return power => {
      pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.clearRect(0, 0, width, height); pen.drawImage(ground, 0, 0, width, height);
      pen.globalCompositeOperation = 'lighter';
      stars.forEach((star, index) => {
        const on = power(index);
        if (star.next || !on) return;
        const glow = pen.createRadialGradient(star.x, star.y, 0, star.x, star.y, star.reach * (.6 + on * .4));
        [[0, star.uf ? .5 : .34], [.25, star.uf ? .24 : .14], [1, 0]].forEach(([at, alpha]) => glow.addColorStop(at, `rgba(255, 183, 82, ${alpha * on})`));
        pen.save(); pen.clip(land); pen.fillStyle = glow; pen.fillRect(star.x - star.reach, star.y - star.reach, star.reach * 2, star.reach * 2); pen.restore();
      });
      pen.globalCompositeOperation = 'source-over';
      stars.forEach((star, index) => {
        const on = power(index);
        const wide = width < 460 ? .72 : 1;
        if (star.next) { pen.globalAlpha = on; pen.strokeStyle = '#ff9a55'; pen.lineWidth = 1.6; pen.beginPath(); pen.arc(star.x, star.y, (star.uf ? 6 : 3.4) * wide, 0, 7); pen.stroke(); pen.globalAlpha = 1; return; }
        if (!on) return;
        const size = (star.uf ? 7.5 : 3.4) * wide * on, halo = pen.createRadialGradient(star.x, star.y, 0, star.x, star.y, size * 1.7);
        halo.addColorStop(0, '#fffaf0'); halo.addColorStop(.42, star.uf ? '#fff1cf' : '#ffd98f'); halo.addColorStop(1, 'rgba(255, 205, 120, 0)');
        pen.fillStyle = halo; pen.beginPath(); pen.arc(star.x, star.y, size * 1.7, 0, 7); pen.fill();
      });
      pen.font = font; pen.textBaseline = 'middle'; pen.lineJoin = 'round';
      labels.forEach(({ star, x: at, y: row }) => {
        pen.globalAlpha = power(stars.indexOf(star));
        if (Math.abs(row - star.y) > 3 && COAST.includes(star.uf)) { pen.strokeStyle = 'rgba(255, 241, 207, .55)'; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(star.x + 5, star.y + Math.sign(row - star.y) * 2); pen.lineTo(at - 3, row); pen.stroke(); }
        pen.strokeStyle = 'rgba(8, 36, 58, .75)'; pen.lineWidth = 3; pen.strokeText(star.name, at, row); pen.fillStyle = star.next ? '#ffb27d' : '#fff'; pen.fillText(star.name, at, row);
      });
      pen.globalAlpha = 1;
    };
  }
  /* The lights come on one by one, in the order of the first visits, the first time the map is on the screen. */
  function play(draw, node, step) {
    const start = performance.now(), run = now => { if (!node.isConnected) return; const time = (now - start) / 1000; let done = true; draw(index => { const on = Math.min(1, Math.max(0, (time - .25 - index * step) / .6)); if (on < 1) done = false; return 1 - (1 - on) ** 3; }); if (!done) requestAnimationFrame(run); };
    requestAnimationFrame(run);
  }
  function paint(journeys) {
    const node = document.querySelector('.night-map');
    watcher?.disconnect();
    if (!node) return;
    Promise.all([Cover.load(), loadCountryCities('BR'), document.fonts?.load("600 15px 'Fira Sans'")]).then(([shapes, places]) => {
      if (!node.isConnected) return;
      const cities = (places?.states || []).flatMap(uf => uf.cities).filter(city => Number.isFinite(city.lat) && Number.isFinite(city.lng) && city.lng < -34);
      let draw = null;
      watcher = new ResizeObserver(() => {
        if (!node.clientWidth) return;
        draw = scene(node, journeys, shapes, cities);
        if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(() => 1); return; }
        draw(() => 0);
        const eye = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) return; eye.disconnect(); if (seen) return; seen = true; play(draw, node, Math.min(.3, 4 / count(journeys).size)); }, { threshold: .45 });
        eye.observe(node);
      });
      watcher.observe(node);
    });
  }
  return { ALL, count, markup, paint };
})();
if (typeof module !== 'undefined') module.exports = { Capitals };
