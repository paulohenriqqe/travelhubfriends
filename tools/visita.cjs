/* The daily visit that keeps the free database awake (.github/workflows/visita.yml). It only asks for an invite that does not exist: nothing is read or written. */
const fs = require('node:fs'), path = require('node:path');
const config = fs.readFileSync(path.join(__dirname, '../config.js'), 'utf8'), read = name => config.match(new RegExp(`const ${name} = '([^']+)'`))[1];
const url = `${read('SUPABASE_URL')}/rest/v1/rpc/peek_invite`, key = read('SUPABASE_ANON_KEY'), wait = seconds => new Promise(done => setTimeout(done, seconds * 1000));
async function ask() {
  const answer = await fetch(url, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: 'visita-diaria' }), signal: AbortSignal.timeout(30000) });
  if (!answer.ok) throw new Error(`O banco respondeu ${answer.status}: ${(await answer.text()).slice(0, 200)}`);
}
(async () => {
  for (let visit = 1; visit <= 5; visit++) {
    // A slip of the network is tried again; a database that is really off fails the routine, and GitHub writes to the owner.
    for (let attempt = 1; ; attempt++) try { await ask(); break; } catch (error) { console.log(error.message); if (attempt === 3) process.exit(1); await wait(20); }
    console.log(`Visita ${visit} de 5: o banco respondeu.`);
    await wait(3);
  }
})();
