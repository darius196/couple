import { html, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Choice, Confirm, Field, Print, run, Sheet, Who } from '../ui.js';
import { addDays, addMonths, fmtDay, fmtTime, fmtWhen, fromDay, toDay, weekStart } from '../dates.js';
import { FormSheet, Gone, Tick, useForm } from './board.js';

/* ---------- reine Helfer ---------- */
export const atLocal = (day, time) => { const [y, m, d] = day.split('-').map(Number), [h, i] = time.split(':').map(Number); return new Date(y, m - 1, d, h, i).toISOString(); };
export const dayOf = iso => toDay(new Date(iso));
export const weekDays = start => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export function isoWeek(day) { // KW nach ISO 8601: der Donnerstag entscheidet
  const thu = addDays(weekStart(day), 3), n = Math.round((Date.parse(thu) - Date.parse(thu.slice(0, 4) + '-01-01')) / 864e5);
  return Math.floor(n / 7) + 1;
}
export function monthGrid(day) { // volle Wochen, die den Monat bedecken
  const first = day.slice(0, 8) + '01', last = addDays(addMonths(first, 1), -1), out = [];
  for (let w = weekStart(first); w <= last; w = addDays(w, 7)) out.push(weekDays(w));
  return out;
}
export const repeatStarts = (day, time, weeks) => Array.from({ length: weeks }, (_, i) => atLocal(addDays(day, i * 7), time));
const span = (iso, min) => [Date.parse(iso), Date.parse(iso) + min * 6e4];
// owner = wer trainiert, leer = zusammen
export const ownerOf = r => r.owner || null;
export const joins = (r, member) => !ownerOf(r) || ownerOf(r) === member;
export const endsAt = r => new Date(Date.parse(r.starts_at) + r.minutes * 6e4).toISOString();
export function clashes(rows, starts, minutes, ignore, owner = null) { // zwei Einzeltrainings stören sich nicht
  return rows.filter(r => r.id !== ignore && (!owner || joins(r, owner)) && ['proposed', 'confirmed'].includes(r.status) && starts.some(s => { const [a, b] = span(s, minutes), [c, d] = span(r.starts_at, r.minutes); return a < d && c < b; }));
}
export function monthCount(rows, month, now = Date.now()) {
  const own = rows.filter(r => r.status === 'confirmed' && dayOf(r.starts_at).startsWith(month));
  const been = own.filter(r => Date.parse(endsAt(r)) <= now).length;
  return { been, ahead: own.length - been };
}
// Was beim Speichern aus einem bestehenden Termin wird
export function nextStatus(row, next, me, agreed) {
  if (agreed || ownerOf(next) === me) return { status: 'confirmed' };
  const same = Date.parse(row.starts_at) === Date.parse(next.starts_at) && row.minutes === next.minutes && ownerOf(row) === ownerOf(next);
  return row.status === 'confirmed' && same ? {} : { status: 'proposed', proposed_by: me };
}
export const inFuture = (r, now = Date.now()) => Date.parse(r.starts_at) > now;

const often = n => n === 1 ? 'einmal' : n === 2 ? 'zweimal' : n + '-mal';
const FOCUS = ['Beine', 'Rücken', 'Brust', 'Schultern', 'Cardio', 'Ganzkörper'];
const name = r => r.focus || 'Training', times = r => `${fmtTime(r.starts_at)} bis ${fmtTime(endsAt(r))}`;
const cal = r => run(async () => { const m = await import('../ics.js'); await m.addToCalendar(r); });

