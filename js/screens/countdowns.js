import { html, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Choice, Confirm, Field, Print, Sheet, run } from '../ui.js';
import { addMonths, addDays, daysBetween, fmtDay, inDays, nextYearly, toDay } from '../dates.js';
import { milestones, milestoneState } from '../milestones.js';
import { useToday } from './mood.js';

const KINDS = [['urlaub', 'Urlaub'], ['jahrestag', 'Jahrestag'], ['geburtstag', 'Geburtstag'], ['anderes', 'Anderes']];
// Kommende Countdowns samt Jahrestag, nächster zuerst. `next` ist der Tag, auf den gezählt wird.
export function upcoming(s, today) {
  const list = s.rows('countdowns').map(c => ({ ...c, next: c.yearly ? nextYearly(c.day, today) : c.day })).filter(c => c.next >= today);
  const start = s.couple.start_date;
  if (start) { let y = 1; while (addMonths(start, y * 12) < today) y++;
    list.push({ id: 'jahrestag', auto: true, kind: 'jahrestag', title: y === 1 ? 'Ein Jahr zusammen' : `${y} Jahre zusammen`, next: addMonths(start, y * 12) }); }
  return list.sort((a, b) => a.next < b.next ? -1 : a.next > b.next ? 1 : 0);
}
function Edit({ item, onClose }) {
  const s = useStore(), [f, setF] = useState({ title: item.title || '', day: item.day || '', kind: item.kind || 'urlaub', yearly: !!item.yearly }), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = p => setF(x => ({ ...x, ...p }));
  const save = async e => { e.preventDefault(); if (busy) return;
    if (!f.title.trim()) return setErr('Worauf zählt ihr? Gib dem Blatt einen Namen.');
    if (!f.day) return setErr('Es fehlt noch der Tag.');
    if (!item.id && !f.yearly && f.day < toDay()) return setErr('Der Tag ist schon vorbei.');
    setErr(''); setBusy(true); const row = { ...f, title: f.title.trim() };
    const ok = await run(() => item.id ? s.update('countdowns', item.id, row) : s.insert('countdowns', row)); setBusy(false); if (ok) onClose(); };
  return html`<${Sheet} title=${item.id ? 'Countdown ändern' : 'Neuer Countdown'} onClose=${onClose}><form class="stack" onSubmit=${save} noValidate>
    <${Field} label="Worauf freut ihr euch?"><input value=${f.title} maxlength="60" autocomplete="off" placeholder="Zelten an der Müritz" onInput=${e => set({ title: e.target.value })} /><//>
    <${Field} label=${f.yearly ? 'Datum, gern auch das ursprüngliche' : 'Datum'}><input type="date" value=${f.day} onInput=${e => set({ day: e.target.value })} /><//>
    <${Choice} label="Was ist es?" value=${f.kind} options=${KINDS} onChange=${kind => set({ kind, ...(kind === 'geburtstag' || kind === 'jahrestag' ? { yearly: true } : kind === 'urlaub' ? { yearly: false } : {}) })} />
    <label class="e-check"><input type="checkbox" checked=${f.yearly} onChange=${e => set({ yearly: e.target.checked })} /> Jedes Jahr wieder</label>
    <div role="alert">${err && html`<p class="e-err">${err}</p>`}</div>
    <div class="row between"><button class="btn main" disabled=${busy}>${item.id ? 'Speichern' : 'Aufhängen'}</button>
      ${item.id && html`<${Confirm} ask="Wirklich weg damit?" onYes=${async () => { if (await run(() => s.remove('countdowns', item.id), 'Gelöscht.')) onClose(); }}>Löschen<//>`}</div></form><//>`;
}
function Leaf({ c, today, big, onEdit }) {
  const n = daysBetween(today, c.next), T = c.auto ? 'div' : 'button';
  return html`<${T} class=${'e-leaf' + (big ? ' big' : '')} onClick=${c.auto ? undefined : onEdit} aria-label=${c.auto ? undefined : `${c.title}, ${inDays(c.next, today)}, bearbeiten`}>
    <span class="top">${KINDS.find(k => k[0] === c.kind)?.[1]}</span>
    <span class="sheet"><${Print} class=${'num d' + String(n || 'heute').length} off=${big ? 4 : 1.7}>${n || 'heute'}<//><span class="unit">${n === 0 ? 'ist es so weit' : n === 1 ? 'Tag noch' : 'Tage noch'}</span>
      <strong>${c.title}</strong><span>${fmtDay(c.next, { weekday: 'short', day: 'numeric', month: 'long', ...(c.next.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}</span></span></${T}>`;
}
export function Countdowns() {
  const s = useStore(), today = useToday(), [edit, setEdit] = useState(null), [all, setAll] = useState(false);
  const list = upcoming(s, today), past = s.rows('countdowns').filter(c => !c.yearly && c.day < today).sort((a, b) => a.day < b.day ? 1 : -1);
  const start = s.couple.start_date, m = start && milestoneState(start, today), coming = start ? milestones(start, addDays(today, 800)).filter(x => x.day > today) : [];
  return html`<div class="page e-countdowns"><header><h1>Countdowns</h1><button class="btn main" onClick=${() => setEdit({})}>Neu</button></header>
    ${list.length ? html`<div class="e-leaves">${list.map((c, i) => html`<${Leaf} key=${c.id} c=${c} today=${today} big=${i === 0} onEdit=${() => setEdit(c)} />`)}</div>`
      : html`<p class="empty">Noch hängt hier kein Blatt. Worauf freut ihr euch als Nächstes?</p>`}
    ${past.length > 0 && html`<section><h2>Vorbei</h2><ul class="e-list">${past.map(c => html`<li key=${c.id}><button onClick=${() => setEdit(c)}><strong>${c.title}</strong><span class="soft">${fmtDay(c.day)}</span></button></li>`)}</ul></section>`}
    <section class="e-miles"><h2>Meilensteine</h2>
      ${!start ? html`<p>Tragt auf der <a href="#/heute">ersten Seite</a> ein, seit wann ihr zusammen seid. Dann stehen hier eure 100 Tage, 50 Wochen und Jahre.</p>` : html`
      <ol>${coming.slice(0, 4).reverse().map(x => html`<li key=${x.day} class="next"><b>${x.label}</b><span>${fmtDay(x.day)}</span></li>`)}
        <li class="now"><b>Heute</b><span>${daysBetween(start, today)} Tage</span></li>
        ${m.reached.slice(0, all ? undefined : 6).map(x => html`<li key=${x.day}><b>${x.label}</b><span>${fmtDay(x.day)}</span></li>`)}
        ${(all || m.reached.length <= 6) && html`<li><b>Der Anfang</b><span>${fmtDay(start)}</span></li>`}</ol>
      ${!all && m.reached.length > 6 && html`<button class="btn plain" onClick=${() => setAll(true)}>Bis zum Anfang zeigen</button>`}`}</section>
    ${edit && html`<${Edit} item=${edit} onClose=${() => setEdit(null)} />`}
  </div>`;
}
