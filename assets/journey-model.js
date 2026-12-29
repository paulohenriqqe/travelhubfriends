/* Shared travel lifecycle rules. Also bundled into the Apps Script deployment. */
var TravelHubModel = (() => {
  const clone = value => JSON.parse(JSON.stringify(value));
  /* "São Paulo", "SAO PAULO" and "sao-paulo" are the same name. */
  const LETTERS = { 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'ħ': 'h', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'th' };
  const key = value => String(value ?? '').toLowerCase().replace(/[łøđðıħßæœþ]/g, letter => LETTERS[letter]).normalize('NFD').replace(/[^a-z0-9]/g, '');
  function date(value) {
    if (!value) return '';
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    let text = String(value).trim();
    const br = text.match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/);
    if (br) text = `${br[3].length === 2 ? '20' : ''}${br[3]}-${br[2]}-${br[1]}`;
    text = text.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('Data inválida.');
    const parsed = new Date(text + 'T12:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) throw new Error('Data inválida.');
    return text;
  }
  function days(start, end) {
    if (!start) return [];
    start = date(start); end = date(end || start);
    if (end < start) throw new Error('A data final deve ser igual ou posterior à inicial.');
    const count = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
    if (count > 3660) throw new Error('Revise o período do momento.');
    return Array.from({length: count}, (_, i) => new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10));
  }
  function number(value) {
    if (value === '' || value == null) return null;
    const n = Number(String(value).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  // Names whose comma belongs to the name itself.
  const COMMA_NAMES = ['Tyler, The Creator', 'Earth, Wind & Fire', 'Crosby, Stills & Nash', 'Emerson, Lake & Palmer', 'Peter, Paul and Mary'];
  /* The sheet has "Ana;Bia" and also "Ana,Bia,Caio" in one cell. Both are lists of names. */
  function list(value) {
    const unique = new Map();
    (Array.isArray(value) ? value : [value ?? '']).forEach(entry => {
      let text = String(entry ?? '');
      COMMA_NAMES.forEach((name, i) => { text = text.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/, /g, ',\\s*'), 'gi'), `\u0001${i}\u0001`); });
      text.split(/[;,\n]+/).forEach(part => {
        const name = part.replace(/\u0001(\d+)\u0001/g, (_, i) => COMMA_NAMES[i]).replace(/\s+/g, ' ').trim();
        // "joao" and "João" are one person; keep the spelling with accents.
        const id = key(name) || name;
        if (name && (!unique.has(id) || accents(name) > accents(unique.get(id)))) unique.set(id, name);
      });
    });
    return [...unique.values()];
  }
  function accents(text) { return text.normalize('NFD').length - text.normalize('NFC').length; }
  function situation(journey, today) {
    if (journey.status !== 'planejada') return '';
    if (journey.endDate && journey.endDate < today) return 'Aguardando conclusão';
    if (journey.startDate && journey.startDate <= today && (!journey.endDate || journey.endDate >= today)) return 'Em andamento';
    return '';
  }
  /* A connection is a city only passed through: it counts as visited and has no days.
     The sheet keeps a fixed set of fields per stop, so there it is a tag of the stop. */
  const CONNECTION='Conexão', isMark=tag => key(tag) === 'conexao';
  const stays = j => j.locations.filter(l => !l.connection);
  function normalize(input) {
    const j = clone(input);
    j.id = String(j.id || '').trim();
    j.name = String(j.name || '').trim();
    if (!j.id || !j.name) throw new Error('Informe o nome do momento.');
    if (!['planejada', 'concluida', 'cancelada'].includes(j.status)) throw new Error('Situação inválida.');
    j.startDate = date(j.startDate); j.endDate = date(j.endDate);
    if (j.endDate && !j.startDate) throw new Error('Informe a data inicial.');
    if (j.startDate) days(j.startDate, j.endDate);
    j.tags = list(j.tags); j.artists = list(j.artists); j.travelers = list(j.travelers);
    const ids = new Set();
    j.locations = (j.locations || []).map(raw => {
      const l = clone(raw);
      l.id = String(l.id || '').trim();
      if (!l.id || ids.has(l.id)) throw new Error('As paradas precisam ter identificadores distintos.');
      ids.add(l.id);
      l.city = String(l.city || '').trim(); l.country = String(l.country || 'Brasil').trim();
      l.region = String(l.region || l.uf || '').trim();
      if (!l.city || !l.country || (key(l.country) === 'brasil' && !l.region)) throw new Error('Complete país, cidade e UF de todas as paradas.');
      l.uf = key(l.country) === 'brasil' ? l.region : '';
      l.startDate = date(l.startDate); l.endDate = date(l.endDate);
      if (l.endDate && !l.startDate) throw new Error('Informe a data inicial da parada.');
      if (l.startDate) days(l.startDate, l.endDate);
      if (j.startDate && l.startDate && l.startDate < j.startDate || j.endDate && (l.endDate || l.startDate) > j.endDate) throw new Error('As datas das paradas devem estar dentro do período do momento.');
      // The names of a stop come joined from old records, as the ones of the moment do.
      ['tags', 'artists', 'travelers'].forEach(field => { if (l[field] != null) l[field] = list(l[field]); });
      const marked = list(l.tags).some(isMark), connection = l.connection === undefined ? marked : l.connection === true;
      if (connection || marked) l.tags = [...list(l.tags).filter(tag => !isMark(tag)), ...(connection ? [CONNECTION] : [])];
      if (connection) Object.assign(l, {connection: true, startDate: '', endDate: '', destinationDays: null}); else delete l.connection;
      l.destinationDays = number(l.destinationDays);
      if (l.destinationDays !== null && (!Number.isInteger(l.destinationDays) || l.destinationDays < 1)) throw new Error('Dias na cidade deve ser um número inteiro positivo.');
      const limit = l.startDate ? days(l.startDate, l.endDate).length : (j.startDate ? days(j.startDate, j.endDate).length : null);
      if (limit && l.destinationDays > limit) throw new Error('Dias na cidade excede o período informado.');
      l.lat = number(l.lat); l.lng = number(l.lng);
      if (l.lat === null || l.lng === null) { l.lat = null; l.lng = null; }
      if (l.lat !== null && (Math.abs(l.lat) > 90 || Math.abs(l.lng) > 180)) throw new Error('Coordenadas inválidas.');
      return l;
    });
    if (j.status === 'concluida' && (!j.startDate || !j.locations.length)) throw new Error('Para concluir, informe a data inicial e pelo menos uma cidade.');
    // Everyone goes to every city, unless the stop says who (onlySome). An empty list there is only the one who made the moment.
    j.travelers = list([...j.travelers, ...j.locations.flatMap(l => l.travelers || [])]);
    const several = j.locations.filter(l => !l.connection).length > 1;
    j.locations.forEach(l => {
      const some = l.onlySome === true && several && !l.connection && j.travelers.some(name => !(l.travelers || []).some(other => key(other) === key(name)));
      if (some) l.travelers = l.travelers || []; else { delete l.travelers; delete l.onlySome; }
    });
    if (j.secret !== true) delete j.secret;
    // Kept out of the retrospective while it is only a plan; once lived, it is part of the year.
    if (j.unlisted !== true || j.status !== 'planejada') delete j.unlisted;
    // How one went: only for the cities that are still in the moment (see ways.js).
    if (j.ways?.in && typeof j.ways.in === 'object') j.ways.in = Object.fromEntries(Object.entries(j.ways.in).filter(([id]) => ids.has(id))); else delete j.ways;
    // The rates that the group wrote, in reais for one unit of each currency (see money.js).
    const rates = Object.fromEntries(Object.entries(j.rates || {}).filter(([code, value]) => /^[A-Z]{3}$/.test(code) && Number(value) > 0));
    if (Object.keys(rates).length) j.rates = rates; else delete j.rates;
    j.itinerary = j.itinerary || {days: [], slots: {}, notes: ''};
    return j;
  }
  function snapshot(j) {
    return clone({name:j.name, startDate:j.startDate, endDate:j.endDate, locations:j.locations, tags:j.tags, artists:j.artists, travelers:j.travelers, itinerary:j.itinerary});
  }
  function save(current, input, expectedVersion, requestId, now) {
    if (!requestId) throw new Error('Solicitação sem identificador. Atualize o aplicativo.');
    if (current && (current.requests || []).includes(requestId)) return clone(current);
    if (Number(expectedVersion) !== Number(current?.version || 0)) throw new Error('Este momento foi alterado em outra sessão. Recarregue os dados antes de salvar.');
    const next = normalize(input);
    if (current && current.id !== next.id) throw new Error('Identificador do momento não pode mudar.');
    next.plannedSnapshot = current?.plannedSnapshot || null;
    if (current?.status === 'planejada' && next.status === 'concluida' && !next.plannedSnapshot) next.plannedSnapshot = snapshot(current);
    next.sourceRefs = current?.sourceRefs || [];
    next.history = current?.history || [];
    if (current && current.status !== next.status) next.history = [...next.history, {from:current.status, to:next.status, at:now, snapshot:snapshot(current)}];
    next.createdAt = current?.createdAt || now;
    next.updatedAt = now; next.version = (current?.version || 0) + 1;
    next.requests = [...(current?.requests || []), requestId];
    next.dayBasis = current?.dayBasis || 'period';
    return next;
  }
  function travelDays(j) {
    if (j.dayBasis === 'stops') return new Set(j.locations.flatMap(l => days(l.startDate, l.endDate))).size;
    return days(j.startDate, j.endDate).length;
  }
  function destinationDays(j, l) {
    if (l.connection) return 0;
    if (l.destinationDays != null) return l.destinationDays;
    if (l.startDate) return days(l.startDate, l.endDate).length;
    return stays(j).length === 1 ? travelDays(j) : null;
  }
  /* A moment and each of its stops: both have tags, artists and people. */
  const parts = j => [j, ...(j.locations || [])];
  /* The same text always gives the same id: what is brought or fed twice is one moment. */
  async function idOf(text) {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  }
  /* Two people changed the same moment at once: from where both started, each field takes the side that changed it.
     "clash" are the fields that both changed, in different ways; in them mine is the one that stays. */
  function merge(base, mine, theirs) {
    const flat = value => JSON.stringify(value, (key, part) => part && typeof part === 'object' && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).filter(([, inner]) => inner != null && inner !== '').sort(([a], [b]) => a < b ? -1 : 1)) : part) || '';
    const moment = clone(theirs), clash = [];
    for (const field of ['name', 'status', 'startDate', 'endDate', 'locations', 'tags', 'travelers', 'artists', 'itinerary', 'secret', 'rates']) {
      if (flat(mine[field]) === flat(base[field]) || flat(mine[field]) === flat(theirs[field])) continue;
      if (flat(theirs[field]) !== flat(base[field])) clash.push(field);
      if (mine[field] === undefined) delete moment[field]; else moment[field] = clone(mine[field]);
    }
    return { moment, clash };
  }
  return {idOf, merge, clone, key, accents, parts, date, days, number, list, situation, normalize, snapshot, save, travelDays, destinationDays, stays, isMark};
})();
if (typeof module !== 'undefined') module.exports = TravelHubModel;
