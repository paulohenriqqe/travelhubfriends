/* O desenho de cada tela. Aqui só entra dado e sai HTML; as ações ficam no app.js. */
import { esc, safeUrl, dateRange, longDate, countdown, today, money, toCents } from './util.js';
import { icon } from './icons.js';
import { splitCosts } from './costs.js';
import { mapsLink } from './map.js';
import { CATEGORIES } from './dialogs.js';

const initials = members => `<span class="avatars" aria-label="${members.length} ${members.length === 1 ? 'participante' : 'participantes'}">${members.slice(0, 4).map(member => `<span class="avatar" title="${esc(member.name)}">${esc(member.name[0].toUpperCase())}</span>`).join('')}${members.length > 4 ? `<span class="avatar more">+${members.length - 4}</span>` : ''}</span>`;
const offlineNote = stale => stale ? `<p class="notice">${icon('semrede')}Sem internet. Você está vendo a última versão salva neste aparelho.</p>` : '';

export const setupView = problem => `<main class="narrow"><h1>Bora</h1>${problem === 'secret'
  ? '<h2>Esta chave não pode ficar no app</h2><p>No <code>config.js</code> está a chave secreta, que dá acesso a tudo. Apague-a do arquivo, troque por uma nova no painel do Supabase e use a <strong>Publishable key</strong>, que começa com <code>sb_publishable_</code>.</p>'
  : '<h2>Falta ligar o Supabase</h2><p>Abra o arquivo <code>config.js</code> e cole a <strong>Project URL</strong> e a <strong>Publishable key</strong> do seu projeto. O passo a passo está no <code>README.md</code>.</p>'}</main>`;

export const errorView = message => `<main class="narrow"><h1>Bora</h1><p>${esc(message)}</p><button class="primary" data-action="retry">Tentar de novo</button></main>`;

export const loginView = (mode, invited, google) => `<main class="login"><div class="login-brand"><h1>Bora</h1><p>A viagem inteira num lugar só, com todo mundo dentro.</p></div>
  <div class="login-box">${invited ? '<p class="notice">Você recebeu um convite. Entre ou crie sua conta para ver.</p>' : ''}
    <div class="tabs" role="group" aria-label="Entrar ou criar conta">${[['entrar', 'Entrar'], ['criar', 'Criar conta']].map(([value, label]) => `<button type="button" data-action="login-mode" data-mode="${value}" aria-pressed="${mode === value}">${label}</button>`).join('')}</div>
    <form id="login" novalidate>
      ${mode === 'criar' ? '<label>Seu nome<input name="name" autocomplete="name" maxlength="60" required placeholder="Como seus amigos te chamam"></label>' : ''}
      <label>E-mail<input name="email" type="email" autocomplete="email" autocapitalize="none" required></label>
      <label>Senha<input name="password" type="password" autocomplete="${mode === 'criar' ? 'new-password' : 'current-password'}" required minlength="8"${mode === 'criar' ? ' placeholder="Pelo menos 8 caracteres"' : ''}></label>
      <p class="form-error" role="alert"></p><button class="primary">${mode === 'criar' ? 'Criar conta' : 'Entrar'}</button></form>
    ${google ? '<button type="button" class="secondary wide" data-action="google">Continuar com o Google</button>' : ''}</div></main>`;

const topbar = (left, right) => `<header class="topbar">${left}<div class="row">${right}</div></header>`;
const button = (action, shape, label) => `<button type="button" class="icon-button" data-action="${action}" aria-label="${label}" title="${label}">${icon(shape)}</button>`;

const tripCard = trip => { const soon = countdown(trip.start_date, trip.end_date); return `<a class="trip-card" href="#/viagem/${trip.id}"><span class="badge">${icon(trip.kind === 'evento' ? 'festa' : 'viagem')}</span>
  <span class="trip-text"><strong>${esc(trip.name)}</strong>${trip.destination ? `<span>${esc(trip.destination)}</span>` : ''}<span>${dateRange(trip.start_date, trip.end_date)}</span></span>
  <span class="trip-end">${soon ? `<span class="flag">${soon}</span>` : ''}${initials(trip.members)}</span></a>`; };

export function homeView(trips, name, stale) {
  const past = trip => trip.start_date && (trip.end_date || trip.start_date) < today();
  const next = trips.filter(trip => !past(trip)).sort((a, b) => (a.start_date || '9999').localeCompare(b.start_date || '9999') || a.name.localeCompare(b.name));
  const done = trips.filter(past).sort((a, b) => b.start_date.localeCompare(a.start_date));
  const list = (title, rows) => rows.length ? `<section><h2>${title}</h2><div class="trip-list">${rows.map(tripCard).join('')}</div></section>` : '';
  return `${topbar('<a class="brand" href="#/">Bora</a>', `<span class="who">${esc(name)}</span>${button('sign-out', 'sair', 'Sair da conta')}`)}
    <main>${offlineNote(stale)}
      <div class="actions"><button class="primary" data-action="new-trip" ${stale ? 'disabled' : ''}>${icon('mais')}Criar</button><button class="secondary" data-action="join" ${stale ? 'disabled' : ''}>Entrar com código</button></div>
      ${trips.length ? list('Vem aí', next) + list('Já foi', done) : '<div class="empty"><h2>Nenhuma viagem por aqui</h2><p>Crie a primeira e mande o convite para a turma, ou entre com o código que você recebeu.</p></div>'}</main>`;
}

