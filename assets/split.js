/* Who paid, who shares and who owes whom. Always in cents, so nothing is lost.
   In an item, "paid_by" is '' (nobody yet), 'cada' (each one paid the own part) or a person: the id of the fixed name, or of the account when there is no name.
   What is owed is kept in reais, by the rate of the day of each payment: a new rate never changes an old debt. */
const Split = (() => {
  const EACH = 'cada', SMALL = 10;
  const ref = person => person.person || person.user, is = (person, id) => Boolean(id) && (person.person === id || person.user === id);
  /* A value between some people, by the weight of each one. The cents that are left go to who lost the most in the rounding. */
  function deal(cents, weights) {
    const all = weights.reduce((sum, one) => sum + one, 0), exact = weights.map(one => all ? cents * one / all : cents / weights.length), parts = exact.map(one => Math.floor(one + 1e-7));
    let left = cents - parts.reduce((sum, one) => sum + one, 0);
    exact.map((one, i) => [one - parts[i], i]).sort((a, b) => Math.abs(b[0] - a[0]) < 1e-6 ? a[1] - b[1] : b[0] - a[0]).forEach(([, i]) => { if (left > 0 && (weights[i] || !all)) { parts[i] += 1; left -= 1; } });
    return parts;
  }
  /* How much each one counts: the same for all, or the parts and values that somebody wrote. */
  const weights = (item, who) => who.map(person => Number(Object.entries(item.shares || {}).find(([id]) => is(person, id))?.[1] ?? 1));
  /* people: [{ ..., share, paid, balance }], where share and paid are in the currency of the screen and balance in reais: above zero is to receive. */
  function sums(items, everyone, sharers, settled = []) {
    const people = everyone.map(person => ({ ...person, share: 0, paid: 0, balance: 0 })), groups = new Map(), gone = 'Quem saiu';
    const find = id => { const i = people.findIndex(person => is(person, id)); if (i >= 0) return i; people.push({ person: id, user: null, name: gone, share: 0, paid: 0, balance: 0, gone: true }); return people.length - 1; };
    let total = 0, done = 0, lost = 0;
    for (const item of items) {
      const cents = Money.of(item), reais = Money.of(item, 'BRL'), sharing = sharers(item), who = sharing.map(person => everyone.indexOf(person)), by = weights(item, sharing);
      total += cents; if (item.paid_by) done += cents;
      if (!who.length) { lost += cents; continue; }
      const payer = !item.paid_by || item.paid_by === EACH ? item.paid_by || '' : find(item.paid_by), key = `${payer}|${who}|${by}`, group = groups.get(key) || { payer, who, by, cents: 0, reais: 0 };
      group.cents += cents; group.reais += reais; groups.set(key, group);
    }
    for (const { payer, who, by, cents, reais } of groups.values()) {
      const parts = deal(cents, by), owed = deal(reais, by);
      who.forEach((index, i) => { people[index].share += parts[i]; if (payer === EACH) people[index].paid += parts[i]; else if (payer !== '') people[index].balance -= owed[i]; });
      if (typeof payer === 'number') { people[payer].paid += cents; people[payer].balance += reais; }
    }
    for (const item of settled) { const reais = Money.of(item, 'BRL'); people[find(item.paid_by)].balance += reais; people[find(item.paid_to)].balance -= reais; }
    return { people, total, done, lost };
  }
  /* The fewest payments that leave everyone even: first the ones that match, then the biggest with the biggest. */
  function transfers(people) {
    const owes = people.filter(one => one.balance < 0).map(one => ({ one, left: -one.balance })), gets = people.filter(one => one.balance > 0).map(one => ({ one, left: one.balance })), list = [];
    const pay = (from, to) => { const cents = Math.min(from.left, to.left); from.left -= cents; to.left -= cents; if (cents >= SMALL) list.push({ from: from.one, to: to.one, cents }); };
    owes.forEach(from => { const to = gets.find(one => one.left === from.left && one.left); if (to) pay(from, to); });
    const next = side => side.filter(one => one.left > 0).sort((a, b) => b.left - a.left)[0];
    for (let from, to; (from = next(owes)) && (to = next(gets));) pay(from, to);
    return list.sort((a, b) => b.cents - a.cents);
  }
  return { EACH, SMALL, ref, is, deal, sums, transfers };
})();
if (typeof module !== 'undefined') module.exports = Split;
