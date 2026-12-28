/* Worldwide city search in Portuguese. Pure functions are shared with the build and tests. */
const cityKey = (typeof TravelHubModel === 'undefined' ? require('./journey-model.js') : TravelHubModel).key;
/* Countries by the two letters of their code. The names are the ones of the browser, except the few that people say in another way. */
const COUNTRY_NAMES = { NL: 'Holanda', CZ: 'República Tcheca', VA: 'Vaticano', PS: 'Palestina', HK: 'Hong Kong', MO: 'Macau', MM: 'Myanmar', MW: 'Malawi', BF: 'Burkina Faso', CG: 'Congo', CD: 'RD Congo', TL: 'Timor Leste' };
const COUNTRY_ISO = new Map(Object.entries({ eua: 'US', usa: 'US', inglaterra: 'GB', escocia: 'GB', republicasulafricana: 'ZA' }));
const TERRITORIES = { Somaliland: 'Somalilândia', 'Northern Cyprus': 'Norte do Chipre', 'Siachen Glacier': 'Geleira Siachen', 'Southern Patagonian Ice Field': 'Campo de gelo patagônico' };
const regionNames = new Intl.DisplayNames(['pt-BR'], { type: 'region', fallback: 'none' });
const countryName = iso => COUNTRY_NAMES[iso] || (/^[A-Z]{2}$/.test(iso) && regionNames.of(iso)) || '';
/* Another way of writing a country, such as its name in English. */
const learnCountry = (name, iso) => { const key = cityKey(name); if (key && !COUNTRY_ISO.has(key)) COUNTRY_ISO.set(key, iso); };
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
// Codes that no longer exist answer with another one, and stay out.
LETTERS.flatMap(first => LETTERS.map(second => first + second)).filter(iso => regionNames.of(iso) && Intl.getCanonicalLocales(`und-${iso}`)[0] === `und-${iso}`).forEach(iso => { learnCountry(countryName(iso), iso); learnCountry(regionNames.of(iso), iso); });
const countryIso = country => COUNTRY_ISO.get(cityKey(country || 'Brasil')) || '';
/* Turns names saved in English ("Florence") into the ones the app now offers ("Florença"). */
function createCityNames(rows) {
  const names = new Map();
  const add = (iso, key, row) => { const id = `${iso}|${key}`; if (key && !names.has(id)) names.set(id, row); };
  rows.forEach(row => { if (row[0] !== 'BR') add(row[0], cityKey(row[6]), row); });
  rows.forEach(row => { if (row[0] !== 'BR') [row[1], ...row[5]].forEach(name => add(row[0], cityKey(name), row)); });
  return {
    localize(iso, stop) {
      const row = names.get(`${iso}|${cityKey(stop.city)}`);
      if (!row) return stop;
      // A namesake far away keeps its own name.
      if (stop.lat != null && Math.abs(stop.lat - row[3]) + Math.abs(stop.lng - row[4]) > 1.5) return stop;
      const sameRegion = cityKey(stop.region) === cityKey(stop.city);
      return { ...stop, city: row[1], region: sameRegion ? row[1] : stop.region };
    }
  };
}
/* Rows: {iso, city, region, lat, lng, via, rank}. Lower score comes first. */
function rankCities(query, { curated = [], shard = {}, country = '', countryRows = null, visited = new Set(), limit = 30 }) {
  const wanted = cityKey(query), found = new Map();
  const put = (row, score) => {
    const id = `${row.iso}|${cityKey(row.city)}|${row.iso === 'BR' ? row.region : Math.round(row.lat ?? 0) + ',' + Math.round(row.lng ?? 0)}`;
    if (visited.has(`${row.iso}|${cityKey(row.city)}`)) score -= 30;
    const previous = found.get(id);
    if (!previous || previous.score > score) found.set(id, { ...row, score });
  };
  const known = new Map();
  curated.forEach(([iso, city, region, lat, lng, aliases, source, rank]) => {
    known.set(`${iso}|${cityKey(source)}`, { city, lat, lng });
    if (country && iso !== country) return;
    const row = { iso, city, region, lat, lng, via: '' };
    if (!wanted) { if (country) put(row, rank); return; }
    const names = [city, ...aliases], keys = names.map(cityKey);
    const exact = keys.indexOf(wanted), start = keys.findIndex(key => key.startsWith(wanted));
    const inside = wanted.length > 2 ? keys.findIndex(key => key.includes(wanted)) : -1;
    const hit = exact >= 0 ? exact : start >= 0 ? start : inside;
    if (hit < 0) return;
    // Show why a municipality matched, such as "Porto de Galinhas" for Ipojuca.
    if (hit > 0 && iso === 'BR') row.via = names[hit];
    put(row, (exact >= 0 ? 0 : start >= 0 ? 40 : 160) + Math.min(rank, 35));
  });
  const addPlain = (iso, region, name, lat, lng) => {
    const twin = known.get(`${iso}|${cityKey(name)}`);
    if (twin && iso !== 'BR' && Math.abs(twin.lat - lat) + Math.abs(twin.lng - lng) < 1.5) return;
    const key = cityKey(name);
    if (wanted && !key.includes(wanted)) return;
    const capital = cityKey(region) === key ? 0 : 20;
    const base = !wanted ? 400 : key === wanted ? 45 : key.startsWith(wanted) ? 200 : 300;
    put({ iso, city: name, region, lat, lng, via: '' }, base + (key === wanted ? capital : capital + Math.min(key.length, 30)) + (iso === 'BR' ? -15 : 0));
  };
  if (countryRows) countryRows.forEach(state => state.cities.forEach(city => addPlain(country, country === 'BR' ? state.code : state.name, city.name, city.lat, city.lng)));
  else if (wanted) for (const [iso, regions] of Object.entries(shard)) {
    if (country && iso !== country) continue;
    for (const [region, cities] of Object.entries(regions)) cities.forEach(([name, lat, lng]) => { if (cityKey(name).startsWith(wanted)) addPlain(iso, region, name, lat, lng); });
  }
  return [...found.values()].sort((a, b) => a.score - b.score || a.city.localeCompare(b.city, 'pt-BR')).slice(0, limit);
}
if (typeof module !== 'undefined') module.exports = { cityKey, countryIso, countryName, learnCountry, createCityNames, rankCities };
