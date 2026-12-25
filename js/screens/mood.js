import { html, useEffect, useState } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { Print, Who, run } from '../ui.js';
import { addDays, fmtDay, toDay, weekStart } from '../dates.js';

// Aktuelle Zeit, die an Mitternacht, beim Zurückkehren in die App und zu den Zeitpunkten in `at` (ms) neu rendert.
export function useNow(at = []) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    let t;
    const tick = () => { set(Date.now()); plan(); };
    const plan = () => { clearTimeout(t); const n = Date.now();
      t = setTimeout(tick, Math.min(new Date(n).setHours(24, 0, 0, 0), n + 6e4, ...at.filter(x => x > n)) - n + 30); };
    const back = () => { if (!document.hidden) tick(); };
    plan(); document.addEventListener('visibilitychange', back); addEventListener('pageshow', back); addEventListener('focus', back);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', back); removeEventListener('pageshow', back); removeEventListener('focus', back); };
  }, [at.join()]);
  return now;
}
export const useToday = () => toDay(new Date(useNow()));

export const LEVELS = ['', 'mies', 'mau', 'geht so', 'gut', 'großartig'];
export const moodOf = (s, day, id) => id && s.rows('moods').find(m => m.day === day && m.member === id) || null;
// Versatz der beiden Druckplatten: gleiche Stimmung = deckungsgleich
export const plateOffset = (a, b) => a && b ? [0, 4, 8, 12, 16][Math.abs(a.level - b.level)] : 3;

// Eine Scheibe am Horizont. Je besser die Laune, desto höher steht sie.
export const discY = l => 58 - l * 9;
export const MoodMark = ({ level, ink = '', w = 52 }) => html`<svg class=${'e-mark ' + ink} viewBox="0 0 60 62" width=${w} aria-hidden="true">
  <circle cx="30" cy=${discY(level)} r="11.5" /><path d="M0 31H60" /></svg>`;

export function MoodPicker({ day }) {
  const s = useStore(), mine = moodOf(s, day, s.userId), [busy, setBusy] = useState(0);
  const pick = async level => { setBusy(level); await run(() => s.upsert('moods', { day, member: s.userId, level, word: mine?.word || '' })); setBusy(0); };
  const cur = busy || mine?.level;
  return html`<fieldset class=${'e-pick ' + (s.me?.ink || '')}><legend class="vh">Deine Stimmung</legend>
    ${[1, 2, 3, 4, 5].map(l => html`<label key=${l}><input type="radio" name="mood" checked=${cur === l} onChange=${() => pick(l)} />
      <${MoodMark} level=${l} w="100%" /><span>${LEVELS[l]}</span></label>`)}</fieldset>`;
}
export const MoodLine = ({ member, mood, me }) => html`<li class="e-moodline">
  <${MoodMark} level=${mood.level} ink=${member.ink} w=${64} />
  <p><strong>${me ? 'Dir' : member.name}</strong> geht es <b>${mood.level === 3 ? 'so lala' : LEVELS[mood.level]}</b>${mood.word && html`<br /><q>${mood.word}</q>`}</p></li>`;

function Word({ mine, day }) {
  const s = useStore(), [v, set] = useState(mine.word || ''), [busy, setBusy] = useState(false), dirty = v.trim() !== (mine.word || '');
  const save = async e => { e.preventDefault(); if (!dirty) return; setBusy(true);
    await run(() => s.upsert('moods', { day, member: s.userId, level: mine.level, word: v.trim() }), 'Notiert.'); setBusy(false); };
  return html`<form class="e-word" onSubmit=${save}><label class="field"><span>Ein Wort dazu, wenn du magst</span>
    <input value=${v} maxlength="40" enterkeyhint="done" autocomplete="off" placeholder="zum Beispiel: ausgeschlafen" onInput=${e => set(e.target.value)} /></label>
    <button class="btn" disabled=${!dirty || busy}>Merken</button></form>`;
}

