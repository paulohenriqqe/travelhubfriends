/* Where the moments come from and go to: Supabase. A moment is saved whole in trips.journey, in the same shape of TravelHub;
   "share" is added when reading and says who takes part. It is never saved. */
async function allRows(query) {
  const rows = [];
  // The API answers at most 1000 rows at a time.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
const MOMENT = 'id, name, start_date, end_date, journey, version, trip_members(user_id, role, joined_at, profiles(display_name)), trip_people(people(id, name, user_id, owner_id))';
function journeyFromRow(row, me) {
  const saved = row.journey || {}, members = row.trip_members.sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.user_id.localeCompare(b.user_id)), people = row.trip_people.flatMap(item => item.people || []);
  return {
    ...saved, id: row.id, name: row.name, status: saved.status || 'planejada', startDate: row.start_date || '', endDate: row.end_date || '',
    locations: saved.locations || [], version: row.version,
    share: {
      role: members.find(item => item.user_id === me)?.role || 'participante',
      members: members.map(item => ({ id: item.user_id, role: item.role, name: item.profiles?.display_name || 'Viajante' })),
      people: people.sort(byName).map(person => ({ id: person.id, name: person.name, user: person.user_id, mine: person.owner_id === me })),
      // Old copies brought names joined in one ("Praia,Show"). Reading splits them; Social.tidy puts it right in the database.
      joined: TravelHubModel.parts(saved).some(part => ['tags', 'artists', 'travelers'].some(field => (part[field] || []).some(name => TravelHubModel.list(name).length > 1)))
    }
  };
}
/* Every moment I take part in, or only one of them, with who is in it. */
async function loadJourneyData(only) {
  const rows = await allRows(() => { const query = Account.db().from('trips').select(MOMENT); return (only ? query.eq('id', only) : query).order('id'); });
  return rows.map(row => journeyFromRow(row, Account.me()));
}
/* Who I share moments with (name, photo and, when they let me see it, city) and what they did since I last looked. */
async function loadCompany() {
  const db = Account.db();
  const [profiles, prepared, waiting, asked, people, helpers, homes, notices] = await Promise.all([
    Account.run(db.rpc('company')),
    Account.run(db.rpc('prepared_moments')),
    Account.run(db.rpc('pending_moments')),
    allRows(() => db.from('pending').select('trip_id, user_id, from_id, person_id, refused_at').order('trip_id').order('user_id')),
    allRows(() => db.from('people').select('id, name, user_id').eq('owner_id', Account.me()).order('id')),
    allRows(() => db.from('helpers').select('owner_id, helper_id').order('owner_id').order('helper_id')),
    allRows(() => db.from('homes').select('places').order('user_id')),
    allRows(() => db.from('notices').select('id, kind, trip_id, actor_id, actor_name, amount, created_at, read_at').order('created_at', { ascending: false }).order('id'))
  ]);
  return { profiles, prepared, waiting, asked: asked.filter(row => row.user_id !== Account.me()), linked: people.filter(person => person.user_id), helpers, homes: homes[0]?.places || null, notices };
}
/* Saves and returns the moment as it stands in the database. The same requestId never saves twice. */
async function saveJourney(current, journey, requestId) {
  const { share, requests, ...next } = TravelHubModel.save(current, Social.speller([journey], current)(journey), current?.version || 0, requestId, new Date().toISOString());
  const { data: version, error } = await Account.db().rpc('save_moment', { p_id: next.id, p_journey: next, p_expected: current?.version || 0, p_request: requestId });
  if (error) throw error;
  const fresh = await loadJourneyData(next.id).catch(() => null);
  return fresh?.[0] || { ...next, version, share: current?.share || { role: 'dono', members: [{ id: Account.me(), role: 'dono', name: Account.name() }], people: [] } };
}
/* The last copy seen on this device, one per account, to open quickly and without internet. It leaves with the account. */
const CACHE_PREFIX = 'thf:';
const Cache = {
  write(key, value) { try { localStorage.setItem(`${CACHE_PREFIX}${Account.me()}:${key}`, JSON.stringify(value)); } catch {} }, // Private browsing or quota limits must never block the app.
  read(key) { try { return JSON.parse(localStorage.getItem(`${CACHE_PREFIX}${Account.me()}:${key}`)); } catch { return null; } },
  clear() { try { Object.keys(localStorage).filter(key => key.startsWith(CACHE_PREFIX)).forEach(key => localStorage.removeItem(key)); } catch {} }
};
