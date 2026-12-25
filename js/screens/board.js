import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Choice, Confirm, Field, Print, run, Sheet, toast, Who } from '../ui.js';
import { daysBetween, fmtDay, toDay } from '../dates.js';

/* ---------- Formularblatt für alle Planungsseiten: behält Eingaben bei Fehlern, fragt vor dem Verwerfen ---------- */
// foot(act): act(fn, meldung) führt eine Aktion aus und schließt bei Erfolg. check() liefert eine Meldung oder nichts.
export function FormSheet({ title, dirty, onClose, onSave, check, label, ok, notice, foot, blocked, children }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ask, setAsk] = useState(false), last = useRef();
  useEffect(() => { if (ask || err) last.current?.scrollIntoView({ block: 'nearest' }); }, [ask, err]);
  const act = async (fn, msg) => {
    if (busy) return;
    setErr(''); setBusy(true);
    // Der Fehler steht im Formular, direkt am Knopf. Ein Hinweis obendrauf würde ihn verdecken.
    try { await fn(); if (msg) toast(msg); onClose(); } catch (e) { setErr((e?.message || 'Das hat nicht geklappt.') + ' Deine Eingaben stehen noch hier.'); setBusy(false); }
  };
  const submit = e => { e.preventDefault(); const m = check?.(); m ? setErr(m) : act(onSave, ok); };
  return html`<${Sheet} title=${title} onClose=${() => dirty && !ask ? setAsk(true) : onClose()}>
    <form class="stack" onSubmit=${submit} onInput=${() => err && setErr('')} noValidate>
      ${notice}${children}
      <div class="pl-last stack" ref=${last}>${err && html`<p class="pl-err" role="alert">${err}</p>`}
      ${ask ? html`<div class="pl-leave stack" role="alert"><p>Du hast noch nicht gespeichert.</p><div class="row">
          <button type="button" class="btn main" onClick=${() => setAsk(false)}>Weiter bearbeiten</button>
          <button type="button" class="btn plain" onClick=${onClose}>Verwerfen</button></div></div>`
        : html`<div class="row between pl-foot">${label && html`<button class="btn main" disabled=${busy || blocked}>${busy ? 'Speichert …' : label}</button>`}${foot?.(act)}</div>`}</div>
    </form><//>`;
}
export function useForm(init) {
  const [f, set] = useState(init), first = useRef(JSON.stringify(init));
  return { f, set, put: patch => set(o => ({ ...o, ...patch })), dirty: JSON.stringify(f) !== first.current,
    rebase: v => { first.current = JSON.stringify(v); } };
}
export const Gone = ({ who, what }) => html`<p class="pl-note" role="status">${who || 'Jemand'} hat ${what} inzwischen gelöscht. Deine Eingaben stehen noch hier, du kannst sie neu anlegen.</p>`;
export const Tick = ({ checked, onChange, children }) => html`<label class="pl-tick"><input type="checkbox" checked=${checked} onChange=${e => onChange(e.target.checked)} /><span>${children}</span></label>`;
// Nur geänderte Felder senden, damit gleichzeitige Änderungen am Rest erhalten bleiben
export const diff = (row, base) => Object.fromEntries(Object.entries(row).filter(([k, v]) => (v ?? null) !== (base[k] ?? null)));
export const inkOf = member => member ? member.ink : 'both';

