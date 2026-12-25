import { html, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Who, run } from '../ui.js';
import { addDays, daysBetween, fmtDay, toDay } from '../dates.js';
import { questionFor, withName } from '../questions.js';
import { useToday } from './mood.js';

const drafts = new Map(); // angefangene Antworten überleben Seitenwechsel und Mitternacht
export const askFor = (s, day) => withName(questionFor(day), s.partner?.name);
export function answersOf(s, day) {
  const a = s.rows('answers').filter(x => x.day === day), p = s.partner?.id;
  return { mine: a.find(x => x.member === s.userId) || null, theirs: a.find(x => x.member === p) || null,
    theyDid: s.rows('answer_marks').some(x => x.day === day && x.member === p) };
}
const Said = ({ member, body, children }) => html`<div class=${'e-said ' + member.ink}><${Who} member=${member} /><div><p>${body}</p>${children}</div></div>`;

export function Answer({ day, quiet }) {
  const s = useStore(), { mine, theirs, theyDid } = answersOf(s, day), k = s.userId + day;
  const [v, setV] = useState(drafts.get(k) ?? ''), [edit, setEdit] = useState(false), [busy, setBusy] = useState(false);
  const set = x => { setV(x); drafts.set(k, x); };
  const send = async e => { e.preventDefault(); const body = v.trim(); if (!body || busy) return; setBusy(true);
    if (await run(() => s.upsert('answers', { day, member: s.userId, body }))) { drafts.delete(k); setEdit(false); }
    setBusy(false); };
  const name = s.partner?.name;
  if (mine && !edit) return html`<div class="e-answers">
    <${Said} member=${s.me} body=${mine.body}><button class="btn plain" onClick=${() => { set(mine.body); setEdit(true); }}>Antwort ändern</button><//>
    ${theirs ? html`<${Said} member=${s.partner} body=${theirs.body} />` : name && html`<p class="soft">${theyDid ? `Die Antwort von ${name} wird geladen.` : `${name} hat noch nicht geantwortet.`}</p>`}</div>`;
  return html`<form class="e-answer" onSubmit=${send}>
    ${!mine && theyDid && html`<div class=${'e-hidden ' + s.partner.ink}><${Who} member=${s.partner} /><div><i aria-hidden="true"></i><i aria-hidden="true"></i>
      <p>${name} hat schon geantwortet. Du liest es, sobald deine Antwort da ist.</p></div></div>`}
    <label><span class="vh">Deine Antwort</span><textarea rows=${quiet ? 2 : 3} value=${v} maxlength="2000" placeholder="Deine Antwort" onInput=${e => set(e.target.value)}></textarea></label>
    <div class="row"><button class="btn main" disabled=${!v.trim() || busy}>${mine ? 'Änderung speichern' : 'Antwort abgeben'}</button>
      ${mine && html`<button type="button" class="btn plain" onClick=${() => { drafts.delete(k); setV(''); setEdit(false); }}>Abbrechen</button>`}</div></form>`;
}
function Past({ day }) {
  const s = useStore(), { mine, theyDid } = answersOf(s, day), [open, setOpen] = useState(false);
  return html`<li><p class="soft">${fmtDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}</p><h3>${askFor(s, day)}</h3>
    ${mine || open ? html`<${Answer} day=${day} quiet />` : html`<div class="row"><button class="btn" onClick=${() => setOpen(true)}>Nachholen</button>
      <span class="soft small">${theyDid ? `${s.partner.name} hat geantwortet.` : 'Noch keine Antwort.'}</span></div>`}</li>`;
}
export function Questions() {
  const s = useStore(), today = useToday(), [n, setN] = useState(14), [only, setOnly] = useState(null) /* Tage, die beim Filtern offen waren */;
  const starts = [...s.rows('answer_marks').map(a => a.day), ...s.rows('members').map(m => toDay(new Date(m.created_at)))].filter(d => d <= today);
  const count = daysBetween(starts.reduce((a, b) => b < a ? b : a, today), today);
  let days = Array.from({ length: count }, (_, i) => addDays(today, -i - 1));
  const mineSet = new Set(s.rows('answers').filter(a => a.member === s.userId).map(a => a.day)), open = days.filter(d => !mineSet.has(d));
  if (only) days = days.filter(d => only.has(d));
  return html`<div class="page e-questions"><header><h1>Fragen</h1></header>
    <div class="e-today"><p class="soft">Heute</p><h2 class="e-ask">${askFor(s, today)}</h2><${Answer} key=${today} day=${today} /></div>
    ${count > 0 && html`<section><div class="row between"><h2>Bisher gefragt</h2>
        ${(open.length > 0 || only) && html`<button class="btn plain" onClick=${() => setOnly(only ? null : new Set(open))}>${only ? 'Alle zeigen' : `Nur offene (${open.length})`}</button>`}</div>
      ${only && !days.length && html`<p class="empty">Alles beantwortet.</p>`}
      <ul class="e-past">${days.slice(0, n).map(d => html`<${Past} key=${d} day=${d} />`)}</ul>
      ${days.length > n && html`<p><button class="btn plain" onClick=${() => setN(n + 20)}>Ältere Fragen zeigen</button></p>`}</section>`}
  </div>`;
}
