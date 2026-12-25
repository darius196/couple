import { addDays, addMonths, toDay } from './dates.js';
const WEEKS = [10, 25, 50, 75];
export function milestones(start, until) {
  const out = new Map(), put = (day, label) => { if (day <= until && !out.has(day)) out.set(day, label); };
  for (let y = 1; y <= 80; y++) put(addMonths(start, y * 12), y === 1 ? '1 Jahr' : `${y} Jahre`);
  put(addMonths(start, 6), '6 Monate');
  for (const m of [1, 2, 3, 9, 18]) put(addMonths(start, m), m === 1 ? '1 Monat' : `${m} Monate`);
  for (let d = 100; d <= 29200; d += d < 1000 ? 100 : 500) put(addDays(start, d), `${d} Tage`);
  for (const w of WEEKS) put(addDays(start, w * 7), `${w} Wochen`);
  for (let w = 100; w <= 4200; w += 50) put(addDays(start, w * 7), `${w} Wochen`);
  return [...out].map(([day, label]) => ({ day, label })).sort((a, b) => a.day < b.day ? -1 : 1);
}
export function milestoneState(start, today = toDay()) {
  const all = milestones(start, addDays(today, 800));
  return { today: all.find(m => m.day === today) || null, next: all.find(m => m.day > today) || null,
    reached: all.filter(m => m.day <= today).reverse() };
}
