import { html, useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Field, Print, Sheet, Who, run } from '../ui.js';
import { daysBetween, fmtDay, fmtTime, toDay } from '../dates.js';
import { milestoneState } from '../milestones.js';
import { MoodLine, MoodPicker, moodOf, plateOffset, useNow } from './mood.js';
import { joins } from './gym.js';
import { Answer, answersOf, askFor } from './questions.js';
import { Envelope, dueLetters } from './letters.js';
import { romanNews } from './romanian.js';
import { upcoming } from './countdowns.js';

const long = d => fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' });
const names = s => [s.member('blue'), s.member('orange')].filter(Boolean).map(m => m.name).join(' und ');

// Pro Meilenstein und Gerät einmal. Gemerkt wird "letzter Öffnungstag|Anfangsdatum".
export function MilestonePopup({ today }) {
  const s = useStore(), start = s.couple.start_date, key = 'bby-milestone-' + s.userId, ref = useRef(), [hit, setHit] = useState(null);
  const remember = () => { try { localStorage.setItem(key, `${today}|${start}`); } catch {} };
  useEffect(() => {
    if (!start) return setHit(null);
    let last = ''; try { last = localStorage.getItem(key) || ''; } catch {}
    const [seen, from] = last.split('|'), m = milestoneState(start, today).reached[0];
    const fresh = m && (from === start && seen ? m.day > seen && daysBetween(m.day, today) <= 7 : m.day === today);
    setHit(fresh ? m : null); if (!fresh) remember();
  }, [today, start]);
  useLayoutEffect(() => { if (!hit) return; const d = ref.current; d.showModal(); document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = ''; if (d.open) d.close(); }; }, [hit]);
  if (!hit) return null;
  const close = () => { remember(); setHit(null); }, [n, unit] = hit.label.split(' ');
  return html`<dialog class="e-fest" ref=${ref} aria-labelledby="e-fest-t" onCancel=${e => { e.preventDefault(); close(); }}>
    <div class="discs" aria-hidden="true"><i></i><i></i></div>
    <h2 id="e-fest-t"><span class=${'num d' + n.length}>${n}</span> <span>${unit}</span></h2>
    <p>${names(s)}${hit.day === today ? ', heute.' : `, seit ${fmtDay(hit.day, { weekday: 'long' })}.`}<br />Angefangen am ${fmtDay(start)}.</p>
    <button class="btn main" onClick=${close}>Schön, weiter so</button></dialog>`;
}

function Hero({ today, off }) {
  const s = useStore(), start = s.couple.start_date, [v, setV] = useState(''), [busy, setBusy] = useState(false);
  if (!start) { const save = async e => { e.preventDefault(); if (!v || v > today) return; setBusy(true); await run(() => s.update('couple', 1, { start_date: v })); setBusy(false); };
    return html`<header class="e-hero start"><h1>Seit wann seid ihr zusammen?</h1><p>Ab diesem Tag zählt die große Zahl, die hier jeden Morgen steht.</p>
      <form class="row" onSubmit=${save}><label class="field"><span>Euer erster Tag</span><input type="date" max=${today} value=${v} onInput=${e => setV(e.target.value)} /></label>
      <button class="btn main" disabled=${!v || v > today || busy}>Loszählen</button></form></header>`; }
  const n = Math.abs(daysBetween(start, today)), future = start > today, m = milestoneState(start, today);
  return html`<header class="e-hero"><h1><span class="vh">${n} Tage ${future ? 'bis zum Anfang' : 'zusammen'}</span>
      <span aria-hidden="true"><${Print} class=${'num d' + String(n).length} off=${off}>${n}<//></span></h1>
    <div><p class="lead" aria-hidden="true">${n === 1 ? 'Tag' : 'Tage'} ${future ? 'bis zum Anfang' : 'zusammen'}</p>
    ${m.today ? html`<p>Heute ${/^1 /.test(m.today.label) ? 'ist' : 'sind'} es genau ${m.today.label}.</p>`
      : m.next && html`<p>${long(m.next.day)}: <a href="#/countdowns">${m.next.label}</a></p>`}</div></header>`;
}