/* ---------- reine Helfer (alle Längen in Brettbreiten, Positionen als Anteil 0..1) ---------- */
export const CATS = [['wir', 'Wir zwei'], ['reisen', 'Reisen'], ['fitness', 'Fitness'], ['geld', 'Geld'], ['zuhause', 'Zuhause'], ['lernen', 'Lernen']];
const NW = .43, NH = .46, EDGE = .015;
export const defaultYear = (today = toDay()) => +today.slice(0, 4) + (+today.slice(5, 7) >= 10 ? 1 : 0);
export const boardRatio = n => Math.max(3, Math.ceil(n / 2)) * .5 + .35;
export function clampPos(p, ratio) {
  const c = (v, max) => Math.min(max, Math.max(0, Number.isFinite(+v) ? +v : 0));
  return { x: Math.max(EDGE, c(p.x, 1 - NW - EDGE)), y: Math.max(EDGE / ratio, c(p.y, 1 - (NH + EDGE) / ratio)) };
}
// Anteil der Zettelfläche, den zwei Zettel sich teilen
export function overlap(a, b, ratio) {
  const w = NW - Math.abs(a.x - b.x), h = NH - Math.abs(a.y - b.y) * ratio;
  return w > 0 && h > 0 ? w * h / (NW * NH) : 0;
}
export function freeSpot(others, ratio) {
  const taken = others.map(o => clampPos(o, ratio)); let best = null;
  for (let y = .03; y <= ratio - NH - EDGE + 1e-9; y += .03) for (const x of [.035, .16, .285, .41, .535]) {
    const p = { x, y: y / ratio }, cost = taken.reduce((s, o) => s + overlap(p, o, ratio), 0) * 1000 + y * 10 + x;
    if (!best || cost < best.cost) best = { ...p, cost };
  }
  return { x: best.x, y: best.y };
}
export function tidy(n) {
  const ratio = boardRatio(n), rows = Math.max(1, Math.ceil(n / 2)), step = rows > 1 ? Math.min(.55, (ratio - NH - .09) / (rows - 1)) : 0;
  return Array.from({ length: n }, (_, i) => { const r = Math.floor(i / 2); return { x: i % 2 ? .53 : .04, y: (.03 + r * step + (i % 2 ? .03 : 0)) / ratio }; });
}
export function crowded(goals, ratio) {
  const p = goals.map(g => clampPos(g, ratio));
  return p.some((a, i) => p.some((b, j) => j > i && overlap(a, b, ratio) > .2));
}
// Frist ins gewählte Jahr holen, ohne Jahr gibt es keine Frist
export function fitDeadline(day, year) {
  if (!day || year == null) return null;
  const [, m, d] = day.split('-').map(Number), last = new Date(year, m, 0).getDate();
  return `${year}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
export const byDeadline = (a, b) => (!!a.done_at - !!b.done_at) || (a.deadline || '9').localeCompare(b.deadline || '9') || a.title.localeCompare(b.title, 'de');
export const isLate = (g, today = toDay()) => !g.done_at && !!g.deadline && g.deadline < today;

const tilt = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0; return ((Math.abs(h) % 7) - 3) * .5; };
const short = d => fmtDay(d, { day: 'numeric', month: 'short' });
const late = (d, today = toDay()) => { const n = daysBetween(d, today); return n === 1 ? 'seit gestern fällig' : `seit ${n} Tagen fällig`; };
const Bar = ({ ink, value }) => html`<span class=${'pb-bar ' + ink} style=${`--p:${value}%`} aria-hidden="true"><i></i></span>`;

function Note({ g, ratio, z, member, board, onOpen }) {
  const s = useStore(), [pos, setPos] = useState(null), d = useRef(null), skip = useRef(false), wait = useRef(null), turn = useRef(0);
  const at = clampPos(pos || g, ratio), ink = inkOf(member);
  const save = async p => { const n = ++turn.current; await run(() => s.update('goals', g.id, { x: +p.x.toFixed(4), y: +p.y.toFixed(4) })); if (n === turn.current && !d.current) setPos(null); };
  const flush = useRef(); flush.current = () => { if (!wait.current) return; clearTimeout(wait.current.t); const p = wait.current.p; wait.current = null; save(p); };
  useEffect(() => () => { flush.current(); if (d.current) cancelAnimationFrame(d.current.raf); }, []);
  const place = () => { const m = d.current, r = board.current.getBoundingClientRect(); m.p = clampPos({ x: (m.cx - r.left - m.gx) / r.width, y: (m.cy - r.top - m.gy) / r.height }, ratio); setPos(m.p); };
  const glide = () => { // am Bildschirmrand weiterrollen
    const m = d.current; if (!m) return;
    const low = innerHeight - 64 - 70, v = m.cy > low ? Math.min(12, (m.cy - low) / 5) : m.cy < 60 ? -Math.min(12, (60 - m.cy) / 5) : 0;
    if (v && m.moved) { scrollBy(0, v); place(); }
    m.raf = requestAnimationFrame(glide);
  };
  const down = (e, pin) => {
    skip.current = false;
    if (e.button || !e.isPrimary || (!pin && e.pointerType !== 'mouse')) return;
    const r = board.current.getBoundingClientRect();
    d.current = { sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, gx: e.clientX - r.left - at.x * r.width, gy: e.clientY - r.top - at.y * r.height, id: e.pointerId };
    d.current.raf = requestAnimationFrame(glide);
  };
  const move = e => {
    const m = d.current; if (!m || e.pointerId !== m.id) return;
    m.cx = e.clientX; m.cy = e.clientY;
    if (!m.moved) { if (Math.hypot(m.cx - m.sx, m.cy - m.sy) < 5) return; m.moved = true; e.currentTarget.setPointerCapture(m.id); }
    place();
  };
  const end = drop => { const m = d.current; if (!m) return; d.current = null; cancelAnimationFrame(m.raf); if (!m.moved) return; skip.current = true; setTimeout(() => { skip.current = false; }, 80); drop ? save(m.p) : setPos(null); };
  const key = e => {
    if (e.key === 'Escape' && d.current) return end(false);
    const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v) return;
    e.preventDefault(); const k = e.shiftKey ? .1 : .025, p = clampPos({ x: at.x + v[0] * k, y: at.y + v[1] * k / ratio }, ratio);
    setPos(p); if (wait.current) clearTimeout(wait.current.t); wait.current = { p, t: setTimeout(() => flush.current(), 700) };
  };
  const tap = e => { if (skip.current) { skip.current = false; e.preventDefault(); return; } onOpen(); };
  return html`<li class=${`pb-note ${ink}${pos ? ' held' : ''}${g.done_at ? ' done' : ''}`} style=${`left:${at.x * 100}%;top:${at.y * 100}%;z-index:${pos ? 99 : z};--tilt:${tilt(g.id)}deg`}
    onPointerDown=${e => down(e, !!e.target.closest('.pb-pin'))} onPointerMove=${move} onPointerUp=${() => end(true)} onPointerCancel=${() => end(false)} onDragStart=${e => e.preventDefault()}>
    <button type="button" class="pb-pin" aria-label=${`${g.title} verschieben, mit den Pfeiltasten`} onKeyDown=${key} onBlur=${() => flush.current()} onClick=${tap}><i></i></button>
    <button type="button" class="pb-text" onClick=${tap}>
      <span class="pb-title">${g.title}</span><span class="vh">, ${member ? 'für ' + member.name : 'für uns beide'}, </span>
      ${g.detail && html`<span class="pb-detail">${g.detail}</span>`}<span class="pb-meta"><span class=${isLate(g) ? 'pb-late' : ''}>${g.deadline ? (isLate(g) ? 'war ' : 'bis ') + short(g.deadline) : 'ohne Frist'}</span><b>${g.progress} %</b></span>
      <${Bar} ink=${ink} value=${g.progress} />
      ${g.done_at && html`<span class=${'pb-stamp ' + ink}>Geschafft<small>${fmtDay(toDay(new Date(g.done_at)), { day: 'numeric', month: 'numeric', year: 'numeric' })}</small></span>`}
    </button><span class="pb-who"><${Who} member=${member} /></span></li>`;
}

function GoalSheet({ goal, year, goals, onClose }) {
  const s = useStore(), now = +toDay().slice(0, 4), live = goal && s.rows('goals').find(g => g.id === goal.id), gone = goal && !live;
  const { f, put, dirty } = useForm(goal ? { title: goal.title, detail: goal.detail || '', category: goal.category, year: goal.year, deadline: goal.deadline || '', owner: goal.owner, progress: goal.progress, done: !!goal.done_at }
    : { title: '', detail: '', category: 'wir', year, deadline: '', owner: null, progress: 0, done: false });
  const before = useRef(goal && goal.progress < 100 ? goal.progress : 90);
  const years = [...new Set([now, now + 1, now + 2, now + 3, now + 4, now + 5, ...(f.year ? [f.year] : [])])].sort();
  const setProgress = v => { if (v < 100) before.current = v; put({ progress: v, done: v === 100 }); };
  const save = async () => {
    const row = { title: f.title.trim(), detail: f.detail.trim(), category: f.category, year: f.year, deadline: f.year == null ? null : f.deadline || null, owner: f.owner, progress: f.done ? 100 : f.progress, done_at: f.done ? live?.done_at || new Date().toISOString() : null };
    const near = goals(row.year).filter(g => g.id !== goal?.id);
    if (!live || live.year !== row.year) Object.assign(row, freeSpot(near, boardRatio(near.length + 1)));
    if (!live) return s.insert('goals', row);
    const patch = diff(row, goal); if (Object.keys(patch).length) await s.update('goals', live.id, patch);
  };
  const progress = html`<div class="stack"><label class="field"><span>Fortschritt: ${f.progress} %</span>
      <input class="pb-range" type="range" min="0" max="100" step="5" value=${f.progress} onInput=${e => setProgress(+e.target.value)} /></label>
    <${Tick} checked=${f.done} onChange=${v => put({ done: v, progress: v ? 100 : before.current })}>Geschafft<//></div>`;
  return html`<${FormSheet} title=${goal ? 'Ziel bearbeiten' : 'Neues Ziel'} dirty=${dirty} onClose=${onClose} onSave=${save} label=${gone ? 'Neu anpinnen' : goal ? 'Speichern' : 'Anpinnen'}
    check=${() => f.title.trim() ? '' : 'Das Ziel braucht noch einen Namen.'} ok=${goal ? '' : 'Hängt an der Pinnwand.'}
    notice=${gone && html`<${Gone} who=${s.partner?.name} what="dieses Ziel" />`}
    foot=${act => live && html`<${Confirm} ask="Ziel wirklich löschen?" onYes=${() => act(() => s.remove('goals', live.id), 'Ziel gelöscht.')}>Löschen<//>`}>
    <${Field} label="Was wollt ihr schaffen?"><input value=${f.title} maxlength="80" onInput=${e => put({ title: e.target.value })} placeholder="Den Rhein entlangradeln" /><//>
    ${goal && progress}
    <${Field} label="Genauer"><textarea class="pl-low" value=${f.detail} onInput=${e => put({ detail: e.target.value })} placeholder="Woran merkt ihr, dass es geschafft ist?"></textarea><//>
    <${Choice} label="Für wen" value=${f.owner ?? ''} onChange=${v => put({ owner: v || null })} options=${[['', 'Uns beide'], ...[s.me, s.partner].filter(Boolean).map(m => [m.id, m.name])]} />
    <${Choice} label="Kategorie" value=${f.category} onChange=${v => put({ category: v })} options=${CATS} />
    <div class="pl-pair"><${Field} label="Jahr"><select value=${f.year ?? ''} onChange=${e => { const y = e.target.value ? +e.target.value : null; put({ year: y, deadline: fitDeadline(f.deadline, y) || '' }); }}>
      ${years.map(y => html`<option key=${y} value=${y}>${y}</option>`)}<option value="">Irgendwann</option></select><//>
    ${f.year != null && html`<${Field} label="Frist"><input type="date" max="2099-12-31" value=${f.deadline} onChange=${e => { const v = e.target.value, y = +v.slice(0, 4); if (!v || y >= 2000) put(v ? { deadline: v, year: y } : { deadline: '' }); /* halb getippte Jahre stehen lassen */ }} onBlur=${() => put({})} /><//>`}</div>
  <//>`;
}

