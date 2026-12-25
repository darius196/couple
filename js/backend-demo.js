// Demo-Backend: alles nur in diesem Browser. Schnittstelle, die auch backend-github.js erfüllt:
// session() -> 'blue'|'orange'|null, signIn(key), signOut(), onAuth(fn), list(t), insert(t,row), upsert(t,row), update(t,id,patch), remove(t,id),
// createLetter(l), openLetter(id), letterBody(id), subscribe({change(table,type,row), resync()}) -> stop, status() -> {online,pending,error}, onStatus(fn) -> stop,
// putAudio(blob) -> id, getAudio(id) -> Blob,
// enableCalendar() -> https-URL, exportData() -> Objekt
import { addDays, toDay, weekStart } from './dates.js';
import { keyOf } from './store.js';
const K = 'bby-demo-7', B = 'blue', O = 'orange';
const at = (day, h, m = 0) => { const [y, mo, d] = day.split('-').map(Number); return new Date(y, mo - 1, d, h, m).toISOString(); };
function seed() {
  const t = toDay(), y = +t.slice(0, 4) + (t.slice(5) > '10-01' ? 1 : 0), D = n => addDays(t, n), now = new Date().toISOString();
  const g = (i, title, category, year, deadline, progress, owner, x, yy, detail = '') => ({ id: 'g' + i, title, category, year, deadline, progress, owner, x, y: yy, detail, done_at: progress === 100 ? now : null, created_by: B, created_at: now });
  return {
    members: [{ id: B, name: 'Mika', ink: 'blue', created_at: now }, { id: O, name: 'Jo', ink: 'orange', created_at: now }],
    ro_phrases: [{ id: 'r1', ro: 'Unde e pisica?', de: 'Wo ist die Katze?', hint: '', created_by: B, created_at: now }],
    ro_cards: [['1.1', 30, 5], ['1.2', 6, 0], ['1.3', 3, 0], ['1.8', 1, -1], ['2.1', 25, 9]].map(([id, ivl, d], i) => ({ id, ivl, due: D(d), ease: 2.3, reps: 3, lapses: id === '1.8' ? 3 : 0, first: D(-30), last: D(-1), at: at(D(-1), 20) })),
    ro_takes: [],
    couple: [{ id: 1, start_date: D(-343), ro_learner: O, calendar_url: null, gist_id: null }],
    goals: [g(1, 'Zusammen 10 km laufen', 'fitness', y, `${y}-06-14`, 35, null, .06, .04, 'Ohne Gehpause, Tempo egal.'), g(2, 'Zwei Wochen Portugal', 'reisen', y, `${y}-09-01`, 20, null, .55, .10),
      g(3, 'Notgroschen auf 3.000 Euro', 'geld', y, `${y}-12-01`, 60, null, .10, .40), g(4, 'Italienisch A2', 'lernen', y, `${y}-10-30`, 10, O, .56, .47), g(5, 'Balkon bepflanzen', 'zuhause', y, `${y}-05-01`, 0, B, .30, .72), g(6, 'Ein Haus mit Garten', 'zuhause', null, null, 0, null, .5, .5)],
    folders: [{ id: 'f1', name: 'Haushalt', created_by: O, created_at: now }, { id: 'f2', name: 'Urlaub Lissabon', created_by: B, created_at: now }],
    notes: [{ id: 'n3', title: 'Lissabon, grober Plan', body: '# Tag 1\nAnkommen, Koffer abstellen, Alfama zu Fuß.\nAbends Fado, aber nur wenn wir nicht umfallen.\n\n# Tag 2\n- Pastéis in Belém, vor 10 Uhr wegen der Schlange\n- Kloster\n- Mit der Fähre rüber und zurück\n\n# Packen\n[x] Ausweise\n[ ] Adapter braucht man nicht, trotzdem prüfen\n[ ] Bequeme Schuhe', folder: 'f2', pinned: false, created_by: B, created_at: now, updated_at: now, edited_at: at(D(-1), 20) }, { id: 'n1', folder: 'f1', title: 'Einkauf', body: '[ ] Hafermilch\n[x] Zitronen\n[ ] Kaffee', pinned: true, created_by: O, created_at: now, updated_at: now }, { id: 'n2', title: 'Geschenk für Mama', body: 'Der Laden am Markt hat bis 18 Uhr auf. Nimm die blaue Vase.', pinned: false, created_by: B, created_at: now, updated_at: now }],
    answers: [{ day: t, member: O, body: 'Als du im Regen auf mich gewartet hast.', created_at: now }, { day: D(-1), member: O, body: 'Pfannkuchen, immer.', created_at: now }, { day: D(-1), member: B, body: 'Der Linseneintopf von deiner Oma.', created_at: now }],
    answer_marks: [{ day: t, member: O }, { day: D(-1), member: O }, { day: D(-1), member: B }],
    moods: [-6, -5, -4, -3, -2, -1].flatMap((n, i) => [{ day: D(n), member: B, level: [3, 4, 2, 3, 4, 5][i], word: '', updated_at: now }, { day: D(n), member: O, level: [4, 4, 3, 2, 4, 4][i], word: '', updated_at: now }]).concat({ day: t, member: O, level: 4, word: 'ausgeschlafen', updated_at: now }),
    letters: [{ id: 'l1', from_id: O, to_id: B, title: 'Für unseren Jahrestag', open_at: at(D(22), 8), hint: null, opened_at: null, created_at: now }, { id: 'l2', from_id: O, to_id: B, title: 'Für schlechte Tage', open_at: null, hint: 'du einen miesen Tag hattest', opened_at: null, created_at: now }, { id: 'l3', from_id: B, to_id: O, title: 'Vor deiner Prüfung', open_at: at(D(5), 7), hint: null, opened_at: null, created_at: now }, { id: 'l4', from_id: O, to_id: B, title: 'Guten Morgen', open_at: at(D(-1), 7), hint: null, opened_at: null, created_at: now }],
    letter_bodies: [{ letter_id: 'l1', body: 'Ein ganzes Jahr. Ich würde alles wieder genauso machen.' }, { letter_id: 'l2', body: 'Leg das Handy weg, nimm die Decke, ich bin gleich da.\n\nUnd im Gefrierfach ist noch Eis.' }, { letter_id: 'l3', body: 'Du kannst das. Atmen, lesen, schreiben.' }, { letter_id: 'l4', body: 'Kaffee steht auf dem Herd. Hab dich lieb.' }],
    dates: [{ id: 'd1', title: 'Ramen und Spätvorstellung', place: 'Kino am Ufer', at: at(D(3), 19, 30), status: 'planned', note: 'Karten sind reserviert.', created_by: O, created_at: now }, { id: 'd2', title: 'Töpferkurs', place: '', at: null, status: 'idea', note: '', created_by: B, created_at: now }, { id: 'd3', title: 'Nachts ins Freibad schauen', place: '', at: null, status: 'idea', note: '', created_by: O, created_at: now }, { id: 'd4', title: 'Pasta selbst machen', place: 'Zuhause', at: at(D(-12), 19), status: 'done', note: '', created_by: B, created_at: now }],
    countdowns: [{ id: 'c1', title: 'Lissabon', day: D(64), kind: 'urlaub', yearly: false, created_by: B, created_at: now }, { id: 'c2', title: 'Geburtstag Jo', day: D(121), kind: 'geburtstag', yearly: true, created_by: B, created_at: now }],
    gym: [{ id: 'y1', starts_at: at(D(1), 18), minutes: 75, focus: 'Beine', place: 'Studio Nord', note: '', status: 'confirmed', proposed_by: B, updated_at: now, created_at: now }, { id: 'y2', starts_at: at(D(3), 7, 30), minutes: 60, focus: 'Rücken', place: 'Studio Nord', note: 'Danach zusammen frühstücken?', status: 'proposed', proposed_by: O, updated_at: now, created_at: now }, { id: 'y4', starts_at: at(D(2), 17), minutes: 45, focus: 'Cardio', place: 'Am Fluss', note: '', status: 'confirmed', owner: B, proposed_by: B, updated_at: now, created_at: now }, { id: 'y5', starts_at: at(D(1), 9), minutes: 60, focus: 'Pilates', place: 'Studio Nord', note: '', status: 'confirmed', owner: O, proposed_by: O, updated_at: now, created_at: now }, { id: 'y3', starts_at: at(addDays(weekStart(), 0), 18), minutes: 60, focus: 'Oberkörper', place: 'Studio Nord', note: '', status: 'confirmed', proposed_by: O, updated_at: now, created_at: now }],
  };
}
export function createDemo(who) {
  const me = who === 'orange' ? O : B, other = me === B ? O : B, ch = new BroadcastChannel(K);
  const read = () => { const s = localStorage.getItem(K); if (s) return JSON.parse(s); const d = seed(); write(d); return d; };
  const write = d => localStorage.setItem(K, JSON.stringify(d));
  const send = (t, type, row) => ch.postMessage([t, type, row]);
  const visible = (t, r, d) => t !== 'answers' || r.member === me || d.answers.some(a => a.day === r.day && a.member === me);
  const mutate = (t, fn, type) => { const d = read(), row = fn(d); write(d); if (t !== 'answers') send(t, type, row); return row; };
  const find = (d, t, id) => { const r = d[t].find(x => keyOf(t, x) === keyOf(t, id)); if (!r) throw new Error('Das gibt es nicht mehr.'); return r; };
  const now = () => new Date().toISOString();
  const defaults = t => ({ id: crypto.randomUUID(), created_at: now(), ...(t === 'gym' ? { proposed_by: me, status: 'proposed' } : { created_by: me }), ...(['gym', 'notes'].includes(t) ? { updated_at: now() } : {}) });
  return {
    demo: true, session: async () => me, onAuth() {}, signIn: async () => {},
    signOut: async () => { location.search = '?demo=' + (me === B ? 'orange' : 'blue'); },
    list: async t => { const d = read(); return d[t].filter(r => visible(t, r, d)); },
    insert: async (t, row) => mutate(t, d => { const r = { ...defaults(t), ...row }; d[t].push(r); return r; }, 'INSERT'),
    upsert: async (t, row) => {
      const full = { member: me, updated_at: now(), ...row };
      const r = mutate(t, d => { d[t] = d[t].filter(x => keyOf(t, x) !== keyOf(t, full)); d[t].push(full); return full; }, 'UPDATE');
      if (t === 'answers') mutate('answer_marks', d => { const m = { day: r.day, member: me }; if (!d.answer_marks.some(x => keyOf('answer_marks', x) === keyOf('answer_marks', m))) d.answer_marks.push(m); return m; }, 'INSERT');
      return r;
    },
    update: async (t, id, patch) => mutate(t, d => Object.assign(find(d, t, id), patch, ['gym', 'notes'].includes(t) ? { updated_at: now() } : {}), 'UPDATE'),
    remove: async (t, id) => { mutate(t, d => { const r = find(d, t, id); d[t] = d[t].filter(x => x !== r); return r; }, 'DELETE'); },
    createLetter: async ({ body, ...l }) => mutate('letters', d => { const r = { open_at: null, hint: null, ...l, id: crypto.randomUUID(), from_id: me, to_id: other, opened_at: null, created_at: now() }; d.letters.push(r); d.letter_bodies.push({ letter_id: r.id, body }); return r; }, 'INSERT'),
    openLetter: async id => { let b; mutate('letters', d => { const l = find(d, 'letters', id); if (l.to_id !== me) throw new Error('Dieser Brief ist nicht für dich.'); if (l.open_at && new Date(l.open_at) > new Date()) throw new Error('Noch versiegelt.'); l.opened_at ||= now(); b = d.letter_bodies.find(x => x.letter_id === id).body; return l; }, 'UPDATE'); return b; },
    letterBody: async id => { const d = read(); if (find(d, 'letters', id).from_id !== me) throw new Error('Noch versiegelt.'); return d.letter_bodies.find(x => x.letter_id === id).body; },
    putAudio: async blob => { const id = `${me}/${crypto.randomUUID()}`, b = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (const x of b) t += String.fromCharCode(x); localStorage.setItem(`${K}-audio-${id}`, JSON.stringify([blob.type, btoa(t)])); return id; },
    getAudio: async id => { const [type, t] = JSON.parse(localStorage.getItem(`${K}-audio-${id}`) || '[]'); if (!t) throw new Error('Diese Aufnahme gibt es nicht.'); return new Blob([Uint8Array.from(atob(t), c => c.charCodeAt(0))], { type }); },
    subscribe: h => { ch.onmessage = e => h.change(...e.data); return () => { ch.onmessage = null; }; },
    status: () => ({ online: true, pending: 0, error: null }), onStatus: () => () => {},
    enableCalendar: async () => { throw new Error('In der Demo gibt es kein Kalender-Abo.'); }, exportData: async () => read(),
  };
}
