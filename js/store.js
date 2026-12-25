import { createContext, useContext, useEffect, useState } from '../vendor/preact.js';
export const TABLES = ['members', 'couple', 'goals', 'folders', 'notes', 'answers', 'answer_marks', 'moods', 'letters', 'dates', 'countdowns', 'gym', 'ro_phrases', 'ro_cards', 'ro_takes'];
const KEYS = { answers: ['day', 'member'], answer_marks: ['day', 'member'], moods: ['day', 'member'] };
export const keyOf = (table, row) => typeof row !== 'object' ? String(row) : (KEYS[table] || ['id']).map(k => row[k]).join('|');
export function createStore(backend, userId) {
  const data = Object.fromEntries(TABLES.map(t => [t, new Map()])), subs = new Set();
  let queued = false;
  const emit = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; subs.forEach(f => f()); }); };
  const put = (t, row) => { data[t].set(keyOf(t, row), row); emit(); return row; };
  const drop = (t, row) => { data[t].delete(keyOf(t, row)); emit(); };
  const load = async t => { const rows = await backend.list(t); data[t] = new Map(rows.map(r => [keyOf(t, r), r])); emit(); };
  const loadAll = () => Promise.all(TABLES.map(load));
  const store = {
    userId, backend, loadAll,
    get me() { return data.members.get(userId) || null; },
    get partner() { return [...data.members.values()].find(m => m.id !== userId) || null; },
    get couple() { return data.couple.get('1') || { id: 1, start_date: null }; },
    member: id => data.members.get(id) || null,
    rows: t => [...data[t].values()],
    insert: async (t, row) => put(t, await backend.insert(t, row)),
    upsert: async (t, row) => { const r = put(t, await backend.upsert(t, row)); if (t === 'answers') await load('answers'); return r; },
    update: async (t, id, patch) => put(t, await backend.update(t, id, patch)),
    remove: async (t, id) => { await backend.remove(t, id); drop(t, id); },
    createLetter: async l => put('letters', await backend.createLetter(l)),
    openLetter: async id => { const b = await backend.openLetter(id); await load('letters'); return b; },
    letterBody: id => backend.letterBody(id),
    subscribe: f => { subs.add(f); return () => subs.delete(f); },
    async start() {
      const stop = backend.subscribe({ change: (t, type, row) => {
        if (type === 'DELETE') drop(t, row); else put(t, row);
        if (t === 'answer_marks') load('answers').catch(() => {});
      }, resync: () => loadAll().catch(() => {}) });
      await loadAll(); return stop;
    },
  };
  return store;
}
export const StoreCtx = createContext(null);
export function useStore() {
  const s = useContext(StoreCtx), [, tick] = useState(0);
  useEffect(() => s.subscribe(() => tick(x => x + 1)), [s]);
  return s;
}