const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
function Week({ start, today, blue, orange, get }) {
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(start, i)), X = i => 25 + i * 50, Y = l => 116 - l * 17;
  const say = d => { const p = [blue, orange].filter(Boolean).map(m => [m, get(d, m.id)]).filter(x => x[1]);
    return p.length ? `${fmtDay(d, { weekday: 'long' })}: ${p.map(([m, x]) => `${m.name} ${LEVELS[x.level]}${x.word ? ` (${x.word})` : ''}`).join(', ')}` : ''; };
  const text = days.map(say).filter(Boolean).join('. ');
  return html`<figure class="e-week"><figcaption>${fmtDay(start, { day: 'numeric', month: 'long' })} bis ${fmtDay(days[6], { day: 'numeric', month: 'long' })}</figcaption>
    <svg viewBox="0 0 350 140" role="img" aria-label=${text || 'Keine Einträge'}>
      <path class="hz" d="M0 65H350" />
      ${days.map((d, i) => { const a = blue && get(d, blue.id), b = orange && get(d, orange.id), same = a && b && a.level === b.level;
        const up = a && b && a.level > b.level;
        return html`<g key=${d}>
          ${a && html`<circle class="b" cx=${X(i)} cy=${Y(a.level)} r="16.5" />`}${b && html`<circle class="o" cx=${X(i)} cy=${Y(b.level)} r="16.5" />`}
          ${!a && !b && d <= today && html`<path class="no" d=${`M${X(i) - 4} 65h8`} />`}
          ${same ? html`<text class="lt" x=${X(i)} y=${Y(a.level) + 4.5}>${[...blue.name][0]}${[...orange.name][0]}</text>` : html`
            ${a && html`<text class="lt" x=${X(i)} y=${Y(a.level) + 4.5 + (b ? up ? -6 : 6 : 0)}>${[...blue.name][0]}</text>`}
            ${b && html`<text x=${X(i)} y=${Y(b.level) + 4.5 + (a ? up ? 6 : -6 : 0)}>${[...orange.name][0]}</text>`}`}
          <text class=${'dow' + (d === today ? ' now' : '')} x=${X(i)} y="136">${DOW[i]}</text></g>`; })}
    </svg></figure>`;
}

export function Mood() {
  const s = useStore(), today = useToday(), mine = moodOf(s, today, s.userId), theirs = moodOf(s, today, s.partner?.id);
  const [weeks, setWeeks] = useState(4), all = s.rows('moods'), first = all.reduce((a, m) => m.day < a ? m.day : a, today);
  const map = new Map(all.map(m => [m.day + m.member, m])), get = (d, id) => map.get(d + id);
  const total = Math.floor((Date.parse(weekStart(today)) - Date.parse(weekStart(first))) / 6048e5) + 1;
  const starts = Array.from({ length: Math.min(weeks, total) }, (_, i) => addDays(weekStart(today), -7 * i));
  const worded = all.filter(m => m.word && m.day < today).sort((a, b) => a.day < b.day ? 1 : -1).slice(0, 12);
  const off = plateOffset(mine, theirs), diff = mine && theirs && Math.abs(mine.level - theirs.level);
  return html`<div class="page e-mood"><header><h1>Stimmung</h1></header>
    <h2>${mine ? 'So geht es dir heute' : 'Wie geht es dir heute?'}</h2>
    <${MoodPicker} day=${today} />
    ${mine && html`<${Word} key=${today} mine=${mine} day=${today} />`}
    ${s.partner && html`<ul class="e-pair">${theirs ? html`<${MoodLine} member=${s.partner} mood=${theirs} />`
      : html`<li class="soft">${s.partner.name} hat heute noch nichts eingetragen.</li>`}</ul>`}
    <section class="e-plates"><${Print} off=${off * .7} class="num">2<//>
      <p>Eure große Zahl auf der ersten Seite wird mit zwei Farben gedruckt, eine für jeden. ${diff === 0 ? 'Heute seid ihr gleich gestimmt, deshalb liegen sie genau übereinander.'
        : diff ? 'Seid ihr verschieden gestimmt, verrutschen die Farben. Heute liegt ihr ' + ['', 'ein kleines Stück', 'ein Stück', 'ziemlich weit', 'so weit es geht'][diff] + ' auseinander.'
        : 'Seid ihr gleich gestimmt, liegen die Farben genau übereinander. Je weiter ihr auseinanderliegt, desto mehr verrutschen sie.'}</p></section>
    <section><h2>Die letzten Wochen</h2>
      <p class="e-legend">${[s.member('blue'), s.member('orange')].filter(Boolean).map(m => html`<span key=${m.id}><${Who} member=${m} /> ${m.name}</span>`)}<span class="soft">Oben gut, unten mies.</span></p>
      <div class="e-weeks">${starts.map(w => html`<${Week} key=${w} start=${w} today=${today} blue=${s.member('blue')} orange=${s.member('orange')} get=${get} />`)}</div>
      ${total > weeks && html`<p><button class="btn plain" onClick=${() => setWeeks(weeks + 8)}>Ältere Wochen zeigen</button></p>`}</section>
    ${worded.length > 0 && html`<section><h2>In euren Worten</h2><ul class="e-words">${worded.map(m => { const p = s.member(m.member); return p && html`<li key=${m.day + m.member}>
      <span class="soft">${fmtDay(m.day, { day: 'numeric', month: 'short' })}</span><${Who} member=${p} /><span><q>${m.word}</q></span></li>`; })}</ul></section>`}
  </div>`;
}
