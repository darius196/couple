import { html, useRef, useState } from '../../vendor/preact.js';
import { Choice, Field, toast } from '../ui.js';
import { toDay } from '../dates.js';

const NEW_REPO = 'https://github.com/new?name=bby-data&visibility=private';
const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new?name=bby&description=bby&expires_in=none&contents=write&gists=write';
const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
export const needsInstall = () => /iPhone|iPad/.test(navigator.userAgent) && !standalone();
const guessRepo = () => { const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i); return m ? `${m[1]}/bby-data` : ''; };
export const Out = ({ href, children, btn }) => html`<a class=${btn ? 'btn' : ''} href=${href} target="_blank" rel="noreferrer noopener">${children}</a>`;
export const Mark = () => html`<div class="mark" role="img" aria-label="bby"><span class="b1">b</span><span class="b2">b</span><span class="y1">y</span><span class="y2">y</span></div>`;

export async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done || 'Kopiert.'); return true; }
  catch { toast('Kopieren ging nicht. Zeig den Text an und markier ihn von Hand.'); return false; }
}
// Hält die Schaltfläche gesperrt, solange etwas läuft, und zeigt Fehler direkt am Formular
export function useTask() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async fn => { if (busy) return; setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e?.message || 'Das hat nicht geklappt. Versuch es noch mal.'); } setBusy(false); };
  return { busy, go, setError, note: html`<p class="fault" role="alert">${error}</p>` };
}
export function Secret({ name, label, value, onInput, auto = 'off', hint, paste = true }) {
  const [show, set] = useState(false), ref = useRef();
  const grab = async () => { try { onInput((await navigator.clipboard.readText()).trim()); } catch { ref.current.focus(); toast('Tipp ins Feld und wähl „Einsetzen“.'); } };
  return html`<div class="secret"><${Field} label=${label} hint=${hint}><input ref=${ref} type=${show ? 'text' : 'password'} name=${name} autocomplete=${auto} autocapitalize="off" autocorrect="off" spellcheck=${false}
      required value=${value} onInput=${e => onInput(e.target.value)} /><//>
    <div class="row">${paste && navigator.clipboard?.readText && html`<button type="button" class="btn plain" onClick=${grab}>Einfügen</button>`}
      <button type="button" class="btn plain" aria-pressed=${show} onClick=${() => set(!show)}>${show ? 'Verbergen' : 'Anzeigen'}</button></div></div>`;
}
export function KeyCards({ keys, me, names }) {
  const [show, set] = useState(null), other = me === 'blue' ? 'orange' : 'blue';
  const card = (ink, title, text) => html`<section class=${'keycard ' + ink}><h3>${title}</h3><p>${text}</p>
    ${show === ink && html`<code>${keys[ink]}</code>`}
    <div class="row"><button type="button" class="btn" onClick=${() => copy(keys[ink], `Schlüssel für ${names[ink]} kopiert.`)}>Schlüssel kopieren</button>
    <button type="button" class="btn plain" aria-expanded=${show === ink} onClick=${() => set(show === ink ? null : ink)}>${show === ink ? 'Verbergen' : 'Anzeigen'}</button></div></section>`;
  return html`<div class="keycards">${card(me, `Dein Schlüssel, ${names[me]}`, 'Speicher ihn in deinem Passwortmanager. Ohne ihn kommst du auf einem neuen Gerät nicht hinein.')}
    ${card(other, `Schlüssel für ${names[other]}`, 'Gib ihn persönlich weiter, am besten nebeneinander per AirDrop. Danach nirgends liegen lassen.')}</div>`;
}
// Neues Token eintragen: in den Einstellungen und hier, wenn das alte schon gelöscht ist
export function Rekey({ backend, me, names, onDone, doneLabel }) {
  const [token, set] = useState(''), [keys, setKeys] = useState(null), t = useTask();
  if (keys) return html`<div class="stack"><p><b>Dieses Gerät nutzt schon den neuen Schlüssel.</b> Sichert jetzt beide neu und lösch danach das alte Token auf GitHub.</p>
    <${KeyCards} keys=${keys} me=${me} names=${names} />${onDone && html`<p><button type="button" class="btn main" onClick=${onDone}>${doneLabel}</button></p>`}</div>`;
  return html`<form class="stack" onSubmit=${e => { e.preventDefault(); t.go(async () => setKeys(await backend.rekey(token))); }}>
    <p><${Out} href=${NEW_TOKEN}>Neues Token auf GitHub erstellen<//></p><p>Wähl dort „Only select repositories“ und nur euer Daten-Repo${backend.repo?.() ? html` <b>${backend.repo()}</b>` : ''}.</p>
    <${Secret} name="token" label="Neues Token" value=${token} onInput=${set} />${t.note}
    <p><button class="btn main" disabled=${t.busy}>${t.busy ? 'Prüft …' : 'Neue Schlüssel erstellen'}</button></p></form>`;
}

