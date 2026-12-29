/* The values, in any currency: how each one is written, read and turned into another. */
const Money = {
  /* How much of each one makes a euro. The ones of the day are read once a day; these are for a first time without internet. */
  rates: { date: '2026-12-28', EUR: 1, BRL: 6.0491, USD: 1.0692, AED: 3.9265, ARS: 1741.57, AUD: 1.6429, BOB: 12.4842, CAD: 1.5346, CHF: .92428, CLP: 1085.4, CNY: 7.1448, COP: 3633.91, CZK: 24.495, DKK: 7.4772, EGP: 57.605, GBP: .8364, HKD: 8.3865, HUF: 366.1, IDR: 19705, ILS: 3.5422, INR: 99.43, ISK: 135.79, JPY: 173.44, KRW: 1430.14, MAD: 11.0142, MXN: 21.289, NOK: 10.643, NZD: 1.9857, PEN: 3.7312, PLN: 4.4327, PYG: 6613, RON: 5.3511, SEK: 11.2377, SGD: 1.3897, THB: 36.391, TRY: 55.18, UYU: 44.205, VND: 27769, ZAR: 19.0028 }, shown: 'BRL',
  /* The cost of an item, in cents of the currency on the screen. */
  of(item, to = Money.shown) {
    const from = item.currency || 'BRL', cents = Money.cents(item.estimated_cost);
    // What was paid keeps the rate of that day.
    if (from !== to && from !== 'BRL' && Number(item.paid_rate)) return Money.turn(cents * Number(item.paid_rate), 'BRL', to);
    return Money.turn(cents, from, to);
  },
  turn: (cents, from, to = Money.shown) => from === to ? Math.round(cents) : Math.round(cents * Money.rate(from) / Money.rate(to)) || 0,
  /* The rates that the group wrote for the open moment, in reais: { EUR: 6.35 }. They count before the ones of the day. */
  own: {},
  /* How many reais one unit is worth. */
  rate: code => code === 'BRL' ? 1 : Money.own[code] || Number((Money.rates.BRL / Money.rates[code]).toFixed(10)),
  /* A currency of small value is told by the thousand: "1.000 ARS". */
  lot: code => Money.rates.BRL / Money.rates[code] < .1 ? 1000 : 1,
  /* A rate as it is written, with up to four places: "6,0478". */
  tell: value => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value),
  hear(text) { const value = Number(String(text).trim().replace(',', '.')); return value > 0 && value < 1e6 ? value : null; },
  use(kept) { if (kept?.BRL && kept.USD) Money.rates = { ...Money.rates, ...kept }; },
  /* Once a day. True when the values changed. */
  async refresh() {
    const kept = Cache.read('rates');
    Money.use(kept);
    if (kept?.GBP && Date.now() - kept.read < 432e5) return false;
    try {
      const response = await fetch(RATES_URL), list = response.ok ? await response.json() : [], fresh = Object.fromEntries(list.filter(one => /^[A-Z]{3}$/.test(one.quote) && one.rate > 0).map(one => [one.quote, one.rate]));
      if (!fresh.BRL || !fresh.USD) return false;
      Money.use({ ...fresh, EUR: 1, date: list.find(one => one.quote === 'BRL').date, read: Date.now() }); Cache.write('rates', Money.rates);
      return true;
    } catch { return false; }
  },
  cents: value => Math.round(Number(value || 0) * 100),
  show: (cents, currency = Money.shown) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100),
  /* In a column, only the cents that exist. */
  brief: (cents, currency = Money.shown) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100),
  /* As it is written in a field: "1250,50". */
  plain: cents => (cents / 100).toFixed(2).replace('.', ','),
  sign: currency => new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).formatToParts(0).find(part => part.type === 'currency').value,
  /* "1.250,50", "1250,5" and "1250.50" are 1250.5; null when it is not a value. */
  read(text) {
    let value = String(text || '').replace(/[R$\s]/g, '');
    if (!value) return 0;
    if (value.includes(',')) value = value.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '');
    return /^\d+(\.\d{1,2})?$/.test(value) && Number(value) < 1e10 ? Number(value) : null;
  },
  /* Every currency with a value and a name, in Portuguese. The ones of every day come first. */
  names() {
    if (Money.named?.of === Money.rates) return Money.named.list;
    let name = code => code;
    try { const words = new Intl.DisplayNames('pt-BR', { type: 'currency', fallback: 'none' }); name = code => words.of(code); } catch { /* an old phone shows the code */ }
    // Codes with X are gold, silver and the like, but for the four francs and dollars that many countries share.
    const list = Object.keys(Money.rates).filter(code => /^[A-Z]{3}$/.test(code) && (code[0] !== 'X' || ['XAF', 'XCD', 'XOF', 'XPF'].includes(code))).map(code => [code, name(code)]).filter(([, text]) => text && !/\d{4}/.test(text)).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
    Money.named = { of: Money.rates, list }; return list;
  },
  /* The sign is what is seen; the list with the names opens over it. */
  picker(chosen, attributes) {
    const first = ['BRL', 'EUR', 'USD'], list = Money.names(), option = ([code, text]) => `<option value="${code}"${code === chosen ? ' selected' : ''}>${code} ${escapeHtml(text)}</option>`;
    return `<span class="coin"><b>${Money.sign(chosen)}</b>${icon('chevron-down')}<select ${attributes}><optgroup label="Mais usadas">${first.map(code => option(list.find(one => one[0] === code) || [code, ''])).join('')}</optgroup><optgroup label="Todas">${list.filter(([code]) => !first.includes(code)).map(option).join('')}</optgroup></select></span>`;
  }
};
if (typeof document !== 'undefined') document.addEventListener('change', event => { const sign = event.target.closest?.('.coin')?.querySelector('b'); if (sign) sign.textContent = Money.sign(event.target.value); }, true);
if (typeof module !== 'undefined') module.exports = Money;
