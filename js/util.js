/* Pequenas ferramentas usadas em todas as telas. */
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/* Todo texto digitado por alguém passa por aqui antes de entrar na página. */
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export const safeUrl = value => /^https?:\/\//i.test(value || '') ? value : '';

export function toast(message, kind = '') {
  const box = $('#toast');
  box.textContent = message;
  box.className = `show ${kind}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.className = ''; }, kind === 'error' ? 6000 : 3000);
}

/* Datas são textos "2027-02-05", sem fuso, para o dia nunca mudar de um país para outro. */
const day = text => { const [y, m, d] = text.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const format = (text, options) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...options }).format(day(text));
export const shortDate = text => format(text, { day: '2-digit', month: '2-digit' });
export const longDate = text => { const value = format(text, { weekday: 'long', day: 'numeric', month: 'long' }); return value[0].toUpperCase() + value.slice(1); };
export function today() { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-'); }
export function dateRange(start, end) {
  if (!start) return 'Sem data';
  const year = `/${start.slice(0, 4)}`;
  if (!end || end === start) return shortDate(start) + year;
  return start.slice(0, 4) === end.slice(0, 4) ? `${shortDate(start)} a ${shortDate(end)}${year}` : `${shortDate(start)}${year} a ${shortDate(end)}/${end.slice(0, 4)}`;
}
export function countdown(start, end) {
  if (!start) return '';
  const days = Math.round((day(start) - day(today())) / 864e5);
  if (days > 1) return `em ${days} dias`;
  if (days === 1) return 'amanhã';
  if ((end || start) >= today()) return days === 0 ? 'é hoje' : 'acontecendo';
  return '';
}

export const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
export const toCents = value => Math.round(Number(value || 0) * 100);
/* "1.250,50", "1250,5" e "1250.50" viram 1250.5. Devolve null quando não é um número. */
export function parseMoney(text) {
  let value = String(text || '').replace(/[R$\s]/g, '');
  if (!value) return 0;
  if (value.includes(',')) value = value.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '');
  return /^\d+(\.\d{1,2})?$/.test(value) && Number(value) < 1e10 ? Number(value) : null;
}

export const showCode = code => `${code.slice(0, 5)}-${code.slice(5)}`;
export const cleanCode = text => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
