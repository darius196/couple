import { html, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Choice, Confirm, Field, run, Who } from '../ui.js';
import { fmtDay, fmtTime, inDays, toDay } from '../dates.js';
import { drawIdea, filterIdeas, WHERE } from '../date-ideas.js';
import { diff, FormSheet, Gone, Tick, useForm } from './board.js';
import { atLocal, dayOf } from './gym.js';

const time = (a, b) => (a.at ? Date.parse(a.at) : Infinity) - (b.at ? Date.parse(b.at) : Infinity) || 0;
export function sortDates(rows) {
  return { planned: rows.filter(d => d.status === 'planned').sort(time), ideas: rows.filter(d => d.status === 'idea').sort((a, b) => a.created_at < b.created_at ? 1 : -1), done: rows.filter(d => d.status === 'done').sort((a, b) => a.at && b.at ? time(b, a) : a.at ? -1 : b.at ? 1 : 0) };
}

function DateSheet({ row, preset, onClose }) {
  const s = useStore(), live = row && s.rows('dates').find(d => d.id === row.id), gone = row && !live, src = row || preset || {};
  const { f, put, dirty } = useForm({ title: src.title || '', place: src.place || '', status: preset?.status || src.status || 'idea', day: src.at ? dayOf(src.at) : '', time: src.at ? fmtTime(src.at) : '19:00', note: src.note || '' });
  const check = () => !f.title.trim() ? 'Wie heißt das Date?' : f.status === 'planned' && !(f.day && f.time) ? 'Wann geht es los? Tag und Uhrzeit fehlen noch.' : '';
  const save = () => { const v = { title: f.title.trim(), place: f.place.trim(), note: f.note.trim(), status: f.status, at: f.status !== 'idea' && f.day ? atLocal(f.day, f.time || '19:00') : null };
    if (!live) return s.insert('dates', v);
    const patch = diff(v, row); return Object.keys(patch).length ? s.update('dates', live.id, patch) : null; };
  return html`<${FormSheet} title=${!row ? (f.status === 'planned' ? 'Date planen' : 'Neue Idee') : row.status === 'idea' && preset ? 'Date planen' : 'Date bearbeiten'} dirty=${dirty} onClose=${onClose} onSave=${save} check=${check}
    label=${gone ? 'Neu anlegen' : f.status === 'planned' && row?.status !== 'planned' ? 'Karte lösen' : row ? 'Speichern' : 'Idee merken'} ok=${f.status === 'planned' && row?.status !== 'planned' ? 'Steht. Zwei Plätze reserviert.' : ''}
    notice=${gone && html`<${Gone} who=${s.partner?.name} what="dieses Date" />`}
    foot=${act => live && html`<${Confirm} ask="Wirklich löschen?" onYes=${() => act(() => s.remove('dates', live.id), 'Gelöscht.')}>Löschen<//>`}>
    <${Field} label="Was macht ihr?"><input value=${f.title} maxlength="100" onInput=${e => put({ title: e.target.value })} /><//>
    <${Choice} label="Stand" value=${f.status} onChange=${v => put({ status: v })} options=${[['idea', 'Erst mal Idee'], ['planned', 'Mit Termin'], ...(row && row.status !== 'idea' ? [['done', 'War schon']] : [])]} />
    ${f.status !== 'idea' && html`<div class="pl-pair"><${Field} label="Tag"><input type="date" value=${f.day} onInput=${e => put({ day: e.target.value })} /><//><${Field} label="Uhrzeit"><input type="time" step="300" value=${f.time} onInput=${e => put({ time: e.target.value })} /><//></div>`}
    <${Field} label="Wo"><input value=${f.place} maxlength="100" onInput=${e => put({ place: e.target.value })} /><//>
    <${Field} label="Notiz"><textarea class="pl-low" value=${f.note} onInput=${e => put({ note: e.target.value })} placeholder="Wer reserviert, was mitmuss"></textarea><//><//>`;
}

function Ticket({ d, onOpen }) {
  const s = useStore(), day = d.at && dayOf(d.at), over = day && Date.parse(d.at) < Date.now(), all = s.rows('members'), nm = ink => all.find(m => m.ink === ink)?.name || 'frei';
  return html`<li class="dn-item"><button type="button" class="dn-ticket" onClick=${onOpen} aria-label=${`${d.title} bearbeiten`}>
      <span class="dn-a"><strong>${d.title}</strong>${d.place && html`<span>${d.place}</span>`}${d.note && html`<span class="small">${d.note}</span>`}<em>${nm('blue')}</em></span>
      <span class="dn-b">${day ? html`<span>${fmtDay(day, { weekday: 'long' })}</span><b class="num">${+day.slice(8)}</b><span>${fmtDay(day, { month: 'long' })}</span><strong>${fmtTime(d.at)}</strong>` : html`<strong>Termin offen</strong>`}<em>${nm('orange')}</em></span></button>
    <div class="row between"><span>${over ? 'Und, wie war es?' : day ? inDays(day).replace(/^./, c => c.toUpperCase()) : ''}</span>
      ${day && day <= toDay() && html`<button type="button" class=${over ? 'btn main' : 'btn plain'} onClick=${() => run(() => s.update('dates', d.id, { status: 'done' }), 'Karte ist abgerissen und liegt im Archiv.')}>Karte abreißen</button>`}</div></li>`;
}

