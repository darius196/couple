import { html, render, useEffect, useState } from '../vendor/preact.js';
import { createStore, StoreCtx, useStore } from './store.js';
import { toDay } from './dates.js';
import { Toaster } from './ui.js';
import { Gate } from './screens/gate.js';
import { Today } from './screens/today.js';
import { Board } from './screens/board.js';
import { Gym } from './screens/gym.js';
import { Letters } from './screens/letters.js';
import { More } from './screens/more.js';
import { Notes } from './screens/notes.js';
import { DateNight } from './screens/datenight.js';
import { Countdowns } from './screens/countdowns.js';
import { Questions } from './screens/questions.js';
import { Mood } from './screens/mood.js';
import { Romanian, romanNews } from './screens/romanian.js';
import { Settings } from './screens/settings.js';

const ROUTES = { heute: Today, pinnwand: Board, gym: Gym, briefe: Letters, mehr: More, notizen: Notes, dates: DateNight,
  countdowns: Countdowns, fragen: Questions, stimmung: Mood, rumaenisch: Romanian, einstellungen: Settings };
const TABS = [['heute', 'Heute'], ['pinnwand', 'Pinnwand'], ['gym', 'Gym'], ['briefe', 'Briefe'], ['mehr', 'Mehr']];
const route = () => { const r = location.hash.replace(/^#\/?/, '').split('/')[0]; return ROUTES[r] ? r : 'heute'; };

function Shell() {
  const s = useStore(), [r, set] = useState(route);
  useEffect(() => { const f = () => { set(route()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const Page = ROUTES[r], tab = TABS.some(([k]) => k === r) ? r : 'mehr', now = Date.now();
  const dots = { gym: s.rows('gym').some(g => g.status === 'proposed' && g.proposed_by !== s.userId && Date.parse(g.starts_at) > now),
    briefe: s.rows('letters').some(l => l.to_id === s.userId && !l.opened_at && l.open_at && Date.parse(l.open_at) <= now), mehr: !!romanNews(s, toDay()).hot };
  return html`<main><${Page} /></main><nav class="tabs" aria-label="Bereiche"><ul>${TABS.map(([k, l]) => html`<li key=${k}>
    <a href=${'#/' + k} aria-current=${k === tab ? 'page' : undefined}>${l}${dots[k] && html`<span class="dot"><span class="vh">Neu</span></span>`}</a></li>`)}</ul></nav>`;
}
function App({ backend }) {
  const [store, setStore] = useState(null), [state, setState] = useState('load');
  const [n, again] = useState(0);
  useEffect(() => {
    let stop, dead = false;
    (async () => {
      setState('load');
      try {
        const id = await backend.session(); if (dead) return;
        if (!id) return setState('gate');
        const s = createStore(backend, id); stop = await s.start();
        if (dead) return stop();
        setStore(s); setState('in');
      } catch (e) { if (!dead) setState('error'); }
    })();
    return () => { dead = true; stop?.(); };
  }, [n]);
  useEffect(() => { backend.onAuth(() => again(x => x + 1)); }, []);
  return html`${state === 'load' ? html`<main class="page" aria-busy="true"><p class="soft">Lädt …</p></main>`
    : state === 'gate' ? html`<${Gate} backend=${backend} onDone=${() => again(x => x + 1)} />`
    : state === 'error' ? html`<main class="page stack"><h1>Keine Verbindung</h1><p>Eure Daten sind sicher, nur gerade nicht erreichbar.</p><p><button class="btn main" onClick=${() => again(x => x + 1)}>Noch mal versuchen</button></p></main>`
    : html`<${StoreCtx.Provider} value=${store}><${Shell} /><//>`}<${Toaster} />`;
}
const demo = new URLSearchParams(location.search).get('demo');
const backend = demo ? (await import('./backend-demo.js')).createDemo(demo)
  : (await import('./backend-github.js')).createGithub();
render(html`<${App} backend=${backend} />`, document.getElementById('app'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js');
