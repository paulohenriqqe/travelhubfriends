/* The video of the shows: a stage where each show comes on with its own lights, and a festival poster with everyone seen. */
const ShowVideo = (() => {
  const { W, H, SERIF, SANS, write, soft, out, clip, number } = TripVideo;
  const LIGHTS = [['#ff6b35', '#ffc15e'], ['#2f9bff', '#8fe3ff'], ['#ff3f7f', '#ffa9c6'], ['#19c7a5', '#b5f5d8'], ['#ffd23f', '#ff8a1f'], ['#ff4d4d', '#ffb199']];
  function plan(journeys) {
    const list = journeys.filter(journey => journey.startDate && journey.artists.length).sort((a, b) => a.startDate.localeCompare(b.startDate)), times = new Map();
    list.forEach(journey => journey.artists.forEach(name => { const id = cityKey(name); if (!times.has(id)) times.set(id, { name, count: 0 }); times.get(id).count += 1; }));
    const artists = [...times.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR')), each = Math.min(2.5, 48 / Math.max(1, list.length)); let time = 2.6;
    const steps = list.map((journey, at) => { const step = { journey, at, start: time, time: each * (1 + Math.min(4, journey.artists.length - 1) * .13) }; time += step.time; return step; });
    return { list, artists, steps, end: time, length: time + 7, cities: new Set(list.flatMap(journey => TravelHubModel.stays(journey).map(stop => cityKey(stop.city)))).size };
  }
  const chance = seed => { const value = Math.sin(seed * 91.7) * 43758.5; return value - Math.floor(value); };
  /* A name breaks where it gets biggest. */
  function split(pen, text, max, most) {
    const words = text.split(' '); let best = null;
    for (let rows = 1; rows <= Math.min(3, words.length); rows++) {
      const cut = (left, count) => count === 1 ? [[left.join(' ')]] : left.slice(0, left.length - count + 1).flatMap((_, i) => cut(left.slice(i + 1), count - 1).map(rest => [left.slice(0, i + 1).join(' '), ...rest]));
      cut(words, rows).forEach(lines => { pen.font = `400 100px ${SERIF}`; const size = Math.min(most, max / Math.max(...lines.map(line => pen.measureText(line).width)) * 100, 620 / rows); if (!best || size > best.size * 1.08) best = { lines, size }; });
    }
    return best;
  }
  function film(canvas, script, title) {
    const pen = canvas.getContext('2d', { alpha: false }), { steps, artists, list } = script, years = [...new Set(list.map(journey => journey.startDate.slice(0, 4)))];
    /* The people in front of the stage: heads and raised arms, drawn once. */
    const crowd = Object.assign(document.createElement('canvas'), { width: W + 80, height: 460 }), dark = crowd.getContext('2d'); dark.fillStyle = dark.strokeStyle = '#03080f'; dark.lineCap = 'round';
    for (let row = 0; row < 3; row++) for (let x = -20; x < W + 100; x += 62) { const seed = x + row * 517, px = x + chance(seed) * 40, py = 190 + row * 80 + chance(seed + 1) * 46, r = 25 + row * 5; dark.beginPath(); dark.arc(px, py, r, 0, 7); dark.fill(); dark.beginPath(); dark.roundRect(px - r * 1.7, py + r * .8, r * 3.4, 400, r); dark.fill(); if (chance(seed + 2) > .52) { dark.lineWidth = 15 + row * 2; const side = chance(seed + 3) > .5 ? 1 : -1, up = 96 + chance(seed + 4) * 66; dark.beginPath(); dark.moveTo(px + side * r * 1.3, py + r * 1.5); dark.quadraticCurveTo(px + side * r * 2.3, py - 10, px + side * r * (1.3 + chance(seed + 5)), py - up); dark.stroke(); } }
    const near = (hex, alpha) => `${hex}${Math.round(clip(alpha) * 255).toString(16).padStart(2, '0')}`;
    function stage(time, [main, side], power, beat) {
      pen.globalCompositeOperation = 'source-over'; pen.globalAlpha = 1; pen.fillStyle = '#060d17'; pen.fillRect(0, 0, W, H);
      const back = pen.createRadialGradient(W / 2, 860, 60, W / 2, 860, 1150); back.addColorStop(0, near(main, .34 * power + .1 * beat)); back.addColorStop(1, near(main, 0)); pen.fillStyle = back; pen.fillRect(0, 0, W, H);
      pen.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) { const x = 60 + i * 160, lean = Math.sin(time * (.7 + i * .09) + i * 1.9) * .42 + (540 - x) / 2600, far = 1750, wide = 118, colour = i % 2 ? side : main, bx = x + Math.sin(lean) * far, by = 60 + Math.cos(lean) * far, light = pen.createLinearGradient(x, 60, bx, by); light.addColorStop(0, near(colour, (.5 + beat * .22) * power)); light.addColorStop(.75, near(colour, .05 * power)); light.addColorStop(1, near(colour, 0)); pen.fillStyle = light; pen.beginPath(); pen.moveTo(x - 9, 60); pen.lineTo(x + 9, 60); pen.lineTo(bx + wide, by); pen.lineTo(bx - wide, by); pen.fill(); }
      for (let i = 0; i < 46; i++) { const x = chance(i) * W, y = (chance(i + 60) * 1700 - time * (24 + chance(i + 9) * 50) + 6800) % 1700, r = 2 + chance(i + 5) * 4; pen.fillStyle = near(side, .34 * power * (.5 + .5 * Math.sin(time * 3 + i))); pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill(); }
      pen.globalCompositeOperation = 'source-over'; pen.fillStyle = '#03080f'; pen.fillRect(0, 36, W, 14); for (let i = 0; i < 7; i++) { pen.beginPath(); pen.roundRect(40 + i * 160, 34, 40, 38, 8); pen.fill(); }
    }
    const people = beat => { pen.drawImage(crowd, -40, H - 440 - beat * 16); pen.fillStyle = '#03080f'; pen.fillRect(0, H - 30, W, 30); };
    return { close() {}, load: async () => true, loadOne: async () => true, draw(time) {
      pen.setTransform(1, 0, 0, 1, 0, 0);
      const beat = Math.max(0, 1 - (time * 2 % 1) * 2.6), step = steps.findLast(one => time >= one.start), ending = time - script.end;
      if (!step) { const show = clip(time / .5) * (1 - clip((time - 2.2) / .4)); stage(time, LIGHTS[0], clip(time / 1.2), beat); pen.globalAlpha = show; write(pen, 'Meus shows', W / 2, 860, { size: 190, font: SERIF, align: 'center', shade: 0 }); write(pen, title || `${years[0]} a ${years.at(-1)}`, W / 2, 970, { size: 72, align: 'center', shade: 0 }); pen.globalAlpha = 1; people(beat); return; }
      if (ending < 0) {
        const { journey } = step, colours = LIGHTS[step.at % LIGHTS.length], age = time - step.start, enter = out(clip(age / .32)), leave = clip((step.start + step.time - time) / .16);
        stage(time, colours, 1, beat); pen.save(); pen.globalAlpha = Math.min(enter, leave); pen.translate(W / 2, 830); const grow = 1.16 - .16 * enter + beat * .012; pen.scale(grow, grow);
        const many = journey.artists.length > 1, words = many ? { lines: journey.artists.slice(0, 7), size: Math.min(150, 640 / Math.min(7, journey.artists.length)) } : split(pen, journey.artists[0], 940, 300), high = words.size * (many ? 1.02 : .94); pen.shadowColor = colours[0]; pen.shadowBlur = 46;
        words.lines.forEach((text, i) => { const own = many ? out(clip((age - i * .1) / .28)) : 1; pen.globalAlpha = Math.min(enter, leave) * own; write(pen, text, 0, (i - (words.lines.length - 1) / 2) * high + words.size * .33, { size: words.size, font: SERIF, align: 'center', max: 940, shade: 0 }); });
        if (journey.artists.length > 7) write(pen, `e mais ${journey.artists.length - 7}`, 0, 4 * high + 20, { size: 44, align: 'center', shade: 0 }); pen.restore();
        pen.globalAlpha = Math.min(clip((age - .18) / .3), leave); const stop = TravelHubModel.stays(journey)[0], where = [stop?.city, formatDateRange(journey.startDate, journey.endDate)].filter(Boolean).join(', '), same = journey.artists.some(name => cityKey(name) === cityKey(journey.name));
        write(pen, same ? where : journey.name, W / 2, 1320, { size: 60, align: 'center', max: 940, shade: 0 }); if (!same) write(pen, where, W / 2, 1384, { size: 40, weight: 500, align: 'center', max: 940, shade: 0, colour: '#d9e6f0' });
        pen.globalAlpha = 1; write(pen, `${step.at + 1} de ${list.length}`, W / 2, 268, { size: 44, align: 'center', shade: 0 }); people(beat);
        const flash = 1 - clip(age / .2); if (flash > 0) { pen.fillStyle = `rgba(255, 255, 255, ${flash * .55})`; pen.fillRect(0, 0, W, H); }
        return;
      }
      // The poster: whoever was seen more often is on top and bigger.
      const sky = pen.createLinearGradient(0, 0, 0, H); [[0, '#0a2f4c'], [.45, '#0b5c91'], [.78, '#f37321'], [1, '#ffc15e']].forEach(([at, colour]) => sky.addColorStop(at, colour)); pen.fillStyle = sky; pen.fillRect(0, 0, W, H);
      pen.fillStyle = '#ffd98a'; pen.beginPath(); pen.arc(W / 2, H - 330 + (1 - soft(clip(ending / 1.1))) * 260, 330, 0, 7); pen.fill(); people(beat);
      const poster = layout(); pen.globalAlpha = clip(ending / .35); write(pen, 'Meus shows', W / 2, 330, { size: 150, font: SERIF, align: 'center', shade: 0 }); write(pen, title || `${years[0]} a ${years.at(-1)}`, W / 2, 402, { size: 48, align: 'center', shade: 0, colour: '#ffd98a' });
      poster.forEach(({ text, y, size }, i) => { pen.globalAlpha = clip((ending - .4 - i * .12) / .3); write(pen, text, W / 2, y, { size, font: size > 64 ? SERIF : SANS, align: 'center', shade: 0 }); });
      pen.globalAlpha = clip((ending - .8 - poster.length * .12) / .4); [[list.length, list.length === 1 ? 'show' : 'shows'], [artists.length, artists.length === 1 ? 'artista' : 'artistas'], [script.cities, script.cities === 1 ? 'cidade' : 'cidades']].forEach(([value, word], i) => { const x = W / 2 + (i - 1) * 290; write(pen, number(value), x, 1424, { size: 104, font: SERIF, align: 'center', shade: 0, colour: '#0a2f4c' }); write(pen, word, x, 1476, { size: 38, align: 'center', shade: 0, colour: '#0a2f4c' }); }); pen.globalAlpha = 1;
    } };
    /* Rows of names, each as big as it can be, until the poster is full. */
    function layout() {
      if (layout.done) return layout.done;
      for (let scale = 1.45; scale > .3; scale -= .05) {
        const rows = []; let row = [], size = 0, y = 440;
        const sizeOf = artist => (artist.count >= 3 ? 124 : artist.count === 2 ? 92 : 58) * scale, close = () => { if (row.length) { y += size * 1.16; rows.push({ text: row.join('  •  '), y, size }); row = []; } };
        artists.forEach(artist => { const own = sizeOf(artist); pen.font = `${own > 64 ? 400 : 700} ${own}px ${own > 64 ? SERIF : SANS}`; if (own !== size || pen.measureText([...row, artist.name].join('  •  ')).width > 950) close(); size = own; row.push(artist.name); }); close();
        if (y < 1270) { const rest = Math.min(120, (1270 - y) / 2); return layout.done = rows.map(one => ({ ...one, y: one.y + rest })); }
        layout.done = null;
      }
      return layout.done = [];
    }
  }
  return { plan, film };
})();
if (typeof module !== 'undefined') module.exports = { ShowVideo };
