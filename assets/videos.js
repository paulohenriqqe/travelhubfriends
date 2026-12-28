/* The window that makes the videos. The browser draws each frame and compresses it on the device itself: nothing is sent and
   nothing is paid. It does not depend on time: a slow device takes longer, and the video comes out just as smooth. */
const Videos = (() => {
  const ALL = 'todos os anos', { W, H, SERIF, SANS } = TripVideo;
  let dialog = null, kind = 'trips', year = '', job = 0, result = null, reel = null, outlines = [];
  const find = selector => dialog.querySelector(selector), clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
  const ofKind = () => Journeys.records().filter(journey => journey.startDate && journey.status !== 'cancelada' && !journey.unlisted && (kind === 'shows' ? journey.artists.length : Ways.stopsOf(journey).length));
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
    const row = journey => { const guess = !Ways.said(journey), body = `<span class="row-text"><strong>${escapeHtml(journey.name)}</strong><small>${escapeHtml(`${andList(TravelHubModel.stays(journey).map(stop => stop.city).slice(0, 3))}, ${formatDateRange(journey.startDate, journey.endDate)}`)}</small></span>`; return kind === 'shows' ? `<li><div class="row">${body}</div></li>` : `<li><button type="button" class="row" data-video="way" data-id="${escapeHtml(journey.id)}"${Social.owns(journey) ? '' : ' disabled'}>${body}<span class="video-icons${guess ? ' guess' : ''}">${home ? Ways.icons(Ways.chain(journey, Ways.baseOf(journey, Journeys.records(), home))) : ''}</span>${guess ? '<span class="video-guess">conferir</span>' : ''}</button></li>`; };
    const from = kind === 'trips' ? `<button type="button" class="row video-home" data-video="home">${tile(icon('house'))}<span class="row-text"><small>Saindo de</small><strong>${home ? escapeHtml(home.city) : 'Escolher cidade'}</strong></span><span class="row-end">${icon('chevron-right')}</span></button>` : '';
    const about = kind === 'trips' && home ? `<p class="video-about">${unsaid ? `Toque no momento para dizer como foi a ida e a volta. ${unsaid === 1 ? 'Falta conferir um, que está' : `Falta conferir ${unsaid}, que estão`} com o meu palpite.` : 'A ida e a volta de todos já estão certas. Toque para mudar.'}</p>` : '';
    draw(board, `${kinds}${years}${from}${about}<ul class="video-list">${list.map(row).join('') || '<li class="empty">Nada neste ano.</li>'}</ul><footer><button type="button" class="button" data-video="make"${script ? '' : ' disabled'}>${icon('clapperboard')}Gerar vídeo ${kind === 'shows' ? 'dos shows ' : ''}de ${year || ALL}</button><p>${script ? `Dura ${clock(script.length)}. Fazer leva mais ou menos isso` : kind === 'trips' && !home ? 'Escolha de onde você sai' : ''}</p></footer>`);
    const picked = find('.video-years .active'), strip = find('.video-years'); strip.scrollLeft = picked.offsetLeft - strip.offsetLeft - 20;
    if (script) sample(script, mine);
  }
  /* A still of the video, at the longest stretch. */
  async function sample(script, mine) {
    const canvas = find('canvas'), step = kind === 'shows' ? script.steps.at(-1) : script.steps.filter(one => one.kind === 'go').sort((a, b) => b.km - a.km)[0] || script.steps[0], time = step.start + step.time * .6;
    try { const one = filmOf(canvas, script); if (!one) return; reel = one; await one.loadOne(time); if (mine !== job) return; for (let t = Math.max(0, time - 3); t < time; t += .1) { if (kind === 'trips') one.settle?.(t); } one.draw(time); } catch (error) { console.warn(error.message); }
  }
  const FPS = 30, rest = () => new Promise(resolve => { const line = new MessageChannel(); line.port1.onmessage = () => { line.port1.close(); resolve(); }; line.port2.postMessage(0); });
  /* The simple H.264 profiles first: every phone and app opens them. */
  async function encoding() {
    if (!window.VideoEncoder) return null;
    for (const codec of ['avc1.420028', 'avc1.42e028', 'avc1.4d0028', 'avc1.640028']) for (const hardwareAcceleration of ['no-preference', 'prefer-software']) { const config = { codec, width: W, height: H, bitrate: 7e6, framerate: FPS, hardwareAcceleration, avc: { format: 'avc' } }; try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch {} }
    return null;
  }
  async function make() {
    const script = scriptNow(), config = await encoding();
    if (!config) { showToast('Este navegador não faz vídeo. Tente no Chrome, no Edge ou no Safari atualizado.', 'error'); return; }
    drop(); const mine = job, live = () => mine === job;
    draw(board, `<div class="video-wait"><p>Fazendo o vídeo</p><div class="progress" role="progressbar" aria-label="Andamento" aria-valuemin="0" aria-valuemax="100"><i></i></div><p class="video-left">Pode usar outra janela. Só não feche esta página.</p></div><footer><button type="button" class="button outlined" data-video="again">Cancelar</button></footer>`);
    let told = -1; const fill = share => { const part = Math.floor(share * 100); if (part === told || !live()) return; told = part; const bar = find('.progress'); bar.firstElementChild.style.width = `${part}%`; bar.setAttribute('aria-valuenow', part); };
    const canvas = find('canvas'), film = filmOf(canvas, script);
    if (!film) { settle(); showToast('Este aparelho não consegue desenhar o globo. Tente em outro navegador.', 'error'); return; }
    reel = film;
    const whole = await film.load(share => fill(share * .08));
    if (!live()) return;
    if (!whole) { settle(); showToast('Não consegui baixar o mapa. Confira a conexão e tente de novo.', 'error'); return; }
    const frames = []; let about = null, failed = null;
    const encoder = new VideoEncoder({ output(chunk, more) { if (more?.decoderConfig?.description) { const { description, colorSpace } = more.decoderConfig; about = { config: new Uint8Array(description.buffer ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description), colour: colorSpace }; } const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); frames.push({ data, key: chunk.type === 'key' }); }, error(error) { failed = error; } });
    try {
      encoder.configure(config);
      const total = Math.ceil(script.length * FPS);
      for (let i = 0; i < total; i++) {
        film.draw(i / FPS); const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 }); frame.close();
        do await rest(); while (encoder.encodeQueueSize > 4 && !failed && live());
        if (failed) throw failed;
        if (!live()) { encoder.close(); return; }
        fill(.08 + .9 * (i + 1) / total);
      }
      await encoder.flush(); encoder.close();
      if (failed) throw failed;
    } catch (error) { console.warn(error.message); if (live()) { settle(); showToast('O vídeo parou no meio. Tente de novo.', 'error'); } return; }
    if (!live()) return;
    reel?.close(); reel = null;
    const blob = Mp4.join({ width: W, height: H, fps: FPS, frames, ...about }), name = `${kind === 'shows' ? 'meus-shows' : 'meus-momentos'}${year ? `-${year}` : ''}.mp4`;
    result = { url: URL.createObjectURL(blob), file: new File([blob], name, { type: 'video/mp4' }) };
    draw(`<video src="${result.url}" controls playsinline autoplay muted loop></video>`, `<div class="video-wait"><p>Pronto. O vídeo está neste aparelho.</p></div><footer><a class="button" href="${result.url}" download="${name}">${icon('download')}Baixar vídeo</a>${navigator.canShare?.({ files: [result.file] }) ? `<button type="button" class="button outlined" data-video="share">${icon('share-2')}Compartilhar</button>` : ''}<button type="button" class="link" data-video="again">Mudar e gerar de novo</button></footer>`);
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
