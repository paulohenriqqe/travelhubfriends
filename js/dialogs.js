/* Formulários: viagem, convite, participantes e item do roteiro. */
import { $, $$, esc, toast, parseMoney, showCode, cleanCode } from './util.js';
import { icon } from './icons.js';
import { explain } from './api.js';
import { findPlace, pickerMap } from './map.js';

export const CATEGORIES = { voo: 'Voo', hospedagem: 'Hospedagem', passeio: 'Passeio', restaurante: 'Restaurante', evento: 'Evento', custo: 'Custo' };

const box = () => $('#dialog');
export const closeDialog = () => box().open && box().close();

/* Abre a janela com um formulário. "submit" recebe o formulário e devolve uma mensagem de erro ou nada. */
function openForm({ title, body, button, submit, onClose }) {
  const dialog = box();
  dialog.innerHTML = `<form novalidate>
    <header><h2 id="dialog-title">${esc(title)}</h2><button type="button" class="icon-button" data-close aria-label="Fechar">${icon('fechar')}</button></header>
    <div class="dialog-body">${body}</div>
    ${button ? `<footer><p class="form-error" role="alert"></p><button class="primary">${esc(button)}</button></footer>` : ''}</form>`;
  const form = $('form', dialog);
  $('[data-close]', dialog).onclick = closeDialog;
  dialog.onclick = event => { if (event.target === dialog) closeDialog(); };
  dialog.onclose = () => { onClose?.(); dialog.innerHTML = ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (!submit) return;
    const save = $('footer .primary', form), message = $('.form-error', form);
    message.textContent = ''; save.disabled = true;
    try {
      const problem = await submit(form);
      if (problem) message.textContent = problem; else closeDialog();
    } catch (error) { message.textContent = explain(error); }
    save.disabled = false;
  };
  dialog.showModal();
  return form;
}

const field = (label, name, attributes = '', value = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attributes}></label>`;

export function tripDialog(trip, save) {
  openForm({
    title: trip ? 'Editar' : 'Nova viagem ou evento', button: trip ? 'Salvar' : 'Criar',
    body: `<fieldset class="choice"><legend>Tipo</legend>
        ${[['viagem', 'Viagem', 'viagem'], ['evento', 'Evento', 'festa']].map(([value, label, shape]) => `<label><input type="radio" name="kind" value="${value}" ${(trip?.kind || 'viagem') === value ? 'checked' : ''}><span>${icon(shape)}${label}</span></label>`).join('')}</fieldset>
      ${field('Nome', 'name', 'required maxlength="80" autocomplete="off" placeholder="Ex: Carnaval em Floripa"', trip?.name)}
      ${field('Onde', 'destination', 'maxlength="120" autocomplete="off" placeholder="Cidade ou lugar"', trip?.destination)}
      <div class="pair">${field('Início', 'start_date', 'type="date"', trip?.start_date)}${field('Fim', 'end_date', 'type="date"', trip?.end_date)}</div>`,
    submit(form) {
      const values = Object.fromEntries(new FormData(form));
      values.name = values.name.trim(); values.destination = values.destination.trim();
      if (!values.name) return 'Escreva o nome.';
      if (values.end_date && !values.start_date) return 'Escolha também o início.';
      if (values.end_date && values.end_date < values.start_date) return 'O fim vem antes do início.';
      return save({ ...values, start_date: values.start_date || null, end_date: values.end_date || null });
    }
  });
}

export function joinDialog(join) {
  openForm({
    title: 'Entrar com código', button: 'Entrar',
    body: `${field('Código do convite', 'code', 'required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE-23456"')}<p class="hint">Peça o código a quem já está na viagem.</p>`,
    submit(form) { const code = cleanCode(form.code.value); return code.length === 10 ? join(code) : 'O código tem 10 letras e números.'; }
  });
}

export function inviteDialog(trip) {
  const link = `${location.origin}${location.pathname}#/entrar/${trip.invite_code}`;
  const text = `Bora? Entre em "${trip.name}": ${link}`;
  openForm({
    title: 'Convidar', body: `<p class="code">${showCode(trip.invite_code)}</p>
      <div class="stack"><button type="button" class="primary" data-share>${icon('convidar')}${navigator.share ? 'Mandar convite' : 'Copiar convite'}</button></div>
      <p class="hint">Quem receber o convite cria uma conta e já entra em ${esc(trip.name)}. Qualquer participante pode convidar.</p>`
  });
  $('[data-share]').onclick = async () => {
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Convite copiado.'); }
    } catch (error) { if (error.name !== 'AbortError') toast(`Código: ${showCode(trip.invite_code)}`); }
  };
}