function Login({ backend, onDone, onSetup, onRekey }) {
  const [key, set] = useState(''), t = useTask(), notice = backend.notice?.();
  return html`<h1>Nur für uns zwei.</h1>
    ${notice && html`<div class="notice" role="status"><p>${notice}</p>${backend.hasKey?.() && html`<p>Lass dir den neuen Schlüssel geben oder <button type="button" class="link" onClick=${onRekey}>trag selbst ein neues Token ein</button>. Was noch nicht gesendet war, liegt weiter auf diesem Gerät.</p>`}</div>`}
    <form class="stack" method="post" onSubmit=${e => { e.preventDefault(); t.go(async () => { await backend.signIn(key); onDone(); }); }}>
      <input class="vh" type="text" name="username" autocomplete="username" value="bby" readonly tabindex="-1" aria-hidden="true" />
      <${Secret} name="password" auto="current-password" label="Dein Schlüssel" value=${key} onInput=${set} />${t.note}
      <p><button class="btn main wide" disabled=${t.busy}>${t.busy ? 'Öffnet …' : 'App öffnen'}</button></p></form>
    <p class="small">Wer einen Schlüssel hat, kann alles in eurer App lesen und ändern. Gebt ihn deshalb nur einander.</p>
    ${needsInstall() && html`<p class="small"><b>Auf dem iPhone zuerst installieren:</b> in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Melde dich erst dort an, denn die App merkt sich den Schlüssel getrennt von Safari.</p>`}
    <p class="first">Zum ersten Mal hier?<button type="button" class="btn plain" onClick=${onSetup}>App einrichten</button></p>`;
}