function agenda(s, now, today) {
  const out = [], day = iso => toDay(new Date(iso)), first = (a, k) => a.sort((x, y) => x[k] < y[k] ? -1 : 1)[0];
  const gym = first(s.rows('gym').filter(g => g.status === 'confirmed' && joins(g, s.userId) && Date.parse(g.starts_at) + (g.minutes || 60) * 6e4 > now), 'starts_at');
  if (gym) out.push({ day: day(gym.starts_at), title: gym.focus ? `Gym: ${gym.focus}` : 'Gym', sub: `${fmtTime(gym.starts_at)} Uhr${gym.place ? ', ' + gym.place : ''}`, href: '#/gym' });
  const date = first(s.rows('dates').filter(d => d.status === 'planned' && d.at && Date.parse(d.at) + 3 * 36e5 > now), 'at');
  if (date) out.push({ day: day(date.at), title: date.title, sub: `${fmtTime(date.at)} Uhr${date.place ? ', ' + date.place : ''}`, href: '#/dates' });
  const next = s.couple.start_date && milestoneState(s.couple.start_date, today).next;
  const c = upcoming(s, today).find(x => !(x.auto && next && next.day === x.next));
  if (c) out.push({ day: c.next, title: c.title, href: '#/countdowns' });
  const goals = s.rows('goals').filter(g => !g.done_at && g.deadline), goal = first(goals.filter(g => g.deadline >= today), 'deadline') || first(goals, 'deadline');
  if (goal) out.push({ day: goal.deadline, title: goal.title, sub: goal.progress ? `Ziel, ${goal.progress} Prozent geschafft` : 'Ziel, noch nicht angefangen', href: '#/pinnwand' });
  return out.map(x => ({ ...x, n: Math.max(-1, daysBetween(today, x.day)) })).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
}
const Agenda = ({ rows }) => html`<section class="e-agenda"><h2>Was kommt</h2><ul>${rows.map(r => html`<li key=${r.href}><a href=${r.href}>
  <span class="n">${r.n > 0 ? html`<b class="num">${r.n}</b><small>${r.n === 1 ? 'Tag' : 'Tage'}</small>` : html`<strong>${r.n === 0 ? 'Heute' : 'Überfällig'}</strong>`}</span>
  <span><strong>${r.title}</strong><span>${fmtDay(r.day, { weekday: 'short', day: 'numeric', month: 'long' })}${r.sub && html`<br />${r.sub}`}</span></span></a></li>`)}</ul></section>`;