export function membersDialog(trip, me, { remove, leave, renew }) {
  const owner = trip.members.find(member => member.user_id === me)?.role === 'dono';
  openForm({
    title: 'Participantes',
    body: `<ul class="people">${trip.members.map(member => `<li><span class="avatar">${esc(member.name[0].toUpperCase())}</span><span>${esc(member.name)}${member.role === 'dono' ? '<small>Criou</small>' : ''}</span>
        ${owner && member.role !== 'dono' ? `<button type="button" class="link danger" data-remove="${member.user_id}">Tirar</button>` : ''}</li>`).join('')}</ul>
      <div class="stack">${owner ? '<button type="button" class="secondary" data-renew>Trocar o código do convite</button>' : '<button type="button" class="secondary danger" data-leave>Sair desta viagem</button>'}</div>`
  });
  const act = (button, question, action) => { button.onclick = async () => { if (confirm(question)) try { await action(); closeDialog(); } catch (error) { toast(explain(error), 'error'); } }; };
  $$('[data-remove]').forEach(button => act(button, `Tirar ${trip.members.find(member => member.user_id === button.dataset.remove).name}? O código do convite também muda.`, () => remove(button.dataset.remove)));
  const leaving = $('[data-leave]'), renewing = $('[data-renew]');
  if (leaving) act(leaving, 'Sair desta viagem? O que você adicionou continua no roteiro.', leave);
  if (renewing) act(renewing, 'Trocar o código? O convite antigo para de funcionar.', renew);
}