function Form({ row, day, counter, onClose }) {
  const s = useStore(), live = row && s.rows('gym').find(r => r.id === row.id), gone = row && !live, seen = useRef(row?.updated_at), made = useRef(0);
  const last = s.rows('gym').filter(r => r.place).sort((a, b) => a.created_at < b.created_at ? 1 : -1)[0];
  const { f, put, dirty } = useForm(row ? { day: dayOf(row.starts_at), time: fmtTime(row.starts_at), minutes: row.minutes, focus: row.focus || '', owner: ownerOf(row), place: row.place || '', note: row.note || '', weeks: 1, agreed: false }
    : { day, time: '18:00', minutes: 60, focus: '', owner: filter === s.userId ? filter : null, place: last?.place || '', note: '', weeks: 1, agreed: day < toDay() });
  const valid = /^\d{4}-\d\d-\d\d$/.test(f.day) && /^\d\d:\d\d/.test(f.time), starts = valid ? repeatStarts(f.day, f.time, f.weeks) : [], partner = s.partner?.name || 'die andere Person';
  const solo = f.owner === s.userId, direct = solo || f.agreed, next = { starts_at: starts[0], minutes: f.minutes, owner: f.owner }, will = live && valid ? nextStatus(live, next, s.userId, f.agreed) : null;
  const hits = valid ? clashes(s.rows('gym'), starts, f.minutes, row?.id, f.owner) : [];
  const dates = valid ? clashes(s.rows('dates').filter(d => d.status === 'planned' && d.at).map(d => ({ id: d.id, starts_at: d.at, minutes: 150, status: 'confirmed', focus: d.title })), starts, f.minutes) : [];
  const save = async () => {
    const base = { minutes: f.minutes, focus: f.focus.trim(), owner: f.owner, place: f.place.trim(), note: f.note.trim() };
    if (live) return s.update('gym', live.id, { ...base, starts_at: starts[0], ...will });
    // Bricht eine Serie mittendrin ab, macht der nächste Versuch dort weiter
    for (; made.current < starts.length; made.current++) await s.insert('gym', { ...base, starts_at: starts[made.current], status: direct ? 'confirmed' : 'proposed', proposed_by: s.userId });
  };
  const check = () => !valid ? 'Tag und Uhrzeit fehlen noch.' : !direct && will?.status !== undefined && Date.parse(starts[0]) < Date.now() || !live && !direct && Date.parse(starts[0]) < Date.now() ? 'Der Zeitpunkt ist schon vorbei. Wenn ihr da wart, hak „Schon abgesprochen“ an.' : '';
  const revive = live && ['declined', 'cancelled'].includes(live.status);
  const title = !row ? 'Training eintragen' : counter ? 'Andere Zeit vorschlagen' : row.status === 'confirmed' ? 'Training verschieben' : revive ? 'Neu vorschlagen' : 'Vorschlag ändern';
  const label = solo && live?.status === 'confirmed' ? 'Speichern' : direct ? 'Eintragen' : !live || counter || revive || will?.status ? `${s.partner ? partner + ' v' : 'V'}orschlagen` : 'Speichern';
  return html`<${FormSheet} title=${title} dirty=${dirty} onClose=${onClose} onSave=${save} check=${check} label=${label} ok=${direct ? 'Steht im Wochenblatt.' : label === 'Speichern' ? '' : 'Vorschlag ist raus.'}
    notice=${gone ? html`<${Gone} who=${s.partner?.name} what="diesen Termin" />` : live && live.updated_at !== seen.current && html`<p class="pl-note" role="status">${partner} hat den Termin gerade geändert: ${fmtWhen(live.starts_at)}, ${live.minutes} Minuten, ${name(live)}. Wenn du speicherst, gilt deine Fassung.</p>`}>
    ${s.partner && html`<${Choice} label="Wer trainiert?" value=${f.owner} onChange=${v => put({ owner: v })} options=${[[null, 'Zusammen'], [s.userId, 'Nur ich'], [s.partner.id, `Nur ${partner}`]]} />`}
    <div class="pl-pair"><${Field} label="Tag"><input type="date" value=${f.day} onInput=${e => put({ day: e.target.value })} /><//><${Field} label="Uhrzeit"><input type="time" step="300" value=${f.time} onInput=${e => put({ time: e.target.value })} /><//></div>
    <${Choice} label="Wie lange" value=${f.minutes} onChange=${v => put({ minutes: v })} options=${[...new Set([45, 60, 75, 90, 120, f.minutes])].sort((a, b) => a - b).map(m => [m, m + ' Min.'])} />
    <div><${Field} label="Was steht an?"><input value=${f.focus} maxlength="60" onInput=${e => put({ focus: e.target.value })} placeholder="Training" /><//>
      <div class="gy-chips">${FOCUS.map(x => html`<button type="button" key=${x} aria-pressed=${f.focus === x} onClick=${() => put({ focus: f.focus === x ? '' : x })}>${x}</button>`)}</div></div>
    <${Field} label="Wo"><input value=${f.place} maxlength="80" onInput=${e => put({ place: e.target.value })} /><//>
    <${Field} label="Dazu sagen"><input value=${f.note} maxlength="200" onInput=${e => put({ note: e.target.value })} placeholder=${counter ? 'Da muss ich länger arbeiten' : ''} /><//>
    ${!row && html`<${Field} label="Wiederholen"><select value=${f.weeks} onChange=${e => put({ weeks: +e.target.value })}><option value="1">Nur dieses Mal</option>${[2, 3, 4, 6, 8, 10, 12].map(w => html`<option key=${w} value=${w}>Jede Woche, ${w} Wochen lang</option>`)}</select><//>`}
    ${!solo && html`<${Tick} checked=${f.agreed} onChange=${v => put({ agreed: v })}>Schon abgesprochen<//>`}
    ${hits.length + dates.length > 0 && html`<p class="pl-note" role="status">Da ist schon was: ${[...hits.slice(0, 3).map(r => `${name(r)}, ${fmtWhen(r.starts_at)}`), ...dates.slice(0, 2).map(r => `${r.focus}, ${fmtWhen(r.starts_at)}`)].join(' und ')}. Eintragen geht trotzdem.</p>`}
    ${live?.status === 'confirmed' && will?.status === 'proposed' && html`<p class="pl-note" role="status">Der alte Termin fällt weg und wird wieder ein Vorschlag, bis ${partner} zusagt.</p>`}
  <//>`;
}

