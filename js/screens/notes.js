import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Confirm, Field, run, Who } from '../ui.js';
import { fmtShort, fmtTime, toDay, addDays } from '../dates.js';
import { FormSheet, Gone, Tick, useForm } from './board.js';

const CHECK = /^\[([ xX])\] ?/;
export const parseLines = body => (body || '').split('\n').map(l => { const m = CHECK.exec(l); return m ? { check: true, on: m[1] !== ' ', text: l.slice(m[0].length) } : { check: false, text: l }; });
export function toggleLine(body, i) {
  const l = body.split('\n'), m = CHECK.exec(l[i] ?? ''); if (!m) return body;
  l[i] = (m[1] === ' ' ? '[x] ' : '[ ] ') + l[i].slice(m[0].length); return l.join('\n');
}
// Macht die Zeile am Cursor abhakbar. Ist sie es schon, kommt darunter ein neuer Punkt.
export function insertCheck(text, pos) {
  const start = text.lastIndexOf('\n', pos - 1) + 1, e = text.indexOf('\n', pos), end = e < 0 ? text.length : e;
  if (!CHECK.test(text.slice(start, end))) return { text: text.slice(0, start) + '[ ] ' + text.slice(start), pos: end + 4 };
  return { text: text.slice(0, end) + '\n[ ] ' + text.slice(end), pos: end + 5 };
}
// Enter in einer abhakbaren Zeile: nächster Punkt, bei leerem Punkt Liste beenden. null = normales Enter
export function continueCheck(text, pos) {
  const start = text.lastIndexOf('\n', pos - 1) + 1, m = CHECK.exec(text.slice(start)); if (!m || pos < start + m[0].length) return null;
  if (!text.slice(start + m[0].length, pos).trim() && !text.slice(pos).split('\n')[0].trim()) return { text: text.slice(0, start) + text.slice(pos), pos: start };
  return { text: text.slice(0, pos) + '\n[ ] ' + text.slice(pos), pos: pos + 5 };
}
export const sameText = (a, b) => (a.title || '') === (b.title || '') && (a.body || '') === (b.body || '');
export const matches = (n, q) => { const t = `${n.title} ${n.body}`.toLocaleLowerCase('de'); return q.toLocaleLowerCase('de').split(/\s+/).every(w => t.includes(w)); };
const when = iso => { const d = toDay(new Date(iso)), t = toDay(); return (d === t ? 'heute' : d === addDays(t, -1) ? 'gestern' : fmtShort(d)) + ', ' + fmtTime(iso); };

function Editor({ note, onClose }) {
  const s = useStore(), area = useRef(), live = note && s.rows('notes').find(n => n.id === note.id), gone = note && !live;
  const { f, set, put, dirty, rebase } = useForm({ title: note?.title || '', body: note?.body || '', pinned: !!note?.pinned });
  const [base, setBase] = useState(note);
  const moved = live && live.updated_at !== base.updated_at && !sameText(live, base), mine = !sameText(f, base || { title: '', body: '' });
  const clash = moved && mine && !sameText(f, live), name = s.partner?.name || 'Jemand anderes';
  const take = () => { const v = { title: live.title || '', body: live.body || '', pinned: !!live.pinned }; set(v); rebase(v); setBase(live); };
  useEffect(() => { if (moved && !mine) take(); }, [live?.updated_at]);
  // Sofort ins Feld schreiben: iOS öffnet die Tastatur nur direkt im Tipp
  const edit = r => { const a = area.current; a.value = r.text; a.focus(); a.setSelectionRange(r.pos, r.pos); put({ body: r.text }); };
  const enter = e => { const a = e.target; if (e.key !== 'Enter' || e.isComposing || a.selectionStart !== a.selectionEnd) return; const r = continueCheck(a.value, a.selectionStart); if (r) { e.preventDefault(); edit(r); } };
  const save = async () => {
    const v = { title: f.title.trim(), body: f.body.replace(/\s+$/, ''), pinned: f.pinned };
    if (!live) return s.insert('notes', v);
    const patch = {}; if (mine) Object.assign(patch, { title: v.title, body: v.body }); if (f.pinned !== !!base.pinned) patch.pinned = f.pinned;
    if (Object.keys(patch).length) await s.update('notes', live.id, patch);
  };
  return html`<${FormSheet} title=${note ? 'Notiz bearbeiten' : 'Neue Notiz'} dirty=${dirty} onClose=${onClose} onSave=${save} label=${gone ? 'Neu anlegen' : note ? 'Speichern' : 'Notiz ablegen'} blocked=${clash}
    check=${() => f.title.trim() || f.body.trim() ? '' : 'Da steht noch nichts.'}
    notice=${gone ? html`<${Gone} who=${s.partner?.name} what="diese Notiz" />` : clash && html`<div class="nt-clash" role="alert"><h3>${name} hat hier gerade auch geschrieben</h3>
      <div class="nt-theirs">${live.title && html`<strong>${live.title}</strong>`}<p>${live.body}</p></div>
      <div class="row"><button type="button" class="btn" onClick=${() => setBase(live)}>Meine Fassung behalten</button><button type="button" class="btn" onClick=${take}>Die von ${name} nehmen</button></div></div>`}
    foot=${act => live && html`<${Confirm} ask="Für euch beide löschen?" onYes=${() => act(() => s.remove('notes', live.id), 'Notiz gelöscht.')}>Löschen<//>`}>
    <${Field} label="Überschrift"><input value=${f.title} maxlength="120" onInput=${e => put({ title: e.target.value })} /><//>
    <${Field} label="Text"><textarea class="nt-area" ref=${area} value=${f.body} onInput=${e => put({ body: e.target.value })} onKeyDown=${enter}></textarea><//>
    <div class="row between"><button type="button" class="btn" onClick=${() => edit(insertCheck(f.body, area.current.selectionStart))}>Punkt zum Abhaken</button>
      <${Tick} checked=${f.pinned} onChange=${v => put({ pinned: v })}>Oben anheften<//></div>
  <//>`;
}