export function itemDialog(trip, item, save, remove) {
  let point = item?.lat != null ? [item.lat, item.lng] : null, picker = null;
  const form = openForm({
    title: item ? 'Editar item' : 'Adicionar ao roteiro', button: item ? 'Salvar' : 'Adicionar', onClose: () => picker?.remove(),
    body: `<fieldset class="choice many"><legend>Categoria</legend>${Object.entries(CATEGORIES).map(([value, label]) => `<label><input type="radio" name="category" value="${value}" ${(item?.category || 'passeio') === value ? 'checked' : ''}><span>${icon(value)}${label}</span></label>`).join('')}</fieldset>
      ${field('Título', 'title', 'required maxlength="120" autocomplete="off" placeholder="Ex: Jantar no Mercado"', item?.title)}
      <div class="pair">${field('Data', 'item_date', 'type="date"', item ? item.item_date : trip.start_date)}${field('Hora', 'item_time', 'type="time"', item?.item_time?.slice(0, 5))}</div>
      <div class="pair">${field('Cidade', 'city', 'maxlength="120" autocomplete="off"', item ? item.city : trip.destination)}${field('Endereço ou lugar', 'address', 'maxlength="200" autocomplete="off"', item?.address)}</div>
      <div class="place"><div class="row"><button type="button" class="secondary" data-find>${icon('buscar')}Achar no mapa</button><button type="button" class="link" data-mark>Marcar eu mesmo</button><button type="button" class="link danger" data-unmark hidden>Tirar do mapa</button></div>
        <p class="hint" data-place-status role="status"></p><ul class="results" hidden></ul><div class="picker" hidden></div></div>
      <div class="pair">${field('Valor estimado (R$)', 'cost', 'inputmode="decimal" autocomplete="off" placeholder="0,00"', item && Number(item.estimated_cost) ? Number(item.estimated_cost).toFixed(2).replace('.', ',') : '')}
        <fieldset class="choice"><legend>Quem paga</legend>${[['1', 'Todos'], ['', 'Só eu']].map(([value, label]) => `<label><input type="radio" name="is_shared" value="${value}" ${(item?.is_shared ?? true) === !!value ? 'checked' : ''}><span>${label}</span></label>`).join('')}</fieldset></div>
      ${field('Link', 'url', 'type="url" inputmode="url" maxlength="500" autocomplete="off" placeholder="https://"', item?.url)}
      <label>Anotações<textarea name="notes" rows="2" maxlength="1000">${esc(item?.notes)}</textarea></label>
      ${item ? `<button type="button" class="link danger" data-delete>${icon('apagar')}Apagar item</button>` : ''}`,
    submit() {
      const values = Object.fromEntries(new FormData(form)), cost = parseMoney(values.cost);
      let url = values.url.trim();
      if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
      if (!values.title.trim()) return 'Escreva o título.';
      if (values.item_time && !values.item_date) return 'Escolha também a data.';
      if (cost === null) return 'Confira o valor. Exemplo: 1.250,50';
      if (url && !/^https?:\/\/\S+$/i.test(url)) return 'O link precisa começar com https://';
      return save({
        title: values.title.trim(), category: values.category, item_date: values.item_date || null, item_time: values.item_time || null,
        city: values.city.trim(), address: values.address.trim(), lat: point?.[0] ?? null, lng: point?.[1] ?? null,
        estimated_cost: cost, is_shared: !!values.is_shared, url, notes: values.notes.trim()
      });
    }
  });
  // Ao editar o item de outra pessoa, "Só eu" significaria o contrário do que parece.
  const author = item && trip.members.find(member => member.user_id === item.created_by);
  if (author && author.user_id !== trip.me) $$('.choice [name=is_shared]', form)[1].nextElementSibling.textContent = `Só ${author.name.split(' ')[0]}`;

  const status = $('[data-place-status]', form), results = $('.results', form), area = $('.picker', form), unmark = $('[data-unmark]', form);
  const showPoint = message => { unmark.hidden = !point; status.textContent = message ?? (point ? 'Está no mapa. Toque ou arraste o pino para ajustar.' : ''); };
  const openPicker = zoom => {
    area.hidden = false;
    if (!window.L) { area.hidden = true; status.textContent = 'O mapa não carregou. Confira a internet.'; return; }
    picker ||= pickerMap(area, point, value => { point = value; showPoint(); });
    if (point) picker.put(point, zoom);
  };
  if (point) { openPicker(); showPoint(); }
  $('[data-mark]', form).onclick = () => { results.hidden = true; openPicker(); showPoint(point ? undefined : 'Aproxime e toque no lugar.'); };
  unmark.onclick = () => { point = null; picker?.remove(); picker = null; area.hidden = true; showPoint('Fora do mapa.'); };
  $('[data-find]', form).onclick = async event => {
    const button = event.currentTarget, text = [form.address.value, form.city.value].map(value => value.trim()).filter(Boolean).join(', ');
    results.hidden = true;
    if (!text) { status.textContent = 'Escreva a cidade ou o endereço primeiro.'; return; }
    button.disabled = true; status.textContent = 'Procurando…';
    try {
      const places = await findPlace(text);
      status.textContent = places.length ? 'Qual destes?' : 'Não achei. Tente o nome do lugar com a cidade, ou marque você mesmo.';
      results.hidden = !places.length;
      results.innerHTML = places.map((place, index) => `<li><button type="button" data-index="${index}">${icon('lugar')}<span>${esc(place.label)}</span></button></li>`).join('');
      $$('button', results).forEach(choice => { choice.onclick = () => { point = places[choice.dataset.index].point; results.hidden = true; openPicker(15); showPoint(); }; });
    } catch { status.textContent = 'A busca não respondeu. Tente de novo ou marque você mesmo.'; }
    button.disabled = false;
  };
  const erase = $('[data-delete]', form);
  if (erase) erase.onclick = async () => { if (confirm(`Apagar "${item.title}"?`)) try { await remove(); closeDialog(); } catch (error) { $('.form-error', form).textContent = explain(error); } };
}