function Detail({ row, onClose, onForm }) {
  const s = useStore(), r = s.rows('gym').find(x => x.id === row.id), by = r && s.member(r.proposed_by), mine = r?.proposed_by === s.userId, fut = r && inFuture(r), [busy, setBusy] = useState(false);
  const act = async (fn, msg) => { if (busy) return; setBusy(true); if (await run(fn, msg)) onClose(); else setBusy(false); };
  const set = (status, msg) => act(() => s.update('gym', r.id, { status }), msg);
  if (!r) return html`<${Sheet} title="Training" onClose=${onClose}><p>Dieser Termin wurde gerade gelöscht.</p><//>`;
  const other = s.partner?.name || 'die andere Person';
  const own = ownerOf(r), solo = own === s.userId, whose = own && (solo ? 'dein Training' : `das Training von ${other}`);
  const state = r.status === 'confirmed' ? own ? (fut ? `Steht fest, ${whose}.` : `Das war ${whose}.`) : (fut ? 'Steht fest. Ihr geht zusammen.' : 'Da wart ihr zusammen.') : r.status === 'declined' ? 'Passt nicht, wurde abgelehnt.' : r.status === 'cancelled' ? 'Fällt aus.'
    : !fut ? 'Der Vorschlag blieb offen.' : mine ? `Dein Vorschlag${own ? ` für ${other} allein` : ''}. ${other} hat noch nicht geantwortet.` : `${by?.name || other} fragt, ob das ${own ? 'für dich allein ' : ''}passt.`;
  return html`<${Sheet} title=${name(r)} onClose=${onClose}><div class="stack">
    <div class="gy-when"><${Print} off=${3}>${fmtTime(r.starts_at)}<//><p><strong>${fmtDay(dayOf(r.starts_at), { weekday: 'long', day: 'numeric', month: 'long' })}</strong><br />${times(r)}${r.place && html`<br />${r.place}`}</p></div>
    ${r.note && html`<p class="gy-say"><${Who} member=${by} /> <span>${r.note}</span></p>`}<p>${state}</p>
    ${r.status === 'proposed' && fut && !mine && html`<div class="row"><button class="btn main" onClick=${() => set('confirmed', 'Abgemacht.')}>Passt, bin dabei</button><button class="btn" onClick=${() => onForm(r, true)}>Andere Zeit</button><button class="btn plain" onClick=${() => set('declined', 'Abgelehnt.')}>Ablehnen</button></div>`}
    ${r.status === 'proposed' && mine && html`<div class="row"><button class="btn main" onClick=${() => onForm(r)}>Vorschlag ändern</button><button class="btn plain" onClick=${() => act(() => s.remove('gym', r.id), 'Vorschlag zurückgezogen.')}>Zurückziehen</button></div>`}
    ${r.status === 'confirmed' && fut && html`<div class="row">${own && !solo ? html`<button class="btn main" onClick=${() => act(() => s.update('gym', r.id, { owner: null }), 'Ihr geht zusammen.')}>Ich komme mit</button>` : html`<button class="btn main" onClick=${() => cal(r)}>In Apple Kalender</button>`}<button class="btn" onClick=${() => onForm(r)}>Verschieben</button><button class="btn plain" onClick=${() => set('cancelled', 'Abgesagt.')}>Absagen</button></div>`}
    ${r.status === 'confirmed' && !fut && html`<div class="row"><button class="btn" onClick=${() => set('cancelled')}>Ist doch ausgefallen</button></div>`}
    ${(['declined', 'cancelled'].includes(r.status) || (r.status === 'proposed' && !fut && !mine)) && html`<div class="row"><button class="btn main" onClick=${() => onForm(r, false)}>${solo ? 'Neu eintragen' : 'Neu vorschlagen'}</button><${Confirm} ask="Termin löschen?" onYes=${() => act(() => s.remove('gym', r.id))}>Löschen<//></div>`}
  </div><//>`;
}

