import { html, useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Confirm, Field, run, Who } from '../ui.js';
import { addDays, fmtDay, fmtShort, fmtTime, toDay } from '../dates.js';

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
// Zeile am Cursor mit einem Zeichen beginnen lassen oder es wieder wegnehmen ("# " Zwischentitel, "- " Liste)
export function togglePrefix(text, pos, mark) {
  const start = text.lastIndexOf('\n', pos - 1) + 1, line = text.slice(start), old = /^(# |- |\[[ xX]\] ?)?/.exec(line)[0], on = old === mark;
  return { text: text.slice(0, start) + (on ? '' : mark) + line.slice(old.length), pos: Math.max(start, pos - old.length) + (on ? 0 : mark.length) };
}
export function continueList(text, pos) { // Enter in "- "-Zeilen, wie continueCheck
  const start = text.lastIndexOf('\n', pos - 1) + 1; if (!text.startsWith('- ', start) || pos < start + 2) return continueCheck(text, pos);
  if (!text.slice(start + 2, pos).trim() && !text.slice(pos).split('\n')[0].trim()) return { text: text.slice(0, start) + text.slice(pos), pos: start };
  return { text: text.slice(0, pos) + '\n- ' + text.slice(pos), pos: pos + 3 };
}
// Beide haben ausgehend von base geschrieben. Verschiedene Zeilen werden zusammengeführt, dieselbe Stelle ergibt null
function matched(b, x) { // längste gemeinsame Zeilenfolge: Index in b -> Index in x
  const out = new Map(); let p = 0, m = b.length, n = x.length;
  while (p < m && p < n && b[p] === x[p]) out.set(p, p++);
  while (m > p && n > p && b[m - 1] === x[n - 1]) out.set(--m, --n);
  const h = m - p, w = n - p; if (!h || !w || h * w > 4e6) return out;
  const L = Array.from({ length: h + 1 }, () => new Uint16Array(w + 1));
  for (let i = h - 1; i >= 0; i--) for (let j = w - 1; j >= 0; j--) L[i][j] = b[p + i] === x[p + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  for (let i = 0, j = 0; i < h && j < w;) if (b[p + i] === x[p + j]) out.set(p + i++, p + j++); else L[i + 1][j] >= L[i][j + 1] ? i++ : j++;
  return out;
}
export function merge3(base, mine, theirs) {
  if (mine === theirs || theirs === base) return mine; if (mine === base) return theirs;
  const [b, m, t] = [base, mine, theirs].map(x => x.split('\n')), bm = matched(b, m), bt = matched(b, t), out = [];
  let i = 0, j = 0, k = 0;
  for (let e = 0; e <= b.length; e++) {
    if (e < b.length && !(bm.has(e) && bt.has(e))) continue;
    const je = e < b.length ? bm.get(e) : m.length, ke = e < b.length ? bt.get(e) : t.length;
    const [B, M, T] = [b.slice(i, e), m.slice(j, je), t.slice(k, ke)].map(x => JSON.stringify(x));
    if (M !== B && T !== B && M !== T) return null;
    out.push(...JSON.parse(M === B ? T : M)); if (e < b.length) out.push(b[e]);
    i = e + 1; j = je + 1; k = ke + 1;
  }
  return out.join('\n');
}
export const sameText = (a, b) => (a.title || '') === (b.title || '') && (a.body || '') === (b.body || '');
export const matches = (n, q) => { const t = `${n.title} ${n.body}`.toLocaleLowerCase('de'); return q.toLocaleLowerCase('de').split(/\s+/).every(w => t.includes(w)); };
export const editedAt = n => n.edited_at || n.updated_at;
export const folderOf = (n, folders) => folders.some(f => f.id === n.folder) ? n.folder : null; // Ordner gelöscht: Notiz bleibt, nur ohne Ordner
export function groupNotes(rows, today = toDay()) { // [[Überschrift, Notizen]], neueste zuerst
  const out = new Map(), put = (k, n) => out.set(k, [...(out.get(k) || []), n]);
  for (const n of [...rows].sort((a, b) => (!!b.pinned - !!a.pinned) || (editedAt(a) < editedAt(b) ? 1 : -1))) {
    const d = toDay(new Date(editedAt(n)));
    put(n.pinned ? 'Angeheftet' : d >= today ? 'Heute' : d === addDays(today, -1) ? 'Gestern' : d > addDays(today, -7) ? 'Letzte 7 Tage' : d > addDays(today, -30) ? 'Letzte 30 Tage' : fmtDay(d, d.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' }), n);
  }
  return [...out];
}
const plain = l => l.replace(/^(# |- |\[[ xX]\] ?)/, '');
export const headline = n => n.title || plain((n.body || '').split('\n').find(l => l.trim()) || '') || 'Neue Notiz';
export const preview = n => { const l = (n.body || '').split('\n').map(plain).filter(x => x.trim()); return (n.title ? l[0] : l[1]) || 'Kein weiterer Text'; };
const when = iso => { const d = toDay(new Date(iso)), t = toDay(); return d === t ? fmtTime(iso) : d === addDays(t, -1) ? 'Gestern' : fmtShort(d); };
const go = (...p) => { location.hash = '#/' + ['notizen', ...p].join('/'); };
const swap = (...p) => location.replace('#/' + ['notizen', ...p].join('/')); // ohne Eintrag im Verlauf

const Linked = ({ text }) => text.split(/(https?:\/\/[^\s<>"]+)/).map((x, i) => i % 2 ? html`<a href=${x} target="_blank" rel="noopener noreferrer" onClick=${e => e.stopPropagation()}>${x}</a>` : x);

function Note({ id, folder, folders }) {
  const s = useStore(), fresh = id === 'neu', live = fresh ? null : s.rows('notes').find(n => n.id === id), area = useRef(), head = useRef();
  const [f, setF] = useState({ title: live?.title || '', body: live?.body || '' }), [edit, setEdit] = useState(fresh), [clash, setClash] = useState(null), [state, setState] = useState('');
  // now: aktueller Text, base: zuletzt abgeglichener Stand, seen: eigene und gesehene Fassungen dieser Sitzung
  const r = useRef(null); r.current ||= { id: live?.id, now: f, base: { ...f, rev: live?.rev }, seen: new Map(live ? [[live.rev, f]] : []), chain: Promise.resolve(), timer: 0 };
  const x = r.current, name = s.partner?.name || 'Jemand anderes';
  const set = v => { x.now = v; setF(v); };
  const save = () => { clearTimeout(x.timer); x.timer = 0; return x.chain = x.chain.then(async () => {
    const v = { ...x.now }; if (x.off || x.clash || sameText(v, x.base) || !x.id && !(v.title.trim() || v.body.trim())) return;
    const rev = crypto.randomUUID().slice(0, 8), row = { ...v, rev, parent: x.base.rev || null, edited_at: new Date().toISOString() }, old = x.base;
    x.base = { ...v, rev }; x.seen.set(rev, v);
    try {
      if (x.id) await s.update('notes', x.id, row);
      else { const n = await s.insert('notes', { ...row, pinned: false, folder: folders.some(o => o.id === folder) ? folder : null }); x.id = n.id; if (!x.gone) swap(folder, n.id); }
      setState('');
    } catch (e) { x.base = old; setState(e?.message || 'Noch nicht gespeichert.'); }
  }); };
  const type = patch => { set({ ...x.now, ...patch }); clearTimeout(x.timer); x.timer = setTimeout(save, 1200); };
  // Fassung der anderen Person ist da
  useEffect(() => {
    if (!live || live.rev === x.base.rev && sameText(live, x.base)) return;
    const theirs = { title: live.title || '', body: live.body || '' }, from = x.seen.get(live.parent) || x.base;
    x.seen.set(live.rev, theirs);
    const title = merge3(from.title, x.now.title, theirs.title), body = merge3(from.body, x.now.body, theirs.body);
    if (title === null || body === null) { x.clash = theirs; setClash({ theirs, rev: live.rev }); return; }
    x.clash = null; setClash(null); x.base = { ...theirs, rev: live.rev };
    const a = area.current, at = a && document.activeElement === a ? a.selectionStart + (x.now.body.slice(0, a.selectionStart) === body.slice(0, a.selectionStart) ? 0 : body.length - x.now.body.length) : null;
    // Sofort ins Feld, sonst überschreibt der nächste Tastendruck die fremde Änderung
    if (a) { a.value = body; if (at !== null) a.setSelectionRange(at, at); } if (head.current) head.current.value = title;
    set({ title, body });
    if (!sameText({ title, body }, theirs)) { clearTimeout(x.timer); x.timer = setTimeout(save, 600); }
  }, [live?.rev, live?.title, live?.body]);
  useEffect(() => { const hide = () => document.visibilityState === 'hidden' && save(); document.addEventListener('visibilitychange', hide); addEventListener('pagehide', save);
    if (fresh) head.current?.focus();
    return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', save); x.gone = true; save(); }; }, []);
  const grow = () => { const a = area.current; if (!a || !edit) return; const y = x.y ?? scrollY; x.y = null; a.style.height = 'auto'; a.style.height = a.scrollHeight + 4 + 'px'; if (scrollY !== y) scrollTo(0, y); };
  useLayoutEffect(grow, [f.body, edit]);
  if (!fresh && !live) return html`<div class="nt-sheet"><p class="empty" role="status">Diese Notiz gibt es nicht mehr.</p>${x.now.body && html`<p><button type="button" class="btn" onClick=${() => run(async () => { const n = await s.insert('notes', { ...x.now, pinned: false, folder: null }); go('alle', n.id); })}>Text neu anlegen</button></p>`}</div>`;
  const put = t => { const a = area.current; a.value = t.text; a.focus({ preventScroll: true }); a.setSelectionRange(t.pos, t.pos); type({ body: t.text }); };
  const at = () => area.current.selectionStart;
  const key = e => { const a = e.target; if (e.key !== 'Enter' || e.isComposing || a.selectionStart !== a.selectionEnd) return; const t = continueList(a.value, a.selectionStart); if (t) { e.preventDefault(); put(t); } };
  // Das Textfeld ist immer da, sonst öffnet iOS die Tastatur beim Antippen nicht
  const write = line => { const a = area.current, pos = line === undefined ? a.value.length : x.now.body.split('\n').slice(0, line + 1).join('\n').length; x.y = scrollY; a.focus({ preventScroll: true }); a.setSelectionRange(pos, pos); setEdit(true); };
  const done = () => { setEdit(false); area.current?.blur(); save(); };
  const lines = parseLines(f.body), by = live && s.member(live.created_by), where = live ? folderOf(live, folders) : null;
  const choose = mine => { x.clash = null; const v = mine ? x.now : clash.theirs; x.base = { ...clash.theirs, rev: clash.rev }; set({ ...v }); setClash(null); save(); };
  const both = () => { x.clash = null; x.base = { ...clash.theirs, rev: clash.rev }; const m = x.now; set({ title: m.title || clash.theirs.title, body: `${m.body}\n\n# Von ${name}\n${clash.theirs.body}` }); setClash(null); save(); };
  return html`<article class=${'nt-sheet' + (edit ? ' writing' : '')}>
    <div class="nt-meta"><span class="small soft">${state ? html`<b role="alert">${state}</b>` : live ? html`${by && html`<${Who} member=${by} />`} Bearbeitet: ${when(editedAt(live))}` : 'Neue Notiz für euch beide'}</span>
      <button type="button" class="btn" onClick=${() => edit ? done() : write()}>${edit ? 'Fertig' : 'Schreiben'}</button></div>
    ${clash && html`<div class="nt-clash" role="alert"><h3>${name} hat dieselbe Stelle geändert</h3><div class="nt-theirs">${clash.theirs.title && html`<strong>${clash.theirs.title}</strong>`}<p>${clash.theirs.body}</p></div>
      <div class="row"><button type="button" class="btn main" onClick=${both}>Beides behalten</button><button type="button" class="btn" onClick=${() => choose(true)}>Meine Fassung</button><button type="button" class="btn" onClick=${() => choose(false)}>Die von ${name}</button></div></div>`}
    <input class="nt-title" ref=${head} aria-label="Titel" placeholder="Titel" maxlength="160" value=${f.title} onFocus=${() => setEdit(true)} onInput=${e => type({ title: e.target.value })} onKeyDown=${e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); write(-1); } }} />
    <textarea class="nt-area" ref=${area} aria-label="Text" placeholder="Schreib los" value=${f.body} tabindex=${edit ? 0 : -1} onInput=${e => type({ body: e.target.value })} onKeyDown=${key} onBlur=${save}></textarea>
    ${!edit && html`<div class="nt-read">${f.body ? lines.map((l, i) => l.check
      ? html`<label key=${i} class=${'nt-check' + (l.on ? ' on' : '')}><input type="checkbox" checked=${l.on} onChange=${() => { set({ ...x.now, body: toggleLine(x.now.body, i) }); save(); }} /><span><${Linked} text=${l.text || 'Leerer Punkt'} /></span></label>`
      : l.text.startsWith('# ') ? html`<h3 key=${i} onClick=${() => write(i)}>${l.text.slice(2)}</h3>`
      : html`<p key=${i} class=${l.text.startsWith('- ') ? 'li' : ''} onClick=${() => write(i)}><${Linked} text=${l.text.replace(/^- /, '') || '\u00a0'} /></p>`)
      : html`<p class="soft" onClick=${() => write()}>Tipp hier, um zu schreiben.</p>`}</div>`}
    ${edit && html`<div class="nt-bar" role="toolbar" aria-label="Format" onPointerDown=${e => e.preventDefault()}>
      <button type="button" onClick=${() => put(insertCheck(x.now.body, at()))}>Abhaken</button><button type="button" onClick=${() => put(togglePrefix(x.now.body, at(), '- '))}>Liste</button><button type="button" onClick=${() => put(togglePrefix(x.now.body, at(), '# '))}>Zwischentitel</button></div>`}
    ${live && html`<div class="nt-tools"><${Field} label="Ordner"><select value=${where || ''} onChange=${e => { const to = e.target.value || null; run(async () => { await s.update('notes', id, { folder: to }); if (folder !== 'alle') swap(to || 'ohne', id); }, 'Verschoben.'); }}>
        <option value="">Ohne Ordner</option>${folders.map(o => html`<option key=${o.id} value=${o.id}>${o.name}</option>`)}</select><//>
      <div class="row between"><button type="button" class="btn" aria-pressed=${!!live.pinned} onClick=${() => run(() => s.update('notes', id, { pinned: !live.pinned }))}>${live.pinned ? 'Nicht mehr anheften' : 'Anheften'}</button>
        <${Confirm} ask="Für euch beide löschen?" onYes=${() => { x.off = true; run(async () => { await s.remove('notes', id); swap(folder); }, 'Notiz gelöscht.'); }}>Löschen<//></div></div>`}
  </article>`;
}

function NameForm({ value = '', label, onSave, onClose }) {
  const [v, set] = useState(value), ref = useRef(); useEffect(() => ref.current.focus(), []);
  const submit = async e => { e.preventDefault(); const t = v.trim(); if (t && await run(() => onSave(t))) onClose(); };
  return html`<form class="nt-name" onSubmit=${submit}><${Field} label="Name des Ordners"><input ref=${ref} value=${v} maxlength="60" onInput=${e => set(e.target.value)} /><//>
    <div class="row"><button class="btn main" disabled=${!v.trim()}>${label}</button><button type="button" class="btn plain" onClick=${onClose}>Abbrechen</button></div></form>`;
}
const sortFolders = (a, b) => a.name.localeCompare(b.name, 'de', { numeric: true });

function Folders({ here, notes, folders }) {
  const s = useStore(), [add, setAdd] = useState(false), count = id => notes.filter(n => folderOf(n, folders) === id).length, loose = count(null);
  const Row = ({ id, name, n }) => html`<li><a href=${'#/notizen/' + id} aria-current=${here === id ? 'page' : undefined}><span>${name}</span><span class="soft">${n}</span></a></li>`;
  return html`<nav class="nt-folders" aria-label="Ordner"><ul>${Row({ id: 'alle', name: 'Alle Notizen', n: notes.length })}${folders.map(f => html`<${Row} key=${f.id} id=${f.id} name=${f.name} n=${count(f.id)} />`)}
      ${folders.length > 0 && loose > 0 && Row({ id: 'ohne', name: 'Ohne Ordner', n: loose })}</ul>
    ${add ? html`<${NameForm} label="Ordner anlegen" onClose=${() => setAdd(false)} onSave=${async name => { const f = await s.insert('folders', { name }); go(f.id); }} />`
      : html`<p><button type="button" class="btn" onClick=${() => setAdd(true)}>Neuer Ordner</button></p>`}</nav>`;
}

function List({ here, open, rows, folders, q }) {
  const s = useStore(), [pick, setPick] = useState(null), [name, setName] = useState(false), folder = folders.find(f => f.id === here), ids = pick && rows.filter(n => pick.has(n.id)).map(n => n.id);
  const flip = id => setPick(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const each = (fn, msg) => run(async () => { for (const id of ids) await fn(id); setPick(null); }, msg);
  const Line = n => html`<strong>${headline(n)}</strong><span class="nt-pre"><span>${when(editedAt(n))}</span> ${preview(n)}</span>${here === 'alle' && folderOf(n, folders) && html`<span class="nt-in">${folders.find(f => f.id === n.folder).name}</span>`}`;
  return html`<div class="nt-list">
    ${rows.length > 0 && !q && html`<p class="nt-select"><button type="button" class="btn plain" onClick=${() => setPick(pick ? null : new Set())}>${pick ? 'Fertig' : 'Auswählen'}</button></p>`}
    ${groupNotes(rows).map(([title, list]) => html`<section key=${title}><h2>${title}</h2><ul>${list.map(n => html`<li key=${n.id} class=${s.member(n.created_by)?.ink || ''}>${pick
      ? html`<label class="nt-row"><input type="checkbox" checked=${pick.has(n.id)} onChange=${() => flip(n.id)} /><span>${Line(n)}</span></label>`
      : html`<a class="nt-row" href=${`#/notizen/${here}/${n.id}`} aria-current=${open === n.id ? 'page' : undefined}><span>${Line(n)}</span><${Who} member=${s.member(n.created_by)} /></a>`}</li>`)}</ul></section>`)}
    ${!rows.length && html`<p class="empty" role="status">${q ? `Nichts gefunden zu „${q}“.` : folder ? 'Dieser Ordner ist noch leer.' : 'Einkauf, Geschenkideen, der Code vom Fahrradschloss. Was hier steht, seht ihr beide.'}</p>`}
    ${pick && html`<div class="nt-move"><p><b>${ids.length === 1 ? 'Eine Notiz' : `${ids.length} Notizen`} ausgewählt</b></p><div class="row"><select aria-label="Verschieben nach" disabled=${!ids.length} value="" onChange=${e => { const to = e.target.value; e.target.value = ''; each(id => s.update('notes', id, { folder: to === '-' ? null : to }), 'Verschoben.'); }}>
        <option value="">Verschieben nach …</option>${folders.map(f => html`<option key=${f.id} value=${f.id}>${f.name}</option>`)}<option value="-">Ohne Ordner</option></select>
      ${ids.length > 0 && html`<${Confirm} ask="Für euch beide löschen?" onYes=${() => each(id => s.remove('notes', id), 'Gelöscht.')}>Löschen<//>`}</div></div>`}
    ${folder && !pick && !q && (name ? html`<${NameForm} value=${folder.name} label="Umbenennen" onClose=${() => setName(false)} onSave=${v => s.update('folders', folder.id, { name: v })} />`
      : html`<div class="row nt-admin"><button type="button" class="btn plain" onClick=${() => setName(true)}>Ordner umbenennen</button>
        <${Confirm} ask=${rows.length ? 'Ordner löschen? Die Notizen bleiben unter „Ohne Ordner“.' : 'Ordner löschen?'} onYes=${() => run(async () => { await s.remove('folders', folder.id); swap(); }, 'Ordner gelöscht.')}>Ordner löschen<//></div>`)}</div>`;
}

const at = () => location.hash.replace(/^#\/?/, '').split('/').slice(1).map(decodeURIComponent);
export function Notes() {
  const s = useStore(), [path, setPath] = useState(at), [q, setQ] = useState(''), page = useRef('');
  useEffect(() => { const f = () => location.hash.startsWith('#/notizen') && setPath(at()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (sessionStorage.getItem('bby-new-note') === '1') { sessionStorage.removeItem('bby-new-note'); swap('alle', 'neu'); } }, []);
  const folders = s.rows('folders').sort(sortFolders), notes = s.rows('notes'), here = path[0] || 'alle', open = path[1], word = q.trim();
  const rows = word ? notes.filter(n => matches(n, word)) : here === 'alle' ? notes : notes.filter(n => folderOf(n, folders) === (here === 'ohne' ? null : here));
  // Wird aus "neu" eine gespeicherte Notiz, bleibt derselbe Editor offen
  if (open === 'neu' && !page.current.startsWith('neu')) page.current = 'neu' + Date.now(); else if (!open) page.current = ''; else if (open !== 'neu' && !(page.current.startsWith('neu') && page.last === 'neu') && page.id !== open) page.current = open;
  page.last = open; page.id = open;
  const known = ['alle', 'ohne'].includes(here) || folders.some(f => f.id === here), title = here === 'alle' ? 'Alle Notizen' : here === 'ohne' ? 'Ohne Ordner' : folders.find(f => f.id === here)?.name || 'Ordner';
  const fresh = html`<a class="btn main" href=${`#/notizen/${known ? here : 'alle'}/neu`}>Neue Notiz</a>`;
  return html`<div class=${'page nt d' + (open ? 2 : path[0] ? 1 : 0)}>
    <header>${path.length > 0 && html`<a class="nt-back" href=${open ? '#/notizen/' + here : '#/notizen'}>${open ? title : 'Alle Ordner'}</a>`}<h1>${path[0] && !open ? title : 'Notizen'}</h1>${fresh}</header>
    <div class="nt-cols"><div class="nt-side">${notes.length > 3 && html`<div class="nt-find"><${Field} label="In allen Notizen suchen"><input type="search" value=${q} onInput=${e => setQ(e.target.value)} /><//></div>`}
        <${Folders} here=${path[0] ? here : null} notes=${notes} folders=${folders} /></div>
      <${List} key=${here} here=${here} open=${open} rows=${rows} folders=${folders} q=${word} />
      <div class="nt-pane">${open ? html`<${Note} key=${page.current} id=${open} folder=${here} folders=${folders} />` : html`<p class="empty">Wähl links eine Notiz aus.</p>`}</div></div></div>`;
}
