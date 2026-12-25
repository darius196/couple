import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Choice, Confirm, Field, Sheet, Who, run } from '../ui.js';
import { addDays, fmtDay, fmtTime, fmtWhen, fromLocalInput, inDays, toDay, toLocalInput } from '../dates.js';
import { useNow } from './mood.js';

const due = l => l.open_at ? Date.parse(l.open_at) : 0;
export const isReady = (l, now) => !l.opened_at && due(l) <= now;
export const dueLetters = (s, now) => s.rows('letters').filter(l => l.to_id === s.userId && l.open_at && isReady(l, now)).sort((a, b) => due(a) - due(b));
export function remaining(iso, now) {
  const min = Math.ceil((Date.parse(iso) - now) / 6e4), day = inDays(toDay(new Date(iso)), toDay(new Date(now)));
  if (min <= 1) return 'gleich';
  if (min < 60) return `in ${min} Minuten`;
  if (min < 720) { const h = Math.round(min / 60); return h === 1 ? 'in einer Stunde' : `in ${h} Stunden`; }
  return day;
}
// Umschlag von hinten: Papier, Klappe, Siegel in der Farbe des Absenders
export const Envelope = ({ from, title, note, open, small }) => html`<span class=${`e-env ${from?.ink || ''} ${open || ''} ${small ? 'small' : ''}`}>
  <span class="letter" aria-hidden="true"></span>
  <span class="back"><svg viewBox="0 0 300 190" preserveAspectRatio="none" aria-hidden="true"><path d="M0 190 118 88M300 190 182 88" /></svg></span>
  <span class="flap"><svg viewBox="0 0 300 116" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 150 114 300 0Z" /></svg></span>
  <span class="seal" aria-hidden="true"><i></i><i></i><b>${from ? [...from.name][0] : ''}</b></span>
  <span class="addr"><strong>${title || 'Ohne Aufschrift'}</strong>${note && html`<span>${note}</span>`}</span></span>`;

function OpenLetter({ letter, onClose }) {
  const s = useStore(), from = s.member(letter.from_id), ref = useRef(), mineOwn = letter.from_id === s.userId;
  const [step, setStep] = useState(letter.opened_at || mineOwn ? 'load' : 'sealed'), [body, setBody] = useState(null), alive = useRef(true), paper = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); document.documentElement.style.overflow = 'hidden';
    return () => { alive.current = false; document.documentElement.style.overflow = ''; if (d.open) d.close(); }; }, []);
  const load = async next => { const ok = await run(async () => { const b = await (mineOwn ? s.letterBody(letter.id) : s.openLetter(letter.id)); if (alive.current) setBody(b); });
    if (alive.current) { if (ok) setStep(next); else if (step === 'load') onClose(); else setStep('sealed'); } };
  useEffect(() => { if (step === 'load') load('read'); }, []);
  useEffect(() => { if (step !== 'opening') return;
    const t = setTimeout(() => setStep('read'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1900); return () => clearTimeout(t); }, [step]);
  useEffect(() => { if (step === 'read') paper.current?.focus({ preventScroll: true }); }, [step]);
  return html`<dialog class="e-letter" ref=${ref} aria-label=${letter.title || 'Brief'} onCancel=${e => { e.preventDefault(); onClose(); }}>
    ${step === 'read' ? html`<article class="paper" tabindex="-1" ref=${paper}><p class="soft">${fmtDay(toDay(new Date(letter.created_at)))}</p>
        <h2>${letter.title}</h2><div class="body">${body}</div><p class="sign"><${Who} member=${from} /> ${from?.name}</p></article>
        <button class="btn" onClick=${onClose}>${mineOwn ? 'Schließen' : 'Brief zurücklegen'}</button>`
    : step === 'load' ? html`<p class="soft" role="status">Einen Moment.</p>`
    : html`<${Envelope} from=${from} title=${letter.title} open=${step === 'opening' ? 'is-opening' : step === 'ask' ? 'is-ask' : ''} />
        <div class="ask" aria-live="polite">${step === 'opening' ? html`<span class="vh">Der Brief geht auf.</span>`
          : step === 'ask' || step === 'busy' ? html`<p>${letter.hint ? `Öffne ihn nur, wenn ${letter.hint}. Ist es so weit?` : 'Einmal gebrochen, bleibt das Siegel offen.'}</p>
            <div class="row"><button class="btn main" disabled=${step === 'busy'} onClick=${() => { setStep('busy'); load('opening'); }}>Ja, jetzt lesen</button>
              <button class="btn plain" onClick=${onClose}>Noch nicht</button></div>`
          : html`<p>${letter.hint ? `Öffne, wenn ${letter.hint}` : `Ein Brief von ${from?.name}`}</p>
            <div class="row"><button class="btn main" onClick=${() => setStep('ask')}>Siegel brechen</button><button class="btn plain" onClick=${onClose}>Zurücklegen</button></div>`}</div>`}
  </dialog>`;
}

