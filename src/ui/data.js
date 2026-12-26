import { writeMany } from '../storage.js';

// Writes ops in one all-or-nothing transaction, then mirrors them into state.data.
export async function commit(state, ops) {
  // An import or "Delete all data" is replacing everything: no screen may write meanwhile.
  if (state.replacing) throw new Error('The data is being replaced.');
  await writeMany(ops);
  for (const op of ops) {
    const list = state.data[op.store];
    const id = op.type === 'put' ? op.record.id : op.id;
    const i = list.findIndex((x) => x.id === id);
    if (op.type === 'put') { if (i >= 0) list[i] = op.record; else list.push(op.record); }
    else if (i >= 0) list.splice(i, 1);
  }
}
