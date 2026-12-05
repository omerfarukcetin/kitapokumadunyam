// Hesaplamalar: sayfa toplamları, seriler, kariyer seviyeleri, rozetler.
import { today, addDays } from './store.js';

export const live = (map) => Object.values(map || {}).filter((x) => !x.deleted);

export function bookList(s) {
  return live(s.books).map((b) => {
    const entries = live(b.entries).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const read = entries.reduce((n, e) => n + e.pages, 0);
    return { ...b, entryList: entries, read, done: !!b.completedDate };
  });
}

export function pagesByDay(s) {
  const map = {};
  for (const b of bookList(s)) for (const e of b.entryList) map[e.date] = (map[e.date] || 0) + e.pages;
  return map;
}

export function versesByDay(s) {
  const map = {};
  for (const q of live(s.quran)) map[q.date] = (map[q.date] || 0) + q.verses;
  return map;
}

// Bugün ya da dün biten ardışık gün sayısı
export function streak(dayMap, min = 1) {
  let d = today();
  if (!((dayMap[d] || 0) >= min)) d = addDays(d, -1);
  let n = 0;
  while ((dayMap[d] || 0) >= min) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function bestStreak(dayMap) {
  const days = Object.keys(dayMap).filter((k) => dayMap[k] > 0).sort();
  let best = 0, cur = 0, prev = null;
  for (const d of days) {
    cur = prev && addDays(prev, 1) === d ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = d;
  }
  return best;
}

export function weekStart(d = today()) {
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(y, m - 1, day);
  const dow = (dt.getDay() + 6) % 7; // Pazartesi = 0
  return addDays(d, -dow);
}

export function summary(s) {
  const books = bookList(s);
  const pbd = pagesByDay(s);
  const vbd = versesByDay(s);
  const t = today();
  const ws = weekStart(t);
  const totalPages = books.reduce((n, b) => n + b.read, 0);
  const finished = books.filter((b) => b.done);
  return {
    books,
    reading: books.filter((b) => !b.done).sort((a, b) => (b.entryList.at(-1)?.date || b.createdAt).localeCompare(a.entryList.at(-1)?.date || a.createdAt)),
    finished: finished.sort((a, b) => b.completedDate.localeCompare(a.completedDate)),
    totalPages,
    pagesToday: pbd[t] || 0,
    pagesByDay: pbd,
    readStreak: streak(pbd),
    bestReadStreak: bestStreak(pbd),
    goalsThisWeek: finished.filter((b) => b.completedDate >= ws && b.completedDate <= t).length,
    versesToday: vbd[t] || 0,
    versesByDay: vbd,
    totalVerses: Object.values(vbd).reduce((a, b) => a + b, 0),
    quranStreak: streak(vbd),
    focusCount: live(s.focus).length,
  };
}

/* ---------- Futbol kariyeri ---------- */
export const LEVELS = [
  { at: 0, name: 'Mahalle maçı', icon: '🏘️' },
  { at: 100, name: 'Okul takımı', icon: '🏫' },
  { at: 250, name: 'Altyapı', icon: '🧒' },
  { at: 500, name: 'Amatör lig', icon: '🥾' },
  { at: 800, name: '2. Lig', icon: '🥉' },
  { at: 1200, name: '1. Lig', icon: '🥈' },
  { at: 1700, name: 'Süper Lig', icon: '🥇' },
  { at: 2400, name: 'Avrupa kupaları', icon: '🌍' },
  { at: 3300, name: 'Milli takım', icon: '🇹🇷' },
  { at: 4500, name: 'Dünya Kupası', icon: '🏆' },
  { at: 6000, name: 'Efsane', icon: '👑' },
];

export function level(pages) {
  let i = 0;
  while (i + 1 < LEVELS.length && pages >= LEVELS[i + 1].at) i++;
  const cur = LEVELS[i];
  const next = LEVELS[i + 1] || null;
  const pct = next ? (pages - cur.at) / (next.at - cur.at) : 1;
  return { index: i, ...cur, next, pct, left: next ? next.at - pages : 0 };
}

/* ---------- Rozetler ---------- */
export function badges(s, sum) {
  const authors = {};
  sum.finished.forEach((b) => (authors[b.author.trim().toLocaleLowerCase('tr')] = (authors[b.author.trim().toLocaleLowerCase('tr')] || 0) + 1));
  const maxAuthor = Math.max(0, ...Object.values(authors));
  const biggestDay = Math.max(0, ...Object.values(sum.pagesByDay));
  const thick = sum.finished.some((b) => b.pages >= 90);
  const reread = sum.finished.some((b) => (b.readingNumber || 1) > 1);
  const noted = sum.finished.filter((b) => (b.note || '').trim()).length;
  const allTasksDay = Object.entries(s.taskDays || {}).some(([day, m]) => {
    const active = Object.values(s.tasks).filter((t) => !t.deleted && (!t.createdOn || t.createdOn <= day) && (!t.archivedOn || t.archivedOn > day));
    return active.length > 0 && active.every((t) => m[t.id]?.v);
  });
  const list = [
    { id: 'first', icon: '⚽', name: 'İlk gol', desc: 'İlk kitabını bitir', got: sum.finished.length >= 1 },
    { id: 'hat', icon: '🎩', name: 'Hat-trick', desc: '3 kitap bitir', got: sum.finished.length >= 3 },
    { id: 'ten', icon: '🔟', name: 'Golcü', desc: '10 kitap bitir', got: sum.finished.length >= 10 },
    { id: 'tf', icon: '⭐', name: 'Gol kralı', desc: '25 kitap bitir', got: sum.finished.length >= 25 },
    { id: 'fifty', icon: '🌟', name: 'Yıldız', desc: '50 kitap bitir', got: sum.finished.length >= 50 },
    { id: 'hundred', icon: '💯', name: 'Asırlık', desc: '100 kitap bitir', got: sum.finished.length >= 100 },
    { id: 'p500', icon: '🧱', name: 'Temel atıldı', desc: '500 sayfa oku', got: sum.totalPages >= 500 },
    { id: 'p1000', icon: '🏟️', name: 'Bin blok', desc: '1000 sayfa oku', got: sum.totalPages >= 1000 },
    { id: 'p2500', icon: '🏗️', name: 'Stadyum ustası', desc: '2500 sayfa oku', got: sum.totalPages >= 2500 },
    { id: 's3', icon: '🔥', name: 'Isınma turu', desc: '3 gün üst üste oku', got: sum.bestReadStreak >= 3 },
    { id: 's7', icon: '📅', name: 'Haftanın oyuncusu', desc: '7 gün üst üste oku', got: sum.bestReadStreak >= 7 },
    { id: 's30', icon: '🗓️', name: 'Ayın oyuncusu', desc: '30 gün üst üste oku', got: sum.bestReadStreak >= 30 },
    { id: 'big', icon: '🚀', name: 'Uzun pas', desc: 'Bir günde 40 sayfa oku', got: biggestDay >= 40 },
    { id: 'thick', icon: '📚', name: 'Kalın kitap', desc: '90 sayfalık bir kitap bitir', got: thick },
    { id: 'reread', icon: '🔁', name: 'Rövanş', desc: 'Bir kitabı ikinci kez oku', got: reread },
    { id: 'series', icon: '🧩', name: 'Seri takipçisi', desc: 'Aynı yazardan 5 kitap bitir', got: maxAuthor >= 5 },
    { id: 'note', icon: '✏️', name: 'Maç yorumcusu', desc: '3 kitaba not yaz', got: noted >= 3 },
    { id: 'quran', icon: '🌙', name: 'Nur', desc: 'İlk ayetini kaydet', got: sum.totalVerses >= 1 },
    { id: 'quran100', icon: '✨', name: 'Yüz ayet', desc: '100 ayet oku', got: sum.totalVerses >= 100 },
    { id: 'tasks', icon: '✅', name: 'Kaptan', desc: 'Bir günün bütün görevlerini yap', got: allTasksDay },
    { id: 'focus', icon: '⏱️', name: 'Odak', desc: '5 odak antrenmanı tamamla', got: sum.focusCount >= 5 },
  ];
  return list;
}
