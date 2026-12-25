# DUO: Bauplan

Die App hieß anfangs bby. Interne Kennungen (`bby1.`, `bby-key`, `bby-state`, `bby-data`, UID `@bby`) bleiben, damit Schlüssel, Daten und Termine gültig bleiben.

Private Web-App für genau zwei Menschen. Statisch auf GitHub Pages (Unterpfad `/couple/`, daher NUR relative Pfade),
Daten Ende-zu-Ende-verschlüsselt in einem privaten GitHub-Repo (kein Server, kein Supabase). Login nur mit persönlichem Schlüssel. Kein Build-Schritt: ES-Module, Preact + htm aus `vendor/preact.js`. UI-Sprache: Deutsch, per Du, mit
echten Umlauten. Zeitzone Europe/Berlin. Hauptgerät: iPhone als Home-Bildschirm-App (390x844), muss auch am Desktop gut sein.

## Gestaltung (verbindlich): Zwei-Farben-Druck in Rosé und Pastell
Jede Person ist eine Druckfarbe: `--blue` (Pastellblau) oder `--rose` (Datenwert heißt weiter 'orange'). Übereinander
gedruckt (mix-blend-mode: multiply) ergeben sie ein Pflaumenlila = gemeinsam. Text ist `--ink` (dunkle Beere), auch auf
Blau und Rosé. Papier ist hellrosa, Linien `--edge`, Ecken `--r`. `--cloth` (Vichy-Karo) ist die Tischdecke hinter der
großen Zahl und die Fläche der Pinnwand, sonst nirgends. Farbe steht für Personen, immer zusätzlich Name/Initiale zeigen.
`--yellow` ist nur Papier (Zettel). Blau und Rosé nie als Textfarbe.
- Schrift: Bagel Fat One (`--display`) nur für große Zahlen und Seitentitel. Alles andere Familjen Grotesk.
- Papier flach, keine Verläufe, keine Glas-Effekte, keine weichen Schlagschatten, keine runden Karten-Raster, keine Emojis,
  keine Icons in Kreisen, keine farbigen Seitenstreifen an Karten, keine VERSALIEN-Minilabels über Überschriften,
  keine Mittelpunkt-Trenner-Ketten, keine Pfeile in Buttontexten, keine Gedankenstriche in Texten.
- Struktur durch Weißraum, Größe und 1.5px-Linien in Ink. Jede Seite bekommt eine eigene Form, die aus ihrem Gegenstand kommt
  (Pinnwand = Zettel mit Nadeln, Briefe = Umschläge, Gym = Wochenblatt, Date Night = Kinokarten-Abriss, Countdown = Abreißkalender).
- Texte kurz, konkret, warm, nicht kitschig. Button sagt, was passiert ("Brief versiegeln"). Leere Zustände sagen, was man tun kann.
- Bewegung nur als Antwort auf eine Handlung (Zettel ablegen, Brief öffnen); `prefers-reduced-motion` beachten.
- Tippziele min. 44px, Eingabefelder 16px+ (sonst zoomt iOS), sichtbarer Fokus, alles per Tastatur bedienbar.

## Daten (Tabellen, snake_case)
`id` ist uuid, `created_at` timestamptz. Tage sind 'YYYY-MM-DD'-Strings, Zeitpunkte ISO.
- members: id = 'blue'|'orange' (gleich der Tinte), name, ink 'blue'|'orange', created_at. Maximal 2.
- couple: id=1, start_date (date|null), calendar_url (string|null), gist_id, calendar_split (Abos je Person angelegt)
- goals: title, detail, category ('wir'|'reisen'|'fitness'|'geld'|'zuhause'|'lernen'), year (int|null = ohne Jahr/irgendwann),
  deadline (date|null), progress 0..100, done_at (ts|null), owner (member id|null = beide), x,y (0..1 Position auf Pinnwand), created_by
- folders: name, created_by. Ordner für Notizen, für beide gleich.
- notes: title, body, folder (folder id|null), pinned bool, created_by, updated_at, edited_at (letzte Textänderung), rev/parent (Fassung und ihr Vorgänger, zum Zusammenführen).
  "# " am Zeilenanfang = Zwischentitel, "- " = Liste. Beide sehen und bearbeiten alles. Zeilen "[ ] "/"[x] " sind abhakbar.
- answers: day, member, body, question (Text der Frage, mit {x} für den Namen). PK (day, member). Antwort des Partners ist erst lesbar, wenn man selbst geantwortet hat (das Backend filtert in list('answers')).
- answer_marks: day, member. Zeigt nur, DASS geantwortet wurde. Vom Backend abgeleitet.
- moods: day, member, level 1..5, word (kurz, optional), updated_at. PK (day, member).
- letters: from_id, to_id, title, open_at (ts|null), hint (text|null, "Öffne, wenn ..."), opened_at. Ohne Text! Bei hint ist open_at null.
- letter_bodies: letter_id, body. Nur Verfasser liest direkt. Empfänger nur über store.openLetter(id) (Backend prüft open_at).
- dates: title, place, at (ts|null), status 'idea'|'planned'|'done', note, created_by
- countdowns: title, day (date), kind 'urlaub'|'jahrestag'|'geburtstag'|'anderes', yearly bool, created_by
- gym: starts_at (ts), minutes, owner (member id | null = zusammen; eigenes Training braucht keine Zusage), focus, place, note, status 'proposed'|'confirmed'|'declined'|'cancelled', proposed_by, updated_at.
  Annehmen setzt confirmed. Gegenvorschlag ändert starts_at usw. und setzt proposed_by = ich, status = proposed.
