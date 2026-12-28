/* How much of Brazil and of the world: one small square per UF, where it is on the map, and one per country, by continent. */
const Reach = (() => {
  /* [column, row] of each UF. Not a map: the position only helps to find it. */
  const UFS = { RR: [1, 0], AP: [3, 0], AM: [1, 1], PA: [2, 1], MA: [3, 1], CE: [4, 1], RN: [5, 1], AC: [0, 2], RO: [1, 2], TO: [2, 2], PI: [3, 2], PB: [4, 2], PE: [5, 2], MT: [1, 3], GO: [2, 3], BA: [3, 3], SE: [4, 3], AL: [5, 3], MS: [1, 4], DF: [2, 4], MG: [3, 4], ES: [4, 4], PR: [1, 5], SP: [2, 5], RJ: [3, 5], RS: [1, 6], SC: [2, 6] };
  /* The 193 members of the UN, the Vatican and Palestine. */
  const CONTINENTS = {
    Américas: 'AG AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC SR TT US UY VE',
    Europa: 'AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA',
    África: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW',
    Ásia: 'AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TJ TH TL TR TM AE UZ VN YE',
    Oceania: 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU'
  };
  const COUNTRIES = new Map(Object.entries(CONTINENTS).flatMap(([name, codes]) => codes.split(' ').map(code => [code, name])));
  const percent = (part, all) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: part / all < .1 ? 1 : 0 }).format(part / all * 100)}%`;
  /* The places already lived and the new ones that are ahead. */
  function count(journeys) {
    const found = { ufs: new Set(), countries: new Set(), nextUfs: new Set(), nextCountries: new Set() };
    journeys.filter(journey => journey.status !== 'cancelada').forEach(journey => journey.locations.forEach(stop => {
      const next = journey.status === 'planejada', brazil = isBrazilCountry(stop.country), code = countryIso(stop.country);
      if (brazil && stop.region in UFS) found[next ? 'nextUfs' : 'ufs'].add(stop.region);
      if (COUNTRIES.has(code)) found[next ? 'nextCountries' : 'countries'].add(code);
    }));
    found.ufs.forEach(code => found.nextUfs.delete(code)); found.countries.forEach(code => found.nextCountries.delete(code));
    return found;
  }
  const state = (code, been, next) => been.has(code) ? 'been' : next.has(code) ? 'next' : '';
  const say = { been: 'já fui', next: 'vou', '': 'ainda não' };
  function markup(journeys) {
    const { ufs, countries, nextUfs, nextCountries } = count(journeys), names = codes => andList([...codes].map(countryName).sort((a, b) => a.localeCompare(b, 'pt-BR')));
    const head = (been, next, all, of, unit, about = '') => `<header><b>${percent(been, all)}</b><div><h3>${of}${about ? info(about) : ''}</h3><p>${been} de ${all} ${unit}</p>${next ? `<p class="reach-next">Com o que vem aí, ${percent(been + next, all)}</p>` : ''}</div></header>`;
    const cell = (code, name, kind, text = '', place = '') => `<i class="${kind}" data-tip="${escapeHtml(`${name}, ${say[kind]}`)}"${place}>${text}</i>`;
    const brazil = Object.entries(UFS).map(([code, [column, row]]) => cell(code, stateName(code), state(code, ufs, nextUfs), code, ` style="grid-area:${row + 1}/${column + 1}"`)).join('');
    const order = { been: 0, next: 1, '': 2 };
    const world = Object.entries(CONTINENTS).map(([name, codes]) => {
      const list = codes.split(' ').map(code => ({ code, name: countryName(code), kind: state(code, countries, nextCountries) })).sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name, 'pt-BR')), been = list.filter(item => item.kind === 'been').length;
      return `<div class="continent"><p>${name} <small>${been} de ${list.length}</small></p><div class="squares">${list.map(item => cell(item.code, item.name, item.kind)).join('')}</div></div>`;
    }).join('');
    const list = (codes, next) => [codes.size ? `<span><i class="been"></i>${escapeHtml(names(codes))}</span>` : '', next.size ? `<span><i class="next"></i>${escapeHtml(names(next))}</span>` : ''].join('');
    return `<div class="reach"><section>${head(ufs.size, nextUfs.size, 27, 'do Brasil', 'UFs')}<div class="uf-grid" role="img" aria-label="UFs onde já fui: ${escapeHtml([...ufs].map(stateName).join(', ') || 'nenhuma')}">${brazil}</div></section>
      <section>${head(countries.size, nextCountries.size, COUNTRIES.size, 'do mundo', 'países', 'Os 193 países da ONU, o Vaticano e a Palestina.')}<div class="world" role="img" aria-label="Países onde já fui: ${escapeHtml(names(countries) || 'nenhum')}">${world}</div><p class="reach-names">${list(countries, nextCountries)}</p></section></div>`;
  }
  return { UFS, COUNTRIES, count, percent, markup };
})();

/* The small label over a mark of a chart, with the pointer, the finger or the keyboard. */
if (typeof document !== 'undefined') {
  let tip;
  const show = target => {
    tip ||= Object.assign(document.createElement('div'), { className: 'chart-tip', role: 'status' });
    // Over a window, the label goes inside it.
    (target.closest('dialog') || document.body).append(tip);
    tip.textContent = target.dataset.tip; tip.hidden = false;
    const box = target.getBoundingClientRect(), own = tip.getBoundingClientRect(), left = Math.min(Math.max(box.left + box.width / 2 - own.width / 2, 8), innerWidth - own.width - 8), above = box.top - own.height - 8;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(above < 8 ? box.bottom + 8 : above)}px)`;
  };
  const hide = () => { if (tip) tip.hidden = true; };
  document.addEventListener('pointerover', event => { const target = event.target.closest?.('[data-tip]'); if (target) show(target); else hide(); });
  document.addEventListener('focusin', event => { const target = event.target.closest?.('[data-tip]'); if (target?.matches(':focus-visible')) show(target); });
  document.addEventListener('focusout', event => { if (event.target.closest?.('[data-tip]')) hide(); });
  // A tap on the "i" comes last, after the touch has left everything else.
  document.addEventListener('click', event => { const target = event.target.closest('.info'); if (target) show(target); });
  document.addEventListener('scroll', hide, true);
}
if (typeof module !== 'undefined') module.exports = { Reach };