const LONG = 14;
function Note({ n, onOpen }) {
  const s = useStore(), [all, setAll] = useState(false), lines = parseLines(n.body), by = s.member(n.created_by), cut = !all && lines.length > LONG ? LONG - 2 : lines.length;
  return html`<article class=${'nt-note' + (n.pinned ? ' pinned' : '')}><div class=${'nt-glue ' + (by?.ink || 'both')}></div>
    <div class="nt-in">${n.title && html`<h2>${n.title}</h2>`}
      <div class="nt-body">${lines.slice(0, cut).map((l, i) => l.check
        ? html`<label key=${i} class=${'nt-check' + (l.on ? ' on' : '')}><input type="checkbox" checked=${l.on} onChange=${() => run(() => s.update('notes', n.id, { body: toggleLine(n.body, i) }))} /><span>${l.text || 'Leerer Punkt'}</span></label>`
        : html`<p key=${i}>${l.text || '\u00a0'}</p>`)}</div>
      ${cut < lines.length && html`<button type="button" class="btn plain" onClick=${() => setAll(true)}>Noch ${lines.length - cut} Zeilen zeigen</button>`}
      <footer><${Who} member=${by} /><span class="small soft">${n.pinned ? 'Angeheftet, ' : ''}${when(n.updated_at)}</span>
        <button type="button" class="btn plain" aria-label=${`${n.title || 'Notiz'} bearbeiten`} onClick=${onOpen}>Bearbeiten</button></footer></div></article>`;
}

export function Notes() {
  const s = useStore(), [edit, setEdit] = useState(null), [q, setQ] = useState('');
  useEffect(() => { if (sessionStorage.getItem('bby-new-note') === '1') { sessionStorage.removeItem('bby-new-note'); setEdit({}); } }, []);
  // Nach Anlegen sortiert, damit beim Abhaken nichts wegspringt
  const rows = s.rows('notes').sort((a, b) => (!!b.pinned - !!a.pinned) || (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? -1 : 1));
  const many = rows.length > 5, hit = many && q.trim() ? rows.filter(n => matches(n, q.trim())) : rows;
  return html`<div class="page nt"><header><h1>Notizen</h1><button type="button" class="btn main" onClick=${() => setEdit({})}>Neue Notiz</button></header>
    ${many && html`<div class="nt-find"><${Field} label="Suchen"><input type="search" value=${q} onInput=${e => setQ(e.target.value)} /><//></div>`}
    ${!rows.length ? html`<p class="empty">Einkauf, Geschenkideen, der Code vom Fahrradschloss. Was hier steht, seht ihr beide sofort.</p>`
      : hit.length ? html`<div class="nt-pile">${hit.map(n => html`<${Note} key=${n.id} n=${n} onOpen=${() => setEdit(n)} />`)}</div>` : html`<p class="empty" role="status">Nichts gefunden zu „${q.trim()}“.</p>`}
    ${edit && html`<${Editor} note=${edit.id ? edit : null} onClose=${() => setEdit(null)} />`}</div>`;
}