function Entry({ r, onOpen }) {
  const s = useStore(), by = s.member(r.proposed_by), off = ['declined', 'cancelled'].includes(r.status);
  const own = s.member(ownerOf(r)), cls = off ? 'off' : r.status === 'confirmed' ? own ? 'solo ' + own.ink : 'solid' : 'open ' + (by?.ink || '');
  return html`<button type="button" class=${'gy-entry ' + cls} onClick=${onOpen}><b class="num">${fmtTime(r.starts_at)}</b><span><strong>${name(r)}</strong><small>${r.minutes} Min.${r.place && html`<br />${r.place}`}</small>
    ${own && r.status !== 'proposed' && html`<small class="gy-by">nur ${own.name}</small>`}${r.status === 'proposed' && html`<small class="gy-by"><${Who} member=${by} />${inFuture(r) ? own ? `für ${own.name} allein` : 'schlägt vor' : 'offen geblieben'}</small>`}${off && html`<small>${r.status === 'declined' ? 'abgelehnt' : 'fällt aus'}</small>`}</span></button>`;
}

let filter = 'all'; // bleibt beim Seitenwechsel erhalten
export function Gym() {
  const [only, setOnly] = useState(filter), pick = v => { filter = v; setOnly(v); };
  const s = useStore(), today = toDay(), [day, setDay] = useState(today), [view, setView] = useState('week'), [form, setForm] = useState(null), [open, setOpen] = useState(null);
  const all = s.rows('gym').sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)), rows = only === 'all' ? all : all.filter(r => joins(r, only)), of = d => rows.filter(r => dayOf(r.starts_at) === d);
  const start = weekStart(day), days = weekDays(start), week = view === 'week', asks = all.filter(r => r.status === 'proposed' && r.proposed_by !== s.userId && inFuture(r));
  const { been, ahead } = monthCount(all.filter(r => !ownerOf(r)), today.slice(0, 7)), month = fmtDay(today, { month: 'long' }), who = s.partner?.name || 'Dein Lieblingsmensch';
  const alone = [s.me, s.partner].filter(Boolean).map(m => [m.name, monthCount(all.filter(r => ownerOf(r) === m.id), today.slice(0, 7)).been]).filter(x => x[1]);
  const go = n => setDay(week ? addDays(day, n * 7) : addMonths(day.slice(0, 8) + '01', n));
  const toForm = (row, counter) => { setOpen(null); setForm({ row, counter }); };
  const sameMonth = days[0].slice(0, 7) === days[6].slice(0, 7), here = week ? start === weekStart() : day.slice(0, 7) === today.slice(0, 7);
  return html`<div class="page gy"><header><h1>Gym</h1><button type="button" class="btn main" onClick=${() => setForm({ day: week && !days.includes(today) && start > today ? start : today })}>Training eintragen</button></header>
    ${asks.length > 0 && html`<section class="gy-asks" aria-label="Offene Vorschläge">${asks.map(r => html`<div class=${'gy-ask ' + (s.member(r.proposed_by)?.ink || '')} key=${r.id}>
      <p><strong>${who} schlägt ${ownerOf(r) ? 'nur für dich ' : ''}vor: ${name(r)}</strong><br />${fmtWhen(r.starts_at)}, ${r.minutes} Minuten${r.place && ', ' + r.place}</p>${r.note && html`<p>„${r.note}“</p>`}
      <div class="row"><button type="button" class="btn main" onClick=${() => run(() => s.update('gym', r.id, { status: 'confirmed' }), 'Abgemacht.')}>Passt, bin dabei</button>
        <button type="button" class="btn" onClick=${() => toForm(r, true)}>Andere Zeit</button><button type="button" class="btn plain" onClick=${() => run(() => s.update('gym', r.id, { status: 'declined' }), 'Abgelehnt.')}>Ablehnen</button></div></div>`)}</section>`}
    <div class="gy-top"><div class="gy-title"><h2>${week ? html`<${Print} off=${2.5}>${`KW ${isoWeek(start)}`}<//>` : html`<${Print} off=${2.5}>${fmtDay(day, { month: 'long' })}<//>`}</h2>
        <p>${week ? `${fmtDay(days[0], sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' })}${sameMonth ? '.' : ''} bis ${fmtDay(days[6])}` : day.slice(0, 4)}</p></div>
      <div class="pl-seg" role="group" aria-label="Ansicht"><button type="button" aria-pressed=${week} onClick=${() => setView('week')}>Woche</button><button type="button" aria-pressed=${!week} onClick=${() => setView('month')}>Monat</button></div></div>
    ${s.partner && html`<div class="pl-seg gy-only" role="group" aria-label="Wessen Training">${[['all', 'Alle'], [s.userId, 'Meins'], [s.partner.id, s.partner.name]].map(([v, l]) => html`<button type="button" key=${v} aria-pressed=${only === v} onClick=${() => pick(v)}>${l}</button>`)}</div>`}
    ${week ? html`<ol class="gy-week">${days.map(d => html`<li key=${d} class=${d === today ? 'today' : d < today ? 'past' : ''}>
        <div class="gy-day"><b class="num">${+d.slice(8)}</b><span><span class="gy-long">${fmtDay(d, { weekday: 'long' })}</span><span class="gy-short" aria-hidden="true">${fmtDay(d, { weekday: 'short' })}</span></span></div>
        <div class="gy-slot">${of(d).map(r => html`<${Entry} key=${r.id} r=${r} onOpen=${() => setOpen(r)} />`)}
          <button type="button" class="gy-add" aria-label=${`Training am ${fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' })} eintragen`} onClick=${() => setForm({ day: d })}><span aria-hidden="true">+</span></button></div></li>`)}</ol>`
      : html`<div class="gy-month"><div class="gy-mrow head" aria-hidden="true">${weekDays(weekStart()).map(d => html`<span key=${d}>${fmtDay(d, { weekday: 'short' })}</span>`)}</div>
        ${monthGrid(day).map(w => html`<div class="gy-mrow" key=${w[0]}>${w.map(d => { const list = of(d).filter(r => ['confirmed', 'proposed'].includes(r.status)), c = list.filter(r => r.status === 'confirmed').length;
          return html`<button type="button" key=${d} class=${(d.slice(0, 7) !== day.slice(0, 7) ? 'out ' : '') + (d === today ? 'today' : '')} onClick=${() => { setDay(d); setView('week'); }}
            aria-label=${`${fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${list.length ? `${c} fest, ${list.length - c} vorgeschlagen` : 'frei'}`}><span>${+d.slice(8)}</span><i class="gy-marks">${list.slice(0, 3).map(r => html`<i key=${r.id} class=${r.status === 'confirmed' ? ownerOf(r) ? 'solo ' + s.member(ownerOf(r))?.ink : 'solid' : 'open ' + (s.member(r.proposed_by)?.ink || '')}></i>`)}</i></button>`; })}</div>`)}
        <p class="gy-key small"><span><i class="solid"></i> zusammen</span>${[s.me, s.partner].filter(Boolean).map(m => html`<span key=${m.id}><i class=${'solo ' + m.ink}></i> nur ${m.name}</span>`)}${[s.me, s.partner].filter(Boolean).map(m => html`<span key=${m.id}><i class=${'open ' + m.ink}></i> ${m.name} schlägt vor</span>`)}</p></div>`}
    <div class="row gy-nav"><button type="button" class="btn" onClick=${() => go(-1)}>${week ? 'Vorige Woche' : 'Voriger Monat'}</button><button type="button" class="btn" onClick=${() => go(1)}>${week ? 'Nächste Woche' : 'Nächster Monat'}</button>
      ${!here && html`<button type="button" class="btn plain" onClick=${() => setDay(today)}>Zu heute</button>`}</div>
    <section class="gy-sum">${been + ahead > 0 && html`<p>${been ? `Im ${month} wart ihr ${often(been)} zusammen dort` : `Im ${month} ${ahead === 1 ? 'steht ein Training' : `stehen ${ahead} Trainings`} an`}${been && ahead ? `, ${ahead === 1 ? 'ein Training steht' : `${ahead} Trainings stehen`} noch an.` : '.'}</p>`}
      ${alone.length > 0 && html`<p>Allein trainiert: ${alone.map(([n, x]) => `${n} ${often(x)}`).join(', ')}.</p>`}
      <p>Feste Termine können automatisch in eurem Apple Kalender landen. <a href="#/einstellungen">Kalender-Abo einrichten</a></p></section>
    ${open && html`<${Detail} key=${open.id} row=${open} onClose=${() => setOpen(null)} onForm=${toForm} />`}
    ${form && html`<${Form} row=${form.row} day=${form.day} counter=${form.counter} onClose=${() => setForm(null)} />`}</div>`;
}
