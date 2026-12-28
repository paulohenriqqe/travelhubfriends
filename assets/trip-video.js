/* The video of the moments: a globe with satellite pictures, a lit line for each stretch, the vehicle that was used and the
   distance adding up. "plan" says what happens and when; "film" draws one instant of it. */
const TripVideo = (() => {
  const W = 1080, H = 1920, LIT = '#ff8a3d', SERIF = "'DM Serif Display', Georgia, serif", SANS = "'DM Sans', sans-serif";
  /* The two ends of a stretch, always in the same order: going and coming back are the same road. */
  const ends = ({ from, to }) => from.lat < to.lat || from.lat === to.lat && from.lng <= to.lng ? [from, to] : [to, from];
  /* ---- The plan ---- */
  function plan(journeys, home, { brief = false } = {}) {
    const list = journeys.filter(journey => journey.startDate && Ways.stopsOf(journey).length).sort((a, b) => a.startDate.localeCompare(b.startDate) || (a.endDate || '').localeCompare(b.endDate || '')), steps = [];
    let here = null;
    const baseOf = new Map(list.map(journey => [journey, Ways.baseOf(journey, list, home)]));
    list.forEach((journey, at) => {
      const next = list[at + 1], end = journey.endDate || journey.startDate, last = Ways.stopsOf(journey).at(-1);
      // Without a word about it, moments one after the other are one trip.
      const soon = !Ways.said(journey) && next && !Ways.said(next) && (Date.parse(next.startDate) - Date.parse(end)) / 864e5 <= 2 && Ways.flat(last, Ways.stopsOf(next)[0]) > Ways.NEAR && Ways.flat(last, baseOf.get(journey)) > Ways.NEAR;
      let legs = Ways.chain(journey, baseOf.get(journey), { back: !soon, from: steps.at(-1)?.open ? here : null });
      // In the video of all the years the stops on the way are left out: the longest stretch says the vehicle. A ship still leaves from its port.
      if (brief) legs = legs.reduce((kept, leg) => { const held = kept.at(-1); if (held && !held.stop && held.turn === leg.turn && (held.way === 'ship') === (leg.way === 'ship')) kept[kept.length - 1] = { ...leg, from: held.from, way: Ways.flat(held.from, held.to) > Ways.flat(leg.from, leg.to) ? held.way : leg.way }; else kept.push(leg); return kept; }, []);
      const stay = id => { const stop = Ways.stopsOf(journey).find(one => one.id === id); if (stop && !stop.connection) steps.push({ kind: 'stay', to: stop, journey, at }); };
      const reached = new Set();
      if (!legs.some(leg => leg.stop)) stay(Ways.stopsOf(journey)[0].id);
      legs.forEach(leg => { steps.push({ kind: 'go', ...leg, journey, at }); here = leg.to; if (leg.stop && !reached.has(leg.stop)) { reached.add(leg.stop); stay(leg.stop); } });
      if (steps.length) steps.at(-1).open = soon;
    });
    // The same city written with two positions is one point: the lines meet there.
    const known = [], snap = place => { const held = known.find(one => { const away = Ways.flat(one, place); return away < 3 || away < 40 && cityKey(one.city) === cityKey(place.city); }); if (!held) known.push(place); return held ? { ...place, lat: held.lat, lng: held.lng } : place; };
    steps.forEach(step => { if (step.from) step.from = snap(step.from); step.to = snap(step.to); });
    const met = new Set(), pair = leg => ends(leg).map(({ lat, lng }) => `${lat},${lng}`).join('|');
    const weigh = step => { if (step.kind === 'stay') return .75; const again = met.has(pair(step)); met.add(pair(step)); return (.95 + .33 * Math.log2(1 + Ways.flat(step.from, step.to) / 150)) * (again ? .72 : 1) * (step.turn === 'back' && brief ? .7 : 1); };
    const weights = steps.map(weigh), total = weights.reduce((sum, weight) => sum + weight, 0), pace = Math.min(1.15, 66 / total);
    let time = 3.2, far = 0;
    steps.forEach((step, index) => { step.start = time; step.time = weights[index] * pace; time += step.time; step.before = far; step.km = step.from ? Ways.km(step.from, step.to, step.way) : 0; far += step.km; });
    const stops = list.flatMap(Ways.stopsOf), brazil = stops.filter(stop => isBrazilCountry(stop.country)), rides = way => steps.filter(step => step.way === way).length;
    return { list, steps, home: steps.find(step => step.from)?.from || home, end: time, length: time + 5.4, km: far, cities: new Set(stops.map(stop => `${countryIso(stop.country)}|${stop.region}|${cityKey(stop.city)}`)).size, ufs: new Set(brazil.map(stop => stop.region)).size, countries: new Set(stops.map(stop => countryIso(stop.country))).size, rides: Object.keys(Ways.KINDS).map(way => [way, rides(way)]).filter(([, count]) => count) };
  }
  /* ---- The borders, drawn once over each piece of satellite map ---- */
  let ground = null;
  function borders(shapes) {
    ground ??= shapes.map(shape => ({ brazil: shape.place.startsWith('BR-'), rings: shape.rings.filter(ring => ring.points.length > 16).map(({ points }) => { const path = new Path2D(), box = [9, 9, -9, -9]; for (let i = 0; i < points.length; i += 2) { const [u, v] = Globe.toMap({ lng: points[i], lat: points[i + 1] }); path[i ? 'lineTo' : 'moveTo'](u, v); box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v); } path.closePath(); return { path, box }; }) }));
    return (pen, piece, size) => {
      const n = 2 ** piece.z * size; pen.save(); pen.setTransform(n, 0, 0, n, -piece.x0 * size, -piece.y0 * size); pen.lineJoin = 'round';
      const view = [piece.x0 * size / n, piece.y0 * size / n, piece.x1 * size / n, piece.y1 * size / n];
      ground.forEach(({ brazil, rings }) => { pen.strokeStyle = brazil ? 'rgba(255, 255, 255, .3)' : 'rgba(255, 255, 255, .42)'; pen.lineWidth = (piece.z < 5 ? .8 : 1.1) / n; if (brazil && piece.z < 4) return; rings.forEach(({ path, box }) => { if (box[2] > view[0] && box[0] < view[2] && box[3] > view[1] && box[1] < view[3]) pen.stroke(path); }); });
      pen.restore();
    };
  }
  /* ---- The vehicles, seen from above, looking to the right ---- */
  const box = (x, y, w, h, r) => { const path = new Path2D(); path.roundRect(x, y, w, h, r); return path; };
  const fill = (pen, colour, ...paths) => { pen.fillStyle = colour; paths.forEach(path => pen.fill(path)); };
  const VEHICLES = {
    plane(pen) {
      fill(pen, '#dfe6ec', new Path2D('M16 -11L-30 -92Q-34 -97 -42 -97H-54L-26 -11ZM16 11L-30 92Q-34 97 -42 97H-54L-26 11ZM-66 -8L-90 -40H-102L-92 -6ZM-66 8L-90 40H-102L-92 6Z')); fill(pen, '#fff', new Path2D('M-98 0Q-98 -11 -80 -13L56 -15Q92 -13 104 0Q92 13 56 15L-80 13Q-98 11 -98 0Z')); fill(pen, '#33475b', new Path2D('M72 -9Q86 -7 92 0Q86 7 72 9Q77 0 72 -9Z')); fill(pen, LIT, new Path2D('M-98 -2.5H-62V2.5H-98Z')); fill(pen, '#aab7c4', box(-14, -46, 22, 9, 4), box(-14, 37, 22, 9, 4));
    },
    car(pen) {
      fill(pen, '#1b2733', box(-34, -30, 20, 7, 3), box(-34, 23, 20, 7, 3), box(20, -30, 20, 7, 3), box(20, 23, 20, 7, 3)); fill(pen, '#fff', box(-56, -27, 114, 54, 19)); fill(pen, '#24394d', new Path2D('M24 -20Q36 0 24 20L6 16V-16ZM-40 -17L-26 -14V14L-40 17Q-45 0 -40 -17Z')); fill(pen, '#c9d5df', box(-24, -21, 30, 4, 2), box(-24, 17, 30, 4, 2)); fill(pen, '#ffe08a', box(51, -21, 7, 10, 3), box(51, 11, 7, 10, 3)); fill(pen, '#ff5a4d', box(-57, -21, 5, 10, 2), box(-57, 11, 5, 10, 2));
    },
    bus(pen) {
      fill(pen, '#1b2733', box(-62, -31, 22, 7, 3), box(-62, 24, 22, 7, 3), box(44, -31, 22, 7, 3), box(44, 24, 22, 7, 3)); fill(pen, '#fff', box(-88, -28, 178, 56, 12)); fill(pen, '#24394d', new Path2D('M72 -21Q86 0 72 21L64 19V-19Z')); fill(pen, '#d5dee6', box(-60, -15, 46, 30, 6), box(4, -15, 40, 30, 6)); fill(pen, LIT, box(-88, -28, 9, 56, 4)); fill(pen, '#ffe08a', box(84, -22, 6, 10, 2), box(84, 12, 6, 10, 2));
    },
    'train-front'(pen) {
      fill(pen, '#fff', box(-128, -20, 76, 40, 7), box(-46, -20, 76, 40, 7), new Path2D('M36 -20H92Q128 -16 134 0Q128 16 92 20H36Z')); fill(pen, '#24394d', new Path2D('M98 -13Q114 -8 118 0Q114 8 98 13Q104 0 98 -13Z')); fill(pen, LIT, box(-120, -4, 60, 8, 3), box(-38, -4, 60, 8, 3), box(42, -4, 46, 8, 3));
    },
    ship(pen, time) {
      pen.strokeStyle = 'rgba(255, 255, 255, .55)'; pen.lineWidth = 6; pen.lineCap = 'round'; pen.beginPath(); [-1, 1].forEach(side => { pen.moveTo(-104, side * 14); pen.quadraticCurveTo(-140, side * (24 + Math.sin(time * 5) * 3), -186, side * 42); }); pen.stroke();
      fill(pen, '#fff', new Path2D('M-106 -25Q-112 0 -106 25L58 27Q104 22 134 0Q104 -22 58 -27Z')); fill(pen, '#d5dee6', box(-92, -17, 138, 34, 9)); fill(pen, '#24394d', box(30, -15, 9, 30, 4)); fill(pen, '#6fc4e8', box(-52, -9, 30, 18, 8)); fill(pen, LIT, box(-88, -7, 20, 14, 5), box(2, -6, 16, 12, 4));
    }
  };
  /* ---- One instant ---- */
  const soft = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, out = t => 1 - (1 - t) ** 3, clip = t => Math.max(0, Math.min(1, t)), number = value => Math.round(value).toLocaleString('pt-BR');
  function write(pen, text, x, y, { size = 40, font = SANS, weight = 700, colour = '#fff', align = 'left', max = 0, shade = 14 } = {}) {
    do pen.font = `${font === SERIF ? 400 : weight} ${size}px ${font}`; while (max && pen.measureText(text).width > max && (size -= 2) > 22);
    pen.textAlign = align; pen.textBaseline = 'alphabetic';
    if (shade) { pen.lineJoin = 'round'; pen.strokeStyle = 'rgba(4, 12, 22, .34)'; pen.lineWidth = shade; pen.strokeText(text, x, y); pen.lineWidth = shade / 2; pen.strokeText(text, x, y); }
    pen.fillStyle = colour; pen.fillText(text, x, y); return size;
  }
  /* An icon of the app, drawn on the canvas. */
  const shapes = {};
  function sign(pen, name, x, y, size, colour) {
    shapes[name] ??= [...new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${ICONS[name] || ''}</svg>`, 'image/svg+xml').documentElement.children].map(node => { const get = key => Number(node.getAttribute(key) || 0), path = new Path2D(); if (node.tagName === 'path') return new Path2D(node.getAttribute('d')); if (node.tagName === 'circle') path.arc(get('cx'), get('cy'), get('r'), 0, 7); if (node.tagName === 'rect') path.roundRect(get('x'), get('y'), get('width'), get('height'), get('rx')); if (node.tagName === 'line') { path.moveTo(get('x1'), get('y1')); path.lineTo(get('x2'), get('y2')); } if (node.tagName === 'polyline' || node.tagName === 'polygon') (node.getAttribute('points').match(/-?[\d.]+/g) || []).forEach((_, i, list) => { if (i % 2 === 0) path[i ? 'lineTo' : 'moveTo'](+list[i], +list[i + 1]); }); return path; });
    pen.save(); pen.translate(x - size / 2, y - size / 2); pen.scale(size / 24, size / 24); pen.strokeStyle = colour; pen.lineWidth = 2; pen.lineCap = pen.lineJoin = 'round'; shapes[name].forEach(path => pen.stroke(path)); pen.restore();
  }
  /* The line of a stretch over the sphere: a plane rises, the road bends a little and stays on the ground. */
  function line(from, to, way) {
    const angle = Ways.flat(from, to) / 6371, seed = Math.sin(from.lat * 12.9 + to.lng * 78.2) * 43758.5, sway = (seed - Math.floor(seed) - .5) * .5, points = [];
    const a = Globe.point(from), b = Globe.point(to), side = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size = Math.hypot(...side) || 1;
    for (let i = 0; i <= 48; i++) {
      const t = i / 48, bend = way === 'plane' ? 0 : angle * (sway * .22 * Math.sin(Math.PI * t) + .035 * Math.sin(Math.PI * 3 * t + seed % 3) * Math.sin(Math.PI * t)), high = way === 'plane' ? 1 + Math.min(.09, angle * .16) * Math.sin(Math.PI * t) : 1;
      const p = Globe.between(from, to, t).map((value, k) => value + side[k] / size * bend), long = Math.hypot(...p);
      points.push(p.map(value => value / long * high));
    }
    return points;
  }
  /* A ship goes around the land: the way that touches the least of it. */
  function sail(from, to, dry) {
    const a = Globe.point(from), b = Globe.point(to), cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size = Math.hypot(...cross) || 1, angle = Ways.flat(from, to) / 6371;
    const path = bend => Array.from({ length: 49 }, (_, i) => { const t = i / 48, p = Globe.between(from, to, t).map((value, k) => value + cross[k] / size * angle * bend * Math.sin(Math.PI * t) ** .8), long = Math.hypot(...p); return p.map(value => value / long); });
    return [.08, -.08, .2, -.2, .35, -.35, .5, -.5, .7, -.7].map(path).map(points => ({ points, on: points.slice(2, -2).filter(p => dry(Globe.place(p))).length })).reduce((best, one) => one.on < best.on ? one : best).points;
  }
  /* Each road is drawn once and used again: the way back runs over the way there. By land every vehicle takes the same one. */
  function roads(rides, dry) {
    const known = new Map();
    rides.forEach(step => {
      const [a, b] = ends(step), id = `${['ship', 'plane'].includes(step.way) ? step.way : 'land'}|${a.lat},${a.lng}|${b.lat},${b.lng}`;
      if (!known.has(id)) known.set(id, step.way === 'ship' ? sail(a, b, dry) : line(a, b, step.way));
      step.road = id; step.line = step.from === a ? known.get(id) : known.get(id).slice().reverse();
    });
  }
  function film(canvas, script, title, outlines) {
    const pen = canvas.getContext('2d', { alpha: false }), { steps, home, list } = script, globe = Globe.create(W, H, borders(outlines)), rides = steps.filter(step => step.kind === 'go'), test = document.createElement('canvas').getContext('2d');
    if (!globe) return null;
    const dry = place => { const [u, v] = Globe.toMap(place); return ground.some(({ rings }) => rings.some(({ path, box: b }) => u > b[0] && u < b[2] && v > b[1] && v < b[3] && test.isPointInPath(path, u, v))); };
    roads(rides, dry); rides.forEach(step => { step.view = Globe.frame(step.line.filter((_, i) => i % 8 === 0), W, H); });
    const start = home || steps[0]?.to, first = { ...start, high: .5 }, pieces = [];
    steps.forEach((step, index) => { step.view ??= steps[index - 1]?.view || { ...step.to, high: .3 }; });
    // A piece that already holds what a stretch needs serves it too.
    const pieceFor = view => { const need = Globe.pieceOf(view, W, H); if (!need) return null; const held = pieces.find(piece => Globe.holds(piece, need)); if (held) return held; pieces.push(need); return need; };
    steps.forEach(step => { step.piece = pieceFor(step.view); });
    const all = rides.length ? Globe.frame(rides.flatMap(step => [step.line[0], step.line[24], step.line[48]]), W, H, 1.6) : { ...start, high: 2.4 }, last = { ...all, high: Math.max(3.9, all.high) }, wide = [{ ...first, high: 2.2 }, { ...all, high: 2.2 }].map(pieceFor);
    let camera = null, before = 0;
    function look(time) {
      // It leaves a little before the vehicle, but not in the middle of a short stretch.
      const step = steps.findLast((one, i) => time + Math.min(.45, (steps[i - 1]?.time ?? 2) * .25) >= one.start), goal = time >= script.end + .2 ? last : step?.view || first;
      if (!camera || time < before) camera = { lat: start.lat - 6, lng: start.lng - 46, high: 5 };
      if (time < 2.1) { const t = soft(clip(time / 2.1)); camera = { lat: start.lat - 6 * (1 - t), lng: start.lng - 46 * (1 - t), high: 5 - 1.4 * t }; before = time; return; }
      const gap = Math.min(time - before, .1), pull = 1 - Math.exp(-gap * (time >= script.end ? 1.9 : 4.2)); before = time;
      camera.lat += (goal.lat - camera.lat) * pull; camera.lng += (((goal.lng - camera.lng + 540) % 360) - 180) * pull; camera.high *= (goal.high / camera.high) ** pull;
    }
    const near = time => { const index = Math.max(0, steps.findLastIndex(step => time >= step.start)), around = [steps[index - 1], steps[index], steps[index + 1], steps[index + 2]].map(step => step?.piece); return [...wide.slice(0, 1), ...around].filter(Boolean); };
    const draw = time => {
      look(time);
      const eye = globe.draw(camera, time >= script.end + .6 ? wide.filter(Boolean) : near(time)), now = steps.find(step => time >= step.start && time < step.start + step.time), done = steps.filter(step => step.start + step.time <= time), ending = time - script.end;
      pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1; pen.drawImage(globe.canvas, 0, 0);
      [[0, 430, .62], [H, H - 640, .7]].forEach(([from, to, dark]) => { const shade = pen.createLinearGradient(0, from, 0, to); shade.addColorStop(0, `rgba(3, 10, 20, ${dark})`); shade.addColorStop(1, 'rgba(3, 10, 20, 0)'); pen.fillStyle = shade; pen.fillRect(0, Math.min(from, to), W, Math.abs(to - from)); });
      // Up to where the vehicle is. Where the line goes behind the Earth, the exact edge is looked for, so no piece blinks.
      const trail = (points, to = 1) => {
        const end = to * 48, at = k => { const i = Math.min(47, Math.floor(k)), part = k - i; return eye.project(points[i].map((value, axis) => value + (points[i + 1][axis] - value) * part)); };
        let last = null; pen.beginPath();
        for (let i = 0; i <= Math.ceil(end); i++) {
          const k = Math.min(i, end), p = at(k);
          if (last && last.p.seen !== p.seen) { let [a, b] = last.p.seen ? [last.k, k] : [k, last.k]; for (let turn = 0; turn < 7; turn++) { const half = (a + b) / 2; if (at(half).seen) a = half; else b = half; } const edge = at(a); pen[last.p.seen ? 'lineTo' : 'moveTo'](edge.x, edge.y); }
          if (p.seen) pen[last ? 'lineTo' : 'moveTo'](p.x, p.y);
          last = { p, k };
        }
        pen.stroke();
      };
      pen.lineJoin = pen.lineCap = 'round';
      const shine = (points, to, much) => { pen.globalAlpha = much; [['rgba(255, 110, 30, .28)', 24], ['rgba(255, 138, 61, .55)', 12], ['#ffd9b8', 5]].forEach(([colour, wide2]) => { pen.strokeStyle = colour; pen.lineWidth = wide2; trail(points, to); }); pen.globalAlpha = 1; };
      new Map(done.filter(step => step.line).map(step => [step.road, step.line])).forEach(points => { pen.strokeStyle = 'rgba(255, 138, 61, .22)'; pen.lineWidth = 11; trail(points); pen.strokeStyle = 'rgba(255, 176, 118, .92)'; pen.lineWidth = 4; trail(points); });
      // The light of the stretch that has just ended goes out little by little.
      done.forEach(step => { const past = (time - step.start - step.time) / .9; if (step.line && past < 1) shine(step.line, 1, 1 - past); });
      const pace = now?.line ? soft(clip((time - now.start) / (now.time * .92))) : 0;
      if (now?.line) shine(now.line, pace, 1);
      // The cities already seen, and the two ends of the stretch with their names.
      const dot = (place, size, ring = 0) => { const p = eye.project(Globe.point(place)); if (!p.seen) return p; if (ring) { pen.strokeStyle = `rgba(255, 255, 255, ${1 - ring})`; pen.lineWidth = 5; pen.beginPath(); pen.arc(p.x, p.y, 16 + ring * 62, 0, 7); pen.stroke(); } pen.fillStyle = '#ff7a1f'; pen.beginPath(); pen.arc(p.x, p.y, size + 5, 0, 7); pen.fill(); pen.fillStyle = '#fff'; pen.beginPath(); pen.arc(p.x, p.y, size, 0, 7); pen.fill(); return p; };
      const spots = new Map(); [...done, now].filter(Boolean).forEach(step => [step.from, step.to].filter(Boolean).forEach(place => spots.set(`${place.lat.toFixed(2)},${place.lng.toFixed(2)}`, place))); if (home) spots.set('home', home);
      spots.forEach(place => dot(place, 4));
      const names = now ? now.kind === 'go' ? [now.from, now.to] : [now.to] : [];
      const boxes = [];
      names.forEach((place, i) => { const arrived = now.kind === 'stay' ? clip((time - now.start) / .7) : 0, p = dot(place, 9, arrived); if (!p.seen) return; pen.font = `700 44px ${SANS}`; const wide3 = pen.measureText(place.city).width, other = names[1 - i] && eye.project(Globe.point(names[1 - i])), fits = p.x - 34 - wide3 > 36, left = p.x + 34 + wide3 > W - 36 || (other && other.x > p.x && fits); let y = p.y + 15; if (boxes.some(b => Math.abs(b - y) < 50)) y = boxes[0] + (y >= boxes[0] ? 54 : -54); boxes.push(y); pen.globalAlpha = now.kind === 'go' && i ? clip((time - now.start) / .35) : 1; write(pen, place.city, left ? p.x - 32 : p.x + 32, y, { size: 44, align: left ? 'right' : 'left' }); pen.globalAlpha = 1; });
      if (now?.line) {
        const at = k => { const i = Math.min(47, Math.floor(k * 48)), part = k * 48 - i; return eye.project(now.line[i].map((value, axis) => value + (now.line[i + 1][axis] - value) * part)); }, p = at(pace), behind = at(Math.max(0, pace - .03)), ahead = at(Math.min(1, pace + .03));
        if (p.seen) {
          const turn = Math.atan2(ahead.y - behind.y, ahead.x - behind.x), plane = now.way === 'plane', high = plane ? Math.sin(Math.PI * pace) : 0, size = (plane ? .62 + high * .26 : now.way === 'ship' ? .74 : .72) * clip((time - now.start) / .2 + .3);
          pen.save(); pen.translate(p.x + 8 + high * 20, p.y + 12 + high * 38); pen.rotate(turn); pen.scale(size, size); pen.globalAlpha = .34; pen.filter = 'none'; fill(pen, '#020a14', plane ? new Path2D('M104 0Q92 -13 56 -15L16 -11L-30 -92H-54L-26 -11L-102 -40V40L-26 11L-54 92H-30L16 11L56 15Q92 13 104 0Z') : box(now.way === 'car' ? -56 : -100, -28, now.way === 'car' ? 114 : 200, 56, 18)); pen.restore();
          pen.save(); pen.translate(p.x, p.y); pen.rotate(turn); pen.scale(size, size); VEHICLES[now.way](pen, time); pen.restore();
        }
      }
      overlay(time, now || done.at(-1), pace, ending);
    };
    function overlay(time, step, pace, ending) {
      if (time < 3.1) { const show = clip(time / .5) * (1 - clip((time - 2.2) / .6)); if (show > 0) { pen.globalAlpha = show; write(pen, title ? 'Meus momentos em' : 'Meus momentos', W / 2, 330, { size: title ? 60 : 110, font: title ? SANS : SERIF, align: 'center' }); const years = [...new Set(list.map(journey => journey.startDate.slice(0, 4)))]; write(pen, title || `${years[0]} a ${years.at(-1)}`, W / 2, title ? 560 : 440, { size: title ? 270 : 64, font: title ? SERIF : SANS, align: 'center', shade: 20 }); pen.globalAlpha = 1; } }
      if (step && ending < .5 && time >= script.steps[0].start) {
        const show = clip((time - script.steps[0].start) / .4) * (1 - clip(ending / .4)), gone = step.before + step.km * (step.line && ending < 0 ? time >= step.start + step.time ? 1 : pace : 1); pen.globalAlpha = show;
        write(pen, `${number(gone)} km`, W / 2, 268, { size: 104, font: SERIF, align: 'center' }); write(pen, title ? `percorridos em ${title}` : `percorridos até ${step.journey.startDate.slice(0, 4)}`, W / 2, 326, { size: 36, weight: 500, align: 'center', shade: 8 });
        // The card says the stretch while moving, and the moment on arrival.
        const stay = step.kind === 'stay', head = stay ? step.journey.name : `${step.from.city} até ${step.to.city}`, note = stay ? `${step.to.city}, ${formatDateRange(step.journey.startDate, step.journey.endDate)}` : `${Ways.BY[step.way]}, ${number(step.km)} km`, enter = out(clip((time - step.start) / .3)), size = 48; pen.font = `700 ${size}px ${SANS}`;
        const room = pen.measureText(head).width; pen.font = `500 34px ${SANS}`; const wide = Math.min(W - 120, Math.max(room, pen.measureText(note).width) + 226), left = (W - wide) / 2, top = 1500 + (1 - enter) * 24; pen.globalAlpha = show * (.35 + .65 * enter);
        pen.fillStyle = stay ? '#fff' : 'rgba(6, 18, 32, .74)'; pen.beginPath(); pen.roundRect(left, top, wide, 156, 40); pen.fill(); pen.fillStyle = stay ? '#0b5c91' : '#f37321'; pen.beginPath(); pen.arc(left + 82, top + 78, 50, 0, 7); pen.fill(); sign(pen, stay ? tripIcon(step.journey) : step.way, left + 82, top + 78, 54, '#fff');
        write(pen, head, left + 156, top + 72, { size, colour: stay ? '#0a2f4c' : '#fff', max: wide - 200, shade: 0 }); write(pen, note, left + 156, top + 120, { size: 34, weight: 500, colour: stay ? '#51697d' : '#ffd0ae', max: wide - 200, shade: 0 }); pen.globalAlpha = 1;
      }
      if (ending > .9) {
        const show = clip((ending - .9) / .6), count = out(clip((ending - 1.1) / 1.3)), turns = script.km / 40075; pen.globalAlpha = show; pen.fillStyle = 'rgba(3, 10, 20, .3)'; pen.fillRect(0, 0, W, H);
        write(pen, title ? `Meu ${title}` : 'Meus momentos', W / 2, 300, { size: 128, font: SERIF, align: 'center' });
        write(pen, `${number(script.km * count)} km`, W / 2, 1420, { size: 150, font: SERIF, colour: LIT, align: 'center' }); if (turns >= .1) write(pen, `${turns.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${turns < 1.95 ? 'volta' : 'voltas'} ao redor da Terra`, W / 2, 1482, { size: 40, weight: 500, align: 'center' });
        const facts = [[list.length, list.length === 1 ? 'momento' : 'momentos'], [script.cities, script.cities === 1 ? 'cidade' : 'cidades'], script.countries > 1 ? [script.countries, 'países'] : [script.ufs, script.ufs === 1 ? 'UF' : 'UFs']];
        facts.forEach(([value, word], i) => { const x = W / 2 + (i - 1) * 300; pen.globalAlpha = clip((ending - 1.7 - i * .15) / .4); write(pen, String(value), x, 1624, { size: 92, font: SERIF, align: 'center' }); write(pen, word, x, 1672, { size: 36, weight: 500, align: 'center', shade: 8 }); });
        const gap = 190; script.rides.forEach(([way, times], i) => { const x = W / 2 + (i - (script.rides.length - 1) / 2) * gap; pen.globalAlpha = clip((ending - 2.3 - i * .1) / .4); sign(pen, way, x - 30, 1762, 50, LIT); write(pen, `${times}×`, x + 6, 1778, { size: 42 }); }); pen.globalAlpha = 1;
      }
    }
    return { draw, settle: look, load: tell => globe.load(pieces, tell), loadOne: time => { const step = steps.findLast(one => time >= one.start); return globe.load([wide[0], step?.piece].filter(Boolean)); }, close: globe.close };
  }
  return { W, H, SERIF, SANS, plan, film, roads, write, sign, soft, out, clip, number };
})();
if (typeof module !== 'undefined') module.exports = { TripVideo };