function Draw({ ideas, onPlan }) {
  const s = useStore(), [where, setWhere] = useState(''), [low, setLow] = useState(false), [hit, setHit] = useState(null), [seen, setSeen] = useState([]), [n, setN] = useState(0);
  const own = where === 'eigene', pool = own ? ideas : filterIdeas(where, low), row = hit && s.rows('dates').find(d => d.title === hit.title && d.status === 'idea');
  const pull = () => { const i = drawIdea(pool, seen); setHit(i); if (i) setSeen(x => [...x, i.title].slice(-IDEAS_SEEN)); setN(n + 1); };
  const change = fn => v => { fn(v); setHit(null); };
  return html`<section class="dn-draw"><h2>Zieh eine Idee</h2><div class="stack">
    <${Choice} label="Wo" value=${where} onChange=${change(setWhere)} options=${[['', 'Egal'], ...WHERE, ...(ideas.length ? [['eigene', 'Eure eigenen']] : [])]} />
    ${!own && html`<${Tick} checked=${low} onChange=${change(setLow)}>Soll wenig kosten<//>`}
    <div class="dn-roll" aria-live="polite">${hit ? html`<p key=${n}>${hit.title}</p>` : html`<p class="soft">${pool.length} ${pool.length === 1 ? 'Los liegt' : 'Lose liegen'} im Topf.</p>`}</div>
    <div class="row"><button type="button" class=${hit ? 'btn' : 'btn main'} disabled=${!pool.length} onClick=${pull}>${hit ? 'Noch mal' : 'Idee ziehen'}</button>
      ${hit && html`<button type="button" class="btn main" onClick=${() => onPlan(row, hit.title)}>Einplanen</button>${row ? html`<span class="small soft">Steht auf eurer Liste.</span>` : html`<button type="button" class="btn plain" onClick=${() => run(() => s.insert('dates', { title: hit.title, place: '', note: '', at: null, status: 'idea' }), 'Gemerkt.')}>Merken</button>`}`}</div></div></section>`;
}
const IDEAS_SEEN = 80;

export function DateNight() {
  const s = useStore(), [edit, setEdit] = useState(null), { planned, ideas, done } = sortDates(s.rows('dates'));
  const plan = (row, title) => setEdit(row ? { row, preset: { status: 'planned' } } : { preset: { title, status: 'planned' } });
  return html`<div class="page dn"><header><h1>Date Night</h1><button type="button" class="btn main" onClick=${() => setEdit({ preset: { status: 'planned' } })}>Date planen</button></header>
    ${planned.length ? html`<ul class="dn-tickets">${planned.map(d => html`<${Ticket} key=${d.id} d=${d} onOpen=${() => setEdit({ row: d })} />`)}</ul>` : html`<p class="empty">Gerade ist nichts geplant. Nehmt eine Idee von der Liste oder zieht ein Los.</p>`}
    <div class="dn-two"><section><div class="row between"><h2>Ideen</h2><button type="button" class="btn plain" onClick=${() => setEdit({ preset: { status: 'idea' } })}>Idee aufschreiben</button></div>
      ${ideas.length ? html`<ul class="dn-ideas">${ideas.map(d => html`<li key=${d.id}><button type="button" class="dn-idea" onClick=${() => setEdit({ row: d })}><${Who} member=${s.member(d.created_by)} /><span><strong>${d.title}</strong>${(d.place || d.note) && html`<small class="soft">${[d.place, d.note].filter(Boolean).join(', ')}</small>`}</span></button>
        <button type="button" class="btn" aria-label=${`${d.title} einplanen`} onClick=${() => plan(d)}>Einplanen</button></li>`)}</ul>` : html`<p class="empty">Noch keine eigenen Ideen. Schreibt auf, was ihr schon immer mal wolltet.</p>`}</section>
    <${Draw} ideas=${ideas} onPlan=${plan} /></div>
    ${done.length > 0 && html`<section><h2>Abgerissen</h2><ul class="dn-done">${done.map(d => html`<li key=${d.id}><button type="button" onClick=${() => setEdit({ row: d })}><span class="dn-stub">${d.at ? html`<b class="num">${+dayOf(d.at).slice(8)}</b><small>${fmtDay(dayOf(d.at), { month: 'short', year: dayOf(d.at).slice(0, 4) === toDay().slice(0, 4) ? undefined : '2-digit' })}</small>` : html`<small>ohne Datum</small>`}</span>
      <span class="dn-rest"><strong>${d.title}</strong>${d.place && html`<small>${d.place}</small>`}</span></button></li>`)}</ul></section>`}
    ${edit && html`<${DateSheet} row=${edit.row} preset=${edit.preset} onClose=${() => setEdit(null)} />`}</div>`;
}
