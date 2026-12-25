import { html, useEffect, useRef, useState } from '../vendor/preact.js';
let push = () => {};
export const toast = msg => push(String(msg));
export function Toaster() {
  const [m, set] = useState(null);
  useEffect(() => { let t; push = x => { set(x); clearTimeout(t); t = setTimeout(() => set(null), 4200); }; return () => clearTimeout(t); }, []);
  const ref = useRef();
  // Popover, damit der Hinweis auch über offenen Dialogen liegt
  useEffect(() => { const p = ref.current; if (!p?.showPopover) return; if (p.matches(':popover-open')) p.hidePopover(); if (m) p.showPopover(); }, [m]);
  return html`<div role="status" aria-live="polite"><div ref=${ref} popover="manual" class="toast">${m}</div></div>`;
}
export async function run(fn, ok) {
  try { await fn(); if (ok) toast(ok); return true; }
  catch (e) { toast(e?.message || 'Das hat nicht geklappt. Versuch es noch mal.'); return false; }
}
// Zwei übereinander gedruckte Platten. off = Versatz in px
export const Print = ({ children, off = 3, class: c = '' }) => {
  const t = String([].concat(children).join(''));
  return html`<span class=${'print ' + c} data-t=${t} style=${`--off:${off}px`}>${t}</span>`;
};
// member = members-Zeile oder null für "beide"
export const Who = ({ member }) => member
  ? html`<span class=${'who ' + member.ink} title=${member.name} aria-label=${member.name}>${[...member.name][0]?.toUpperCase()}</span>`
  : html`<span class="who both">beide</span>`;
export function Sheet({ title, onClose, children }) {
  const ref = useRef(), down = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = ''; d.open && d.close(); }; }, []);
  return html`<dialog class="sheet" ref=${ref} aria-label=${title} onCancel=${e => { e.preventDefault(); onClose(); }}
    onPointerDown=${e => { down.current = e.target; }}
    onClick=${e => e.target === ref.current && down.current === ref.current && onClose()}><div>
    <header><h2>${title}</h2><button type="button" class="btn plain" onClick=${onClose}>Schließen</button></header>${children}</div></dialog>`;
}
export const Field = ({ label, hint, children }) => html`<label class="field"><span>${label}</span>${children}${hint && html`<small class="soft">${hint}</small>`}</label>`;
let n = 0;
export function Choice({ label, value, options, onChange }) { // options: [[value,label],...]
  const [name] = useState(() => 'c' + ++n);
  return html`<fieldset class="choice"><legend>${label}</legend>${options.map(([v, l]) => html`<label key=${v}>
    <input type="radio" name=${name} checked=${v === value} onChange=${() => onChange(v)} />${l}</label>`)}</fieldset>`;
}
// Löschen in zwei Schritten, ohne Browser-Dialog
export function Confirm({ children, ask, onYes }) {
  const [on, set] = useState(false);
  return on ? html`<span class="row"><span>${ask}</span><button type="button" class="btn" onClick=${onYes}>Ja, löschen</button>
    <button type="button" class="btn plain" onClick=${() => set(false)}>Behalten</button></span>`
    : html`<button type="button" class="btn plain" onClick=${() => set(true)}>${children}</button>`;
}