const itemCard = (item, names, stale) => {
  const where = [item.address, item.city].filter(Boolean).join(', '), cents = toCents(item.estimated_cost), author = names.get(item.created_by), link = safeUrl(item.url);
  return `<li class="item"><span class="badge">${icon(item.category)}</span><div class="item-main">
      <p class="item-top">${item.item_time ? `<time>${item.item_time.slice(0, 5)}</time>` : ''}<span>${CATEGORIES[item.category]}</span></p>
      <h4>${esc(item.title)}</h4>${where ? `<p>${esc(where)}</p>` : ''}${item.notes ? `<p class="notes">${esc(item.notes)}</p>` : ''}
      <p class="by">Adicionado por ${esc(author || 'quem já saiu')}</p>
      <div class="row links">${where || item.lat !== null ? `<a href="${esc(mapsLink(item))}" target="_blank" rel="noopener">${icon('rota')}Google Maps</a>` : ''}${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon('abrir')}Abrir link</a>` : ''}</div></div>
    <div class="item-end">${stale ? '' : `<button type="button" class="icon-button" data-action="edit-item" data-id="${item.id}" aria-label="Editar ${esc(item.title)}">${icon('editar')}</button>`}${cents ? `<strong>${money(cents)}</strong><small>${item.is_shared ? 'dividido' : 'individual'}</small>` : ''}</div></li>`;
};

function schedule(items, names, stale) {
  if (!items.length) return '<div class="empty"><h3>Roteiro vazio</h3><p>Adicione o primeiro voo, hotel, passeio ou jantar.</p></div>';
  const order = item => `${item.item_date || '9999'}${item.item_time || '99'}${item.created_at}`, days = new Map();
  [...items].sort((a, b) => order(a).localeCompare(order(b))).forEach(item => { const key = item.item_date || ''; days.set(key, [...(days.get(key) || []), item]); });
  return [...days].map(([date, rows]) => `<section class="day"><h3>${date ? longDate(date) : 'Sem data'}</h3><ul>${rows.map(item => itemCard(item, names, stale)).join('')}</ul></section>`).join('');
}

function costs(items, members) {
  const { people, shared, total, gone } = splitCosts(items, members);
  if (!total) return '<div class="empty"><h3>Nenhum valor ainda</h3><p>Quando um item tiver valor estimado, a conta por pessoa aparece aqui.</p></div>';
  return `<p class="total"><strong>${money(total)}</strong><span>no total, ${money(shared)} para dividir</span></p>
    <table><thead><tr><th scope="col">Pessoa</th><th scope="col">Dividido</th><th scope="col">Individual</th><th scope="col">Total</th></tr></thead>
    <tbody>${people.map(person => `<tr><th scope="row">${esc(person.name)}</th><td>${money(person.shared)}</td><td>${money(person.own)}</td><td><strong>${money(person.total)}</strong></td></tr>`).join('')}</tbody></table>
    ${gone ? `<p class="hint">${money(gone)} são itens individuais de quem já saiu do grupo.</p>` : ''}`;
}

export function tripView(trip, me, tab, stale) {
  const names = new Map(trip.members.map(member => [member.user_id, member.name])), owner = trip.members.some(member => member.user_id === me && member.role === 'dono');
  const places = trip.items.filter(item => item.lat !== null).length, soon = countdown(trip.start_date, trip.end_date);
  return `${topbar(`<a class="icon-button" href="#/" aria-label="Voltar para as viagens">${icon('voltar')}</a>`, stale ? '' : `${button('refresh', 'atualizar', 'Atualizar')}${owner ? button('edit-trip', 'editar', 'Editar viagem') + button('delete-trip', 'apagar', 'Apagar viagem') : ''}`)}
    <main class="trip" data-tab="${tab}">${offlineNote(stale)}
      <header class="trip-head"><div><h1>${esc(trip.name)}</h1><p>${[trip.destination, dateRange(trip.start_date, trip.end_date)].filter(Boolean).map(esc).join(', ')}${soon ? ` <span class="flag">${soon}</span>` : ''}</p></div>
        <div class="row"><button type="button" class="people-button" data-action="members" ${stale ? 'disabled' : ''} aria-label="Participantes">${initials(trip.members)}</button><button type="button" class="secondary" data-action="invite">${icon('convidar')}Convidar</button>${stale ? '' : `<button type="button" class="primary add" data-action="new-item">${icon('mais')}Adicionar</button>`}</div></header>
      <div class="tabs" role="group" aria-label="Partes da viagem">${[['roteiro', 'Roteiro'], ['mapa', 'Mapa'], ['custos', 'Custos']].map(([value, label]) => `<button type="button" data-action="tab" data-tab="${value}" aria-pressed="${tab === value}">${label}</button>`).join('')}</div>
      <div class="trip-grid"><section class="part-roteiro" aria-label="Roteiro">${schedule(trip.items, names, stale)}</section>
        <aside><section class="part-mapa" aria-label="Mapa">${places ? '<div id="map"></div>' : '<div class="empty"><h3>Mapa vazio</h3><p>Ao adicionar um item, toque em "Achar no mapa" para ele aparecer aqui.</p></div>'}</section>
          <section class="part-custos" aria-label="Custos por pessoa"><h2>Custos</h2>${costs(trip.items, trip.members)}</section></aside></div></main>`;
}
