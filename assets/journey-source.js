/* Where the moments come from and go to: Supabase. A moment is saved whole in trips.journey, in the same shape of TravelHub;
   "share" is added when reading and says who takes part. It is never saved. */
const MEMBER_FIELDS = 'trip_id, user_id, role, profiles(display_name)';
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
function journeyFromRow(row, members, tagged, me) {
  const saved = row.journey || {}, mine = members.filter(item => item.trip_id === row.id);
  return {
    ...saved, id: row.id, name: row.name, status: saved.status || 'planejada', startDate: row.start_date || '', endDate: row.end_date || '',
    locations: saved.locations || [], version: row.version,
    share: {
      role: mine.find(item => item.user_id === me)?.role || 'participante',
      members: mine.map(item => ({ id: item.user_id, role: item.role, name: item.profiles?.display_name || 'Viajante' })),
      people: tagged.filter(item => item.trip_id === row.id).map(({ people }) => ({ id: people.id, name: people.name, user: people.user_id, mine: people.owner_id === me }))
    }
  };
}
/* Every moment I take part in, or only one of them. */
async function loadJourneyData(only) {
  const db = Account.db(), one = (query, column) => only ? query.eq(column, only) : query;
  const [trips, members, tagged] = await Promise.all([
    allRows(() => one(db.from('trips').select('id, name, start_date, end_date, journey, version'), 'id').order('id')),
    allRows(() => one(db.from('trip_members').select(MEMBER_FIELDS), 'trip_id').order('trip_id').order('joined_at').order('user_id')),
    allRows(() => one(db.from('trip_people').select('trip_id, people(id, name, user_id, owner_id)'), 'trip_id').order('trip_id').order('person_id'))
  ]);
  return { journeys: trips.map(row => journeyFromRow(row, members, tagged.filter(item => item.people), Account.me())) };
}
/* Who I share moments with (name, photo and city) and what they did since I last looked. */
async function loadCompany() {
  const db = Account.db();
  const [profiles, notices] = await Promise.all([
    allRows(() => db.from('profiles').select('id, display_name, avatar, city').order('id')),
    allRows(() => db.from('notices').select('id, kind, trip_id, actor_id, actor_name, amount, created_at, read_at').order('created_at', { ascending: false }).order('id'))
  ]);
  return { profiles, notices };
}
/* Saves and returns the moment as it stands in the database. The same requestId never saves twice. */
async function saveJourney(current, journey, requestId) {
  const { share, requests, ...next } = TravelHubModel.save(current, Social.speller([journey])(journey), current?.version || 0, requestId, new Date().toISOString());
  const { data: version, error } = await Account.db().rpc('save_moment', { p_id: next.id, p_journey: next, p_expected: current?.version || 0, p_request: requestId });
  if (error) throw error;
  const fresh = await loadJourneyData(next.id).catch(() => null);
  return fresh?.journeys[0] || { ...next, version, share: current?.share || { role: 'dono', members: [{ id: Account.me(), role: 'dono', name: Account.name() }], people: [] } };
}
/* The last copy seen on this device, one per account, to open quickly and without internet. It leaves with the account. */
const CACHE_PREFIX = 'thf:';
const Cache = {
  write(key, value) { try { localStorage.setItem(`${CACHE_PREFIX}${Account.me()}:${key}`, JSON.stringify(value)); } catch {} }, // Private browsing or quota limits must never block the app.
  read(key) { try { return JSON.parse(localStorage.getItem(`${CACHE_PREFIX}${Account.me()}:${key}`)); } catch { return null; } },
  clear() { try { Object.keys(localStorage).filter(key => key.startsWith(CACHE_PREFIX)).forEach(key => localStorage.removeItem(key)); } catch {} }
};
