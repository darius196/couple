import { html } from '../../vendor/preact.js';
import { useStore } from '../store.js';
import { fmtWhen, inDays, toDay } from '../dates.js';
import { LEVELS, moodOf, useNow } from './mood.js';
import { answersOf } from './questions.js';
import { romanNews } from './romanian.js';
import { upcoming } from './countdowns.js';

export function More() {
  const s = useStore(), now = useNow(), today = toDay(new Date(now)), name = s.partner?.name;
  const note = s.rows('notes').sort((a, b) => (a.edited_at || a.updated_at) < (b.edited_at || b.updated_at) ? 1 : -1)[0];
  const dates = s.rows('dates'), date = dates.filter(d => d.status === 'planned' && d.at && Date.parse(d.at) + 108e5 > now).sort((a, b) => a.at < b.at ? -1 : 1)[0], ideas = dates.filter(d => d.status === 'idea').length;
  const c = upcoming(s, today)[0], q = answersOf(s, today), a = moodOf(s, today, s.userId), b = moodOf(s, today, s.partner?.id);
  const items = [
    ['notizen', 'Notizen', note ? `Zuletzt: ${note.title || note.body.split('\n')[0]}` : 'Einkaufszettel, Ideen, alles für euch beide'],
    ['rumaenisch', 'Rumänisch', romanNews(s, today).line],
    ['dates', 'Date Nights', date ? `${date.title}, ${fmtWhen(date.at)}` : ideas ? `${ideas === 1 ? 'Eine Idee wartet' : ideas + ' Ideen warten'} auf einen Termin` : 'Noch nichts geplant'],
    ['countdowns', 'Countdowns', c ? `${c.title} ${inDays(c.next, today)}` : 'Urlaub, Geburtstage, Jahrestage'],
    ['fragen', 'Fragen und Archiv', q.mine ? q.theirs ? 'Heute habt ihr beide geantwortet' : 'Deine Antwort für heute steht' : q.theyDid ? `${name} hat heute schon geantwortet` : 'Die Frage von heute ist noch offen'],
    ['stimmung', 'Stimmung', [a && `Du: ${LEVELS[a.level]}`, b && `${name}: ${LEVELS[b.level]}`].filter(Boolean).join(', ') || 'Heute noch nichts eingetragen'],
    ['einstellungen', 'Einstellungen', 'Name, Anfangsdatum, Kalender, Schlüssel'],
  ];
  return html`<div class="page e-more"><header><h1>Mehr</h1></header><ul>${items.map(([r, t, l]) => html`<li key=${r}><a href=${'#/' + r}><strong>${t}</strong><span>${l}</span></a></li>`)}</ul></div>`;
}
