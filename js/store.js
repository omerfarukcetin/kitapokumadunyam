// Veri katmanı: durum, kaydetme, birleştirme (iki cihaz arası) ve eski yedekten aktarma.

const KEY = 'kitap-okuma-dunyam-v1';
const listeners = new Set();

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export function today(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return today(new Date(y, m - 1, d + n));
}

const DEFAULT_TASKS = [
  { id: 'teeth-morning', title: 'Sabah dişlerimi fırçaladım', symbol: '🪥' },
  { id: 'teeth-evening', title: 'Akşam dişlerimi fırçaladım', symbol: '🪥' },
  { id: 'tidy-room', title: 'Odamı ve oyuncaklarımı topladım', symbol: '🧺' },
  { id: 'wash-hands', title: 'Yemekten önce ellerimi yıkadım', symbol: '🧼' },
];

export function emptyState() {
  const t = Date.now();
  const tasks = {};
  DEFAULT_TASKS.forEach((x, i) => (tasks[x.id] = { ...x, order: i, createdOn: today(), updatedAt: t }));
  return {
    schema: 1,
    profile: {
      name: '',
      dailyPageGoal: 15,
      dailyVerseGoal: 2,
      weeklyBookGoal: 3,
      kitMain: '#1D4ED8',
      kitAccent: '#FACC15',
      updatedAt: 0,
    },
    books: {},
    quran: {},
    tasks,
    taskDays: {},
    focus: {},
  };
}

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) {
    console.warn('Kayıt okunamadı', e);
  }
  return emptyState();
}

function normalize(s) {
  const base = emptyState();
  return {
    ...base,
    ...s,
    profile: { ...base.profile, ...(s.profile || {}) },
    books: s.books || {},
    quran: s.quran || {},
    tasks: s.tasks || base.tasks,
    taskDays: s.taskDays || {},
    focus: s.focus || {},
  };
}

export const getState = () => state;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Kaydedilemedi', e);
  }
}

// Yerel değişiklik: kaydet, dinleyicileri (ekran + senkron) uyar.
export function update(mutator) {
  const draft = structuredClone(state);
  mutator(draft);
  state = draft;
  persist();
  listeners.forEach((fn) => fn(state, { local: true }));
}

// Buluttan gelen veriyi birleştirip uygula.
export function applyRemote(remote) {
  const merged = merge(state, normalize(remote));
  const changed = JSON.stringify(merged) !== JSON.stringify(state);
  state = merged;
  persist();
  if (changed) listeners.forEach((fn) => fn(state, { local: false }));
  return changed;
}

export function replaceAll(next) {
  state = normalize(next);
  persist();
  listeners.forEach((fn) => fn(state, { local: true }));
}

/* ---------- Birleştirme ----------
   Her kayıt (kitap, okuma girişi, ayet, görev) kendi updatedAt değerini taşır.
   İki cihazdaki kopyalar birleşirken her kayıt için daha yeni olan kazanır.
   Silinen kayıtlar "deleted: true" olarak kalır ki öteki cihaz onu geri getirmesin. */
const newer = (a, b) => ((b?.updatedAt || 0) > (a?.updatedAt || 0) ? b : a);

function mergeMap(a = {}, b = {}, itemMerge) {
  const out = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!a[id]) out[id] = b[id];
    else if (!b[id]) out[id] = a[id];
    else out[id] = itemMerge ? itemMerge(a[id], b[id]) : newer(a[id], b[id]);
  }
  return out;
}

export function merge(a, b) {
  const taskDays = {};
  for (const day of new Set([...Object.keys(a.taskDays || {}), ...Object.keys(b.taskDays || {})])) {
    const da = a.taskDays?.[day] || {};
    const db = b.taskDays?.[day] || {};
    taskDays[day] = {};
    for (const t of new Set([...Object.keys(da), ...Object.keys(db)])) {
      taskDays[day][t] = (db[t]?.t || 0) > (da[t]?.t || 0) ? db[t] : da[t];
    }
  }
  return {
    schema: 1,
    profile: newer(a.profile, b.profile),
    books: mergeMap(a.books, b.books, (x, y) => {
      const base = newer(x, y);
      return { ...base, entries: mergeMap(x.entries, y.entries) };
    }),
    quran: mergeMap(a.quran, b.quran),
    tasks: mergeMap(a.tasks, b.tasks),
    taskDays,
    focus: mergeMap(a.focus, b.focus),
  };
}

/* ---------- Eski "Kitap Galaksim" yedeğini aktar ---------- */
export function fromAnyBackup(json) {
  if (json?.app === 'Kitap Okuma Dünyam' && json.data?.schema === 1) return normalize(json.data);
  if (json?.schema === 1 && json.books && !Array.isArray(json.books)) return normalize(json);
  const d = json?.data || json;
  if (!d || !Array.isArray(d.books)) throw new Error('Bu dosyada kitap listesi bulunamadı.');

  const t = Date.now();
  const s = emptyState();
  if (d.profile) {
    s.profile = {
      ...s.profile,
      name: d.profile.name || '',
      dailyPageGoal: d.profile.dailyPageGoal || 15,
      dailyVerseGoal: d.profile.dailyVerseGoal || 2,
      weeklyBookGoal: d.profile.weeklyGoal || 3,
      updatedAt: t,
    };
  }
  for (const b of d.books) {
    const entries = {};
    for (const e of b.readingEntries || []) {
      entries[e.id] = { id: e.id, date: e.date, pages: Number(e.pages) || 0, updatedAt: t };
    }
    s.books[b.id] = {
      id: b.id,
      title: b.title || 'Adsız kitap',
      author: b.author || '',
      pages: Number(b.pages) || 0,
      coverUrl: b.coverUrl || '',
      rating: b.rating || 0,
      note: b.note || '',
      createdAt: b.createdAt || today(),
      completedDate: b.completedDate || '',
      originalBookId: b.originalBookId || '',
      readingNumber: b.readingNumber || 1,
      entries,
      updatedAt: t,
    };
  }
  for (const q of d.quranEntries || []) {
    s.quran[q.id] = { id: q.id, date: q.date, verses: Number(q.verses) || 0, note: q.note || '', updatedAt: t };
  }
  if (d.dailyTasks?.tasks) {
    s.tasks = {};
    d.dailyTasks.tasks.forEach((x, i) => {
      s.tasks[x.id] = {
        id: x.id,
        title: x.title,
        symbol: x.symbol || '⭐',
        order: i,
        createdOn: x.createdOn || '',
        archivedOn: x.archivedOn || '',
        updatedAt: t,
      };
    });
    for (const [day, map] of Object.entries(d.dailyTasks.days || {})) {
      s.taskDays[day] = {};
      for (const [tid, v] of Object.entries(map)) s.taskDays[day][tid] = { v: !!v, t };
    }
  }
  return s;
}

export function exportBackup() {
  return {
    app: 'Kitap Okuma Dünyam',
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    data: state,
  };
}
