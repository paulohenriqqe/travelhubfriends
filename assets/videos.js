/* The window that makes the videos. The browser draws and records on the device itself: nothing is sent, nothing is paid,
   and making a video takes as long as watching it. */
const Videos = (() => {
  const ALL = 'todos os anos', { W, H, SERIF, SANS } = TripVideo;
  let dialog = null, kind = 'trips', year = '', job = 0, result = null, reel = null, outlines = [];
  const find = selector => dialog.querySelector(selector), clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
  const ofKind = () => Journeys.records().filter(journey => journey.startDate && journey.status !== 'cancelada' && (kind === 'shows' ? journey.artists.length : Ways.stopsOf(journey).length));
  /* The years to come can be seen too, as a plan; "all" is only what has been lived. */
  const yearsOf = () => [...new Set(ofKind().map(journey => journey.startDate.slice(0, 4)))].sort().reverse();
  const chosen = () => ofKind().filter(journey => year ? journey.startDate.startsWith(year) && (journey.status === 'concluida' || !ofKind().some(other => other.startDate.startsWith(year) && other.status === 'concluida')) : journey.status === 'concluida');
  const scriptNow = () => { const list = chosen(); if (!list.length || (kind === 'trips' && !Ways.home())) return null; return kind === 'shows' ? ShowVideo.plan(list) : TripVideo.plan(list, Ways.home(), { brief: !year }); };
  const filmOf = (canvas, script) => kind === 'shows' ? ShowVideo.film(canvas, script, year) : TripVideo.film(canvas, script, year, outlines);
  function build() {
    dialog = Object.assign(document.createElement('dialog'), { className: 'video-box' }); dialog.setAttribute('aria-labelledby', 'video-title'); document.body.appendChild(dialog);
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { if (!find('.progress')) dialog.close(); return; }
      const target = event.target.closest('[data-video]'), { video: action, value, id } = target?.dataset || {};
      if (action === 'close') dialog.close();
      if (action === 'kind') { kind = value; if (year && !yearsOf().includes(year)) year = ''; settle(); }
      if (action === 'year') { year = value; settle(); }
      if (action === 'home') CityPicker.open({ title: 'De onde você sai', trigger: target, onPick: place => { if (!Ways.known(place)) { showToast('Escolha uma cidade da lista, para eu saber onde ela fica.', 'error'); return; } Ways.setHome(place); settle(); } });
      if (action === 'way') { const top = find('.video-list').scrollTop; Ways.edit(id, () => { settle(); find('.video-list').scrollTop = top; }); }
      if (action === 'make') make();
      if (action === 'again') { drop(); settle(); }
      if (action === 'share') navigator.share({ files: [result.file] }).catch(error => { if (error.name !== 'AbortError') showToast('Não consegui abrir o compartilhar. Baixe o vídeo e envie pelo aplicativo.', 'error'); });
    });
    dialog.addEventListener('close', () => { drop(); dialog.innerHTML = ''; });
  }
  function drop() { job += 1; reel?.close(); reel = null; if (result) URL.revokeObjectURL(result.url); result = null; }
  const draw = (stage, side) => { dialog.innerHTML = `<div class="video-stage">${stage}</div><div class="video-side"><header><h2 id="video-title">${kind === 'shows' ? 'Vídeo dos shows' : 'Vídeo dos momentos'}</h2><button type="button" class="icon-button" data-video="close" aria-label="Fechar">${icon('x')}</button></header>${side}</div>`; refreshIcons(); };
  const board = `<canvas width="${W}" height="${H}"></canvas>`;
  function settle() {
    drop();
    const script = scriptNow(), mine = job, home = Ways.home(), chip = (action, value, text, on) => `<button type="button" class="${on ? 'active' : ''}" aria-pressed="${on}" data-video="${action}" data-value="${value}">${text}</button>`;
    const kinds = `<div class="video-kinds" role="group" aria-label="Tipo de vídeo">${chip('kind', 'trips', `${icon('globe')}Momentos`, kind === 'trips')}${chip('kind', 'shows', `${icon('mic-vocal')}Shows`, kind === 'shows')}</div>`;
    const years = `<div class="chips video-years" role="group" aria-label="Ano">${chip('year', '', 'Todos os anos', !year)}${yearsOf().map(of => chip('year', of, of, of === year)).join('')}</div>`;
    const list = chosen().sort((a, b) => a.startDate.localeCompare(b.startDate)), unsaid = list.filter(journey => Social.owns(journey) && !Ways.said(journey)).length;
    const row = journey => { const guess = !Ways.said(journey), body = `<span class="row-text"><strong>${escapeHtml(journey.name)}</strong><small>${escapeHtml(`${andList(TravelHubModel.stays(journey).map(stop => stop.city).slice(0, 3))}, ${formatDateRange(journey.startDate, journey.endDate)}`)}</small></span>`; return kind === 'shows' ? `<li><div class="row">${body}</div></li>` : `<li><button type="button" class="row" data-video="way" data-id="${escapeHtml(journey.id)}"${Social.owns(journey) ? '' : ' disabled'}>${body}<span class="video-icons${guess ? ' guess' : ''}">${home ? Ways.icons(Ways.chain(journey, home)) : ''}</span>${guess ? '<span class="video-guess">conferir</span>' : ''}</button></li>`; };
    const from = kind === 'trips' ? `<button type="button" class="row video-home" data-video="home">${tile(icon('house'))}<span class="row-text"><small>Saindo de</small><strong>${home ? escapeHtml(home.city) : 'Escolher cidade'}</strong></span><span class="row-end">${icon('chevron-right')}</span></button>` : '';
    const about = kind === 'trips' && home ? `<p class="video-about">${unsaid ? `Toque no momento para dizer como foi a ida e a volta. ${unsaid === 1 ? 'Falta conferir um, que está' : `Falta conferir ${unsaid}, que estão`} com o meu palpite.` : 'A ida e a volta de todos já estão certas. Toque para mudar.'}</p>` : '';
    draw(board, `${kinds}${years}${from}${about}<ul class="video-list">${list.map(row).join('') || '<li class="empty">Nada neste ano.</li>'}</ul><footer><button type="button" class="button" data-video="make"${script ? '' : ' disabled'}>${icon('clapperboard')}Gerar vídeo ${kind === 'shows' ? 'dos shows ' : ''}de ${year || ALL}</button><p>${script ? `Dura ${clock(script.length)} e leva o mesmo tempo para gravar` : kind === 'trips' && !home ? 'Escolha de onde você sai' : ''}</p></footer>`);
    const picked = find('.video-years .active'), strip = find('.video-years'); strip.scrollLeft = picked.offsetLeft - strip.offsetLeft - 20;
    if (script) sample(script, mine);
  }
  /* A still of the video, at the longest stretch. */
  async function sample(script, mine) {
    const canvas = find('canvas'), step = kind === 'shows' ? script.steps.at(-1) : script.steps.filter(one => one.kind === 'go').sort((a, b) => b.km - a.km)[0] || script.steps[0], time = step.start + step.time * .6;
    try { const one = filmOf(canvas, script); if (!one) return; reel = one; await one.loadOne(time); if (mine !== job) return; for (let t = Math.max(0, time - 3); t < time; t += .1) { if (kind === 'trips') one.settle?.(t); } one.draw(time); } catch (error) { console.warn(error.message); }
  }
  const format = () => ['video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(type => window.MediaRecorder?.isTypeSupported(type));
  async function make() {
    const type = format(), script = scriptNow();
    if (!type || !find('canvas').captureStream) { showToast('Este navegador não grava vídeo. Tente no Chrome, no Edge ou no Safari atualizado.', 'error'); return; }
    drop(); const mine = job, chunks = [];
    draw(board, `<div class="video-wait"><p>Preparando o mapa</p><div class="progress" role="progressbar" aria-label="Andamento" aria-valuemin="0" aria-valuemax="100"><i></i></div><p class="video-left"></p></div><footer><button type="button" class="button outlined" data-video="again">Cancelar</button></footer>`);
    const fill = share => { const bar = find('.progress'); if (!bar) return; const part = Math.floor(share * 100); bar.firstElementChild.style.width = `${part}%`; bar.setAttribute('aria-valuenow', part); };
    const canvas = find('canvas'), film = filmOf(canvas, script);
    if (!film) { settle(); showToast('Este aparelho não consegue desenhar o globo. Tente em outro navegador.', 'error'); return; }
    reel = film;
    const whole = await film.load(share => { if (mine === job) fill(share); });
    if (mine !== job) return;
    if (!whole) { settle(); showToast('Não consegui baixar o mapa. Confira a conexão e tente de novo.', 'error'); return; }
    find('.video-wait p').textContent = 'Gravando. Deixe esta tela aberta.'; fill(0);
    const stream = canvas.captureStream(30), recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 }), stop = () => stream.getTracks().forEach(track => track.stop());
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { if (mine !== job) return; stop(); settle(); showToast('A gravação parou no meio. Tente de novo.', 'error'); };
    recorder.onstop = () => {
      stop(); if (mine !== job) return;
      reel?.close(); reel = null;
      const plain = type.split(';')[0], blob = new Blob(chunks, { type: plain }), name = `${kind === 'shows' ? 'meus-shows' : 'meus-momentos'}${year ? `-${year}` : ''}.${plain.endsWith('mp4') ? 'mp4' : 'webm'}`;
      result = { url: URL.createObjectURL(blob), file: new File([blob], name, { type: plain }) };
      draw(`<video src="${result.url}" controls playsinline autoplay muted loop></video>`, `<div class="video-wait"><p>Pronto. O vídeo está neste aparelho.</p></div><footer><a class="button" href="${result.url}" download="${name}">${icon('download')}Baixar vídeo</a>${navigator.canShare?.({ files: [result.file] }) ? `<button type="button" class="button outlined" data-video="share">${icon('share-2')}Compartilhar</button>` : ''}<button type="button" class="link" data-video="again">Mudar e gerar de novo</button></footer>`);
    };
    let time = 0, last = 0, told = -1; film.draw(0); recorder.start(1000);
    const step = now => {
      if (mine !== job) { if (recorder.state !== 'inactive') recorder.stop(); return; }
      // With the page hidden the browser stops drawing; the recording waits with it.
      const gap = last ? (now - last) / 1000 : 0; last = now; time += gap > .5 ? 0 : gap; film.draw(Math.min(time, script.length));
      const left = Math.ceil(script.length - time); if (left !== told) { told = left; fill(time / script.length); find('.video-left').textContent = `Faltam ${clock(Math.max(0, left))}`; }
      if (time < script.length) requestAnimationFrame(step); else recorder.stop();
    };
    const hidden = () => { if (mine !== job || recorder.state === 'inactive') { document.removeEventListener('visibilitychange', hidden); return; } if (document.hidden && recorder.state === 'recording') recorder.pause(); else if (!document.hidden && recorder.state === 'paused') { last = 0; recorder.resume(); } };
    document.addEventListener('visibilitychange', hidden); requestAnimationFrame(step);
  }
  return {
    async open(which = 'trips', of = '') {
      if (!dialog) build();
      kind = which; year = of; if (year && !yearsOf().includes(year)) year = '';
      draw('', '<p class="empty">Carregando…</p>'); dialog.showModal(); const mine = ++job;
      [outlines] = await Promise.all([Cover.load(), Ways.findHome(), document.fonts?.load(`400 60px ${SERIF}`), document.fonts?.load(`700 40px ${SANS}`), document.fonts?.load(`500 40px ${SANS}`)]);
      if (mine === job && dialog.open) settle();
    }
  };
})();
