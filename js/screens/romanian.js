// Rumänisch: Kiara-Seite (lernen) und Helfer-Seite (verbessern). Wer lernt, steht in couple.ro_learner.
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Choice, Confirm, Field, Sheet, Who, run, toast } from '../ui.js';
import { daysBetween, fmtDay, toDay } from '../dates.js';
import { KNOWN, PHRASES, SOUNDS, UNITS, fill, grade, plan, topicFor } from '../romanian.js';
import { canRecord, hush, onVoices, play, say, startRecording, voice } from '../audio.js';
import { useToday } from './mood.js';

const PER_DAY = 5, VERDICT = { passt: 'Passt', fast: 'Fast', nochmal: 'Noch mal' };
const at = () => location.hash.replace(/^#\/?/, '').split('/').slice(1);
const newest = (a, b) => a.created_at < b.created_at ? 1 : -1;
const plural = (n, one, many) => n === 1 ? one : `${n} ${many}`;

/* ---------- Daten ---------- */
export function roman(s) {
  const learner = s.member(s.couple.ro_learner), helper = learner && ['blue', 'orange'].map(m => s.member(m)).find(m => m && m.id !== learner.id);
  const text = t => fill(t, learner?.name, helper?.name);
  const own = s.rows('ro_phrases').sort((a, b) => a.created_at < b.created_at ? -1 : 1);
  const phrases = [...own, ...PHRASES].map(p => ({ ...p, ro: text(p.ro), de: text(p.de), own: !!p.created_by })), cards = s.rows('ro_cards'), takes = s.rows('ro_takes').sort(newest);
  const spoken = takes.filter(t => t.kind !== 'vorbild'), last = new Map(); // letzte Korrektur je Satz
  for (const t of spoken) if (t.phrase && t.reviewed_at && !last.has(t.phrase)) last.set(t.phrase, t);
  const card = new Map(cards.map(c => [c.id, c]));
  const redo = new Set([...last].filter(([id, t]) => t.verdict !== 'passt' && (card.get(id)?.at || '') < t.reviewed_at).map(([id]) => id));
  return { learner, helper, text, own, phrases, cards, card, last, redo, spoken,
    open: spoken.filter(t => !t.reviewed_at).reverse(), fresh: spoken.filter(t => t.reviewed_at && !t.seen_at),
    phrase: id => phrases.find(p => p.id === id), model: id => takes.find(t => t.kind === 'vorbild' && t.phrase === id),
    sure: cards.filter(c => c.ivl >= KNOWN).length, today: (day, perDay = PER_DAY) => plan({ phrases, cards, redo, today: day, perDay }) };
}
// Eine Zeile für Heute und Mehr. n = wie viel auf mich wartet, hot = der andere wartet darauf
export function romanNews(s, day) {
  if (!s.couple.ro_learner) return { n: 0, line: 'Sprechen üben, Aufnahmen schicken, verbessern' };
  const r = roman(s), name = r.learner?.name;
  if (s.userId !== r.learner?.id) return r.open.length ? { n: r.open.length, hot: true, line: `${plural(r.open.length, 'Eine Aufnahme', 'Aufnahmen')} von ${name} ${r.open.length === 1 ? 'wartet' : 'warten'} auf dich` } : { n: 0, line: `${name} übt, du verbesserst` };
  if (r.fresh.length) return { n: r.fresh.length, hot: true, line: `${r.helper?.name} hat dir geantwortet` };
  const p = r.today(day), n = p.due.length + p.fresh.length;
  return { n, line: n ? `Heute ${n === 1 ? 'wartet ein Satz' : `warten ${n} Sätze`} auf dich` : 'Für heute fertig' };
}
const sendTake = async (s, take, row) => s.insert('ro_takes', { phrase: null, prompt: null, note: null, verdict: null, reply_audio: null, reviewed_at: null, seen_at: null, ...row, audio: await s.backend.putAudio(take.blob), secs: take.secs });

/* ---------- Ton ---------- */
function Play({ get, rate, children, main }) { // get -> Blob oder Promise<Blob>
  const [on, set] = useState(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const tap = async () => { if (on) return hush(); set(true); await run(async () => { const b = await get(); if (live.current) await play(b, rate); }); live.current && set(false); };
  return html`<button type="button" class=${'btn' + (main ? ' main' : '')} aria-pressed=${on} onClick=${tap}>${on ? 'Anhalten' : children}</button>`;
}
function useVoice() { const [v, set] = useState(() => !!voice()); useEffect(() => onVoices(() => set(!!voice())), []); return v; }
// Vorbild: am liebsten die echte Stimme des Partners, sonst die Stimme des Geräts
function Hear({ r, p }) {
  const s = useStore(), has = useVoice(), m = r.model(p.id), [busy, set] = useState(false), live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  if (m) return html`<${Play} get=${() => s.backend.getAudio(m.audio)}>${s.member(m.created_by)?.name || 'Vorbild'} anhören<//><${Play} rate=${.7} get=${() => s.backend.getAudio(m.audio)}>Langsam<//>`;
  if (!has) return html`<p class="soft small">Auf diesem Gerät fehlt eine rumänische Stimme. Auf dem iPhone lädst du sie in den Einstellungen unter Bedienungshilfen bei den Stimmen für gesprochene Inhalte.</p>`;
  const tap = rate => async () => { if (busy) return hush(); set(true); await run(() => say(p.ro, rate)); live.current && set(false); };
  return html`<button type="button" class="btn" onClick=${tap(.95)}>${busy ? 'Anhalten' : 'Anhören'}</button><button type="button" class="btn" onClick=${tap(.6)}>Langsam</button>`;
}
export function Recorder({ onTake, label = 'Aufnehmen', limit = 60, main = true, down = false }) {
  const [st, set] = useState('idle'), [left, setLeft] = useState(0), [fail, setFail] = useState(!canRecord()), rec = useRef(null), live = useRef(true), timer = useRef(), done = useRef(onTake); done.current = onTake;
  useEffect(() => { live.current = true; return () => { live.current = false; clearInterval(timer.current); rec.current?.cancel(); }; }, []);
  const stop = async () => { const x = rec.current; if (!x) return; rec.current = null; clearInterval(timer.current); set('busy');
    const ok = await run(async () => { const t = await x.stop(); live.current && done.current(t); }); if (!live.current) return; if (!ok) setFail(true); set('idle'); };
  const start = async () => { set('busy');
    try { const x = await startRecording(); if (!live.current) return x.cancel(); rec.current = x; const from = Date.now(); setLeft(0); set('on');
      timer.current = setInterval(() => { const sec = (Date.now() - from) / 1000; setLeft(Math.floor(sec)); if (sec >= limit) stop(); }, 200); }
    catch (e) { if (live.current) { toast(e.message); setFail(true); set('idle'); } } };
  const file = e => { const f = e.target.files[0]; e.target.value = ''; if (f) onTake({ blob: f, secs: null }); };
  const n = down ? Math.max(0, limit - left) : left, clock = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  return html`<span class="ro-rec">${st === 'on' ? html`<button type="button" class="btn ro-on" onClick=${stop}><span class="num" aria-hidden="true">${clock}</span> Aufnahme beenden</button>`
    : canRecord() && html`<button type="button" class=${'btn' + (main ? ' main' : '')} disabled=${st === 'busy'} onClick=${start}>${label}</button>`}
    ${fail && st !== 'on' && html`<label class="btn plain ro-file">Sprachmemo wählen<input type="file" accept="audio/*" onChange=${file} /></label>`}</span>`;
}

/* ---------- Üben ---------- */
const Note = ({ r, t }) => { const s = useStore(); return (t?.note || t?.reply_audio) ? html`<div class=${'ro-note ' + r.helper?.ink}><p><${Who} member=${r.helper} /> ${t.note || `${r.helper?.name} hat es dir vorgesprochen.`}</p>
  ${t.reply_audio && html`<${Play} get=${() => s.backend.getAudio(t.reply_audio)}>Korrektur anhören<//>`}</div>` : null; };
function Mine({ r, p, take, onTake, main }) { // eigene Aufnahme: vergleichen, neu, abschicken
  const s = useStore(), [sent, setSent] = useState(null), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); if (await run(() => sendTake(s, take, { kind: 'satz', phrase: p.id, prompt: p.ro }))) setSent(take); setBusy(false); };
  return html`<div class="row">${take && html`<${Play} get=${() => take.blob}>Mich anhören<//>`}
    <${Recorder} main=${main && !take} label=${take ? 'Neu aufnehmen' : 'Aufnehmen'} limit=${30} onTake=${t => { setSent(null); onTake(t); }} />
    ${take && r.helper && (sent === take ? html`<span class="soft" role="status">Liegt bei ${r.helper.name}.</span>` : html`<button type="button" class="btn plain" disabled=${busy} onClick=${send}>${busy ? 'Wird geschickt …' : `${r.helper.name} fragen, ob es passt`}</button>`)}</div>`;
}
const wait = n => n <= 1 ? 'morgen' : n < 14 ? `in ${n} Tagen` : n < 60 ? `in ${Math.round(n / 7)} Wochen` : `in ${Math.round(n / 30)} Monaten`;
function Drill({ r, p, mode, onDone, today }) {
  const s = useStore(), [take, setTake] = useState(null), [open, setOpen] = useState(mode === 'neu'), [busy, setBusy] = useState(false), head = useRef(), t = r.last.get(p.id);
  useEffect(() => { head.current?.focus({ preventScroll: true }); scrollTo(0, 0); }, []);
  const rate = async g => { if (busy) return; setBusy(true); hush();
    const ok = await run(async () => { const now = new Date().toISOString();
      await s.upsert('ro_cards', { ...grade(r.card.get(p.id), g, today), id: p.id, at: now });
      for (const x of r.fresh.filter(x => x.phrase === p.id)) await s.update('ro_takes', x.id, { seen_at: now }); });
    if (ok) onDone(g); else setBusy(false); };
  return html`<article class="ro-card">
    <p class="ro-de" ref=${head} tabindex="-1">${p.de}</p>
    ${open ? html`<div class="ro-back"><p class="ro-ro" lang="ro">${p.ro}</p>${p.hint && html`<p class="soft">${p.hint}</p>`}<${Note} r=${r} t=${t} /><div class="row"><${Hear} r=${r} p=${p} /></div></div>`
      : html`<p class="ro-task">Sag es laut auf Rumänisch. Auch wenn du unsicher bist.</p>`}
    ${mode === 'neu' && html`<p class="ro-task">Hör zweimal hin, dann sprich nach. Vergleich dich mit dem Vorbild.</p>`}
    <${Mine} r=${r} p=${p} take=${take} main=${!open || mode === 'neu'} onTake=${x => { setTake(x); setOpen(true); }} />
    ${mode === 'neu' ? html`<p><button class=${'btn' + (take ? ' main' : '')} onClick=${() => { hush(); onDone('neu'); }}>Weiter, gleich aus dem Kopf</button></p>`
      : !open ? html`<p><button class="btn plain" onClick=${() => setOpen(true)}>Ohne Aufnahme auflösen</button></p>`
      : html`<fieldset class="ro-rate" disabled=${busy}><legend>Wie gut kam es aus dem Kopf?</legend>${['Gar nicht', 'Mit Mühe', 'Gut', 'Sofort'].map((l, g) => html`<button type="button" class="btn" onClick=${() => rate(g)}>${l}<small>${g ? wait(grade(r.card.get(p.id), g, today).ivl) : 'gleich noch mal'}</small></button>`)}</fieldset>`}
  </article>`;
}
function Session({ r, unit, more }) {
  const today = useToday(), make = () => { // Reihenfolge steht beim Start fest, damit nichts unter dem Finger wegspringt
    if (unit) return unitItems(r, unit).filter(p => !(r.card.get(p.id)?.ivl >= KNOWN)).slice(0, 8).map(p => ({ id: p.id, mode: r.card.has(p.id) ? 'abruf' : 'neu' }));
    const t = r.today(today, more); return [...t.due.map(p => ({ id: p.id, mode: 'abruf' })), ...t.fresh.map(p => ({ id: p.id, mode: 'neu' }))]; };
  const [q, setQ] = useState(make), [n, setN] = useState(0), [said, setSaid] = useState(() => new Set());
  useEffect(() => hush, []);
  const cur = q[0], p = cur && r.phrase(cur.id);
  useEffect(() => { if (cur && !p) setQ(q.slice(1)); }, [cur, p]); // Satz wurde inzwischen gelöscht
  const done = g => { const rest = q.slice(1), back = g === 'neu' ? 2 : g === 0 ? 3 : null; // kurz etwas anderes, dann noch mal aus dem Kopf
    if (back !== null) rest.splice(Math.min(back, rest.length), 0, { id: cur.id, mode: 'abruf' }); else setSaid(new Set(said).add(cur.id));
    setN(n + 1); setQ(rest); };
  const left = new Set(q.map(x => x.id)).size;
  if (!cur) return html`<div class="page ro"><header><h1>${said.size ? 'Geschafft' : 'Nichts offen'}</h1></header><div class="stack">
    <p class="ro-lead">${said.size ? `${plural(said.size, 'Ein Satz', 'Sätze')} aus dem Kopf gesprochen.` : 'Hier ist gerade alles wiederholt.'}</p>
    <p>Jetzt am besten noch eine Minute frei sprechen. Dabei wächst alles zusammen.</p>
    <div class="row"><a class="btn main" href="#/rumaenisch/frei">Frei sprechen</a><a class="btn" href="#/rumaenisch/mehr">Fünf neue Sätze</a><a class="btn plain" href="#/rumaenisch">Fertig für heute</a></div></div></div>`;
  return html`<div class="page ro"><div class="row between ro-top"><a href="#/rumaenisch">Pause machen</a><span class="soft">${left === 1 ? 'Letzter Satz' : `Noch ${left} Sätze`}</span></div>
    ${p && html`<${Drill} key=${n} r=${r} p=${p} mode=${cur.mode} today=${today} onDone=${done} />`}</div>`;
}
const ROUNDS = [60, 45, 30];
function Free({ r }) {
  const s = useStore(), today = useToday(), topic = topicFor(today), task = r.text(topic.task), [takes, setTakes] = useState([]), [sent, setSent] = useState(false), [busy, setBusy] = useState(false), n = takes.length;
  useEffect(() => hush, []);
  const send = async () => { setBusy(true); if (await run(() => sendTake(s, takes.at(-1), { kind: 'frei', prompt: task }), 'Ist unterwegs.')) setSent(true); setBusy(false); };
  return html`<div class="page ro"><div class="ro-top"><a href="#/rumaenisch">Zurück</a></div><h1 class="ro-h1">Frei sprechen</h1>
    <article class="ro-card"><p class="ro-de">${task}</p><p lang="ro">${topic.help.map(h => html`<span class="ro-start">${h}</span>`)}</p></article>
    <p class="ro-task">Dreimal dasselbe, jedes Mal in weniger Zeit. So wirst du flüssiger. Fehler sind egal, deutsche Wörter dazwischen auch.</p>
    <ol class="ro-rounds">${ROUNDS.map((sec, i) => html`<li key=${i} class=${i > n ? 'soft' : ''}><strong>Runde ${i + 1}</strong><span>${sec} Sekunden</span>
      ${takes[i] ? html`<${Play} get=${() => takes[i].blob}>Anhören<//>` : i === n && html`<${Recorder} label="Losreden" limit=${sec} down onTake=${t => { setSent(false); setTakes([...takes, t]); }} />`}</li>`)}</ol>
    ${n > 0 && html`<div class="row">${sent ? html`<p role="status">Liegt bei ${r.helper?.name}. <a href="#/rumaenisch">Zurück zur Übersicht</a></p>` : r.helper && html`<button class=${'btn' + (n === 3 ? ' main' : '')} disabled=${busy} onClick=${send}>${busy ? 'Wird geschickt …' : `Letzte Runde an ${r.helper.name} schicken`}</button>`}
      <button class="btn plain" onClick=${() => { setTakes(takes.slice(0, -1)); setSent(false); }}>Letzte Runde wiederholen</button></div>`}</div>`;
}

/* ---------- Heft ---------- */
const unitItems = (r, id) => id === 'eigene' ? r.phrases.filter(p => p.own) : (UNITS[id - 1]?.items || []).map(p => r.phrase(p.id));
function PhraseForm({ row, onClose }) {
  const s = useStore(), [v, set] = useState({ ro: row?.ro || '', de: row?.de || '', hint: row?.hint || '' }), [busy, setBusy] = useState(false), f = k => e => set({ ...v, [k]: e.target.value });
  const save = async e => { e.preventDefault(); if (busy || !v.ro.trim() || !v.de.trim()) return; setBusy(true); const x = { ro: v.ro.trim(), de: v.de.trim(), hint: v.hint.trim() };
    if (await run(() => row ? s.update('ro_phrases', row.id, x) : s.insert('ro_phrases', x))) onClose(); else setBusy(false); };
  return html`<${Sheet} title=${row ? 'Satz ändern' : 'Eigener Satz'} onClose=${onClose}><form class="stack" onSubmit=${save}>
    <${Field} label="Rumänisch"><input lang="ro" value=${v.ro} maxlength="160" autocomplete="off" onInput=${f('ro')} /><//><${Field} label="Deutsch"><input value=${v.de} maxlength="160" autocomplete="off" onInput=${f('de')} /><//>
    <${Field} label="Hinweis, wenn du magst"><input value=${v.hint} maxlength="200" autocomplete="off" onInput=${f('hint')} /><//><div><button class="btn main" disabled=${busy || !v.ro.trim() || !v.de.trim()}>${row ? 'Speichern' : 'Ins Heft schreiben'}</button></div></form><//>`;
}
function PhraseSheet({ r, p, onClose }) {
  const s = useStore(), learns = s.userId === r.learner.id, [take, setTake] = useState(null), [edit, setEdit] = useState(false), m = r.model(p.id), [busy, setBusy] = useState(false);
  useEffect(() => hush, []);
  const model = async t => { setBusy(true); await run(async () => { await sendTake(s, t, { kind: 'vorbild', phrase: p.id }); if (m) await s.remove('ro_takes', m.id); }, 'Deine Stimme ist jetzt das Vorbild.'); setBusy(false); };
  const del = () => run(async () => { await s.remove('ro_phrases', p.id); if (r.card.has(p.id)) await s.remove('ro_cards', p.id); onClose(); });
  if (edit) return html`<${PhraseForm} row=${p} onClose=${onClose} />`;
  return html`<${Sheet} title=${p.de} onClose=${onClose}><div class="stack"><p class="ro-ro" lang="ro">${p.ro}</p>${p.hint && html`<p class="soft">${p.hint}</p>`}
    ${learns && html`<${Note} r=${r} t=${r.last.get(p.id)} />`}<div class="row"><${Hear} r=${r} p=${p} /></div>
    ${learns ? html`<${Mine} r=${r} p=${p} take=${take} onTake=${setTake} main />` : html`<div class="stack"><p>${m ? `${r.learner.name} hört hier schon eine echte Stimme.` : `Sprich den Satz vor, dann hört ${r.learner.name} dich statt der Gerätestimme.`}</p><${Recorder} label=${busy ? 'Wird gespeichert …' : m ? 'Neu vorsprechen' : 'Vorsprechen'} limit=${20} onTake=${model} /></div>`}
    ${p.own && html`<div class="row"><button class="btn plain" onClick=${() => setEdit(true)}>Satz ändern</button><${Confirm} ask="Satz aus dem Heft nehmen?" onYes=${del}>Satz löschen<//></div>`}</div><//>`;
}
function Unit({ r, id }) {
  const s = useStore(), learns = s.userId === r.learner.id, own = id === 'eigene', u = own ? { title: 'Eure eigenen Sätze', about: 'Was ihr wirklich sagt, lernt sich am schnellsten. Eigene Sätze kommen zuerst dran.' } : UNITS[id - 1], [sel, setSel] = useState(null), [add, setAdd] = useState(false);
  if (!u) return html`<div class="page"><p class="empty">Diese Lektion gibt es nicht. <a href="#/rumaenisch">Zurück</a></p></div>`;
  const items = unitItems(r, id), open = items.filter(p => !(r.card.get(p.id)?.ivl >= KNOWN)), p = sel && r.phrase(sel);
  return html`<div class="page ro"><div class="ro-top"><a href="#/rumaenisch">Zurück</a></div><h1 class="ro-h1">${u.title}</h1><p class="ro-lead">${u.about}</p>
    <div class="row ro-acts">${learns && open.length > 0 && html`<a class="btn main" href=${`#/rumaenisch/lektion/${id}/ueben`}>Diese Sätze üben</a>`}${own && html`<button class=${'btn' + (learns ? '' : ' main')} onClick=${() => setAdd(true)}>Satz dazuschreiben</button>`}</div>
    ${items.length > 0 ? html`<ul class="ro-book">${items.map(p => { const c = r.card.get(p.id); return html`<li key=${p.id}><button type="button" onClick=${() => setSel(p.id)}><span lang="ro">${p.ro}</span><span>${p.de}${c && html`<small>${c.ivl >= KNOWN ? 'sitzt' : 'in Übung'}</small>`}${!learns && r.model(p.id) && html`<small>mit Stimme</small>`}</span></button></li>`; })}</ul>` : html`<p class="empty">Noch kein eigener Satz.</p>`}
    ${p && html`<${PhraseSheet} key=${p.id} r=${r} p=${p} onClose=${() => setSel(null)} />`}${add && html`<${PhraseForm} onClose=${() => setAdd(false)} />`}</div>`;
}
const Lessons = ({ r }) => html`<section><h2>Heft</h2><ul class="ro-units">
  <li><a href="#/rumaenisch/lektion/eigene"><strong>Eure eigenen Sätze</strong><span>${r.own.length ? plural(r.own.length, '1 Satz', 'Sätze') : 'Schreibt dazu, was ihr wirklich sagt'}</span></a></li>
  ${UNITS.map(u => { const n = u.items.filter(p => r.card.has(p.id)).length; return html`<li key=${u.id}><a href=${`#/rumaenisch/lektion/${u.id}`}><strong>${u.title}</strong><span>${n ? `${n} von ${u.items.length} geübt` : `${u.items.length} Sätze`}</span></a></li>`; })}
  <li><a href="#/rumaenisch/aussprache"><strong>Aussprache</strong><span>Was man anders liest als im Deutschen</span></a></li></ul></section>`;
function Sounds() {
  const has = useVoice();
  return html`<div class="page ro"><div class="ro-top"><a href="#/rumaenisch">Zurück</a></div><h1 class="ro-h1">Aussprache</h1><p class="ro-lead">Rumänisch liest man fast genau so, wie es dasteht. Nur diese Laute sind anders.</p>
    <dl class="ro-book ro-sounds">${SOUNDS.map(([a, b, c]) => html`<div key=${a}><dt lang="ro">${a}</dt><dd>${b}<span class="row"><i lang="ro">${c}</i>${has && html`<button class="btn plain" aria-label=${`${c} anhören`} onClick=${() => run(() => say(c, .7))}>Anhören</button>`}</span></dd></div>`)}</dl></div>`;
}

/* ---------- Übersicht ---------- */
const when = (iso, today) => { const d = toDay(new Date(iso)), n = daysBetween(d, today); return n <= 0 ? 'heute' : n === 1 ? 'gestern' : fmtDay(d, { day: 'numeric', month: 'long' }); };
function Reply({ r, t }) { // Antwort des Helfers bei der Lernenden
  const s = useStore(), p = t.phrase && r.phrase(t.phrase);
  return html`<li><h3 lang=${t.phrase ? 'ro' : undefined}>${p?.ro || t.prompt}</h3>${t.verdict && html`<p><strong class=${'ro-mark ' + t.verdict}>${VERDICT[t.verdict]}</strong></p>`}<${Note} r=${r} t=${t} />
    <div class="row"><${Play} get=${() => s.backend.getAudio(t.audio)}>Mich anhören<//><button class="btn plain" onClick=${() => run(() => s.update('ro_takes', t.id, { seen_at: new Date().toISOString() }))}>Verstanden</button></div></li>`;
}
function Learn({ r }) {
  const today = useToday(), p = r.today(today), n = p.due.length + p.fresh.length;
  return html`<section class="ro-now">${n ? html`<p class="ro-lead">${[p.due.length && plural(p.due.length, 'Ein Satz zum Wiederholen', 'Sätze zum Wiederholen'), p.fresh.length && plural(p.fresh.length, p.due.length ? 'ein neuer' : 'Ein neuer Satz', p.due.length ? 'neue' : 'neue Sätze')].filter(Boolean).join(' und ')}. Das dauert ungefähr ${Math.max(2, Math.round((p.due.length * 25 + p.fresh.length * 75) / 60))} Minuten.</p>
        <div class="row"><a class="btn main" href="#/rumaenisch/ueben">Loslegen</a><a class="btn" href="#/rumaenisch/frei">Frei sprechen</a></div>`
      : html`<p class="ro-lead">Für heute sind alle Sätze gesprochen.</p><div class="row"><a class="btn main" href="#/rumaenisch/frei">Frei sprechen</a><a class="btn" href="#/rumaenisch/mehr">Fünf neue Sätze</a></div>`}
    ${r.cards.length > 0 && html`<p class="soft">${plural(r.cards.length, 'Ein Satz', 'Sätze')} in Übung, ${r.sure} davon ${r.sure === 1 ? 'sitzt' : 'sitzen'} fest.</p>`}</section>
    ${r.fresh.length > 0 && html`<section><h2>${r.helper?.name} hat dir geantwortet</h2><ul class="ro-list">${r.fresh.map(t => html`<${Reply} key=${t.id} r=${r} t=${t} />`)}</ul></section>`}
    ${r.open.length > 0 && html`<p class="soft ro-wait">${r.open.length === 1 ? 'Eine Aufnahme liegt' : `${r.open.length} Aufnahmen liegen`} noch bei ${r.helper?.name}.</p>`}`;
}
const drafts = new Map(); // angefangene Korrekturen überleben Seitenwechsel
function Review({ r, t, today, onDone }) {
  const s = useStore(), d = drafts.get(t.id), [note, setNote] = useState(d?.note ?? t.note ?? ''), [take, setTake] = useState(d?.take || null), [busy, setBusy] = useState(false), p = t.phrase && r.phrase(t.phrase);
  useEffect(() => { drafts.set(t.id, { note, take }); }, [note, take]);
  const send = async verdict => { if (busy) return; setBusy(true); hush();
    const ok = await run(async () => { const reply_audio = take ? await s.backend.putAudio(take.blob) : t.reply_audio || null;
      await s.update('ro_takes', t.id, { verdict, note: note.trim() || null, reply_audio, reviewed_at: new Date().toISOString(), seen_at: null }); }, `${r.learner.name} sieht deine Antwort.`);
    if (ok) { drafts.delete(t.id); onDone?.(); } else setBusy(false); };
  return html`<li><h3 lang=${t.phrase ? 'ro' : undefined}>${p?.ro || t.prompt}</h3><p class="soft">${p ? `${p.de} Geschickt ${when(t.created_at, today)}.` : `Frei gesprochen, geschickt ${when(t.created_at, today)}.`}</p>
    <div class="row"><${Play} main get=${() => s.backend.getAudio(t.audio)}>${r.learner.name} anhören<//></div>
    <${Field} label="Was fällt dir auf?" hint=${p ? `Nenn am besten nur die Stelle. Was ${r.learner.name} selbst verbessert, bleibt besser hängen.` : 'Ein oder zwei Dinge reichen. Und was schon gut klang.'}><textarea rows="2" class="ro-ta" value=${note} maxlength="1000" onInput=${e => setNote(e.target.value)}></textarea><//>
    <div class="row">${take && html`<${Play} get=${() => take.blob}>Mich anhören<//>`}<${Recorder} main=${false} limit=${60} label=${take ? 'Neu vorsprechen' : 'Richtig vorsprechen'} onTake=${setTake} /></div>
    <fieldset class="ro-rate three" disabled=${busy}><legend>${p ? 'Antwort schicken' : 'Rückmeldung schicken'}</legend>${p ? html`<button class="btn" onClick=${() => send('passt')}>Passt</button><button class="btn" onClick=${() => send('fast')}>Fast<small>kommt noch mal dran</small></button><button class="btn" onClick=${() => send('nochmal')}>Noch mal<small>kommt noch mal dran</small></button>`
      : html`<button class="btn main" disabled=${!note.trim() && !take && !t.reply_audio} onClick=${() => send(null)}>Abschicken</button>`}</fieldset></li>`;
}
function Help({ r }) {
  const s = useStore(), today = useToday(), name = r.learner.name, past = r.spoken.filter(t => t.reviewed_at), [edit, setEdit] = useState(null), hard = r.cards.filter(c => c.lapses >= 3 && c.ivl < KNOWN && r.phrase(c.id)).sort((a, b) => b.lapses - a.lapses).slice(0, 5), last = r.cards.map(c => c.at || '').sort().at(-1);
  return html`<section class="ro-now"><p class="ro-lead">${r.open.length ? `${plural(r.open.length, 'Eine Aufnahme', 'Aufnahmen')} von ${name} ${r.open.length === 1 ? 'wartet' : 'warten'} auf dein Ohr.` : `Gerade ist nichts zu verbessern. Sobald ${name} dir etwas schickt, liegt es hier.`}</p>
      ${r.cards.length > 0 && html`<p class="soft">${name} hat ${plural(r.cards.length, 'einen Satz', 'Sätze')} in Übung, ${r.sure} davon ${r.sure === 1 ? 'sitzt' : 'sitzen'} fest.${last ? ` Zuletzt geübt ${when(last, today)}.` : ''}</p>`}</section>
    ${r.open.length > 0 && html`<ul class="ro-list">${r.open.slice(0, 10).map(t => html`<${Review} key=${t.id} r=${r} t=${t} today=${today} />`)}</ul>`}
    ${hard.length > 0 && html`<section><h2>Damit tut ${name} sich schwer</h2><p class="soft">Bau die Sätze heute einfach mal ins Gespräch ein.</p><ul class="ro-hard">${hard.map(c => html`<li key=${c.id} lang="ro">${r.phrase(c.id).ro}</li>`)}</ul></section>`}
    ${past.length > 0 && html`<section><h2>Schon beantwortet</h2><ul class="ro-list">${past.slice(0, 5).map(t => edit === t.id ? html`<${Review} key=${t.id} r=${r} t=${t} today=${today} onDone=${() => setEdit(null)} />` : html`<li key=${t.id}><h3 lang=${t.phrase ? 'ro' : undefined}>${r.phrase(t.phrase)?.ro || t.prompt}</h3><p class="soft">${[VERDICT[t.verdict], t.note].filter(Boolean).join('. ') || 'Vorgesprochen'}</p>
      <div class="row"><${Play} get=${() => s.backend.getAudio(t.audio)}>Anhören<//><button class="btn plain" onClick=${() => setEdit(t.id)}>Antwort ändern</button></div></li>`)}</ul></section>`}`;
}
function Start() {
  const s = useStore(), ms = ['blue', 'orange'].map(m => s.member(m)).filter(Boolean), [v, set] = useState(null), [busy, setBusy] = useState(false);
  return html`<div class="page ro"><header><h1>Rumänisch</h1></header><div class="stack"><p class="ro-lead">Eine Person lernt und spricht ein, die andere hört zu und verbessert.</p>
    <${Choice} label="Wer lernt?" value=${v} options=${ms.map(m => [m.id, m.name])} onChange=${set} /><div><button class="btn main" disabled=${!v || busy} onClick=${async () => { setBusy(true); await run(() => s.update('couple', 1, { ro_learner: v })); setBusy(false); }}>Heft aufschlagen</button></div></div></div>`;
}
function Swap({ r }) {
  const s = useStore(), [on, set] = useState(false), other = r.helper;
  if (!other) return null;
  return html`<p class="ro-swap">${on ? html`<span class="row"><span>Lernt ab jetzt ${other.name}? Der bisherige Lernstand bleibt im Heft.</span><button class="btn" onClick=${() => run(() => s.update('couple', 1, { ro_learner: other.id }))}>Ja, tauschen</button><button class="btn plain" onClick=${() => set(false)}>Nein</button></span>`
    : html`<button class="btn plain" onClick=${() => set(true)}>Rollen tauschen</button>`}</p>`;
}
export function Romanian() {
  const s = useStore(), [path, setPath] = useState(at);
  useEffect(() => { const f = () => location.hash.startsWith('#/rumaenisch') && setPath(at()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  if (!s.member(s.couple.ro_learner)) return html`<${Start} />`;
  const r = roman(s), learns = s.userId === r.learner.id, [a, b, c] = path;
  if (a === 'aussprache') return html`<${Sounds} />`;
  if (a === 'lektion' && !(c && learns)) return html`<${Unit} key=${b} r=${r} id=${b} />`;
  if (learns && a === 'lektion') return html`<${Session} key=${'l' + b} r=${r} unit=${b} />`;
  if (learns && a === 'ueben') return html`<${Session} key="u" r=${r} />`;
  if (learns && a === 'mehr') return html`<${Session} key="m" r=${r} more=${r.cards.filter(c => c.first === toDay()).length + PER_DAY} />`;
  if (learns && a === 'frei') return html`<${Free} r=${r} />`;
  return html`<div class="page ro"><header><h1>Rumänisch</h1></header>${learns ? html`<${Learn} r=${r} />` : html`<${Help} r=${r} />`}<${Lessons} r=${r} /><${Swap} r=${r} /></div>`;
}