const blank = { title: '', body: '', kind: 'zeit', at: '', hint: '' };
let draft = { ...blank }; // bleibt erhalten, wenn man das Blatt zwischendurch schließt
function Compose({ onClose }) {
  const s = useStore(), [f, setF] = useState(() => ({ ...draft })), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = p => setF(x => (draft = { ...x, ...p })), to = s.partner?.name;
  const morning = d => `${d}T08:00`, t = toDay();
  const seal = async e => { e.preventDefault(); if (busy) return;
    const hint = f.hint.trim().replace(/^(öffne,?\s+)?wenn\s+/i, '').replace(/[.\s]+$/, '');
    if (!f.title.trim()) return setErr('Schreib noch etwas auf den Umschlag.');
    if (!f.body.trim()) return setErr('Der Brief ist noch leer.');
    if (f.kind === 'zeit' && (!f.at || Date.parse(f.at) <= Date.now())) return setErr('Der Zeitpunkt muss in der Zukunft liegen.');
    if (f.kind === 'anlass' && !hint) return setErr('Schreib dazu, wann der Brief geöffnet werden soll.');
    setErr(''); setBusy(true);
    const ok = await run(() => s.createLetter({ title: f.title.trim(), body: f.body.trim(), open_at: f.kind === 'zeit' ? fromLocalInput(f.at) : f.kind === 'jetzt' ? new Date().toISOString() : null, hint: f.kind === 'anlass' ? hint : null }), 'Versiegelt.');
    setBusy(false); if (ok) { draft = { ...blank }; onClose(); } };
  return html`<${Sheet} title=${to ? `Brief an ${to}` : 'Brief schreiben'} onClose=${onClose}><form class="stack e-compose" onSubmit=${seal} noValidate>
    <${Field} label="Auf dem Umschlag"><input value=${f.title} maxlength="60" autocomplete="off" placeholder="Für den ersten Arbeitstag" onInput=${e => set({ title: e.target.value })} /><//>
    <${Field} label="Dein Brief"><textarea class="letterpaper" rows="9" value=${f.body} onInput=${e => set({ body: e.target.value })}></textarea><//>
    <${Choice} label="Wann darf er aufgehen?" value=${f.kind} onChange=${kind => set({ kind })} options=${[['zeit', 'Ab einem Datum'], ['anlass', 'Öffne, wenn …'], ['jetzt', 'Sofort']]} />
    ${f.kind === 'zeit' && html`<${Field} label="Tag und Uhrzeit"><input type="datetime-local" value=${f.at} min=${toLocalInput(new Date().toISOString())} onInput=${e => set({ at: e.target.value })} /><//>
      <div class="row"><button type="button" class="btn" onClick=${() => set({ at: morning(addDays(t, 1)) })}>Morgen früh</button><button type="button" class="btn" onClick=${() => set({ at: morning(addDays(t, 7)) })}>In einer Woche</button></div>`}
    ${f.kind === 'anlass' && html`<${Field} label="Öffne, wenn …"><input value=${f.hint} maxlength="90" autocomplete="off" placeholder="du nicht einschlafen kannst" onInput=${e => set({ hint: e.target.value })} /><//>`}
    <p class="soft small">Das Siegel hält die App. Wer es technisch darauf anlegt, käme früher an den Text.</p>
    <div role="alert">${err && html`<p class="e-err">${err}</p>`}</div>
    <div><button class="btn main" disabled=${busy}>Brief versiegeln</button></div></form><//>`;
}

