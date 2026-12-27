/* Conta de quanto fica para cada pessoa, sempre em centavos para não perder dinheiro no arredondamento.
   - Valor dividido: rateado entre todos os participantes de hoje.
   - Valor individual: só de quem adicionou. */
import { toCents } from './util.js';

export function splitCosts(items, members) {
  const people = members.map(member => ({ ...member, own: 0, shared: 0, total: 0 }));
  const byId = new Map(people.map(person => [person.user_id, person]));
  let shared = 0, total = 0, gone = 0;
  for (const item of items) {
    const cents = toCents(item.estimated_cost);
    total += cents;
    if (item.is_shared) shared += cents;
    else if (byId.has(item.created_by)) byId.get(item.created_by).own += cents;
    else gone += cents; // item individual de alguém que saiu do grupo
  }
  const each = people.length ? Math.floor(shared / people.length) : 0;
  let left = shared - each * people.length;
  for (const person of people) {
    person.shared = each + (left > 0 ? 1 : 0); // os centavos que sobram vão para os primeiros
    left--;
    person.total = person.own + person.shared;
  }
  return { people, shared, total, gone };
}
