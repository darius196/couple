// w = wo, low = kostet wenig oder nichts
const Z = 'zuhause', D = 'draussen', U = 'unterwegs';
export const WHERE = [[Z, 'Zuhause'], [D, 'Draußen'], [U, 'Unterwegs']];
export const IDEAS = [
  [Z, 1, 'Pizza mit verbundenen Augen belegen'], [Z, 1, 'Matratze ins Wohnzimmer ziehen und einen Filmabend machen'], [Z, 1, 'Jeder kocht den Lieblingsteller des anderen aus der Kindheit'],
  [Z, 0, 'Blind Tasting mit fünf Schokoladen'], [Z, 1, 'Euch gegenseitig porträtieren, zehn Minuten, ohne abzusetzen'], [Z, 1, 'Die Playlist zu eurem ersten Monat zusammenstellen'],
  [Z, 0, 'Sushi rollen, bis eine Rolle hält'], [Z, 1, 'Ein altes Brettspiel mit neuen Hausregeln spielen'], [Z, 1, 'Briefe an euch selbst in fünf Jahren schreiben'],
  [Z, 0, 'Fondue mit allem, was der Kühlschrank hergibt'], [Z, 1, 'Handyfotos vom letzten Jahr durchsehen und zwölf drucken lassen'], [Z, 0, 'Ein Puzzle mit 1.000 Teilen anfangen und eine Platte auflegen'],
  [Z, 1, 'Einen Tanz aus einem Video lernen und einmal fehlerfrei schaffen'], [Z, 1, 'Zimt­schnecken backen, wenn draußen noch alles dunkel ist'], [Z, 0, 'Cocktails mixen und nach euch benennen'],
  [Z, 1, 'Ein Zimmer komplett umstellen'], [Z, 1, 'Quizabend: zwanzig Fragen über den anderen'], [Z, 1, 'Ein Fort aus Decken bauen und darin schlafen'],
  [Z, 0, 'Ramen kochen, mit Ei, das genau sechs Minuten hatte'], [Z, 1, 'Euch abwechselnd das erste Kapitel eines Buchs vorlesen'], [Z, 0, 'Linoldruck ausprobieren und Postkarten verschicken'], [Z, 1, 'Fußbad, Tee und kein Handy bis zum Schlafengehen'],
  [D, 1, 'Sonnenaufgang vom höchsten Punkt der Stadt ansehen'], [D, 1, 'Mit Thermoskanne am Bahndamm Züge gucken'], [D, 1, 'Sternschnuppen zählen, weit weg von jeder Laterne'],
  [D, 0, 'Ein Tretboot leihen und in der Mitte vom See anhalten'], [D, 1, 'Eine Buslinie bis zur Endstation fahren und zurücklaufen'], [D, 1, 'Beeren oder Äpfel selbst pflücken und Marmelade kochen'],
  [D, 1, 'Picknick im Regen unter einer Brücke'], [D, 0, 'Bouldern an einer Wand im Freien'], [D, 1, 'Steine übers Wasser springen lassen, beste Serie gewinnt'],
  [D, 0, 'Eine Nacht zelten, notfalls im Garten von Freunden'], [D, 1, 'Drachen steigen lassen'], [D, 1, 'An jeder Kreuzung eine Münze werfen und schauen, wo ihr landet'],
  [D, 0, 'Kanufahren und am Ufer Würstchen grillen'], [D, 1, 'Nach Feierabend noch in den See springen'], [D, 1, 'Pilze suchen und nur die mitnehmen, die ihr sicher kennt'],
  [D, 1, 'Eine Bank finden, die ab jetzt eure Bank ist'], [D, 1, 'Schlitten ausleihen und den steilsten Hügel nehmen'], [D, 1, 'Nachtspaziergang durch das Viertel, in dem ihr nie seid'],
  [D, 0, 'Minigolf, Verlierer zahlt das Eis'], [D, 1, 'Tischtennis im Park, bis das Licht ausgeht'], [D, 0, 'Mit Rädern zum nächsten Hofladen und dort frühstücken'], [D, 1, 'Zehn verschiedene Vögel erkennen'],
  [U, 1, 'In den nächsten Regionalzug steigen und nach einer Stunde aussteigen'], [U, 0, 'Spätvorstellung im kleinsten Kino der Stadt'], [U, 1, 'Flohmarkt mit fünf Euro: Geschenk für den anderen finden'],
  [U, 0, 'Einen Töpferkurs machen und die Tassen benutzen, egal wie schief'], [U, 0, 'Drei Gänge in drei Lokalen essen'], [U, 1, 'Im Museum für jedes Bild einen neuen Titel erfinden'],
  [U, 0, 'Karaoke in einer Kabine nur für zwei'], [U, 0, 'Eine Nacht im Hotel in der eigenen Stadt'], [U, 1, 'In der Bibliothek ein Buch für den anderen aussuchen'],
  [U, 0, 'In die Therme, wenn es draußen friert'], [U, 1, 'Durch einen Supermarkt aus einem anderen Land gehen und drei Rätsel kaufen'], [U, 0, 'Ein Konzert von einer Band, die ihr beide nicht kennt'],
  [U, 0, 'Bowling mit der falschen Hand'], [U, 1, 'Passfotos im Automaten machen, vier Bilder, vier Grimassen'], [U, 0, 'Ins Theater auf die billigsten Plätze, danach Pommes'],
  [U, 0, 'Einen Tagesausflug, bei dem nur einer das Ziel kennt'], [U, 1, 'Eine offene Probe oder Lesung besuchen'], [U, 0, 'Planetarium und danach etwas Warmes trinken'],
  [U, 0, 'Den Ort vom ersten Date noch mal besuchen und dasselbe bestellen'], [U, 1, 'Zu Ikea fahren und eine Wohnung einrichten, ohne etwas zu kaufen'], [U, 0, 'Sonntags Frühstück am Bahnhof, als würdet ihr gleich verreisen'], [U, 0, 'Tanzkurs für einen Abend, Salsa oder Standard'],
].map(([w, low, t]) => ({ w, low: !!low, title: t.replace(/\u00ad/g, '') }));
export const filterIdeas = (where, low) => IDEAS.filter(i => (!where || i.w === where) && (!low || i.low));
// Zieht etwas, das noch nicht dran war. Sind alle durch, geht es von vorn los, nur nie zweimal dasselbe hintereinander.
export function drawIdea(pool, seen = [], rnd = Math.random) {
  if (!pool.length) return null;
  const last = seen[seen.length - 1], fresh = pool.filter(i => !seen.includes(i.title)), rest = pool.filter(i => i.title !== last);
  const from = fresh.length ? fresh : rest.length ? rest : pool;
  return from[Math.min(from.length - 1, Math.floor(rnd() * from.length))];
}