function NewNote({ onClose }) {
  const s = useStore(), [t, setT] = useState(noteDraft.title), [b, setB] = useState(noteDraft.body), [busy, setBusy] = useState(false);
  noteDraft = { title: t, body: b };
  const save = async e => { e.preventDefault(); if (busy || !(t.trim() || b.trim())) return; setBusy(true);
    const ok = await run(() => s.insert('notes', { title: t.trim(), body: b.trim(), pinned: false })); setBusy(false); if (ok) { onClose(); noteDraft = { title: '', body: '' }; } };
  return html`<${Sheet} title="Neue Notiz" onClose=${onClose}><form class="stack" onSubmit=${save}>
    <${Field} label="Überschrift"><input value=${t} maxlength="80" autocomplete="off" onInput=${e => setT(e.target.value)} /><//>
    <${Field} label="Notiz" hint="Eine Zeile mit [ ] am Anfang lässt sich später abhaken."><textarea rows="5" value=${b} onInput=${e => setB(e.target.value)}></textarea><//>
    <div><button class="btn main" disabled=${busy || !(t.trim() || b.trim())}>Anheften</button></div></form><//>`;
}
let noteDraft = { title: '', body: '' };
function Rail() {
  const s = useStore(), [add, setAdd] = useState(false);
  const notes = s.rows('notes').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || ((a.edited_at || a.updated_at) < (b.edited_at || b.updated_at) ? 1 : -1)).slice(0, 12);
  return html`<section class="e-rail"><div class="row between"><h2><a href="#/notizen">Notizleiste</a></h2><button class="btn plain" onClick=${() => setAdd(true)}>Neue Notiz</button></div>
    ${notes.length > 0 && html`<ul tabindex="0" aria-label="Notizen">${notes.map(n => { const lines = (n.body || '').split('\n').filter(l => l.trim()).map(l => l.replace(/^(# |- )/, '')), by = s.member(n.created_by);
      return html`<li key=${n.id}><a href=${`#/notizen/alle/${n.id}`}>${n.title && html`<strong>${n.title}</strong>`}
        ${lines.slice(0, 5).map((l, i) => { const m = l.match(/^\[( |x)\] ?(.*)$/i); return html`<span key=${i} class=${m ? 'chk' + (m[1] === ' ' ? '' : ' done') : ''}>${m ? html`<i aria-hidden="true"></i>${m[2]}` : l}</span>`; })}
        ${lines.length > 5 && html`<small>und ${lines.length - 5} weitere</small>`}${by && html`<span class="by"><${Who} member=${by} /></span>`}</a></li>`; })}</ul>`}
    ${!notes.length && html`<p class="soft">Noch hängt hier nichts. Was ihr anheftet, seht ihr beide sofort.</p>`}
    ${add && html`<${NewNote} onClose=${() => setAdd(false)} />`}</section>`;
}

export function Today() {
  const s = useStore(), now = useNow(s.rows('letters').map(l => l.open_at ? Date.parse(l.open_at) : 0).concat(s.rows('gym').map(g => Date.parse(g.starts_at)))), today = toDay(new Date(now));
  const mine = moodOf(s, today, s.userId), theirs = moodOf(s, today, s.partner?.id), q = answersOf(s, today);
  const letters = dueLetters(s, now), asks = s.rows('gym').filter(g => g.status === 'proposed' && g.proposed_by !== s.userId && Date.parse(g.starts_at) > now).sort((a, b) => a.starts_at < b.starts_at ? -1 : 1);
  // Reihenfolge nur beim Öffnen und am neuen Tag festlegen, damit nach dem Antippen nichts springt
  const order = useRef({}); if (order.current.day !== today) order.current = { day: today, todo: !mine || !q.mine || letters.length + asks.length > 0, moodFirst: !mine || !!q.mine };
  // Nach dem Eintragen verschwindet die Auswahl: Tastaturfokus auf den Link zum Ändern setzen
  const moodLink = useRef(), had = useRef(!!mine);
  useEffect(() => { if (mine && !had.current && document.activeElement === document.body) moodLink.current?.focus({ preventScroll: true }); had.current = !!mine; }, [!!mine]);
  const rows = agenda(s, now, today), { todo, moodFirst } = order.current, ro = romanNews(s, today);
  const mood = html`<section key="mood" class="e-now"><h2>${mine ? html`<a ref=${moodLink} href="#/stimmung">Stimmung</a>` : 'Wie geht es dir heute?'}</h2>
    ${mine ? html`<ul class="e-pair"><${MoodLine} member=${s.me} mood=${mine} me />${theirs ? html`<${MoodLine} member=${s.partner} mood=${theirs} />` : s.partner && html`<li class="soft">${s.partner.name} hat noch nichts eingetragen.</li>`}</ul>`
      : html`<${MoodPicker} day=${today} />${theirs && html`<ul class="e-pair"><${MoodLine} member=${s.partner} mood=${theirs} /></ul>`}`}</section>`;
  const ask = html`<section key="ask" class="e-now"><p class="soft"><a href="#/fragen">Frage des Tages</a></p><h2 class="e-ask">${askFor(s, today)}</h2><${Answer} key=${today} day=${today} /><p class="e-arch"><a href="#/fragen">Alle Fragen und Antworten im Archiv</a></p></section>`;
  return html`<div class="page e-home"><p class="e-date">${long(today)}</p>
    <${Hero} today=${today} off=${plateOffset(mine, theirs)} />
    <div class=${'cols' + (todo ? '' : ' calm')}><div class="a">
      ${letters.length > 0 && html`<a class="e-post" href="#/briefe"><${Envelope} small from=${s.member(letters[0].from_id)} title=${letters[0].title} />
        <span><strong>${letters.length === 1 ? `Ein Brief von ${s.member(letters[0].from_id)?.name} darf auf.` : `${letters.length} Briefe dürfen auf.`}</strong><span>Zum Briefkasten</span></span></a>`}
      ${asks.length > 0 && html`<section class="e-now e-asks"><h2>${s.member(asks[0].proposed_by)?.name} ${asks[0].owner ? 'schlägt dir ein Training vor' : 'fragt, ob du mitkommst'}</h2><ul>${asks.slice(0, 3).map(g => html`<li key=${g.id}><a href="#/gym">
        <span><strong>${g.focus || 'Gym'}</strong> am ${fmtDay(toDay(new Date(g.starts_at)), { weekday: 'long', day: 'numeric', month: 'long' })} um ${fmtTime(g.starts_at)}${'\u00a0'}Uhr</span>${g.note && html`<q>${g.note}</q>`}<u>Antworten</u></a></li>`)}</ul></section>`}
      ${moodFirst ? [mood, ask] : [ask, mood]}
      ${ro.n > 0 && html`<a class="ro-hint" href="#/rumaenisch"><strong>Rumänisch.</strong> <span>${ro.line}</span></a>`}</div>
      ${rows.length > 0 && html`<div class="b"><${Agenda} rows=${rows} /></div>`}</div>
    <${Rail} /><${MilestonePopup} today=${today} /></div>`;
}