function List({ goals, onOpen }) {
  const s = useStore(), [cat, setCat] = useState(''), have = CATS.filter(([c]) => goals.some(g => g.category === c));
  const pick = have.some(([c]) => c === cat) ? cat : '';
  return html`${have.length > 1 && html`<${Choice} label="Kategorie" value=${pick} onChange=${setCat} options=${[['', 'Alle'], ...have]} />`}
    ${have.filter(([c]) => !pick || c === pick).map(([c, name]) => html`<section class="pb-group" key=${c}><h2>${name}</h2><ul>${goals.filter(g => g.category === c).sort(byDeadline).map(g => {
      const m = g.owner ? s.member(g.owner) : null;
      return html`<li key=${g.id}><button type="button" class=${'pb-line' + (g.done_at ? ' done' : '')} onClick=${() => onOpen(g)}>
        <span class="pb-day">${g.deadline ? html`<b class="num">${+g.deadline.slice(8)}</b><small>${fmtDay(g.deadline, { month: 'short' })}</small>` : html`<small>ohne Frist</small>`}</span>
        <span class="pb-what"><strong>${g.title}</strong>${g.detail && html`<span class="small soft">${g.detail}</span>`}
          ${isLate(g) && html`<span><span class="pb-late small">${late(g.deadline)}</span></span>`}
          <span class="pb-prog"><${Bar} ink=${inkOf(m)} value=${g.progress} /><span class="small">${g.done_at ? 'geschafft' : g.progress + ' %'}</span></span></span>
        <${Who} member=${m} /></button></li>`; })}</ul></section>`)}`;
}

