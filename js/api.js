/* Toda conversa com o Supabase passa por este arquivo. */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

/* Devolve um aviso quando o config.js ainda não está certo. */
export function configProblem() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return 'missing';
  if (/^sb_secret_/.test(SUPABASE_ANON_KEY)) return 'secret';
  try { if (JSON.parse(atob(SUPABASE_ANON_KEY.split('.')[1])).role === 'service_role') return 'secret'; } catch { /* chave nova não é JWT */ }
  return '';
}

let client;
export function connect() {
  if (!window.supabase) throw new Error('library');
  client = window.supabase.createClient(SUPABASE_URL.trim().replace(/\/+$/, ''), SUPABASE_ANON_KEY.trim(), { auth: { flowType: 'pkce' } });
}

const run = async query => {
  const { data, error } = await query;
  if (error) throw error;
  return data;
};
/* Editar ou apagar algo sem permissão não dá erro no banco: só não muda nada. Aqui vira erro. */
const changed = async query => { const rows = await run(query.select('*')); if (!rows.length) throw new Error('not_allowed'); return rows[0]; };
const homeUrl = () => location.origin + location.pathname;

export const auth = {
  session: async () => (await client.auth.getSession()).data.session,
  onChange: handler => client.auth.onAuthStateChange((event, session) => handler(event, session)),
  signUp: (name, email, password) => run(client.auth.signUp({ email, password, options: { data: { display_name: name }, emailRedirectTo: homeUrl() } })),
  signIn: (email, password) => run(client.auth.signInWithPassword({ email, password })),
  google: () => run(client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: homeUrl() } })),
  signOut: () => client.auth.signOut({ scope: 'local' })
};

const MEMBERS = 'trip_id, user_id, role, joined_at, profiles(display_name)';
const TRIP = 'id, name, kind, destination, start_date, end_date, invite_code, created_at';
const ITEM = 'id, trip_id, title, category, item_date, item_time, city, address, lat, lng, estimated_cost, is_shared, url, notes, created_by, created_at';
const person = row => ({ trip_id: row.trip_id, user_id: row.user_id, role: row.role, name: row.profiles?.display_name || 'Viajante' });

export const trips = {
  async list() {
    const [rows, members] = await Promise.all([run(client.from('trips').select(TRIP)), run(client.from('trip_members').select(MEMBERS).order('joined_at'))]);
    return rows.map(trip => ({ ...trip, members: members.filter(row => row.trip_id === trip.id).map(person) }));
  },
  async open(id) {
    const [trip, members, items] = await Promise.all([
      run(client.from('trips').select(TRIP).eq('id', id).maybeSingle()),
      run(client.from('trip_members').select(MEMBERS).eq('trip_id', id).order('joined_at')),
      run(client.from('itinerary_items').select(ITEM).eq('trip_id', id).order('created_at'))]);
    return trip && { ...trip, members: members.map(person), items };
  },
  create: values => run(client.rpc('create_trip', { p_name: values.name, p_kind: values.kind, p_destination: values.destination, p_start: values.start_date, p_end: values.end_date })),
  update: (id, values) => changed(client.from('trips').update(values).eq('id', id)),
  remove: id => changed(client.from('trips').delete().eq('id', id)),
  join: code => run(client.rpc('join_trip', { p_code: code })),
  renewInvite: id => run(client.rpc('renew_invite', { p_trip: id })),
  removeMember: (id, user) => changed(client.from('trip_members').delete().eq('trip_id', id).eq('user_id', user))
};

export const items = {
  create: (tripId, values) => run(client.from('itinerary_items').insert({ trip_id: tripId, ...values })),
  update: (id, values) => changed(client.from('itinerary_items').update(values).eq('id', id)),
  remove: id => changed(client.from('itinerary_items').delete().eq('id', id))
};

/* O que deu errado, em português. */
const MESSAGES = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  user_already_exists: 'Já existe uma conta com este e-mail. Toque em Entrar.',
  email_exists: 'Já existe uma conta com este e-mail. Toque em Entrar.',
  weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
  email_address_invalid: 'Este e-mail não parece válido.',
  validation_failed: 'Confira o e-mail e a senha.',
  email_not_confirmed: 'Falta confirmar o e-mail. Procure a mensagem na sua caixa de entrada.',
  signup_disabled: 'Novos cadastros estão fechados. Fale com quem criou o app.',
  email_address_not_authorized: 'O Supabase não conseguiu mandar o e-mail de confirmação. Quem criou o app precisa desligar "Confirm email" no painel.',
  over_email_send_rate_limit: 'Muitos cadastros em pouco tempo. Quem criou o app precisa desligar "Confirm email" no painel.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Espere alguns minutos.',
  invite_not_found: 'Não achei nenhuma viagem com este código. Confira com quem te convidou.',
  not_allowed: 'Isso não existe mais ou só quem criou a viagem pode mudar.',
  library: 'Não consegui carregar o app inteiro. Confira a internet e abra de novo.',
  '42501': 'Você não tem permissão para isso. Se acabou de criar o app, rode o schema.sql no Supabase.',
  '42P01': 'Faltam as tabelas. Rode o schema.sql no Supabase.',
  PGRST205: 'Faltam as tabelas. Rode o schema.sql no Supabase.',
  PGRST202: 'Faltam as funções. Rode o schema.sql no Supabase.',
  '23514': 'Algum campo tem um valor que não é aceito. Confira as datas, o valor e o link.'
};
export function explain(error) {
  if (isOffline(error)) return navigator.onLine ? 'Não consegui falar com o servidor. Se o app ficou mais de uma semana sem uso, reative o projeto no painel do Supabase.' : 'Sem internet. Tente de novo quando a conexão voltar.';
  return MESSAGES[error?.message] || MESSAGES[error?.code] || 'Algo deu errado. Tente de novo.';
}
export const isOffline = error => !navigator.onLine || /failed to fetch|load failed|networkerror/i.test(error?.message || '') || error?.name === 'AuthRetryableFetchError';
