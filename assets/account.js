/* Login, invites opened by link and the start of the app. Nothing of the app is drawn before there is an account. */
const Account = (() => {
  let client = null, user = null, mode = 'entrar', started = false, notice = '';
  const attempt = action => { try { return action(); } catch { return null; } };
  const $ = id => document.getElementById(id), INVITE = 'thf-invite';
  const nameOf = person => person?.user_metadata?.display_name || person?.user_metadata?.full_name || person?.user_metadata?.name || 'Viajante';
  const home = () => location.origin + location.pathname;
  /* Takes the whole link, as it was sent, or only its code. */
  const inLink = text => String(text || '').match(/(?:[?&]convite=|#\/?entrar\/)([\w-]+)/)?.[1] || '';
  const clean = text => (inLink(text) || String(text || '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
  /* An invite waits on this device for a month: until then it does not matter in which tab, or on which day, the account is made. */
  const waiting = () => attempt(() => { const saved = JSON.parse(localStorage.getItem(INVITE)); return saved && Date.now() - saved.at < 30 * 86400000 ? saved.code : ''; }) || '';
  const keep = code => attempt(() => code ? localStorage.setItem(INVITE, JSON.stringify({ code, at: Date.now() })) : localStorage.removeItem(INVITE));
  let invited = null, helping = false, born = false;

  /* Where the session lives. "Manter conectado" keeps it on this device for 60 days, counted again each time the app opens;
     without it, it ends with the browser tab. The password is never kept here: that is the work of the browser. */
  const KEEP_DAYS = 60, SEEN = 'thf:seen', session = `sb-${SUPABASE_URL.split('/')[2].split('.')[0]}-auth-token`;
  let keeping = attempt(() => sessionStorage.getItem(session)) === null;
  const seen = () => { if (keeping) attempt(() => localStorage.setItem(SEEN, String(Date.now()))); };
  const box = {
    getItem: key => attempt(() => sessionStorage.getItem(key) ?? localStorage.getItem(key)),
    setItem(key, value) { attempt(() => { (keeping ? sessionStorage : localStorage).removeItem(key); (keeping ? localStorage : sessionStorage).setItem(key, value); }); },
    removeItem(key) { attempt(() => { sessionStorage.removeItem(key); localStorage.removeItem(key); }); }
  };
  function forgetOld() {
    const last = Number(attempt(() => localStorage.getItem(SEEN)));
    if (last && Date.now() - last > KEEP_DAYS * 86400000) box.removeItem(session);
    if (!box.getItem(session)) Cache.clear();
  }

  const MESSAGES = {
    invalid_credentials: 'E-mail ou senha incorretos.', user_already_exists: 'Já existe uma conta com este e-mail. Toque em Entrar.', email_exists: 'Já existe uma conta com este e-mail. Toque em Entrar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.', email_address_invalid: 'Este e-mail não parece válido.', validation_failed: 'Confira o e-mail e a senha.',
    signup_disabled: 'Novos cadastros estão fechados. Fale com quem criou o app.', over_request_rate_limit: 'Muitas tentativas seguidas. Espere alguns minutos.',
    over_email_send_rate_limit: 'Já saíram muitos e-mails nesta hora. Tente de novo daqui a uma hora.', same_password: 'Escolha uma senha diferente da antiga.', session_not_found: 'Este link já foi usado ou venceu. Peça outro.',
    email_not_confirmed: 'Falta confirmar o e-mail.', email_address_not_authorized: 'O cadastro está pedindo confirmação por e-mail. Quem criou o app precisa desligar "Confirm email" no Supabase.',
    invite_not_found: 'Este convite não existe ou não vale mais. Peça outro.', invite_used: 'Este convite já foi usado por outra conta. Peça outro.', own_invite: 'Este convite é para outra pessoa: mande o link para ela.',
    not_allowed: 'Isso não existe mais ou só quem criou o momento pode mudar.', stale_version: 'Alguém acabou de mudar este momento. Tente de novo.', too_many: 'Chegou ao limite de momentos ou de itens.', too_big: 'Este momento ficou grande demais para salvar.',
    bad_home: 'Confira as cidades e as datas.',
    bad_moment: 'Algum momento está sem nome ou com as datas trocadas.',
    bad_name: 'Este nome não vale: escreva um só, sem vírgula.', both_linked: 'As duas pessoas já têm conta. Desligue uma delas antes de juntar.',
    42501: 'Você não tem permissão para isso.', PGRST205: 'O banco está desatualizado. Rode o schema.sql no Supabase.', PGRST202: 'O banco está desatualizado. Rode o schema.sql no Supabase.', 23514: 'Algum campo tem um valor que não é aceito.'
  };
  const offline = error => !navigator.onLine || /failed to fetch|load failed|networkerror|timed? ?out|aborted/i.test(error?.message || '') || ['AuthRetryableFetchError', 'TimeoutError', 'AbortError'].includes(error?.name);
  function explain(error) {
    if (offline(error)) return navigator.onLine ? 'O servidor não respondeu. Tente de novo em alguns instantes.' : 'Sem internet. Tente de novo quando a conexão voltar.';
    return MESSAGES[error?.message] || MESSAGES[error?.code] || (error?.code ? 'Algo deu errado. Tente de novo.' : error?.message || 'Algo deu errado. Tente de novo.');
  }
  async function run(query) { const { data, error } = await query; if (error) throw error; return data; }

  const FORMS = { entrar: ['Entrar'], criar: ['Criar conta'], esqueci: ['Mandar o link'], nova: ['Salvar senha'] };
  /* Who is calling and what is already waiting, before any form. */
  function inviteCard() {
    const { from, avatar, total, prepared = 0, since, moments } = invited, name = escapeHtml(from || 'Quem te chamou'), left = prepared && `${name} deixou <b>${plural(prepared, 'momento seu pronto', 'momentos seus prontos')}</b>`, rest = total - moments.length, face = avatar ? `<img src="${escapeHtml(avatar)}" alt="">` : escapeHtml((from || '?')[0].toUpperCase());
    return `<section class="invite-card"><span class="tile avatar huge">${face}</span><h1>${escapeHtml(from || 'Alguém')} te chamou para o TravelHub Friends</h1>
      <p>${total > 1 ? `Vocês já têm <b>${total} momentos</b> juntos${since ? ` desde ${since.slice(0, 4)}` : ''}${left ? `, e ${left}` : ''}. É só entrar para ver.` : left ? `${left}. É só entrar para ver.` : total ? 'É só entrar para ver.' : 'Um mapa com os momentos de vocês.'}</p>
      ${moments.length ? `<ul>${moments.map(one => `<li>${tile(icon('map-pin'))}<span class="row-text"><strong>${escapeHtml(one.name)}</strong><small>${escapeHtml([andList(one.cities.filter(Boolean)), one.startDate && formatDateRange(one.startDate, one.endDate)].filter(Boolean).join(', '))}</small></span></li>`).join('')}</ul>${rest > 0 ? `<p class="invite-rest">e mais ${plural(rest, 'momento', 'momentos')}</p>` : ''}` : ''}</section>`;
  }
  /* What the link brings. Without an answer the invite still waits, and is used after the login. */
  async function peek() {
    if (!waiting()) return;
    try {
      const found = await run(client.rpc('peek_invite', { p_code: waiting() }));
      if (found && !found.used) { invited = found; mode = 'criar'; return; }
      keep(''); mode = 'entrar'; notice = found ? 'Este convite já foi usado. Se foi por você, é só entrar.' : 'Este convite não vale mais. Peça outro para quem te chamou.';
    } catch (error) { if (!offline(error)) console.warn(error.message); mode = 'criar'; }
  }
  function screen(problem = '') {
    document.body.classList.add('signed-out');
    const email = $('login-form')?.elements.email?.value || '', fresh = mode === 'criar' || mode === 'nova';
    const tab = (value, text) => `<button type="button" data-login="${value}" class="${mode === value ? 'active' : ''}" aria-pressed="${mode === value}">${text}</button>`;
    const fields = {
      name: `<label class="field"><span class="label">Seu nome</span><input class="form-input" name="name" autocomplete="name" maxlength="60" placeholder="Como seus amigos te chamam" value="${escapeHtml($('login-form')?.elements.name?.value ?? invited?.name ?? '')}"></label>`,
      email: `<label class="field"><span class="label">E-mail</span><input class="form-input" name="email" type="email" autocomplete="username" autocapitalize="none" value="${escapeHtml(email)}"></label>`,
      password: `<div class="field"><label class="label" for="login-password">${mode === 'nova' ? 'Nova senha' : 'Senha'}</label><span class="with-eye"><input class="form-input" id="login-password" name="password" type="password" autocomplete="${fresh ? 'new-password' : 'current-password'}"${fresh ? ' placeholder="Pelo menos 8 caracteres"' : ''}><button type="button" class="icon-button" data-login="eye" aria-pressed="false" aria-label="Mostrar a senha">${icon('eye')}</button></span></div>`,
      keep: `<div class="login-line"><label class="tick"><input type="checkbox" name="keep"${keeping ? ' checked' : ''}>Manter conectado</label>${info(`Por ${KEEP_DAYS} dias neste aparelho, contados de novo a cada vez que você abre o app.`)}</div>`
    };
    helping = $('login-form')?.elements.helper?.checked ?? helping;
    // The one who invites may put moments in this account only if the person says so.
    const allow = invited?.name ? `<div class="login-line"><label class="tick"><input type="checkbox" name="helper"${helping ? ' checked' : ''}>${escapeHtml(invited.from || 'Quem me chamou')} pode colocar momentos na minha conta</label>${info('Assim você só conta suas viagens e a pessoa cadastra para você. Ela não vê os seus outros momentos, e dá para desligar quando quiser.')}</div>` : '';
    const shown = { entrar: ['email', 'password', 'keep'], criar: ['name', 'email', 'password', 'keep'], esqueci: ['email'], nova: ['password'] }[mode];
    const about = { esqueci: 'Você recebe um link para escolher outra senha.', nova: 'Escolha a sua senha nova.' }[mode] || 'Os momentos de vocês, no mesmo mapa.';
    const entry = ['entrar', 'criar'].includes(mode), guest = invited && entry, ready = invited ? invited.total + (invited.prepared || 0) : 0;
    $('login').classList.toggle('with-invite', Boolean(guest));
    $('login').innerHTML = problem ? `<div class="login-box"><h1>TravelHub Friends</h1><p>${problem}</p><button type="button" class="button" data-login="retry">Tentar de novo</button></div>` : `${guest ? inviteCard() : ''}<div class="login-box">
      ${guest ? `<h2>${mode === 'criar' ? 'Crie sua conta' : 'Entre na sua conta'}</h2>` : `<img src="icons/icon-192.png" alt="" width="64" height="64"><h1>TravelHub Friends</h1><p>${about}</p>`}
      ${notice ? `<p class="notice" role="status"><span>${notice}</span></p>` : ''}
      ${entry ? `<div class="segmented" role="group" aria-label="Entrar ou criar conta">${guest ? tab('criar', 'Criar conta') + tab('entrar', 'Já tenho conta') : tab('entrar', 'Entrar') + tab('criar', 'Criar conta')}</div>` : ''}
      <form id="login-form" method="post" novalidate>${shown.map(name => fields[name]).join('')}${guest ? allow : ''}
        <p class="error" role="alert"></p><button class="button">${guest && ready ? `${FORMS[mode][0]} e ver ${ready === 1 ? 'o momento' : `os ${ready} momentos`}` : FORMS[mode][0]}</button></form>
      ${mode === 'entrar' ? '<button type="button" class="link" data-login="esqueci">Esqueci a senha</button>' : ''}${Install.phone && !Install.installed() && !waiting() && mode !== 'nova' ? `<button type="button" class="link" data-install="open">${icon('smartphone')}Instalar no celular</button>` : ''}${mode === 'esqueci' ? '<button type="button" class="link" data-login="entrar">Voltar para entrar</button>' : ''}
      ${GOOGLE_LOGIN && entry ? '<button type="button" class="button outlined" data-login="google">Continuar com o Google</button>' : ''}</div>`;
    notice = '';
    refreshIcons();
  }
  /* Offers the browser's own place for passwords. Where it does not exist, the fields already tell the browser what they are. */
  function offerPassword(email, password, name) {
    if (window.PasswordCredential && email) navigator.credentials.store(new PasswordCredential({ id: email, password, name })).catch(() => {});
  }
  const links = person => window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'thf-mail' } }).auth.resetPasswordForEmail(person, { redirectTo: home() });
  async function submit(form) {
    const { name, email, password, keep: stay } = form.elements, message = form.querySelector('.error'), send = form.querySelector('.button:not([type])'), who = email?.value.trim(), secret = password?.value;
    message.textContent = name && !name.value.trim() ? 'Escreva seu nome.' : email && (!who || !email.checkValidity()) ? 'Confira o e-mail.' : !password ? '' : ['criar', 'nova'].includes(mode) && secret.length < 8 ? 'A senha precisa ter pelo menos 8 caracteres.' : !secret ? 'Escreva a senha.' : '';
    if (message.textContent) return;
    send.disabled = true;
    try {
      if (mode === 'esqueci') {
        await run(links(who));
        mode = 'entrar'; notice = `Se existir uma conta com ${escapeHtml(who)}, o link chega em alguns minutos. Olhe também o spam.`; screen();
      } else if (mode === 'nova') {
        const { user: person } = await run(client.auth.updateUser({ password: secret }));
        offerPassword(person.email, secret, nameOf(person)); mode = 'entrar'; enter(person); showToast('Senha nova salva.', 'success');
      } else {
        keeping = stay.checked; seen(); helping = Boolean(form.elements.helper?.checked);
        born = mode === 'criar';
        const data = mode === 'criar' ? await run(client.auth.signUp({ email: who, password: secret, options: { data: { display_name: name.value.trim() }, emailRedirectTo: home() } })) : await run(client.auth.signInWithPassword({ email: who, password: secret }));
        offerPassword(who, secret, name?.value.trim() || nameOf(data.user));
        if (!data.session) message.textContent = 'Conta criada. Confirme pelo link que mandamos no seu e-mail e depois entre.';
      }
    } catch (error) { message.textContent = mode === 'esqueci' && error.code === 'email_address_not_authorized' ? 'Ainda não dá para mandar e-mail para este endereço. Peça ajuda a quem criou o app.' : explain(error); }
    send.disabled = false;
  }
  /* The link of the e-mail opens in any browser, not only in the one that asked for it. */
  async function fromLink() {
    const sent = new URLSearchParams(location.hash.slice(1));
    if (!sent.has('error_code') && sent.get('type') !== 'recovery') return false;
    history.replaceState(null, '', location.pathname);
    mode = 'nova';
    const { error } = sent.has('error_code') ? { error: true } : await client.auth.setSession({ access_token: sent.get('access_token'), refresh_token: sent.get('refresh_token') });
    if (error) { mode = 'esqueci'; notice = 'Este link já foi usado ou venceu. Peça outro.'; }
    screen();
    return true;
  }
  /* The app starts once; leaving the account loads the page again, so nothing of one person stays for the next. */
  function enter(person) {
    user = person;
    if (started) return;
    started = true; seen();
    document.body.classList.remove('signed-out'); $('login').innerHTML = '';
    initializeTravelHub();
    acceptInvite();
  }
  async function acceptInvite() {
    const code = waiting();
    if (!code) {
      // A new account starts by saying where its trips leave from.
      if ((born || Date.now() - Date.parse(user.created_at) < 864e5) && !Cache.read('homes-asked')) { await Promise.all([Journeys.load(true), Social.company()]); if (Homes.unknown()) Homes.begin(() => switchView('dashboard')); }
      return;
    }
    try { await join(code); } catch (error) { if (offline(error)) return; keep(''); showToast(explain(error), 'error'); }
  }
  /* The link of one moment opens it; the one of a person brings several, to accept or refuse. */
  async function join(text) {
    const { trip, from, owner } = await run(client.rpc('accept_invite', { p_code: clean(text) }));
    if (helping && owner) await run(client.rpc('allow_helper', { p_user: owner, p_on: true })).catch(error => console.warn(error.message));
    keep(''); invited = null; helping = false;
    await Promise.all([Journeys.load(true), Social.company()]);
    if (trip) { Journeys.detail(trip); showToast('Você entrou neste momento.', 'success'); } else Social.welcome(from);
  }
  const remember = person => { if (keeping) attempt(() => localStorage.setItem('thf:last', JSON.stringify({ id: person.id, user_metadata: { display_name: nameOf(person) } }))); };
  const last = () => attempt(() => JSON.parse(localStorage.getItem('thf:last')));

  async function start() {
    const code = clean(inLink(location.href));
    if (code) { keep(code); history.replaceState(null, '', location.pathname); }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (!window.supabase || !window.L) { screen('O app não carregou inteiro. Confira a internet e tente de novo.'); return; }
    forgetOld();
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', storage: box, detectSessionInUrl: () => new URLSearchParams(location.search).has('code') }, global: { fetch: (url, options = {}) => fetch(url, { ...options, signal: options.signal || AbortSignal.timeout?.(25000) }) } });
    const saved = await fromLink() ? null : (await client.auth.getSession().catch(() => ({}))).data?.session;
    // Without internet an old session is not renewed: the last person of this device still sees the saved copy.
    const person = saved?.user || (mode !== 'nova' && !navigator.onLine && last());
    if (person) enter(person); else if (mode !== 'nova' && !document.querySelector('.login-box')) { await Promise.race([peek(), new Promise(done => setTimeout(done, 5000))]); screen(); }
    client.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT') { Cache.clear(); location.replace(home()); return; }
      if (!next?.user || mode === 'nova') return;
      if (user && user.id !== next.user.id) { location.reload(); return; }
      remember(next.user);
      // Supabase asks not to call the API inside this notice.
      setTimeout(() => enter(next.user));
    });
  }
  document.addEventListener('submit', event => { if (event.target.id === 'login-form') { event.preventDefault(); submit(event.target); } });
  document.addEventListener('click', async event => {
    const action = event.target.closest('[data-login]')?.dataset.login;
    if (action === 'eye') { const field = $('login-password'), show = field.type === 'password', eye = event.target.closest('button'); field.type = show ? 'text' : 'password'; eye.setAttribute('aria-pressed', show); eye.setAttribute('aria-label', show ? 'Esconder a senha' : 'Mostrar a senha'); eye.innerHTML = icon(show ? 'eye-off' : 'eye'); refreshIcons(); field.focus(); }
    else if (action === 'retry') location.reload();
    else if (action === 'google') { try { await run(client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: home() } })); } catch (error) { showToast(explain(error), 'error'); } }
    else if (action) { mode = action; screen(); }
  });
  /* A link opened with the app already on the screen. */
  window.addEventListener('hashchange', () => { const code = clean(inLink(location.href)); if (code && started) { keep(code); location.replace(home()); } });
  /* Brings what friends changed when the app comes back to the screen and at each change of page, unless something is being filled in. */
  let asked = 0;
  function refresh(rest = 0) {
    if (!started || !Journeys.ready() || Journeys.isEditing() || document.querySelector('dialog[open]') || Date.now() - asked < rest) return;
    asked = Date.now(); Journeys.load(); Social.refresh();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { seen(); refresh(); } });
  return {
    start, join, clean, explain, offline, run, refresh, db: () => client, me: () => user?.id || '', name: () => nameOf(user),
    async rename(name, more = {}) { await run(client.auth.updateUser({ data: { display_name: name } })); await run(client.from('profiles').update({ display_name: name, ...more }).eq('id', user.id)); user = { ...user, user_metadata: { ...user.user_metadata, display_name: name } }; remember(user); },
    leave: () => client.auth.signOut({ scope: 'local' }),
    /* The password again, so nobody does it on a device left open. Leaving loads the page again. */
    async erase(password) {
      try { await run(client.auth.signInWithPassword({ email: user.email, password })); } catch (error) { throw error.code === 'invalid_credentials' ? new Error('Senha incorreta.') : error; }
      await run(client.rpc('delete_account')); await client.auth.signOut({ scope: 'local' }).catch(() => {});
      Cache.clear(); location.replace(home());
    },
    link: code => `${home()}?convite=${code}`
  };
})();