export function Letters() {
  const s = useStore(), rows = s.rows('letters'), now = useNow(rows.map(due)), [openId, setOpen] = useState(null), [compose, setCompose] = useState(false);
  const got = rows.filter(l => l.to_id === s.userId), sent = rows.filter(l => l.from_id === s.userId).sort((a, b) => a.created_at < b.created_at ? 1 : -1);
  const ready = got.filter(l => l.open_at && isReady(l, now)).sort((a, b) => due(a) - due(b)), when = got.filter(l => !l.open_at && !l.opened_at);
  const locked = got.filter(l => !l.opened_at && due(l) > now).sort((a, b) => due(a) - due(b)), read = got.filter(l => l.opened_at).sort((a, b) => a.opened_at < b.opened_at ? 1 : -1);
  const letter = openId && rows.find(l => l.id === openId), name = s.partner?.name;
  const lift = l => html`<button class="e-lift" onClick=${() => setOpen(l.id)} aria-label=${`Brief ansehen: ${l.title}`}><${Envelope} from=${s.member(l.from_id)} title=${l.title} note=${l.hint ? '' : 'Darf jetzt geöffnet werden'} />${l.hint && html`<span class="cap">Öffne, wenn ${l.hint}</span>`}</button>`;
  return html`<div class="page e-letters"><header><h1>Briefe</h1><button class="btn main" onClick=${() => setCompose(true)}>Brief schreiben</button></header>
    ${!s.partner && html`<p>Noch bist du allein hier. Du kannst schon schreiben, dein Brief wartet dann auf den zweiten Schlüssel.</p>`}
    ${ready.length > 0 && html`<div class="e-ready">${ready.map(l => html`<div key=${l.id}>${lift(l)}</div>`)}</div>`}
    ${when.length > 0 && html`<section><h2>Für den passenden Moment</h2><div class="e-envs">${when.map(l => html`<div key=${l.id}>${lift(l)}</div>`)}</div></section>`}
    ${locked.length > 0 && html`<section><h2>Noch versiegelt</h2><ul class="e-envs tight">${locked.map(l => html`<li key=${l.id}>
      <${Envelope} small from=${s.member(l.from_id)} title=${l.title} /><p class="cap">${l.title}<br /><span class="soft">Geht ${remaining(l.open_at, now)} auf<br />${fmtWhen(l.open_at)}</span></p></li>`)}</ul></section>`}
    ${!got.length && s.partner && html`<p class="empty">Von ${name} liegt noch kein Brief hier. Schreib den ersten, vielleicht kommt einer zurück.</p>`}
    ${read.length > 0 && html`<section><h2>Gelesen</h2><ul class="e-list">${read.map(l => html`<li key=${l.id}><button onClick=${() => setOpen(l.id)}><strong>${l.title}</strong>
      <span class="soft">geöffnet am ${fmtDay(toDay(new Date(l.opened_at)))}</span></button></li>`)}</ul></section>`}
    ${sent.length > 0 && html`<section><h2>Von dir verschickt</h2><ul class="e-list">${sent.map(l => html`<li key=${l.id}><button onClick=${() => setOpen(l.id)}><strong>${l.title}</strong>
        <span class="soft">${l.opened_at ? `gelesen am ${fmtDay(toDay(new Date(l.opened_at)))}` : l.hint ? `Öffne, wenn ${l.hint}` : due(l) > now ? `versiegelt bis ${fmtWhen(l.open_at)}` : 'liegt bereit, noch ungelesen'}</span></button>
      ${!l.opened_at && html`<${Confirm} ask="Brief wirklich löschen?" onYes=${() => run(() => s.remove('letters', l.id), 'Brief gelöscht.')}>Löschen<//>`}</li>`)}</ul></section>`}
    ${letter && html`<${OpenLetter} key=${letter.id} letter=${letter} onClose=${() => setOpen(null)} />`}
    ${compose && html`<${Compose} onClose=${() => setCompose(false)} />`}
  </div>`;
}
