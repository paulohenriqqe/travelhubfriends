/* Moments that arrive as a plain list, the way people tell them ("Carnaval, Salvador BA, 09/02 a 14/02/2024, com Bia").
   A row: { name, start, end, cities: [{ city, uf or country, start, end, days, connection }], people, tags, artists, notes, go, back, from: { city, uf } }.
   To correct one already sent, send it again; when the name or the first day changes, was: { name, start } says the old ones.
   Feed.mine(rows) saves them in my account; whoever is in "people" and has an account sees them. Feed.to('Ana Lima', rows) prepares
   the ones Ana lived without me: they enter her account when she keeps them or,
   if she allowed it, at once. Both answer { done, skipped, wrong } and never repeat a moment; done below the rows sent means that she changed the others herself. */
const Feed = (() => {
  const { key, date, list } = TravelHubModel;
  /* The city as the search of the app would give it. Without UF or country there are namesakes, so it is asked. */
  async function place({ city, uf, country }) {
    const iso = uf ? 'BR' : countryIso(country || '-');
    if (!iso) throw new Error(`${city}: falta a UF ou o país.`);
    const states = (await loadCountryCities(iso))?.states;
    if (!states) throw new Error(`${city}: a lista de cidades não carregou.`);
    const found = rankCities(city, { curated: CITIES_PT, country: iso, countryRows: states, limit: 200 }).filter(row => [row.city, row.via].some(name => key(name) === key(city)) && (iso !== 'BR' || key(row.region) === key(uf)));
    if (!found.length) throw new Error(`${city}${uf ? ` ${uf}` : ''}: não achei esta cidade.`);
    const { city: name, region, lat, lng } = found[0];
    return { city: name, region: region || '', country: countryName(iso), lat, lng };
  }
  async function idOf(text) {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  }
  async function moment(row, owner) {
    const startDate = date(row.start), endDate = date(row.end || row.start), tags = list(row.tags), artists = list(row.artists), locations = [];
    for (const [index, stop] of (row.cities || []).entries()) locations.push({ id: `p${index + 1}`, ...await place(stop), startDate: date(stop.start), endDate: date(stop.end), destinationDays: stop.days ?? null, tags: [...tags], artists: [...artists], ...(stop.connection ? { connection: true } : {}) });
    const start = row.from ? await place(row.from) : null, first = locations.find(stop => !stop.connection);
    const ways = row.go || row.back || start ? { ...(start ? { start } : {}), in: row.go && first ? { [first.id]: { way: row.go, via: [] } } : {}, ...(row.back ? { back: { way: row.back, via: [] } } : {}) } : undefined;
    return TravelHubModel.normalize({ id: await idOf(`${owner}:${key(row.was?.name || row.name)}:${row.was ? date(row.was.start) : startDate}`), name: row.name, status: endDate && endDate < Journeys.today() ? 'concluida' : 'planejada', startDate, endDate, locations, tags, artists, travelers: list(row.people), ...(ways ? { ways } : {}), itinerary: { days: [], slots: {}, notes: row.notes || '' } });
  }
  /* The same days in the same city: it is already there, whatever its name. */
  const same = (a, b) => Boolean(a.startDate && b.startDate) && a.startDate <= (b.endDate || b.startDate) && b.startDate <= (a.endDate || a.startDate) && a.locations.some(stop => b.locations.some(other => key(other.city) === key(stop.city)));
  async function feed(rows, owner, known, save, again = false) {
    const ready = [], skipped = [], wrong = [];
    for (const row of rows) try {
      const next = await moment(row, owner), twin = [...known, ...ready].find(other => other.id === next.id ? !again : same(other, next));
      if (twin) skipped.push(`${next.name}: já está como ${twin.name}`); else ready.push(next);
    } catch (error) { wrong.push(`${row.name || 'Sem nome'}: ${error.message}`); }
    return { done: ready.length ? await save(ready) : 0, skipped, wrong };
  }
  const mine = rows => feed(rows, Account.me(), Journeys.records(), async ready => { for (const next of ready) await saveJourney(null, next, crypto.randomUUID()); await Journeys.load(true); return ready.length; });
  function to(name, rows) {
    const person = Social.personNamed(name);
    if (!person) throw new Error(`${name} não está nas suas conexões.`);
    return feed(rows, person.id, [...person.moments, ...person.prepared], ready => Social.prepare(person.id, ready), true);
  }
  return { mine, to, same };
})();