- ro_phrases: ro, de, hint, created_by. Eigene Sätze. Die mitgelieferten stehen in js/romanian.js, Kennung "Lektion.Platz" (nur anhängen, nie umsortieren).
- ro_cards: id = Satz-Kennung, due, ivl (Tage), ease, reps, lapses, first, last (Tage), at. Lernstand, geplant von grade() und plan().
- ro_takes: kind 'satz'|'frei'|'vorbild', phrase (Kennung|null), prompt, audio (Kennung der Aufnahme), secs, created_by; Antwort: verdict 'passt'|'fast'|'nochmal'|null, note, reply_audio, reviewed_at, seen_at.
- couple.ro_learner: wer Rumänisch lernt.

## Rumänisch-Trainer
Sprechen zuerst: Deutsch lesen, laut sagen, dann erst auflösen (aktives Abrufen), Wiederholung mit wachsendem Abstand, neue Sätze in derselben
Sitzung noch einmal aus dem Kopf, freies Sprechen in drei kürzer werdenden Runden. "Fast"/"Noch mal" holt den Satz sofort zurück.
Keine automatische Bewertung: Spracherkennung geht in iPhone-Home-Bildschirm-Apps nicht. Vorbild ist die Aufnahme des Partners, sonst die Gerätestimme.
Aufnahmen: Datei `a/<blue|orange>/<uuid>` auf dem Branch `audio` im Daten-Repo, AES-256-GCM wie die Tabellen, Inhalt = Länge des Typs, Typ, Ton.
Eigener Branch, damit der ständig abgefragte Baum klein bleibt. Hochgeladen wird nur, was abgeschickt wird.

## Store (js/store.js)
`useStore()` -> store mit: `me` (member), `partner` (member|null), `couple`, `rows(table)` (Array), `insert(table,row)`,
`update(table,idOrKey,patch)`, `upsert(table,row)`, `remove(table,id)`, `createLetter({title,body,open_at,hint})`,
`openLetter(id)` -> body, `letterBody(id)` (eigener), `member(id)`. Alle Mutationen sind async und werfen Error mit deutscher
Meldung. Komponenten nutzen `run(asyncFn)` aus ui.js, das Fehler als Toast zeigt und true/false liefert. Änderungen von beiden
Geräten kommen live; Komponenten rendern automatisch neu.
Backends (`js/backend-demo.js`, `js/backend-github.js`) exportieren dieselbe Schnittstelle, siehe Kopf von backend-demo.js.
Demo: `?demo=blue` und `?demo=orange` in zwei Tabs. Ohne `demo` läuft das GitHub-Backend.

## GitHub-Backend
- Schlüssel: `bby1.` + base64url(JSON {v:1, r:"owner/repo", t:Token, k:32-Byte-Datenschlüssel base64url, m:"blue"|"orange"}).
  Zwei Schlüssel, gleicher Token und Datenschlüssel, verschiedenes m. Token: fine-grained PAT, NUR Repo bby-data, contents:write,
  optional gists:write fürs Kalender-Abo. Liegt nach Login in localStorage `bby-key`. Nie in URL, Log oder Fehlermeldung.
- Dateien: `d/<blue|orange>/<table>` je Person und Tabelle, Inhalt = 12-Byte-IV + AES-256-GCM(gzip(JSON)), AAD = Dateipfad.
  JSON = {rowKey: {t: Zeitstempel, r: row | null (gelöscht)}}. Jede Person schreibt nur eigene Dateien. Lesen = beide mischen,
  höchster t gewinnt (Gleichstand: orange). t = max(Date.now(), höchster gesehener t + 1).
- Lokal zuerst: Schreiben ändert sofort lokalen Stand (localStorage `bby-state`), Datei wird als dirty markiert und nach ~400 ms
  seriell per PUT contents hochgeladen; bei 409/422 neu laden, mischen, erneut (Backoff). Offline: bleibt dirty, später senden.
- Abgleich: GET git/trees/HEAD?recursive=1 mit If-None-Match und cache:'no-store'; 304 kostet kein Limit. Sichtbar alle 4 s,
  versteckt gar nicht, sofort bei visibilitychange/online/focus. Nur geänderte Blobs laden (git/blobs/<sha>, raw). Leeres Repo = 409 = leer.
- 401: Schlüssel ungültig oder widerrufen -> klare Meldung, keine Endlosschleife. 403/429: retry-after beachten.