export function Board() {
  const s = useStore(), [year, setYear] = useState(defaultYear), [view, setView] = useState('board'), [edit, setEdit] = useState(null), board = useRef();
  const all = s.rows('goals'), inYear = y => all.filter(g => (g.year ?? null) === y), now = +toDay().slice(0, 4);
  const goals = inYear(year).sort((a, b) => a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1);
  const years = [...new Set([now, defaultYear(), ...(year ? [year] : []), ...all.map(g => g.year).filter(Boolean)])].sort();
  const ratio = boardRatio(goals.length), done = goals.filter(g => g.done_at).length, rank = [...goals].sort((a, b) => a.y - b.y).map(g => g.id);
  const order = () => run(async () => { const p = tidy(goals.length), g = [...goals].sort(byDeadline); for (let i = 0; i < g.length; i++) await s.update('goals', g[i].id, p[i]); });
  const label = year == null ? 'irgendwann' : `für ${year}`;
  return html`<div class="page pb"><h1 class="vh">Pinnwand</h1>
    <div class="pb-years" role="group" aria-label="Jahr">${[...years, null].map(y => html`<button type="button" key=${y ?? 'x'} class=${y == null ? 'some' : ''} aria-pressed=${y === year} onClick=${() => setYear(y)}>
      ${y === year ? html`<${Print} off=${3}>${y ?? 'Irgendwann'}<//>` : y ?? 'Irgendwann'}</button>`)}</div>
    <div class="row between pb-tools"><div class="pl-seg" role="group" aria-label="Ansicht">
        <button type="button" aria-pressed=${view === 'board'} onClick=${() => setView('board')}>Zettel</button><button type="button" aria-pressed=${view === 'list'} onClick=${() => setView('list')}>Liste</button></div>
      <button type="button" class="btn main" onClick=${() => setEdit({})}>Ziel anpinnen</button></div>
    ${view === 'board' ? html`<div class="pb-board" ref=${board} style=${`--ratio:${ratio}`}>
        ${goals.length ? html`<ul>${goals.map(g => html`<${Note} key=${g.id} g=${g} ratio=${ratio} z=${rank.indexOf(g.id) + 1} member=${g.owner ? s.member(g.owner) : null} board=${board} onOpen=${() => setEdit(g)} />`)}</ul>`
          : html`<p class="pb-none">${year == null ? 'Platz für alles, was kein Datum braucht: das Haus, der Hund, die Weltreise.' : `Noch nichts ${label}. Was nehmt ihr euch vor?`}</p>`}</div>
      ${goals.length > 0 && html`<div class="row between pb-under"><p class="small soft">${done ? `${done} von ${goals.length} geschafft. ` : ''}Zum Umhängen an der Nadel ziehen.</p>
        ${crowded(goals, ratio) && html`<button type="button" class="btn plain" onClick=${order}>Zettel ordnen</button>`}</div>`}`
      : goals.length ? html`<${List} goals=${goals} onOpen=${setEdit} />` : html`<p class="empty">Noch keine Ziele ${label}.</p>`}
    ${edit && html`<${GoalSheet} goal=${edit.id ? edit : null} year=${year} goals=${inYear} onClose=${() => setEdit(null)} />`}</div>`;
}
