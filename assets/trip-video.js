/* The video of the moments: a vehicle goes from home to each city on the map. Drawn and recorded by the browser itself, on the device:
   nothing is sent anywhere and nothing is paid. The browser records while the drawing plays, so making it takes as long as watching it. */
const TripVideo = (() => {
  const W = 1080, H = 1920, NAVY = '#0a2f4c', BLUE = '#0b5c91', ORANGE = '#f37321', SERIF = "'DM Serif Display', Georgia, serif", SANS = "'DM Sans', sans-serif";
  const ALL = 'Meus momentos', WAYS = { 'car': 'Carro', 'bus': 'Ônibus', 'train-front': 'Trem', 'plane': 'Avião', 'ship': 'Navio' };
  /* ---- The plan: what happens and when ---- */
  const km = (a, b) => { const rad = Math.PI / 180, h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  const NEAR = 12, sail = /cruzeiro|navio|barco|veleiro|\bmsc\b/i;
  const placed = journey => journey.locations.filter(stop => Number.isFinite(stop.lat) && Number.isFinite(stop.lng) && (stop.lat || stop.lng));
  /* The moments do not say how one went; it starts with a guess that the person can change. */
  function guess(from, to, journey, index) {
    if (index > 0 && sail.test([journey.name, ...journey.tags].join(' '))) return 'ship';
    if (km(from, to) > 600) return 'plane';
    return index > 0 && !isBrazilCountry(to.country) ? 'train-front' : 'car';
  }
  function plan(journeys, home, chosen = {}) {
    const list = journeys.filter(journey => journey.startDate && placed(journey).length).sort((a, b) => a.startDate.localeCompare(b.startDate)), steps = [], rides = [];
    const away = place => km(place, home) > NEAR;
    let here = home, last = 'car';
    list.forEach((journey, at) => {
      const stops = placed(journey), first = here;
      stops.forEach((stop, index) => {
        if (km(here, stop) > NEAR) {
          const id = `${journey.id}|${index}`, way = WAYS[chosen[id]] ? chosen[id] : guess(here, stop, journey, index);
          rides.push({ id, way, city: stop.city, journey }); steps.push({ kind: 'go', from: here, to: stop, way, journey, at }); last = way;
        }
        here = stop;
        if (!stop.connection) steps.push({ kind: 'stay', to: stop, journey, at });
      });
      const next = list[at + 1], end = journey.endDate || journey.startDate, soon = next && (Date.parse(next.startDate) - Date.parse(end)) / 864e5 <= 2 && km(here, placed(next)[0]) > NEAR && away(placed(next)[0]);
      if (!away(here)) here = home;
      else if (!soon) { steps.push({ kind: 'back', from: here, to: home, way: stops.length === 1 && first === home ? last : guess(here, home, journey, 0), journey, at }); here = home; }
    });
    // Few moments go calmly; many go faster, so the video never gets longer than a minute.
    const weigh = step => step.kind === 'stay' ? .95 : Math.min(2.3, 1.05 + .25 * Math.log2(1 + km(step.from, step.to) / 200)) * (step.kind === 'back' ? .55 : 1);
    const total = steps.reduce((sum, step) => sum + weigh(step), 0), pace = Math.min(1.3, 50 / total);
    let time = 1.9, far = 0;
    steps.forEach(step => { step.start = time; step.time = weigh(step) * pace; time += step.time; step.before = far; step.km = step.from ? km(step.from, step.to) : 0; far += step.km; });
    const cities = new Set(list.flatMap(placed).map(stop => `${countryIso(stop.country)}|${stop.region}|${cityKey(stop.city)}`)), ufs = new Set(list.flatMap(placed).filter(stop => isBrazilCountry(stop.country)).map(stop => stop.region)), abroad = new Set(list.flatMap(placed).filter(stop => !isBrazilCountry(stop.country)).map(stop => countryIso(stop.country)));
    return { list, steps, rides, home, end: time, length: time + 4.2, km: far, cities: cities.size, ufs: ufs.size, countries: abroad.size };
  }
  /* ---- The map ---- */
  const put = place => ({ x: place.lng, y: -Math.log(Math.tan(Math.PI / 4 + Math.max(-80, Math.min(80, place.lat)) * Math.PI / 360)) * 180 / Math.PI });
  const placeOf = stop => isBrazilCountry(stop.country) ? `BR-${stop.region}` : countryIso(stop.country);
  let ground = null;
  function terrain(shapes) {
    ground ??= shapes.filter(shape => shape.place !== 'AQ').map(shape => {
      // Lighter copies for when the map is seen from farther.
      const fine = new Path2D(), box = [1e9, 1e9, -1e9, -1e9];
      const lighter = [[.02, .08], [.12, .4]].map(([gap, least]) => ({ path: new Path2D(), gap, least, x: 1e9, y: 1e9 }));
      shape.rings.forEach(({ points }) => {
        const wide = Math.max(...points.filter((_, i) => i % 2 === 0)) - Math.min(...points.filter((_, i) => i % 2 === 0));
        for (let i = 0; i < points.length; i += 2) {
          const { x, y } = put({ lng: points[i], lat: points[i + 1] });
          fine[i ? 'lineTo' : 'moveTo'](x, y);
          lighter.forEach(copy => { if (wide > copy.least && (!i || Math.hypot(x - copy.x, y - copy.y) > copy.gap)) { copy.path[i ? 'lineTo' : 'moveTo'](x, y); copy.x = x; copy.y = y; } });
          box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
        }
        fine.closePath(); lighter.forEach(copy => { if (wide > copy.least) copy.path.closePath(); });
      });
      return { place: shape.place, fine, middle: lighter[0].path, rough: lighter[1].path, box };
    });
    return ground;
  }
  const bezier = ({ a, c, b }, t) => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
  /* A plane makes a tall curve, a car a short one, and a ship looks for the side with the least land. */
  function curve(step, land, pen) {
    const a = put(step.from), b = put(step.to), bend = size => ({ a, b, c: { x: (a.x + b.x) / 2 + (b.y - a.y) * size, y: (a.y + b.y) / 2 - (b.x - a.x) * size } });
    if (step.way !== 'ship') { const size = step.way === 'plane' ? .24 : .1; return bend(b.x >= a.x ? size : -size); }
    const dry = path => { let on = 0; for (let i = 2; i < 23; i++) { const point = bezier(path, i / 24); if (land.some(({ fine, box }) => point.x > box[0] && point.x < box[2] && point.y > box[1] && point.y < box[3] && pen.isPointInPath(fine, point.x, point.y))) on++; } return on; };
    return [.12, -.12, .3, -.3, .5, -.5, .75, -.75, 1, -1].map(bend).map(path => ({ path, on: dry(path) })).reduce((best, one) => one.on < best.on ? one : best).path;
  }
  function frameOf(points, least = 2.6) {
    const xs = points.map(point => point.x), ys = points.map(point => point.y), west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...ys), south = Math.max(...ys);
    return { x: (west + east) / 2, y: (north + south) / 2, scale: Math.min(700 / Math.max(east - west, least), 620 / Math.max(south - north, least * .8)) };
  }
  /* ---- The vehicles, all looking to the right, about 200 px long ---- */
  const outline = (pen, path, fill, wide = 16) => { pen.lineJoin = 'round'; pen.strokeStyle = '#fff'; pen.lineWidth = wide; pen.stroke(path); pen.fillStyle = fill; pen.fill(path); };
  const box = (x, y, w, h, r) => { const path = new Path2D(); path.roundRect(x, y, w, h, r); return path; };
  const round = (x, y, r) => { const path = new Path2D(); path.arc(x, y, r, 0, 7); return path; };
  const part = (pen, fill, ...paths) => { pen.fillStyle = fill; paths.forEach(path => pen.fill(path)); };
  const wheels = (pen, time, y, ...xs) => xs.forEach(x => { part(pen, NAVY, round(x, y, 19)); part(pen, '#dfe9f0', round(x, y, 8)); pen.strokeStyle = NAVY; pen.lineWidth = 3; pen.save(); pen.translate(x, y); pen.rotate(time * 9); pen.beginPath(); pen.moveTo(-8, 0); pen.lineTo(8, 0); pen.stroke(); pen.restore(); });
  const VEHICLES = {
    car(pen, time) {
      const body = new Path2D('M-100 12Q-100 -16 -72 -19L-52 -22L-28 -56Q-23 -63 -13 -63H28Q38 -63 45 -55L70 -22Q100 -18 100 6V22Q100 32 90 32H-90Q-100 32 -100 22Z');
      outline(pen, body, ORANGE); part(pen, '#d9eef8', new Path2D('M-34 -22L-15 -48H2V-22Z'), new Path2D('M14 -22V-48H29L49 -22Z')); part(pen, '#ffe3a8', box(88, -8, 12, 14, 5)); part(pen, '#b0390d', box(-100, -6, 10, 16, 4)); wheels(pen, time, 32, -56, 58);
    },
    bus(pen, time) {
      outline(pen, box(-120, -66, 240, 100, 20), ORANGE); part(pen, '#d9eef8', ...[-104, -62, -20, 22].map(x => box(x, -50, 34, 34, 6)), box(66, -50, 44, 44, 8)); part(pen, '#fff', box(-120, 0, 240, 8, 0)); part(pen, '#ffe3a8', box(108, 12, 12, 12, 4)); wheels(pen, time, 34, -70, 72);
    },
    'train-front'(pen, time) {
      const body = new Path2D('M-150 -56H66Q132 -50 150 14Q152 32 134 32H-150Z');
      outline(pen, body, ORANGE); part(pen, '#d9eef8', ...[-134, -90, -46, -2].map(x => box(x, -40, 32, 28, 6)), new Path2D('M52 -40H74Q104 -34 118 -10H52Z')); part(pen, '#fff', box(-150, 4, 290, 8, 0)); wheels(pen, time, 34, -112, -66, 40, 86);
    },
    plane(pen) {
      // Seen from above; it turns with the way.
      outline(pen, new Path2D('M18 -14L-34 -104Q-38 -110 -46 -110H-60L-30 -14ZM18 14L-34 104Q-38 110 -46 110H-60L-30 14ZM-78 -10L-106 -46H-120L-108 -8ZM-78 10L-106 46H-120L-108 8Z'), ORANGE);
      outline(pen, new Path2D('M-112 0Q-112 -13 -92 -15L64 -19Q104 -17 118 0Q104 17 64 19L-92 15Q-112 13 -112 0Z'), '#fff', 10); pen.strokeStyle = NAVY; pen.lineWidth = 4; pen.stroke(new Path2D('M-112 0Q-112 -13 -92 -15L64 -19Q104 -17 118 0Q104 17 64 19L-92 15Q-112 13 -112 0Z')); part(pen, NAVY, new Path2D('M80 -12Q98 -9 104 0Q98 9 80 12Q86 0 80 -12Z'));
    },
    ship(pen, time) {
      pen.save(); pen.rotate(Math.sin(time * 2.4) * .035);
      outline(pen, new Path2D('M-128 4H140L112 46Q108 52 100 52H-98Q-106 52 -109 45Z'), NAVY); outline(pen, new Path2D('M-104 4V-28H-84V-56H44V-28H84L96 4Z'), '#fff', 8);
      part(pen, ORANGE, new Path2D('M-46 -56L-40 -94H-14L-10 -56Z')); part(pen, BLUE, ...[-88, -62, -36, -10, 16, 42, 66].map(x => box(x, -18, 14, 12, 4)), ...[-68, -42, -16, 10].map(x => box(x, -46, 14, 11, 4))); part(pen, ORANGE, new Path2D('M-122 14H134L128 24H-118Z')); pen.restore();
      pen.strokeStyle = '#fff'; pen.lineWidth = 9; pen.lineCap = 'round'; pen.beginPath(); for (let x = -132; x <= 132; x += 4) pen[x === -132 ? 'moveTo' : 'lineTo'](x, 56 + Math.sin(x / 15 + time * 5) * 6); pen.stroke();
    }
  };
  /* ---- One frame ---- */
  const soft = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, clip = t => Math.max(0, Math.min(1, t)), number = value => Math.round(value).toLocaleString('pt-BR');
  function write(pen, text, x, y, { size = 40, font = SANS, weight = 700, fill = NAVY, align = 'left', halo = 0, max = 0 } = {}) {
    do pen.font = `${font === SERIF ? 400 : weight} ${size}px ${font}`; while (max && pen.measureText(text).width > max && (size -= 2) > 24);
    pen.textAlign = align; pen.textBaseline = 'alphabetic';
    if (halo) { pen.lineJoin = 'round'; pen.strokeStyle = 'rgba(255, 255, 255, .92)'; pen.lineWidth = halo; pen.strokeText(text, x, y); }
    pen.fillStyle = fill; pen.fillText(text, x, y);
  }
  function film(canvas, script, title, shapes) {
    const pen = canvas.getContext('2d', { alpha: false }), land = terrain(shapes), { steps, home, list } = script, homeAt = put(home), years = [...new Set(list.map(journey => journey.startDate.slice(0, 4)))];
    pen.setTransform(1, 0, 0, 1, 0, 0);
    steps.forEach(step => { if (step.from) { step.path = curve(step, land, pen); step.view = frameOf([0, .25, .5, .75, 1].map(t => bezier(step.path, t))); } });
    steps.forEach((step, index) => { step.view ??= steps[index - 1]?.view || frameOf([put(step.to)], 5); });
    const all = frameOf([homeAt, ...steps.flatMap(step => step.path ? [0, .5, 1].map(t => bezier(step.path, t)) : [put(step.to)])], 5);
    let camera = null, before = 0, still = null;
    const lead = steps[0]?.view || all;
    function look(time) {
      // It looks a little ahead, to be there when the vehicle leaves.
      const step = steps.findLast(one => time + .4 >= one.start), goal = time >= script.end ? all : step?.view || lead;
      if (!camera || time < before) camera = { ...(step ? goal : { ...lead, scale: lead.scale * .55 }) };
      // The camera runs after its goal, quicker when the video is quick.
      const pull = 1 - Math.exp(-Math.min(time - before, .1) * 4.4); before = time;
      camera.x += (goal.x - camera.x) * pull; camera.y += (goal.y - camera.y) * pull; camera.scale *= (goal.scale / camera.scale) ** pull;
    }
    return time => {
      const over = time - script.end > 1.6;
      if (over && still) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.drawImage(still, 0, 0); overlay(time); return; }
      look(time);
      const { x: cx, y: cy, scale } = camera, midX = W / 2, midY = 840, at = point => ({ x: midX + (point.x - cx) * scale, y: midY + (point.y - cy) * scale });
      const view = [cx - midX / scale, cy - midY / scale, cx + midX / scale, cy + (H - midY) / scale], done = steps.filter(step => step.start + step.time <= time), now = steps.find(step => time >= step.start && time < step.start + step.time);
      const lit = new Set(steps.filter(step => step.kind === 'stay' && step.start <= time).map(step => placeOf(step.to)));
      pen.setTransform(1, 0, 0, 1, 0, 0); pen.fillStyle = '#c9e8f2'; pen.fillRect(0, 0, W, H);
      pen.setTransform(scale, 0, 0, scale, midX - cx * scale, midY - cy * scale);
      const shown = land.filter(({ box: [a, b, c, d] }) => c > view[0] && a < view[2] && d > view[1] && b < view[3]), kind = scale < 26 ? 'rough' : scale < 130 ? 'middle' : 'fine';
      pen.lineJoin = 'round'; pen.strokeStyle = '#e0f4f9'; pen.lineWidth = 26 / scale; shown.forEach(shape => pen.stroke(shape[kind]));
      shown.forEach(shape => { pen.fillStyle = lit.has(shape.place) ? '#8dbfde' : shape.place.startsWith('BR-') ? '#f7f5ef' : '#edebe3'; pen.fill(shape[kind]); });
      pen.strokeStyle = '#cfcbbf'; pen.lineWidth = 2 / scale; shown.forEach(shape => pen.stroke(shape[kind]));
      pen.setTransform(1, 0, 0, 1, 0, 0);
      // The ways already done, each drawn once.
      const trail = (path, to = 1) => { pen.beginPath(); for (let i = 0; i <= 40; i++) { const point = at(bezier(path, i / 40 * to)); pen[i ? 'lineTo' : 'moveTo'](point.x, point.y); } pen.stroke(); }, drawn = new Set();
      pen.lineCap = 'round'; pen.strokeStyle = 'rgba(10, 47, 76, .5)'; pen.lineWidth = 6;
      done.filter(step => step.kind === 'go').forEach(step => { const id = `${step.from.lat.toFixed(1)},${step.from.lng.toFixed(1)},${step.to.lat.toFixed(1)},${step.to.lng.toFixed(1)}`; if (!drawn.has(id)) { drawn.add(id); trail(step.path); } });
      const pace = now ? soft(clip((time - now.start) / now.time)) : 0;
      if (now?.path) { pen.strokeStyle = '#fff'; pen.lineWidth = 18; trail(now.path, pace); pen.strokeStyle = ORANGE; pen.lineWidth = 10; if (now.way === 'plane') pen.setLineDash([26, 20]); trail(now.path, pace); pen.setLineDash([]); }
      // The cities, with how many times.
      const been = new Map();
      steps.filter(step => step.kind === 'stay' && step.start <= time).forEach(step => { const key = `${step.to.lat.toFixed(2)},${step.to.lng.toFixed(2)}`; if (!been.has(key)) been.set(key, { stop: step.to, times: 0, last: 0 }); const city = been.get(key); city.times += 1; city.last = step.start; });
      been.forEach(({ stop, times, last }) => { if (km(stop, home) <= NEAR) return; const point = at(put(stop)), pop = 1 + .5 * Math.max(0, 1 - (time - last) / .45), size = (times > 1 ? 25 : 15) * pop; part(pen, '#fff', round(point.x, point.y, size + 6)); part(pen, BLUE, round(point.x, point.y, size)); if (times > 1) write(pen, String(times), point.x, point.y + 11, { size: 31, fill: '#fff', align: 'center' }); });
      const house = at(homeAt); part(pen, '#fff', round(house.x, house.y, 33)); part(pen, NAVY, round(house.x, house.y, 27)); part(pen, '#fff', new Path2D(`M${house.x - 16} ${house.y - 1}L${house.x} ${house.y - 16}L${house.x + 16} ${house.y - 1}H${house.x + 11}V${house.y + 13}H${house.x - 11}V${house.y - 1}Z`));
      if (now) { const ends = now.kind === 'go' ? [now.from, now.to] : [now.to]; ends.forEach(place => { const point = at(put(place)); write(pen, place.city, Math.max(150, Math.min(W - 150, point.x)), point.y + 82, { size: 40, align: 'center', halo: 12 }); }); }
      if (now?.path) {
        const point = at(bezier(now.path, pace)), ahead = at(bezier(now.path, Math.min(1, pace + .01))), behind = at(bezier(now.path, Math.max(0, pace - .01))), left = ahead.x < behind.x, plane = now.way === 'plane', high = plane ? Math.sin(Math.PI * pace) : 0, size = plane ? .72 + high * .5 : .95;
        if (plane) { pen.save(); pen.translate(point.x + high * 26, point.y + high * 60); pen.rotate(Math.atan2(ahead.y - behind.y, ahead.x - behind.x)); pen.scale(size * .9, size * .9); pen.globalAlpha = .16; part(pen, NAVY, new Path2D('M118 0Q104 -17 64 -19L18 -14L-34 -104H-60L-30 -14L-108 -8V8L-30 14L-60 104H-34L18 14L64 19Q104 17 118 0Z')); pen.restore(); }
        pen.save(); pen.translate(point.x, point.y - (plane ? 0 : 36 + Math.abs(Math.sin(time * 13)) * (now.way === 'ship' ? 0 : 4)));
        if (plane) pen.rotate(Math.atan2(ahead.y - behind.y, ahead.x - behind.x)); else if (left) pen.scale(-1, 1);
        pen.scale(size, size); VEHICLES[now.way](pen, time); pen.restore();
      }
      if (over) { still = Object.assign(document.createElement('canvas'), { width: W, height: H }); still.getContext('2d').drawImage(canvas, 0, 0); }
      overlay(time, now, done);
    };
    function overlay(time, now, done = []) {
      const step = now || done.at(-1), journey = step?.journey, out = time - script.end;
      if (journey && out < 0) {
        const shade = pen.createLinearGradient(0, 0, 0, 470); shade.addColorStop(0, 'rgba(255, 255, 255, .82)'); shade.addColorStop(1, 'rgba(255, 255, 255, 0)'); pen.fillStyle = shade; pen.fillRect(0, 0, W, 470);
        write(pen, journey.startDate.slice(0, 4), 80, 330, { size: 150, font: SERIF });
        write(pen, `${number(step.before + step.km * (now ? soft(clip((time - now.start) / now.time)) : 1))} km`, W - 80, 268, { size: 50, align: 'right' }); write(pen, `${step.at + 1} de ${list.length}`, W - 80, 328, { size: 40, weight: 500, align: 'right' });
        // The card of the moment stays until the next one starts.
        const first = steps.find(one => one.journey === journey), rise = 1 - (1 - clip((time - first.start) / .4)) ** 3, top = 1360 + (1 - rise) * 60, stop = step.kind === 'back' ? placed(journey).at(-1) : step.to;
        pen.globalAlpha = rise; pen.save(); pen.shadowColor = 'rgba(10, 47, 76, .22)'; pen.shadowBlur = 44; pen.shadowOffsetY = 14; part(pen, '#fff', box(70, top, W - 140, 220, 36)); pen.restore();
        write(pen, journey.name, 120, top + 98, { size: 66, font: SERIF, max: W - 240 }); write(pen, `${[stop.city, isBrazilCountry(stop.country) ? stop.region : stop.country].filter(Boolean).join(', ')}, ${formatDateRange(journey.startDate, journey.endDate)}`, 120, top + 164, { size: 38, weight: 500, fill: '#51697d', max: W - 240 }); pen.globalAlpha = 1;
      }
      const panel = open => { const point = homeAt, x = W / 2 + (point.x - camera.x) * camera.scale, y = 840 + (point.y - camera.y) * camera.scale; pen.save(); pen.beginPath(); pen.rect(0, 0, W, H); if (open > 0) { pen.moveTo(x + open * 2300, y); pen.arc(x, y, open * 2300, 0, 2 * Math.PI); } pen.fillStyle = NAVY; pen.fill('evenodd'); pen.restore(); };
      if (time < 1.9) { panel(clip((time - 1.15) / .75) ** 2); const fade = 1 - clip((time - 1.1) / .3); if (fade) { pen.globalAlpha = fade; if (years.length > 1) { write(pen, 'Meus momentos', W / 2, 960, { size: 150, font: SERIF, fill: '#fff', align: 'center' }); write(pen, `${years[0]} a ${years.at(-1)}`, W / 2, 1070, { size: 62, fill: '#d9eef8', weight: 500, align: 'center' }); } else { write(pen, 'Meus momentos', W / 2, 800, { size: 62, fill: '#d9eef8', weight: 500, align: 'center' }); write(pen, title, W / 2, 1070, { size: 330, font: SERIF, fill: '#fff', align: 'center' }); } pen.globalAlpha = 1; } }
      if (out > .9) {
        const open = clip((out - .9) / .5), lines = [[number(list.length), list.length === 1 ? 'momento' : 'momentos'], [number(script.cities), script.cities === 1 ? 'cidade' : 'cidades'], script.countries ? [number(script.countries + (script.ufs ? 1 : 0)), 'países'] : [number(script.ufs), script.ufs === 1 ? 'UF' : 'UFs'], [number(script.km), 'km']];
        pen.globalAlpha = open; pen.fillStyle = 'rgba(10, 47, 76, .9)'; pen.fillRect(0, 0, W, H); write(pen, title, W / 2, 470, { size: 130, font: SERIF, fill: '#fff', align: 'center', max: W - 160 });
        lines.forEach(([value, word], index) => { const show = clip((out - 1.2 - index * .22) / .4); pen.globalAlpha = show; write(pen, value, 520, 720 + index * 200, { size: 150, font: SERIF, fill: '#fff', align: 'right', max: 440 }); write(pen, word, 560, 720 + index * 200, { size: 58, weight: 500, fill: '#d9eef8' }); });
        pen.globalAlpha = clip((out - 2.2) / .4); write(pen, 'TravelHub Friends', W / 2, 1620, { size: 44, fill: '#ffb27d', align: 'center' }); pen.globalAlpha = 1;
      }
    }
  }
  /* ---- The window ---- */
  const saved = () => Cache.read('video') || {};
  const keep = change => Cache.write('video', { ...saved(), ...change });
  let dialog = null, shapes = null, journeys = [], title = '', home = null, script = null, result = null, job = 0;
  const find = selector => dialog.querySelector(selector);
  /* Starts from the city of the profile; without it, the person says it. */
  async function startingPoint() {
    if (saved().home) return saved().home;
    const written = cityKey(String(Social.city()).split(/[,/(]|\s-\s/)[0]);
    if (!written) return null;
    const visited = Journeys.records().flatMap(placed).find(stop => cityKey(stop.city) === written);
    if (visited) return { city: visited.city, region: visited.region, country: visited.country, lat: visited.lat, lng: visited.lng };
    const places = await loadCountryCities('BR');
    const found = (places?.states || []).flatMap(uf => uf.cities).filter(city => cityKey(city.name) === written), uf = String(Social.city()).match(/\b([A-Z]{2})\b/)?.[1], city = found.find(item => item.stateCode === uf) || (found.length === 1 ? found[0] : null);
    return city ? { city: city.name, region: city.stateCode, country: 'Brasil', lat: city.lat, lng: city.lng } : null;
  }
  function build() {
    dialog = Object.assign(document.createElement('dialog'), { className: 'video-box' });
    dialog.setAttribute('aria-labelledby', 'video-title');
    document.body.appendChild(dialog);
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { if (!job || result) dialog.close(); return; }
      const target = event.target.closest('[data-video]'), action = target?.dataset.video;
      if (action === 'close') dialog.close();
      if (action === 'home') CityPicker.open({ title: 'De onde você sai', trigger: target, onPick: place => { if (!Number.isFinite(place.lat)) { showToast('Escolha uma cidade da lista, para eu saber onde ela fica.', 'error'); return; } home = place; keep({ home }); settle(); } });
      if (action === 'way') { keep({ ways: { ...saved().ways, [target.dataset.id]: target.dataset.value } }); const top = find('.video-ways').scrollTop; settle(); find('.video-ways').scrollTop = top; find(`[data-id="${CSS.escape(target.dataset.id)}"][data-value="${target.dataset.value}"]`)?.focus({ preventScroll: true }); }
      if (action === 'make') make();
      if (action === 'again') { drop(); settle(); }
      if (action === 'share') navigator.share({ files: [result.file] }).catch(error => { if (error.name !== 'AbortError') showToast('Não consegui abrir o compartilhar. Baixe o vídeo e envie pelo aplicativo.', 'error'); });
    });
    dialog.addEventListener('close', () => { drop(); dialog.innerHTML = ''; });
  }
  function drop() { job += 1; if (result) URL.revokeObjectURL(result.url); result = null; }
  const draw = (stage, side) => { dialog.innerHTML = `<div class="video-stage">${stage}</div><div class="video-side"><header><h2 id="video-title">Vídeo de ${escapeHtml(title === ALL ? 'todos os anos' : title)}</h2><button type="button" class="icon-button" data-video="close" aria-label="Fechar">${icon('x')}</button></header>${side}</div>`; refreshIcons(); };
  const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
  function settle() {
    script = home && plan(journeys, home, saved().ways);
    const leaving = `<button type="button" class="row video-home" data-video="home">${tile(icon('house'))}<span class="row-text"><small>Saindo de</small><strong>${home ? escapeHtml(home.city) : 'Escolher cidade'}</strong></span><span class="row-end">${icon('chevron-right')}</span></button>`;
    const line = ride => `<li><span class="row-text"><strong>${escapeHtml(ride.city)}</strong><small>${escapeHtml(ride.journey.name)}</small></span><span class="video-way" role="group" aria-label="Como foi para ${escapeHtml(ride.city)}">${Object.entries(WAYS).map(([value, word]) => `<button type="button" data-video="way" data-id="${escapeHtml(ride.id)}" data-value="${value}" aria-pressed="${value === ride.way}" aria-label="${word}" data-tip="${word}">${icon(value)}</button>`).join('')}</span></li>`;
    draw(`<canvas width="${W}" height="${H}"></canvas>`, `${leaving}${script?.rides.length ? `<h3>Como você foi</h3><ul class="video-ways">${script.rides.map(line).join('')}</ul>` : '<div class="video-ways"></div>'}<footer><button type="button" class="button" data-video="make"${script ? '' : ' disabled'}>${icon('clapperboard')}Gerar vídeo</button><p>${script ? `Dura ${clock(script.length)} e leva o mesmo tempo para gravar` : 'Escolha de onde você sai'}</p></footer>`);
    if (script && shapes?.length) film(find('canvas'), script, title, shapes)(Math.min(script.end - .1, (script.steps[0]?.start || 0) + (script.steps[0]?.time || 1) * .55));
  }
  const format = () => ['video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(type => window.MediaRecorder?.isTypeSupported(type));
  function make() {
    const type = format(), canvas0 = find('canvas');
    if (!type || !canvas0.captureStream) { showToast('Este navegador não grava vídeo. Tente no Chrome, no Edge ou no Safari atualizado.', 'error'); return; }
    const mine = ++job, chunks = [];
    draw(`<canvas width="${W}" height="${H}"></canvas>`, `<div class="video-wait"><p>Gravando. Deixe esta tela aberta.</p><div class="progress" role="progressbar" aria-label="Gravação" aria-valuemin="0" aria-valuemax="100"><i></i></div><p class="video-left"></p></div><footer><button type="button" class="button outlined" data-video="again">Cancelar</button></footer>`);
    const canvas = find('canvas'), frame = film(canvas, script, title, shapes), stream = canvas.captureStream(30), recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9e6 });
    let time = 0, last = 0, told = -1;
    const stop = () => stream.getTracks().forEach(track => track.stop());
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { if (mine !== job) return; stop(); drop(); settle(); showToast('A gravação parou no meio. Tente de novo.', 'error'); };
    recorder.onstop = () => {
      stop();
      if (mine !== job) return;
      const plain = type.split(';')[0], blob = new Blob(chunks, { type: plain }), name = `travelhub-${cityKey(title).replace(/[^a-z0-9]+/g, '-') || 'video'}.${plain.endsWith('mp4') ? 'mp4' : 'webm'}`;
      result = { url: URL.createObjectURL(blob), file: new File([blob], name, { type: plain }) };
      draw(`<video src="${result.url}" controls playsinline autoplay muted loop></video>`, `<div class="video-wait"><p>Pronto. O vídeo está neste aparelho.</p></div><footer><a class="button" href="${result.url}" download="${name}">${icon('download')}Baixar vídeo</a>${navigator.canShare?.({ files: [result.file] }) ? `<button type="button" class="button outlined" data-video="share">${icon('share-2')}Compartilhar</button>` : ''}<button type="button" class="link" data-video="again">Mudar e gerar de novo</button></footer>`);
    };
    frame(0); recorder.start(1000);
    const step = now => {
      if (mine !== job) { if (recorder.state !== 'inactive') recorder.stop(); return; }
      // With the page hidden the browser stops drawing; the recording waits with it.
      const gap = last ? (now - last) / 1000 : 0; last = now; time += gap > .4 ? 0 : gap;
      frame(Math.min(time, script.length));
      const share = Math.floor(time / script.length * 100);
      if (share !== told) { told = share; find('.progress i').style.width = `${share}%`; find('.progress').setAttribute('aria-valuenow', share); find('.video-left').textContent = `Faltam ${clock(Math.max(0, script.length - time))}`; }
      if (time < script.length) requestAnimationFrame(step); else recorder.stop();
    };
    const hidden = () => { if (mine !== job || recorder.state === 'inactive') { document.removeEventListener('visibilitychange', hidden); return; } if (document.hidden && recorder.state === 'recording') recorder.pause(); else if (!document.hidden && recorder.state === 'paused') { last = 0; recorder.resume(); } };
    document.addEventListener('visibilitychange', hidden);
    requestAnimationFrame(step);
  }
  return {
    plan, km, film,
    async open(list, name = ALL) {
      if (!dialog) build();
      journeys = list; title = name; home = null;
      draw('', '<p class="empty">Carregando…</p>'); dialog.showModal();
      const mine = ++job;
      [shapes, home] = await Promise.all([Cover.load(), startingPoint(), document.fonts?.load(`400 60px ${SERIF}`), document.fonts?.load(`700 40px ${SANS}`), document.fonts?.load(`500 40px ${SANS}`)]);
      if (mine !== job || !dialog.open) return;
      if (!shapes.length) { dialog.close(); showToast('Não consegui carregar o mapa. Confira a conexão e tente de novo.', 'error'); return; }
      settle();
    }
  };
})();
if (typeof module !== 'undefined') module.exports = { TripVideo };
