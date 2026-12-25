import { html, useEffect, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Field, run, toast, Who } from '../ui.js';
import { toDay } from '../dates.js';
import { shareFile } from '../ics.js';
import { copy, needsInstall, Out, Rekey, useTask } from './gate.js';

function Us() {
  const s = useStore(), people = s.rows('members').sort((a, b) => (a.id === s.userId ? -1 : b.id === s.userId ? 1 : 0));
  const [names, setNames] = useState({}), [start, setStart] = useState(null), day = start ?? s.couple.start_date ?? '';
  const changed = people.filter(p => names[p.id] !== undefined && names[p.id].trim() !== p.name), dirty = changed.length || day !== (s.couple.start_date ?? '');
  const save = e => { e.preventDefault(); run(async () => {
    if (people.some(p => names[p.id] !== undefined && !names[p.id].trim())) throw new Error('Ein Name fehlt noch.');
    for (const p of changed) await s.update('members', p.id, { name: names[p.id].trim() });
    if (day !== (s.couple.start_date ?? '')) await s.update('couple', 1, { start_date: day || null });
    setNames({}); setStart(null);
  }, 'Gespeichert.'); };
  return html`<section><h2>Ihr zwei</h2><form class="stack" onSubmit=${save}><div class="pair">
    ${people.map(p => html`<${Field} key=${p.id} label=${html`<span class="row"><${Who} member=${p} />${p.id === s.userId ? 'Dein Name' : 'Name des anderen'}</span>`}>
      <input required maxlength="30" value=${names[p.id] ?? p.name} onInput=${e => setNames({ ...names, [p.id]: e.target.value })} /><//>`)}</div>
    <${Field} label="Zusammen seit"><input type="date" max=${toDay()} value=${day} onInput=${e => setStart(e.target.value)} /><//>
    <p><button class="btn main" disabled=${!dirty}>Änderungen speichern</button></p></form></section>`;
}
function Sync({ st }) {
  const b = useStore().backend, [busy, set] = useState(false), n = st.pending;
  const wait = n === 1 ? 'Eine Änderung wartet noch' : `${n} Änderungen warten noch`;
  return html`<section><h2>Abgleich</h2><div class="row between"><p>${st.error ? st.error : !st.online ? 'Gerade offline. Du kannst normal weiterschreiben.' : n ? 'Wird gesendet.' : 'Von hier ist alles gesendet.'}${n > 0 && html`<br /><b>${wait}.</b>`}</p>
    ${b.sync && html`<button type="button" class="btn" disabled=${busy} onClick=${async () => { set(true); await run(() => b.sync()); set(false); }}>${busy ? 'Gleicht ab …' : 'Jetzt abgleichen'}</button>`}</div></section>`;
}
function Calendar() {
  const s = useStore(), t = useTask(), saved = s.couple.calendar_url, url = /^https:\/\/gist\.githubusercontent\.com\//.test(saved) ? saved : null, split = url && s.couple.calendar_split;
  const file = f => url.replace(/gym\.ics$/, f), web = f => file(f).replace(/^https:/, 'webcal:'), other = s.partner;
  const on = () => t.go(async () => { await s.backend.enableCalendar(); await s.loadAll(); });
  return html`<section><h2>Apple Kalender</h2><div class="stack">
    <p>Feste Gym-Termine erscheinen von selbst in eurem Kalender, mit Erinnerung eine Stunde vorher.</p>
    ${url && !split ? html`<p>Euer Abo kennt noch nicht, wer trainiert. Einmal umstellen, danach hat jeder sein eigenes.</p>${t.note}<p><button type="button" class="btn main" disabled=${t.busy} onClick=${on}>${t.busy ? 'Stellt um …' : 'Kalender trennen'}</button></p>`
    : url ? html`<h3>Mein Training</h3><p class="small">Alles, was du allein oder ihr zusammen macht.</p>
      <div class="row"><a class="btn main" href=${web(`gym-${s.userId}.ics`)}>Mein Training abonnieren</a><button type="button" class="btn" onClick=${() => copy(file(`gym-${s.userId}.ics`), 'Adresse kopiert.')}>Adresse kopieren</button></div>
      ${other && html`<h3>Training von ${other.name}</h3><p class="small">Als zweiter Kalender mit eigener Farbe, ohne Erinnerung. Gemeinsames steht schon in deinem.</p>
      <div class="row"><a class="btn" href=${web(`gym-nur-${other.id}.ics`)}>Training von ${other.name} abonnieren</a></div>`}
      <p class="small">Tippt beide auf eurem eigenen Handy auf Abonnieren. Es geht nur in eine Richtung: Was ihr im Kalender ändert, kommt nicht in der App an.</p>
      <p class="small">Das iPhone holt neue Termine in Abständen, nicht sofort. Wie oft, steht unter Einstellungen, Apps, Kalender, Accounts, Datenabgleich.</p>
      <p class="small">Die Termine liegen dafür unverschlüsselt hinter dieser Adresse. Wer sie kennt, sieht Zeit, Ort und Training, aber keine Namen.</p>
      ${t.note}<p><button type="button" class="btn plain" disabled=${t.busy} onClick=${on}>Abo neu schreiben</button></p>`
    : html`<p class="small">Dafür liegen nur Zeit, Ort und Training unverschlüsselt hinter einer geheimen Adresse. Alles andere bleibt verschlüsselt.</p>${t.note}
      <p><button type="button" class="btn main" disabled=${t.busy} onClick=${on}>${t.busy ? 'Legt an …' : 'Kalender-Abo einschalten'}</button></p>`}</div></section>`;
}
function Keys() {
  const s = useStore(), [on, set] = useState(false), names = Object.fromEntries(s.rows('members').map(m => [m.id, m.name]));
  return html`<section><h2>Schlüssel verloren?</h2><div class="stack">
    <p>Hat jemand Fremdes einen Schlüssel oder ist ein Handy weg, macht neue. Eure Daten bleiben, wie sie sind.</p>
    <ol class="todo"><li>Hier ein neues Token eintragen und beide neuen Schlüssel sichern.</li><li>Das alte Token auf <${Out} href="https://github.com/settings/personal-access-tokens">GitHub löschen<//>. Ab dann öffnen die alten Schlüssel nichts mehr.</li><li>Auf dem anderen Handy mit dem neuen Schlüssel anmelden.</li></ol>
    ${on ? html`<${Rekey} backend=${s.backend} me=${s.userId} names=${names} onDone=${() => set(false)} doneLabel="Beide sind gesichert" />` : html`<p><button type="button" class="btn" onClick=${() => set(true)}>Neue Schlüssel machen</button></p>`}
    <p class="small">Versiegelte Briefe und verdeckte Antworten versteckt die App. Wer sich mit Technik auskennt, könnte sie mit seinem Schlüssel trotzdem lesen.</p></div></section>`;
}
function Leave({ st }) {
  const b = useStore().backend, [ask, set] = useState(false), n = st.pending;
  const backup = () => run(async () => shareFile(new File([JSON.stringify(await b.exportData(), null, 2)], `DUO-${toDay()}.json`, { type: 'application/json' })));
  return html`<section><h2>Sichern und abmelden</h2><div class="stack">
    <p>Die Sicherung ist eine lesbare Datei ohne Passwort. Briefe, die du noch nicht öffnen darfst, fehlen darin.</p>
    <p><button type="button" class="btn" onClick=${backup}>Sicherung speichern</button></p>
    ${ask ? html`<div class="notice"><p>${n > 0 ? html`<b>${n === 1 ? 'Eine Änderung ist' : `${n} Änderungen sind`} noch nicht gesendet und ${n === 1 ? 'ginge' : 'gingen'} verloren.</b> ` : ''}Schlüssel und Daten werden von diesem Gerät gelöscht. Hast du deinen Schlüssel gespeichert?</p>
      <div class="row"><button type="button" class="btn main" onClick=${() => run(() => b.signOut())}>${n > 0 ? 'Trotzdem abmelden' : 'Ja, abmelden'}</button><button type="button" class="btn plain" onClick=${() => set(false)}>Angemeldet bleiben</button></div></div>`
    : html`<p><button type="button" class="btn" onClick=${async () => { set(true); if (n && b.sync) await b.sync().catch(e => toast(e.message)); }}>Abmelden</button></p>`}</div></section>`;
}
export function Settings() {
  const s = useStore(), b = s.backend, [st, set] = useState(() => b.status());
  useEffect(() => { set(b.status()); return b.onStatus(set); }, [b]);
  return html`<div class="page settings"><header><h1>Einstellungen</h1></header><${Us} />
    ${needsInstall() && html`<section><h2>Auf den Home-Bildschirm</h2><p>Tipp in Safari auf Teilen und dann auf „Zum Home-Bildschirm“. Melde dich dort noch einmal mit deinem Schlüssel an, denn die App merkt ihn sich getrennt von Safari.</p></section>`}
    <${Sync} st=${st} /><${Calendar} />${b.rekey && html`<${Keys} />`}<${Leave} st=${st} /></div>`;
}