function Wizard({ backend, onDone, onBack }) {
  const saved = useRef(backend.openSetup?.()).current;
  const [step, setStep] = useState(1), [keys, setKeys] = useState(null), t = useTask();
  const [f, setF] = useState({ mine: '', theirs: '', me: 'blue', start: '', token: '', repo: guessRepo() });
  const on = k => e => setF({ ...f, [k]: e?.target ? e.target.value : e }), top = n => { t.setError(''); setStep(n); scrollTo(0, 0); };
  const other = f.me === 'blue' ? 'orange' : 'blue', names = saved && !f.mine ? saved.names : { [f.me]: f.mine.trim(), [other]: f.theirs.trim() };
  const who = keys?.me || f.me;
  const back = n => html`<button type="button" class="btn plain" onClick=${() => n ? top(n) : onBack()}>Zurück</button>`;
  const create = () => t.go(async () => { const k = await backend.setup({ token: f.token, repo: f.repo, names, start_date: f.start || null, me: f.me }); setKeys(k); top(4); });
  const enter = e => { e.preventDefault(); t.go(async () => { await backend.signIn(keys[who]); onDone(); }); };
  return html`<p class="soft">Schritt ${step} von 4</p>
  ${step === 1 && html`<h1>Ein Platz für eure Daten</h1><div class="stack">
    <p>Alles, was ihr schreibt, liegt verschlüsselt in einem privaten Repo auf GitHub. Das legst du jetzt an.</p>
    <p><${Out} btn href=${NEW_REPO}>Repo auf GitHub anlegen<//></p>
    <p>Name und „Private“ sind schon ausgefüllt. Nichts weiter ankreuzen, unten auf „Create repository“ tippen und hierher zurückkommen.</p>
    ${saved && html`<div class="notice"><p>Auf diesem Gerät liegen noch Schlüssel aus einer angefangenen Einrichtung. Brach sie mit einem Fehler ab, geh sie einfach noch einmal durch. War sie fertig, geht es hier weiter:</p><p><button type="button" class="btn" onClick=${() => { setKeys(saved); top(4); }}>Schlüssel wieder anzeigen</button></p></div>`}
    <div class="row between">${back(0)}<button type="button" class="btn main" onClick=${() => top(2)}>Repo ist angelegt</button></div></div>`}
  ${step === 2 && html`<h1>Der Zugang dazu</h1><div class="stack">
    <p>Mit einem Token darf die App in dieses eine Repo schreiben, sonst in keines.</p>
    <p><${Out} btn href=${NEW_TOKEN}>Token auf GitHub erstellen<//></p>
    <ol class="todo"><li>Bei „Repository access“ <b>Only select repositories</b> wählen und nur <b>bby-data</b> ankreuzen.</li>
      <li>Alles andere so lassen. „Gists“ ist nur für das Abo im Apple Kalender und gilt für alle Gists in deinem Konto. Ohne Abo kannst du es entfernen.</li>
      <li>„Generate token“ tippen und das Token kopieren. GitHub zeigt es nur einmal.</li></ol>
    <div class="row between">${back(1)}<button type="button" class="btn main" onClick=${() => top(3)}>Token ist kopiert</button></div></div>`}
  ${step === 3 && html`<h1>Ihr zwei</h1><form class="stack" onSubmit=${e => { e.preventDefault(); create(); }}>
    <div class="pair"><${Field} label="Dein Name"><input required maxlength="30" autocomplete="off" value=${f.mine} onInput=${on('mine')} /><//>
      <${Field} label="Name deines Lieblingsmenschen"><input required maxlength="30" autocomplete="off" value=${f.theirs} onInput=${on('theirs')} /><//></div>
    <div class="inks"><${Choice} label="Deine Farbe" value=${f.me} onChange=${on('me')} options=${[['blue', 'Blau'], ['orange', 'Orange']]} /></div>
    <${Field} label="Zusammen seit" hint="Daraus entstehen eure Meilensteine. Lässt sich später ändern."><input type="date" max=${toDay()} value=${f.start} onInput=${on('start')} /><//>
    <${Secret} name="token" label="Token" value=${f.token} onInput=${on('token')} />
    <${Field} label="Repo" hint="GitHub-Name, Schrägstrich, bby-data"><input required autocapitalize="off" autocorrect="off" spellcheck=${false} placeholder="name/bby-data" value=${f.repo} onInput=${on('repo')} /><//>
    ${t.note}<div class="row between">${back(2)}<button class="btn main" disabled=${t.busy}>${t.busy ? 'Richtet ein …' : 'Schlüssel erstellen'}</button></div></form>`}
  ${step === 4 && html`<h1>Eure zwei Schlüssel</h1><div class="stack">
    <p>Sichert beide, bevor ihr weitermacht. Wer einen davon hat, kann alles lesen und ändern. Sind beide weg, kommt niemand mehr an eure Daten.</p>
    <${KeyCards} keys=${keys} me=${who} names=${names} />
    <form method="post" onSubmit=${enter}><input class="vh" type="text" name="username" autocomplete="username" value="bby" readonly tabindex="-1" aria-hidden="true" />
      <input class="vh" type="password" name="password" autocomplete="new-password" value=${keys[who]} readonly tabindex="-1" aria-hidden="true" />${t.note}
      <button class="btn main wide" disabled=${t.busy}>${t.busy ? 'Öffnet …' : `Als ${names[who]} öffnen`}</button></form></div>`}`;
}

export function Gate({ backend, onDone }) {
  const [view, set] = useState('login'), go = v => { set(v); scrollTo(0, 0); };
  const names = { blue: 'Blau', orange: 'Orange' };
  return html`<main class=${'gate ' + view}><${Mark} /><div class="gate-body">
    ${view === 'login' ? html`<${Login} backend=${backend} onDone=${onDone} onSetup=${() => go('setup')} onRekey=${() => go('rekey')} />`
      : view === 'setup' ? html`<${Wizard} backend=${backend} onDone=${onDone} onBack=${() => go('login')} />`
      : html`<h1>Neues Token</h1><${Rekey} backend=${backend} me=${backend.whoami?.() || 'blue'} names=${names} onDone=${onDone} doneLabel="App öffnen" /><p><button type="button" class="btn plain" onClick=${() => go('login')}>Zurück</button></p>`}
  </div></main>`;
}
