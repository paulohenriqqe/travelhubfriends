/* Login, invites opened by link and the start of the app. Nothing of the app is drawn before there is an account. */
const Account = (() => {
  let client = null, user = null, mode = 'entrar', started = false;
  const $ = id => document.getElementById(id), INVITE = 'thf-invite';
  const nameOf = person => person?.user_metadata?.display_name || person?.user_metadata?.full_name || person?.user_metadata?.name || 'Viajante';
  const home = () => location.origin + location.pathname;
  const clean = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const waiting = () => { try { return sessionStorage.getItem(INVITE) || ''; } catch { return ''; } };
  const keep = code => { try { code ? sessionStorage.setItem(INVITE, code) : sessionStorage.removeItem(INVITE); } catch {} };

  const MESSAGES = {
    invalid_credentials: 'E-mail ou senha incorretos.', user_already_exists: 'Já existe uma conta com este e-mail. Toque em Entrar.', email_exists: 'Já existe uma conta com este e-mail. Toque em Entrar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.', email_address_invalid: 'Este e-mail não parece válido.', validation_failed: 'Confira o e-mail e a senha.',
    signup_disabled: 'Novos cadastros estão fechados. Fale com quem criou o app.', over_request_rate_limit: 'Muitas tentativas seguidas. Espere alguns minutos.',
    email_not_confirmed: 'Falta confirmar o e-mail.', email_address_not_authorized: 'O cadastro está pedindo confirmação por e-mail. Quem criou o app precisa desligar "Confirm email" no Supabase.',
    invite_not_found: 'Este convite não existe ou não vale mais. Peça outro.', invite_used: 'Este convite já foi usado por outra conta. Peça outro.', own_invite: 'Este convite é para outra pessoa: mande o link para ela.',
    not_allowed: 'Isso não existe mais ou só quem criou o momento pode mudar.', stale_version: 'Este momento foi alterado em outro aparelho. Atualize a página antes de salvar.', too_big: 'Este momento ficou grande demais para salvar.',
    bad_name: 'Este nome não vale: escreva uma pessoa só, sem vírgula.', both_linked: 'As duas pessoas já têm conta. Desligue uma delas antes de juntar.',
    42501: 'Você não tem permissão para isso.', PGRST205: 'O banco está desatualizado. Rode o schema.sql no Supabase.', PGRST202: 'O banco está desatualizado. Rode o schema.sql no Supabase.', 23514: 'Algum campo tem um valor que não é aceito.'
  };
  const offline = error => !navigator.onLine || /failed to fetch|load failed|networkerror|timed? ?out|aborted/i.test(error?.message || '') || ['AuthRetryableFetchError', 'TimeoutError', 'AbortError'].includes(error?.name);
  function explain(error) {
    if (offline(error)) return navigator.onLine ? 'O servidor não respondeu. Tente de novo em alguns instantes.' : 'Sem internet. Tente de novo quando a conexão voltar.';
    return MESSAGES[error?.message] || MESSAGES[error?.code] || (error?.code ? 'Algo deu errado. Tente de novo.' : error?.message || 'Algo deu errado. Tente de novo.');
  }
  async function run(query) { const { data, error } = await query; if (error) throw error; return data; }

  function screen(problem = '') {
    document.body.classList.add('signed-out');
    const creating = mode === 'criar', tab = (value, text) => `<button type="button" data-login="${value}" class="${mode === value ? 'active' : ''}" aria-pressed="${mode === value}">${text}</button>`;
    $('login').innerHTML = problem ? `<div class="login-box"><h1>TravelHub Friends</h1><p>${problem}</p><button type="button" class="button" data-login="retry">Tentar de novo</button></div>` : `<div class="login-box">
      <img src="icons/icon-192.png" alt="" width="64" height="64"><h1>TravelHub Friends</h1><p>Os momentos de vocês, no mesmo mapa.</p>
      ${waiting() ? '<p class="notice"><span>Você recebeu um convite. Entre ou crie sua conta para ver.</span></p>' : ''}
      <div class="segmented" role="group" aria-label="Entrar ou criar conta">${tab('entrar', 'Entrar')}${tab('criar', 'Criar conta')}</div>
      <form id="login-form" novalidate>
        ${creating ? '<label class="field"><span class="label">Seu nome</span><input class="form-input" name="name" autocomplete="name" maxlength="60" placeholder="Como seus amigos te chamam"></label>' : ''}
        <label class="field"><span class="label">E-mail</span><input class="form-input" name="email" type="email" autocomplete="email" autocapitalize="none"></label>
        <label class="field"><span class="label">Senha</span><input class="form-input" name="password" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}"${creating ? ' placeholder="Pelo menos 8 caracteres"' : ''}></label>
        <p class="error" role="alert"></p><button class="button">${creating ? 'Criar conta' : 'Entrar'}</button></form>
      ${GOOGLE_LOGIN ? '<button type="button" class="button outlined" data-login="google">Continuar com o Google</button>' : ''}</div>`;
  }
  async function submit(form) {
    const field = name => form.elements[name]?.value.trim() || '', message = form.querySelector('.error'), send = form.querySelector('.button'), creating = mode === 'criar', password = form.elements.password.value;
    message.textContent = creating && !field('name') ? 'Escreva seu nome.' : !field('email') || !form.elements.email.checkValidity() ? 'Confira o e-mail.' : creating && password.length < 8 ? 'A senha precisa ter pelo menos 8 caracteres.' : !password ? 'Escreva a senha.' : '';
    if (message.textContent) return;
    send.disabled = true;
    try {
      const data = creating ? await run(client.auth.signUp({ email: field('email'), password, options: { data: { display_name: field('name') }, emailRedirectTo: home() } })) : await run(client.auth.signInWithPassword({ email: field('email'), password }));
      if (creating && !data.session) message.textContent = 'Conta criada. Confirme pelo link que mandamos no seu e-mail e depois entre.';
    } catch (error) { message.textContent = explain(error); }
    send.disabled = false;
  }
  /* The app starts once; leaving the account loads the page again, so nothing of one person stays for the next. */
  function enter(person) {
    user = person;
    if (started) return;
    started = true;
    document.body.classList.remove('signed-out'); $('login').innerHTML = '';
    initializeTravelHub();
    acceptInvite();
  }
  async function acceptInvite() {
    const code = waiting();
    if (!code) return;
    keep('');
    try { await join(code); } catch (error) { showToast(explain(error), 'error'); }
  }
  async function join(code) {
    const id = await run(client.rpc('join_trip', { p_code: clean(code) }));
    await Journeys.load(true); Journeys.detail(id); showToast('Você entrou neste momento.', 'success');
  }
  const remember = person => { try { localStorage.setItem('thf:last', JSON.stringify({ id: person.id, user_metadata: { display_name: nameOf(person) } })); } catch {} };
  const last = () => { try { return JSON.parse(localStorage.getItem('thf:last')); } catch { return null; } };

  async function start() {
    const [, code] = location.hash.match(/^#\/?entrar\/([\w-]+)/) || [];
    if (code) { keep(clean(code)); mode = 'criar'; history.replaceState(null, '', location.pathname); }
    else if (waiting()) mode = 'criar';
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (!window.supabase || !window.L) { screen('O app não carregou inteiro. Confira a internet e tente de novo.'); return; }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce' }, global: { fetch: (url, options = {}) => fetch(url, { ...options, signal: options.signal || AbortSignal.timeout?.(25000) }) } });
    const session = (await client.auth.getSession().catch(() => ({}))).data?.session;
    // Without internet an old session is not renewed: the last person of this device still sees the saved copy.
    const person = session?.user || (!navigator.onLine && last());
    if (person) enter(person); else screen();
    client.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT') { Cache.clear(); location.replace(home()); return; }
      if (!next?.user) return;
      if (user && user.id !== next.user.id) { location.reload(); return; }
      remember(next.user);
      // Supabase asks not to call the API inside this notice.
      setTimeout(() => enter(next.user));
    });
  }
  document.addEventListener('submit', event => { if (event.target.id === 'login-form') { event.preventDefault(); submit(event.target); } });
  document.addEventListener('click', async event => {
    const action = event.target.closest('[data-login]')?.dataset.login;
    if (action === 'retry') location.reload();
    else if (action === 'google') { try { await run(client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: home() } })); } catch (error) { showToast(explain(error), 'error'); } }
    else if (action) { mode = action; screen(); }
  });
  /* A link opened with the app already on the screen. */
  window.addEventListener('hashchange', () => { const [, code] = location.hash.match(/^#\/?entrar\/([\w-]+)/) || []; if (code && started) { keep(clean(code)); location.replace(home()); } });
  /* Back to the app: brings what friends changed, unless something is being filled in. */
  document.addEventListener('visibilitychange', () => { if (!document.hidden && started && !Journeys.isEditing() && !document.querySelector('dialog[open]')) { Journeys.load(); Social.refresh(); } });
  return {
    start, join, clean, explain, offline, run, db: () => client, me: () => user?.id || '', name: () => nameOf(user),
    async rename(name, more = {}) { await run(client.auth.updateUser({ data: { display_name: name } })); await run(client.from('profiles').update({ display_name: name, ...more }).eq('id', user.id)); user = { ...user, user_metadata: { ...user.user_metadata, display_name: name } }; remember(user); },
    leave: () => client.auth.signOut({ scope: 'local' }),
    link: code => `${home()}#entrar/${code}`
  };
})();
