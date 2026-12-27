/* Começo do app: decide a tela, guarda o estado e liga os botões. */
import { GOOGLE_LOGIN } from './config.js';
import { $, toast, cleanCode } from './js/util.js';
import { cache, pendingInvite } from './js/cache.js';
import { auth, trips, items, connect, configProblem, explain, isOffline } from './js/api.js';
import { tripDialog, joinDialog, inviteDialog, membersDialog, itemDialog, closeDialog } from './js/dialogs.js';
import { setupView, errorView, loginView, homeView, tripView } from './js/views.js';
import { tripMap, refreshMap } from './js/map.js';

const root = $('#app');
const state = { user: null, loginMode: pendingInvite.waiting() ? 'criar' : 'entrar', invited: pendingInvite.waiting(), tab: 'roteiro', trip: null, stale: false };
const userName = user => user.user_metadata?.display_name || user.user_metadata?.full_name || user.user_metadata?.name || '';
let turn = 0; // se a pessoa troca de tela no meio de uma busca, a resposta antiga é ignorada

/* ---------- Telas ---------- */

/* Endereços: #/ (início), #/viagem/ID e #/entrar/CODIGO */
async function show({ quiet = false } = {}) {
  const mine = ++turn, [, page, value] = location.hash.split('/');
  if (page === 'entrar') {
    pendingInvite.set(cleanCode(value));
    state.invited = true;
    history.replaceState(null, '', location.pathname);
    if (!state.user) state.loginMode = 'criar';
  }
  if (!state.user) { root.innerHTML = loginView(state.loginMode, state.invited, GOOGLE_LOGIN); document.title = 'Bora'; return; }
  if (state.invited || page === 'entrar') { state.invited = false; if (await useInvite()) return; }

  if (!quiet) { closeDialog(); root.innerHTML = '<p class="loading" role="status">Carregando…</p>'; }
  if (page === 'viagem') await showTrip(value, mine, quiet); else await showHome(mine, quiet);
}

/* Busca no servidor; sem internet, usa a última cópia deste aparelho. */
async function load(key, request) {
  try {
    const data = await request();
    if (data) cache.save(state.user.id, key, data);
    return { data, stale: false };
  } catch (error) {
    const data = isOffline(error) && cache.read(state.user.id, key);
    if (data) return { data, stale: true };
    throw error;
  }
}

async function showHome(mine, quiet) {
  try {
    const { data, stale } = await load('home', trips.list);
    if (mine !== turn) return;
    state.trip = null; document.title = 'Bora';
    root.innerHTML = homeView(data, userName(state.user), stale);
  } catch (error) { if (mine === turn) fail(error, quiet); }
}

async function showTrip(id, mine, quiet) {
  try {
    const { data, stale } = await load(`trip:${id}`, () => trips.open(id));
    if (mine !== turn) return;
    if (!data) { toast('Esta viagem não existe mais ou você não participa dela.', 'error'); location.hash = '#/'; return; }
    if (state.trip?.id !== id) state.tab = 'roteiro';
    state.trip = { ...data, me: state.user.id }; state.stale = stale; document.title = `${data.name}, Bora`;
    drawTrip();
  } catch (error) { if (mine === turn) fail(error, quiet); }
}

function drawTrip() {
  root.innerHTML = tripView(state.trip, state.user.id, state.tab, state.stale);
  const node = $('#map');
  if (node) tripMap(node, state.trip.items, state.stale ? null : editItem);
}

function fail(error, quiet) {
  console.error(error);
  if (quiet) toast(explain(error), 'error'); else root.innerHTML = errorView(explain(error));
}

async function useInvite() {
  const code = pendingInvite.take();
  if (!code) return false;
  try { openTrip(await trips.join(code)); toast('Você entrou na viagem.'); return true; }
  catch (error) { toast(explain(error), 'error'); return false; }
}

const openTrip = id => { const hash = `#/viagem/${id}`; if (location.hash === hash) show(); else location.hash = hash; };
/* Salvou: fecha o formulário e redesenha com o que está no banco. */
const saved = (message, work) => async (...values) => { await work(...values); toast(message); show({ quiet: true }); };

/* ---------- Ações ---------- */

function editItem(id) {
  const item = state.trip.items.find(row => row.id === id);
  if (item) itemDialog(state.trip, item, saved('Item salvo.', values => items.update(id, values)), saved('Item apagado.', () => items.remove(id)));
}

const actions = {
  retry: () => location.reload(),
  'login-mode'(button) { state.loginMode = button.dataset.mode; show(); },
  async google() { try { await auth.google(); } catch (error) { toast(explain(error), 'error'); } },
  async 'sign-out'() { cache.clear(); await auth.signOut(); },
  refresh: () => show({ quiet: true }).then(() => toast('Atualizado.')),
  'new-trip': () => tripDialog(null, async values => { openTrip(await trips.create(values)); toast('Criado. Agora é só convidar a turma.'); }),
  join: () => joinDialog(async code => { openTrip(await trips.join(code)); toast('Você entrou na viagem.'); }),
  'edit-trip': () => tripDialog(state.trip, saved('Viagem salva.', values => trips.update(state.trip.id, values))),
  async 'delete-trip'() {
    if (!confirm(`Apagar "${state.trip.name}" e todo o roteiro, para todo mundo? Não dá para desfazer.`)) return;
    try { await trips.remove(state.trip.id); toast('Viagem apagada.'); location.hash = '#/'; } catch (error) { toast(explain(error), 'error'); }
  },
  invite: () => inviteDialog(state.trip),
  members: () => membersDialog(state.trip, state.user.id, {
    remove: saved('Pessoa retirada e código trocado.', async user => { await trips.removeMember(state.trip.id, user); await trips.renewInvite(state.trip.id); }),
    renew: saved('Código trocado.', () => trips.renewInvite(state.trip.id)),
    leave: async () => { await trips.removeMember(state.trip.id, state.user.id); toast('Você saiu da viagem.'); location.hash = '#/'; }
  }),
  'new-item': () => itemDialog(state.trip, null, saved('Adicionado ao roteiro.', values => items.create(state.trip.id, values))),
  'edit-item': button => editItem(button.dataset.id),
  tab(button) {
    state.tab = button.dataset.tab;
    $('.trip').dataset.tab = state.tab;
    document.querySelectorAll('[data-action=tab]').forEach(tab => tab.setAttribute('aria-pressed', tab === button));
    refreshMap();
  }
};
root.addEventListener('click', event => { const button = event.target.closest('[data-action]'); if (button) actions[button.dataset.action]?.(button); });

root.addEventListener('submit', async event => {
  if (event.target.id !== 'login') return;
  event.preventDefault();
  const form = event.target, message = $('.form-error', form), save = $('.primary', form), creating = state.loginMode === 'criar';
  const name = form.elements.name?.value.trim(), email = form.email.value.trim(), password = form.password.value;
  message.textContent = '';
  if (creating && !name) { message.textContent = 'Escreva seu nome.'; return; }
  if (!form.email.checkValidity()) { message.textContent = 'Confira o e-mail.'; return; }
  if (!password || (creating && password.length < 8)) { message.textContent = creating ? 'A senha precisa ter pelo menos 8 caracteres.' : 'Escreva a senha.'; return; }
  save.disabled = true;
  try {
    if (creating) {
      const { session } = await auth.signUp(name, email, password);
      if (!session) message.textContent = 'Conta criada. Confirme pelo link que mandamos no seu e-mail e depois entre.';
    } else await auth.signIn(email, password);
  } catch (error) { message.textContent = explain(error); }
  save.disabled = false;
});

window.addEventListener('hashchange', () => show());
window.addEventListener('online', () => state.user && !$('#dialog').open && show({ quiet: true }));
/* Voltou para o app: busca o que os amigos mudaram, sem atrapalhar quem está preenchendo algo. */
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.user && !$('#dialog').open) show({ quiet: true }); });

/* ---------- Início ---------- */
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(error => console.warn('Sem modo offline:', error));
  const problem = configProblem();
  if (problem) { root.innerHTML = setupView(problem); return; }
  try {
    connect();
    const session = await auth.session();
    // Sem internet, a sessão vencida não renova: mostra a última cópia de quem usou o app.
    state.user = session?.user || (!navigator.onLine && cache.read('last', 'user')) || null;
    if (session) cache.save('last', 'user', { id: session.user.id, user_metadata: { display_name: userName(session.user) } });
  } catch (error) { root.innerHTML = errorView(explain(error)); return; }
  auth.onChange((event, session) => {
    const before = state.user?.id, after = session?.user?.id;
    if (event === 'SIGNED_OUT') { cache.clear(); state.user = null; state.trip = null; closeDialog(); location.hash = '#/'; show(); return; }
    if (!after) return;
    state.user = session.user;
    cache.save('last', 'user', { id: after, user_metadata: { display_name: userName(session.user) } });
    // O Supabase pede para não chamar a API dentro deste aviso, por isso o setTimeout.
    if (before !== after) setTimeout(show);
  });
  show();
}
/* As bibliotecas do CDN carregam antes dos módulos, mas podem falhar: start() avisa se faltar alguma. */
start();
