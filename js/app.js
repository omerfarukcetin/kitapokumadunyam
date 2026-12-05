import { getState, update, subscribe, uid, today, addDays, fromAnyBackup, exportBackup, applyRemote, replaceAll, emptyState } from './store.js';
import { summary, level, LEVELS, badges, live, weekStart } from './stats.js';
import { renderStadium, stadiumInfo } from './stadium.js';
import * as sync from './sync.js';

/* ---------- yardımcılar ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const sheet = $('#sheet');
const sheetBody = $('#sheetBody');
const LOCAL_KEY = 'kod-local';
const local = (() => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}'); } catch { return {}; } })();
const saveLocal = () => localStorage.setItem(LOCAL_KEY, JSON.stringify(local));

let tab = (location.hash.slice(1) || 'saha');
let bookFilter = 'reading';
let sheetRender = null; // açık pencereyi yeniden çizen fonksiyon

const fmt = (d, withYear = false) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('tr-TR', withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });
};
const dayName = (d) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day).toLocaleDateString('tr-TR', { weekday: 'short' }); };
const COVER_COLORS = ['#2563eb', '#16a34a', '#db2777', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626'];
const colorFor = (t) => COVER_COLORS[[...t].reduce((a, c) => a + c.charCodeAt(0), 0) % COVER_COLORS.length];

function cover(b, big = false) {
  const cls = 'cover' + (big ? ' big' : '');
  const fallback = `<div class="${cls}" style="--c:${colorFor(b.title)}">${esc(b.title)}</div>`;
  if (!b.coverUrl) return fallback;
  return `<img class="${cls}" src="${esc(b.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-fallback="${esc(b.title)}" style="--c:${colorFor(b.title)}">`;
}
// kapak yüklenmezse renkli bloğa dön
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.dataset.fallback !== undefined) {
    const d = document.createElement('div');
    d.className = img.className;
    d.style.cssText = img.style.cssText;
    d.textContent = img.dataset.fallback;
    img.replaceWith(d);
  }
}, true);

const stars = (n) => '⭐'.repeat(n || 0);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

function celebrate(word, text) {
  const c = $('#celebrate');
  const s = getState().profile;
  const cols = [s.kitMain, s.kitAccent, '#3DAA4E', '#FFFFFF', '#E5484D'];
  let conf = '';
  for (let i = 0; i < 40; i++) {
    conf += `<span class="conf" style="left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-duration:${2 + Math.random() * 2}s;animation-delay:${Math.random() * .6}s"></span>`;
  }
  c.innerHTML = `${conf}<div class="goal"><div class="word">${esc(word)}</div><p>${esc(text)}</p><button class="btn sun" data-action="close-celebrate">Devam</button></div>`;
  c.hidden = false;
  whistle();
  $('button', c).focus();
}

function whistle() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = 2200;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 28; lg.gain.value = 180; lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
    g.gain.setValueAtTime(0.08, ctx.currentTime + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
    o.connect(g); g.connect(ctx.destination);
    o.start(); lfo.start(); o.stop(ctx.currentTime + 0.75); lfo.stop(ctx.currentTime + 0.75);
  } catch { /* ses yoksa sorun değil */ }
}

/* ---------- veri işlemleri ---------- */
function activeTasks(s, day = today()) {
  return live(s.tasks)
    .filter((t) => (!t.createdOn || t.createdOn <= day) && (!t.archivedOn || t.archivedOn > day))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

// Okunan sayfa ekle; aynı gün aynı kitaba eklenenler tek satırda toplanır.
function addPages(bookId, pages, date = today()) {
  pages = Math.round(Number(pages));
  if (!pages) return;
  const before = summary(getState());
  let finishedTitle = null;
  update((s) => {
    const b = s.books[bookId];
    if (!b) return;
    b.entries = b.entries || {};
    const t = Date.now();
    const already = live(b.entries).reduce((n, e) => n + e.pages, 0);
    if (pages > 0 && b.pages) pages = Math.min(pages, Math.max(0, b.pages - already));
    if (!pages) return;
    const existing = Object.values(b.entries).find((e) => !e.deleted && e.date === date);
    if (existing) {
      existing.pages = Math.max(0, existing.pages + pages);
      existing.updatedAt = t;
      if (existing.pages === 0) existing.deleted = true;
    } else if (pages > 0) {
      const id = uid();
      b.entries[id] = { id, date, pages, updatedAt: t };
    }
    const read = live(b.entries).reduce((n, e) => n + e.pages, 0);
    if (!b.completedDate && b.pages && read >= b.pages) {
      b.completedDate = date;
      finishedTitle = b.title;
    }
    b.updatedAt = t;
  });
  afterProgress(before, finishedTitle);
}

function afterProgress(before, finishedTitle) {
  const s = getState();
  const after = summary(s);
  const g = s.profile.dailyPageGoal;
  const lvBefore = level(before.totalPages), lvAfter = level(after.totalPages);
  if (finishedTitle) celebrate('GOL!', `"${finishedTitle}" bitti. Harika bir vuruş!`);
  else if (lvAfter.index > lvBefore.index) celebrate('TRANSFER!', `Artık ${lvAfter.name} oyuncususun ${lvAfter.icon}`);
  else if (g && before.pagesToday < g && after.pagesToday >= g) toast(`Günlük hedef tamam: ${after.pagesToday} sayfa! 🎯`);
  else {
    const nb = stadiumInfo(after.totalPages).blocks - stadiumInfo(before.totalPages).blocks;
    if (nb > 0) toast(`Stadyuma ${nb} yeni blok eklendi 🧱`);
  }
}

function setVerses(delta) {
  update((s) => {
    const id = 'q-' + today();
    const q = s.quran[id];
    const t = Date.now();
    if (q && !q.deleted) { q.verses = Math.max(0, q.verses + delta); q.updatedAt = t; }
    else if (delta > 0) s.quran[id] = { id, date: today(), verses: delta, note: '', updatedAt: t };
  });
  const s = getState();
  const sum = summary(s);
  if (delta > 0 && sum.versesToday === s.profile.dailyVerseGoal) toast('Bugünün ayet hedefi tamam 🌙');
}

function toggleTask(id, day = today()) {
  update((s) => {
    s.taskDays[day] = s.taskDays[day] || {};
    const cur = s.taskDays[day][id]?.v;
    s.taskDays[day][id] = { v: !cur, t: Date.now() };
  });
  const s = getState();
  const act = activeTasks(s);
  if (act.length && act.every((t) => s.taskDays[today()]?.[t.id]?.v)) toast('Bugünün bütün görevleri tamam, kaptan! ✅');
}

/* ---------- ekranlar ---------- */
function readingCard(b) {
  const pct = b.pages ? Math.min(100, (b.read / b.pages) * 100) : 0;
  const left = Math.max(0, b.pages - b.read);
  return `<article class="card rcard">
    <button class="cover-btn" data-action="book" data-id="${b.id}" aria-label="${esc(b.title)} ayrıntıları">${cover(b)}</button>
    <div class="rcard-body">
      <div class="rcard-head">
        <button class="title-btn" data-action="book" data-id="${b.id}"><h3>${esc(b.title)}</h3></button>
        ${(b.readingNumber || 1) > 1 ? `<span class="tag">${b.readingNumber}. okuma</span>` : ''}
      </div>
      <div class="meta">${esc(b.author)}</div>
      <div class="progress"><div class="bar"><i style="width:${pct}%"></i></div><span class="digits">${b.read}<small>/${b.pages}</small></span></div>
      <div class="meta">${left ? `Bitirmeye <b>${left}</b> sayfa kaldı` : 'Son sayfadasın!'}</div>
      <div class="quick">
        <button class="chip" data-action="add" data-id="${b.id}" data-n="1">+1</button>
        <button class="chip" data-action="add" data-id="${b.id}" data-n="5">+5</button>
        <button class="chip" data-action="add" data-id="${b.id}" data-n="10">+10</button>
        <button class="chip ghost" data-action="book" data-id="${b.id}">Sayfa yaz</button>
      </div>
    </div>
  </article>`;
}

function taskList(s, day = today()) {
  const act = activeTasks(s, day);
  if (!act.length) return `<p class="muted pad">Görev yok. Görevler bölümünden ekleyebilirsin.</p>`;
  return act.map((t) => {
    const on = !!s.taskDays[day]?.[t.id]?.v;
    return `<button class="check" data-action="task" data-id="${t.id}" aria-pressed="${on}"><span class="sym">${esc(t.symbol)}</span><span class="lbl">${esc(t.title)}</span><span class="box" aria-hidden="true">${ICON.check}</span></button>`;
  }).join('');
}

const ICON = {
  check: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  minus: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
};

function sectionHead(title, extra = '') {
  return `<div class="sec-head"><h2>${title}</h2>${extra}</div>`;
}

function viewSaha(s, sum) {
  const p = s.profile;
  const st = stadiumInfo(sum.totalPages);
  const lv = level(sum.totalPages);
  const seen = local.seenBlocks ?? st.blocks;
  const animFrom = st.blocks > seen ? Math.max(0, seen - (st.season - 1) * st.total) : null;
  local.seenBlocks = st.blocks; saveLocal();
  const met = sum.pagesToday >= p.dailyPageGoal;
  const vPct = Math.min(100, (sum.versesToday / (p.dailyVerseGoal || 1)) * 100);
  return `
  <div class="dash">
  <section class="arena" aria-label="Stadyum">
    <div class="arena-top">
      <div class="arena-title">
        <span class="lvl-icon">${lv.icon}</span>
        <div><div class="arena-level">${lv.name}</div>
        <div class="arena-sub">${lv.next ? `${lv.next.name} için ${lv.left} sayfa` : 'Zirvedesin!'}</div></div>
      </div>
      <div class="scoreboard">
        <div><span class="score-num ${met ? 'met' : ''}">${sum.pagesToday}<small>/${p.dailyPageGoal}</small></span><span class="score-lbl">Bugün sayfa</span></div>
        <div><span class="score-num">${sum.readStreak}</span><span class="score-lbl">Gün seri</span></div>
        <div><span class="score-num ${sum.goalsThisWeek >= p.weeklyBookGoal ? 'met' : ''}">${sum.goalsThisWeek}<small>/${p.weeklyBookGoal}</small></span><span class="score-lbl">Haftalık gol</span></div>
      </div>
    </div>
    <div class="lvl-bar"><i style="width:${lv.pct * 100}%"></i></div>
    <div class="pitch">${renderStadium(sum.totalPages, p, animFrom)}</div>
    <div class="arena-foot"><span>${st.season > 1 ? `${st.season}. sezon` : 'Stadyum'} <b>${st.built}/${st.total}</b> blok</span><span>Sıradaki blok <b>${st.toNext}</b> sayfa sonra</span></div>
  </section>

  <div class="dash-main">
    ${sectionHead('Okuduğum kitaplar', `<button class="btn soft small" data-action="new-book">${ICON.plus}Kitap ekle</button>`)}
    ${sum.reading.length ? `<div class="reading">${sum.reading.map(readingCard).join('')}</div>`
      : `<div class="card empty"><b>Sahada kitap yok</b><p class="muted">Yeni bir kitaba başla, sayfaları bloklara dönüşsün.</p><button class="btn go" data-action="new-book">Kitap ekle</button></div>`}
  </div>

  <aside class="dash-side">
    ${sectionHead('Bugün')}
    <section class="card tile verse-tile">
      <div class="tile-row">
        <div><h3>Kur'an</h3><p class="muted small">Hedef ${p.dailyVerseGoal} ayet</p></div>
        <div class="stepper">
          <button class="step" data-action="verse" data-n="-1" aria-label="Bir ayet çıkar">${ICON.minus}</button>
          <span class="digits big">${sum.versesToday}</span>
          <button class="step go" data-action="verse" data-n="1" aria-label="Bir ayet ekle">${ICON.plus}</button>
        </div>
      </div>
      <div class="bar thin"><i style="width:${vPct}%"></i></div>
    </section>
    <section class="card tile focus-tile">
      <div><h3>Odak antrenmanı</h3><p class="muted small">Saat çalışırken sadece kitap.</p></div>
      <button class="btn kit" data-action="focus">Başlat</button>
    </section>
    <section class="card list-card">
      <div class="list-head"><h3>Görevler</h3><span class="muted small">${activeTasks(s).filter((t) => s.taskDays[today()]?.[t.id]?.v).length}/${activeTasks(s).length}</span></div>
      ${taskList(s)}
    </section>
  </aside>
  </div>`;
}

function viewKitaplar(s, sum) {
  const list = bookFilter === 'reading' ? sum.reading : sum.finished;
  return `
  <div class="page-head">
    <h1>Kitaplarım</h1>
    <button class="btn go" data-action="new-book">${ICON.plus}Kitap ekle</button>
  </div>
  <div class="seg" role="group" aria-label="Kitap listesi">
    <button data-action="filter" data-f="reading" aria-pressed="${bookFilter === 'reading'}">Okuyorum <span>${sum.reading.length}</span></button>
    <button data-action="filter" data-f="done" aria-pressed="${bookFilter === 'done'}">Bitirdiklerim <span>${sum.finished.length}</span></button>
  </div>
  <div class="gap-top">
  ${bookFilter === 'reading'
    ? (list.length ? `<div class="reading wide">${list.map(readingCard).join('')}</div>` : `<div class="card empty"><b>Şu an okuduğun kitap yok</b><p class="muted">Yeni bir kitap ekleyip ilk sayfayı yaz.</p><button class="btn go" data-action="new-book">Kitap ekle</button></div>`)
    : (list.length ? `<div class="shelf">${list.map((b) => `<button class="shelf-item" data-action="book" data-id="${b.id}">${cover(b)}<span class="t">${esc(b.title)}</span><span class="stars" aria-label="${b.rating || 0} yıldız">${stars(b.rating)}</span></button>`).join('')}</div>`
      : `<div class="card empty"><b>Rafın boş</b><p class="muted">Bitirdiğin her kitap buraya dizilir.</p></div>`)}
  </div>`;
}

function viewKuran(s, sum) {
  const p = s.profile;
  const t = today();
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const max = Math.max(p.dailyVerseGoal, ...days.map((d) => sum.versesByDay[d] || 0), 1);
  const hist = live(s.quran).filter((q) => q.verses > 0).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  const pct = Math.min(100, (sum.versesToday / (p.dailyVerseGoal || 1)) * 100);
  return `
  <div class="page-head"><h1>Kur'an okumam</h1></div>
  <div class="split">
    <div class="split-main">
      <section class="card hero-counter">
        <div class="ring big" style="--p:${pct}"><div><span class="digits">${sum.versesToday}</span><small>bugün ayet</small></div></div>
        <div class="stepper lg">
          <button class="step" data-action="verse" data-n="-1" aria-label="Bir ayet çıkar">${ICON.minus}</button>
          <button class="step go" data-action="verse" data-n="1" aria-label="Bir ayet ekle">${ICON.plus}Ayet ekle</button>
        </div>
        <p class="muted center">${sum.versesToday >= p.dailyVerseGoal ? 'Bugünün hedefi tamam, maşallah! 🌙' : `Günlük hedef ${p.dailyVerseGoal} ayet`}</p>
      </section>
      <section class="card">
        <div class="list-head"><h3>Son 14 gün</h3></div>
        <div class="week-bars">${days.map((d) => { const v = sum.versesByDay[d] || 0; return `<span class="${v >= p.dailyVerseGoal ? 'hit' : v ? 'some' : ''} ${d === t ? 'today' : ''}" style="height:${Math.max(4, (v / max) * 100)}%" title="${fmt(d)}: ${v} ayet"></span>`; }).join('')}</div>
        <div class="week-days">${days.map((d) => `<span>${Number(d.slice(8))}</span>`).join('')}</div>
      </section>
    </div>
    <div class="split-side">
      <div class="stats two">
        <div class="stat"><span class="v">${sum.quranStreak}</span><span class="l">gün üst üste</span></div>
        <div class="stat"><span class="v">${sum.totalVerses}</span><span class="l">toplam ayet</span></div>
      </div>
      ${hist.length ? `<section class="card list-card"><div class="list-head"><h3>Geçmiş</h3></div><ul class="entry-list">${hist.map((q) => `<li><span class="grow">${fmt(q.date, true)}</span><b>${q.verses} ayet</b><button class="x" data-action="del-verse" data-id="${q.id}" aria-label="${fmt(q.date)} kaydını sil">✕</button></li>`).join('')}</ul></section>` : ''}
    </div>
  </div>`;
}

const EMOJIS = ['⭐', '🪥', '🧺', '🧼', '🏃', '📝', '🛏️', '🥛', '🍎', '🤲', '🎒', '💧', '🧹', '🐾', '🎹', '⚽'];
let newTaskEmoji = '⭐';
function viewGorevler(s) {
  const t = today();
  const ws = weekStart(t);
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const dots = week.map((d) => {
    const act = activeTasks(s, d);
    const done = act.filter((x) => s.taskDays[d]?.[x.id]?.v).length;
    const cls = !act.length || !done ? '' : done === act.length ? 'all' : 'part';
    return `<div class="${d === t ? 'is-today' : ''}"><i class="${cls}" title="${fmt(d)}: ${done}/${act.length}"></i>${dayName(d)}</div>`;
  }).join('');
  const act = activeTasks(s);
  return `
  <div class="page-head"><h1>Görevlerim</h1></div>
  <div class="split">
    <div class="split-main">
      <section class="card list-card"><div class="list-head"><h3>Bugün</h3><span class="muted small">${act.filter((x) => s.taskDays[t]?.[x.id]?.v).length}/${act.length}</span></div>${taskList(s)}</section>
      <section class="card"><div class="list-head"><h3>Bu hafta</h3></div><div class="dots">${dots}</div></section>
    </div>
    <div class="split-side">
      <section class="card">
        <form data-form="task">
          <label class="f">Yeni görev<input name="title" required maxlength="60" placeholder="Örneğin: Yatağımı topladım"></label>
          <div class="emoji-pick" role="group" aria-label="Simge seç">${EMOJIS.map((e) => `<button type="button" data-action="pick-emoji" data-e="${e}" aria-pressed="${e === newTaskEmoji}">${e}</button>`).join('')}</div>
          <button class="btn go block">Görevi ekle</button>
        </form>
      </section>
      <section class="card list-card"><div class="list-head"><h3>Görev listesi</h3></div>
        <ul class="entry-list">${act.map((x) => `<li><span class="sym">${esc(x.symbol)}</span><span class="grow">${esc(x.title)}</span><button class="x" data-action="archive-task" data-id="${x.id}" aria-label="${esc(x.title)} görevini kaldır">✕</button></li>`).join('')}</ul>
      </section>
    </div>
  </div>`;
}

function viewKariyer(s, sum) {
  const lv = level(sum.totalPages);
  const bs = badges(s, sum);
  const got = bs.filter((b) => b.got).length;
  const st = stadiumInfo(sum.totalPages);
  return `
  <div class="page-head"><h1>Kariyerim</h1></div>
  <div class="split">
    <div class="split-main">
      <div class="stats">
        <div class="stat"><span class="v">${sum.totalPages}</span><span class="l">toplam sayfa</span></div>
        <div class="stat"><span class="v">${sum.finished.length}</span><span class="l">bitirilen kitap</span></div>
        <div class="stat"><span class="v">${st.blocks}</span><span class="l">stadyum bloğu</span></div>
        <div class="stat"><span class="v">${sum.bestReadStreak}</span><span class="l">en uzun seri</span></div>
        <div class="stat"><span class="v">${sum.totalVerses}</span><span class="l">toplam ayet</span></div>
        <div class="stat"><span class="v">${sum.focusCount}</span><span class="l">odak antrenmanı</span></div>
      </div>
      ${sectionHead(`Rozetler <span class="count">${got}/${bs.length}</span>`)}
      <div class="badges">${bs.map((b) => `<div class="badge ${b.got ? 'got' : ''}"><span class="bi">${b.icon}</span><b>${b.name}</b><small>${b.desc}</small></div>`).join('')}</div>
    </div>
    <div class="split-side">
      <section class="card list-card">
        <div class="list-head"><h3>Lig basamakları</h3></div>
        <ol class="ladder">${LEVELS.map((l, i) => `<li class="${i < lv.index ? 'past' : i === lv.index ? 'now' : 'future'}"><span class="ic">${l.icon}</span><span class="grow">${l.name}${i === lv.index && lv.next ? `<div class="bar thin"><i style="width:${lv.pct * 100}%"></i></div>` : ''}</span><span class="pg">${l.at}</span></li>`).join('')}</ol>
      </section>
    </div>
  </div>`;
}

/* ---------- pencereler ---------- */
function openSheet(fn) {
  sheetRender = fn;
  drawSheet();
  if (!sheet.open) sheet.showModal();
}
function drawSheet() {
  if (!sheetRender) return;
  const keep = {};
  sheetBody.querySelectorAll('[data-keep]').forEach((el) => (keep[el.name] = el.value));
  sheetBody.innerHTML = sheetRender();
  for (const [k, v] of Object.entries(keep)) { const el = sheetBody.querySelector(`[data-keep][name="${k}"]`); if (el) el.value = v; }
}
function closeSheet() { sheetRender = null; if (sheet.open) sheet.close(); stopTimer(); }
sheet.addEventListener('close', () => { sheetRender = null; stopTimer(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
const head = (title) => `<div class="sheet-head"><h2>${title}</h2><button class="icon-btn" data-action="close" aria-label="Kapat">✕</button></div>`;

function bookSheet(id) {
  return () => {
    const s = getState();
    const b = summary(s).books.find((x) => x.id === id);
    if (!b) return head('Kitap bulunamadı');
    const pct = b.pages ? Math.min(100, (b.read / b.pages) * 100) : 0;
    return `${head(esc(b.title))}
    <div class="row" style="align-items:flex-start">
      ${cover(b, true)}
      <div class="grow stack">
        <div><div class="muted">${esc(b.author)}</div>
        ${(b.readingNumber || 1) > 1 ? `<span class="tag">${b.readingNumber}. okuma</span>` : ''}
        ${b.done ? `<div><span class="tag" style="background:#86efac">Bitti: ${fmt(b.completedDate, true)}</span></div>` : ''}</div>
        <div><div class="row"><div class="bar grow"><i style="width:${pct}%"></i></div><b style="font-family:var(--pixel)">${b.read}/${b.pages}</b></div></div>
        <div class="stars-input" role="group" aria-label="Puan">${[1, 2, 3, 4, 5].map((n) => `<button data-action="rate" data-id="${b.id}" data-n="${n}" aria-pressed="${n <= (b.rating || 0)}" aria-label="${n} yıldız">⭐</button>`).join('')}</div>
      </div>
    </div>
    ${b.done ? '' : `<form data-form="entry" data-id="${b.id}" class="panel" style="margin-top:14px">
      <div class="f-row"><label class="f">Kaç sayfa?<input name="pages" type="number" inputmode="numeric" min="1" max="999" required data-keep></label>
      <label class="f">Hangi gün?<input name="date" type="date" value="${today()}" max="${today()}" required data-keep></label></div>
      <button class="btn go block">Sayfaları ekle</button></form>`}
    <form data-form="note" data-id="${b.id}" style="margin-top:14px">
      <label class="f">Kitap hakkında notum<textarea name="note" maxlength="500" data-keep placeholder="Bu kitapta en çok neyi sevdin?">${esc(b.note)}</textarea></label>
      <button class="btn small">Notu kaydet</button>
    </form>
    ${b.entryList.length ? `<h2 style="font-size:18px">Okuma günleri</h2><ul class="entry-list">${b.entryList.slice().reverse().map((e) => `<li><span class="grow">${fmt(e.date, true)}</span><b>${e.pages} sayfa</b><button class="x" data-action="del-entry" data-book="${b.id}" data-id="${e.id}" aria-label="${fmt(e.date)} kaydını sil">✕</button></li>`).join('')}</ul>` : ''}
    <div class="row wrap" style="margin-top:16px">
      ${b.done ? `<button class="btn sun" data-action="reread" data-id="${b.id}">Tekrar oku</button>` : `<button class="btn sun" data-action="finish" data-id="${b.id}">Bitirdim</button>`}
      <button class="btn" data-action="edit-book" data-id="${b.id}">Düzenle</button>
      <span class="grow"></span>
      <button class="btn danger small" data-action="del-book" data-id="${b.id}">Kitabı sil</button>
    </div>`;
  };
}

function bookForm(id = null) {
  return () => {
    const b = id ? getState().books[id] : null;
    return `${head(b ? 'Kitabı düzenle' : 'Yeni kitap')}
    <form data-form="book" ${b ? `data-id="${b.id}"` : ''}>
      <label class="f">Kitabın adı<input name="title" required maxlength="120" value="${esc(b?.title)}" data-keep></label>
      <label class="f">Yazar<input name="author" maxlength="80" value="${esc(b?.author)}" data-keep></label>
      <label class="f">Sayfa sayısı<input name="pages" type="number" inputmode="numeric" min="1" max="2000" required value="${b?.pages || ''}" data-keep></label>
      <label class="f">Kapak resmi bağlantısı (isteğe bağlı)<input name="coverUrl" type="url" placeholder="https://…" value="${esc(b?.coverUrl)}" data-keep></label>
      ${b ? '' : `<label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="already" style="width:24px;height:24px;margin:0"> Bu kitabı zaten bitirdim</label>
      <label class="f">Bitirdiğim gün<input name="doneDate" type="date" value="${today()}" max="${today()}"></label>`}
      <button class="btn go block">${b ? 'Değişiklikleri kaydet' : 'Kitabı ekle'}</button>
    </form>`;
  };
}

/* Odak antrenmanı */
let timer = null;
let focusEnd = 0, focusTotal = 0, focusDone = false;
function stopTimer() { clearInterval(timer); timer = null; }
function focusSheet() {
  return () => {
    if (focusDone) {
      const reading = summary(getState()).reading;
      return `${head('Antrenman bitti! 🎉')}
      <p>Süper odaklandın. Bu sürede kaç sayfa okudun?</p>
      ${reading.length ? `<form data-form="focus-pages">
        <label class="f">Kitap<select name="book">${reading.map((b) => `<option value="${b.id}">${esc(b.title)}</option>`).join('')}</select></label>
        <label class="f">Sayfa<input name="pages" type="number" inputmode="numeric" min="1" max="999" required></label>
        <button class="btn go block">Sayfaları ekle</button></form>` : `<button class="btn go" data-action="close">Tamam</button>`}`;
    }
    if (!timer) {
      return `${head('Odak antrenmanı')}
      <p>Süreyi seç. Saat çalışırken sadece kitap okuyoruz; telefon, tablet ve oyuncaklar yedek kulübesinde!</p>
      <div class="row wrap">${[5, 10, 15, 20, 30].map((m) => `<button class="btn kit" data-action="focus-start" data-m="${m}">${m} dk</button>`).join('')}</div>`;
    }
    const left = Math.max(0, focusEnd - Date.now());
    const mm = String(Math.floor(left / 60000)).padStart(2, '0');
    const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
    const p = 100 - (left / focusTotal) * 100;
    return `${head('Odak antrenmanı')}
    <div class="ring" style="--p:${p}"><div>${mm}:${ss}</div></div>
    <p class="muted" style="text-align:center">Maç devam ediyor, sayfalar dönüyor…</p>
    <button class="btn block" data-action="focus-stop">Antrenmanı bitir</button>`;
  };
}
function startFocus(min) {
  focusTotal = min * 60000;
  focusEnd = Date.now() + focusTotal;
  focusDone = false;
  timer = setInterval(() => {
    if (Date.now() >= focusEnd) {
      stopTimer();
      focusDone = true;
      update((s) => { const id = uid(); s.focus[id] = { id, date: today(), minutes: min, updatedAt: Date.now() }; });
      whistle();
    }
    if (sheetRender) drawSheet();
  }, 500);
  drawSheet();
}

const KITS = [
  ['#1D4ED8', '#FACC15'], ['#DC2626', '#FACC15'], ['#111827', '#F8FAFC'], ['#DC2626', '#1D4ED8'],
  ['#7C2D12', '#38BDF8'], ['#15803D', '#F8FAFC'], ['#EA580C', '#1E293B'], ['#7C3AED', '#F8FAFC'],
];
function settingsSheet() {
  return () => {
    const s = getState();
    const p = s.profile;
    const st = sync.syncStatus();
    const cfg = sync.getConfig();
    let cloud;
    if (!st.configured) {
      cloud = `<p class="muted" style="margin-top:0">Bulut kapalıyken veriler sadece bu cihazda kalır. Supabase bilgilerini girersen telefon ve tablet aynı verileri görür. Kurulum adımları GitHub sayfasındaki README dosyasında.</p>
      <form data-form="cloud-config">
        <label class="f">Supabase proje adresi<input name="url" type="url" placeholder="https://xxxx.supabase.co" value="${esc(cfg.url)}" required data-keep></label>
        <label class="f">anon public anahtarı<input name="key" required value="${esc(cfg.key)}" data-keep></label>
        <button class="btn kit">Kaydet ve bağlan</button>
      </form>`;
    } else if (!st.user) {
      cloud = `<form data-form="login">
        <label class="f">E-posta<input name="email" type="email" autocomplete="username" required data-keep></label>
        <label class="f">Şifre<input name="password" type="password" autocomplete="current-password" minlength="6" required data-keep></label>
        <div class="row wrap"><button class="btn kit" name="mode" value="in">Giriş yap</button><button class="btn" name="mode" value="up">Hesap oluştur</button></div>
      </form>
      ${st.error ? `<p class="err">${esc(st.error)}</p>` : ''}
      <button class="linkish" data-action="cloud-reset">Bulut ayarlarını değiştir</button>`;
    } else {
      const label = { ok: 'Eşitlendi ✓', syncing: 'Eşitleniyor…', error: 'Hata: ' + st.error }[st.status] || '';
      cloud = `<p style="margin-top:0">Bağlı hesap: <b>${esc(st.user.email)}</b><br><span class="muted">${esc(label)}</span></p>
      <div class="row wrap"><button class="btn kit" data-action="sync-now">Şimdi eşitle</button><button class="btn" data-action="sign-out">Çıkış yap</button></div>`;
    }
    return `${head('Ayarlar')}
    <form data-form="profile">
      <label class="f">Oyuncunun adı<input name="name" maxlength="30" value="${esc(p.name)}" data-keep></label>
      <div class="f-row">
        <label class="f">Günlük sayfa hedefi<input name="dailyPageGoal" type="number" min="1" max="300" value="${p.dailyPageGoal}" data-keep></label>
        <label class="f">Günlük ayet hedefi<input name="dailyVerseGoal" type="number" min="1" max="300" value="${p.dailyVerseGoal}" data-keep></label>
      </div>
      <label class="f">Haftalık kitap (gol) hedefi<input name="weeklyBookGoal" type="number" min="1" max="30" value="${p.weeklyBookGoal}" data-keep></label>
      <div class="f" style="margin-bottom:6px">Forma renkleri</div>
      <div class="emoji-pick" role="group" aria-label="Forma renkleri">${KITS.map(([a, b]) => `<button type="button" data-action="kit" data-a="${a}" data-b="${b}" aria-pressed="${p.kitMain === a && p.kitAccent === b}" aria-label="Forma ${a} ${b}" style="background:linear-gradient(90deg,${a} 50%,${b} 50%)"></button>`).join('')}</div>
      <button class="btn go">Kaydet</button>
    </form>
    <h2>Bulut senkronu</h2>
    <section class="panel">${cloud}</section>
    <h2>Yedek</h2>
    <section class="panel">
      <p class="muted" style="margin-top:0">Eski "Kitap Galaksim" yedeğini de buradan yükleyebilirsin. Yüklenen kayıtlar mevcut verilerle birleşir, hiçbir şey silinmez.</p>
      <div class="row wrap">
        <button class="btn" data-action="export">Yedeği indir</button>
        <label class="btn">Yedek yükle<input type="file" accept="application/json,.json" data-action-change="import" hidden></label>
      </div>
      <button class="linkish" style="margin-top:12px" data-action="wipe">Bu cihazdaki bütün verileri sil</button>
    </section>`;
  };
}

function welcomeSheet() {
  return () => `<div class="sheet-head"><h2>Kitap Okuma Dünyam'a hoş geldin! ⚽</h2></div>
  <p>Okuduğun her 10 sayfa stadyumuna bir blok ekler. Bitirdiğin her kitap bir gol sayılır, sayfalar biriktikçe futbol kariyerin yükselir.</p>
  <form data-form="welcome">
    <label class="f">Adın ne?<input name="name" maxlength="30" required data-keep></label>
    <button class="btn go block">Maça başla</button>
  </form>
  <p class="muted" style="margin-bottom:6px">Eski uygulamadan yedeğin var mı?</p>
  <label class="btn block">Yedeğimi yükle<input type="file" accept="application/json,.json" data-action-change="import" hidden></label>`;
}

/* ---------- çizim ---------- */
const VIEWS = { saha: viewSaha, kitaplar: viewKitaplar, kuran: viewKuran, gorevler: viewGorevler, kariyer: viewKariyer };
function render() {
  const s = getState();
  const sum = summary(s);
  if (!VIEWS[tab]) tab = 'saha';
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  view.innerHTML = VIEWS[tab](s, sum);
  const lv = level(sum.totalPages);
  $('#playerName').textContent = s.profile.name || 'Oyuncu';
  $('#playerLevel').textContent = `${lv.icon} ${lv.name}`;
  const j = $('#jersey');
  j.textContent = '10';
  document.documentElement.style.setProperty('--kit', s.profile.kitMain);
  document.documentElement.style.setProperty('--kit-2', s.profile.kitAccent);
  if (sheet.open && sheetRender) drawSheet();
}

function go(t) {
  tab = t;
  history.replaceState(null, '', '#' + t);
  render();
  window.scrollTo(0, 0);
}

/* ---------- olaylar ---------- */
document.addEventListener('click', async (e) => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) return go(tabBtn.dataset.tab);
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id } = el.dataset;
  const s = getState();
  switch (action) {
    case 'add': return addPages(id, el.dataset.n);
    case 'book': return openSheet(bookSheet(id));
    case 'new-book': return openSheet(bookForm());
    case 'edit-book': return openSheet(bookForm(id));
    case 'close': return closeSheet();
    case 'close-celebrate': { const c = $('#celebrate'); c.hidden = true; c.innerHTML = ''; return; }
    case 'filter': bookFilter = el.dataset.f; return render();
    case 'verse': return setVerses(Number(el.dataset.n));
    case 'task': return toggleTask(id);
    case 'focus': focusDone = false; return openSheet(focusSheet());
    case 'focus-start': return startFocus(Number(el.dataset.m));
    case 'focus-stop': stopTimer(); return closeSheet();
    case 'settings': return openSheet(settingsSheet());
    case 'pick-emoji': newTaskEmoji = el.dataset.e; el.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === el)); return;
    case 'archive-task':
      if (!confirm('Bu görevi listeden kaldırayım mı? Geçmiş günlerdeki işaretler korunur.')) return;
      return update((d) => { d.tasks[id].archivedOn = today(); d.tasks[id].updatedAt = Date.now(); });
    case 'del-verse':
      return update((d) => { d.quran[id].deleted = true; d.quran[id].updatedAt = Date.now(); });
    case 'rate':
      return update((d) => { const n = Number(el.dataset.n); d.books[id].rating = d.books[id].rating === n ? n - 1 : n; d.books[id].updatedAt = Date.now(); });
    case 'del-entry':
      return update((d) => { const b = d.books[el.dataset.book]; const en = b.entries[id]; en.deleted = true; en.updatedAt = Date.now(); b.updatedAt = Date.now(); });
    case 'finish': {
      const before = summary(s);
      const b = before.books.find((x) => x.id === id);
      const rest = Math.max(0, b.pages - b.read);
      update((d) => {
        const bk = d.books[id];
        if (rest > 0) { const eid = uid(); bk.entries[eid] = { id: eid, date: today(), pages: rest, updatedAt: Date.now() }; }
        bk.completedDate = today(); bk.updatedAt = Date.now();
      });
      closeSheet();
      return afterProgress(before, b.title);
    }
    case 'reread': {
      const b = s.books[id];
      const nid = uid();
      const n = summary(s).books.filter((x) => (x.originalBookId || x.id) === (b.originalBookId || b.id)).length + 1;
      update((d) => {
        d.books[nid] = { id: nid, title: b.title, author: b.author, pages: b.pages, coverUrl: b.coverUrl, rating: 0, note: '', createdAt: today(), completedDate: '', originalBookId: b.originalBookId || b.id, readingNumber: n, entries: {}, updatedAt: Date.now() };
      });
      toast(`${n}. okuma başladı 🔁`);
      return openSheet(bookSheet(nid));
    }
    case 'del-book':
      if (!confirm(`"${s.books[id].title}" silinsin mi? Okuma kayıtları da silinir ve stadyumdan bloklar eksilir.`)) return;
      update((d) => { d.books[id].deleted = true; d.books[id].updatedAt = Date.now(); });
      closeSheet();
      return toast('Kitap silindi');
    case 'kit':
      update((d) => { d.profile.kitMain = el.dataset.a; d.profile.kitAccent = el.dataset.b; d.profile.updatedAt = Date.now(); });
      return;
    case 'export': {
      const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `kitap-okuma-dunyam-yedek-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return;
    }
    case 'wipe':
      if (!confirm('Bu cihazdaki bütün kitaplar, ayetler ve görevler silinsin mi? Bulutta kayıtlıysa oradan geri gelir.')) return;
      localStorage.removeItem(LOCAL_KEY);
      replaceAll(emptyState());
      closeSheet();
      return toast('Veriler silindi');
    case 'cloud-reset': sync.saveConfig('', ''); location.reload(); return;
    case 'sync-now': await sync.syncNow(); return drawSheet();
    case 'sign-out': await sync.signOut(); return drawSheet();
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.dataset.actionChange !== 'import') return;
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = fromAnyBackup(JSON.parse(await file.text()));
    const before = summary(getState()).books.length;
    applyRemote(data);
    if (!getState().profile.name && data.profile.name) update((d) => { d.profile = { ...d.profile, ...data.profile }; });
    local.seenBlocks = 0; saveLocal();
    closeSheet();
    go('saha');
    toast(`Yedek yüklendi: ${summary(getState()).books.length - before} yeni kitap`);
  } catch (err) {
    alert('Yedek okunamadı: ' + err.message);
  }
  e.target.value = '';
});

document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f));
  const kind = f.dataset.form;
  if (kind === 'entry') {
    addPages(f.dataset.id, fd.pages, fd.date);
    f.reset();
    sheetBody.querySelectorAll('[data-keep]').forEach((x) => { if (x.name === 'pages') x.value = ''; });
  } else if (kind === 'focus-pages') {
    closeSheet();
    addPages(fd.book, fd.pages);
  } else if (kind === 'note') {
    update((d) => { d.books[f.dataset.id].note = fd.note.trim(); d.books[f.dataset.id].updatedAt = Date.now(); });
    toast('Not kaydedildi ✏️');
  } else if (kind === 'book') {
    const pages = Math.max(1, Number(fd.pages) || 1);
    const coverUrl = (fd.coverUrl || '').trim();
    if (f.dataset.id) {
      const bid = f.dataset.id;
      update((d) => Object.assign(d.books[bid], { title: fd.title.trim(), author: fd.author.trim(), pages, coverUrl, updatedAt: Date.now() }));
      openSheet(bookSheet(bid));
    } else {
      const nid = uid();
      const before = summary(getState());
      const already = !!fd.already;
      const doneDate = fd.doneDate || today();
      update((d) => {
        const entries = {};
        if (already) { const eid = uid(); entries[eid] = { id: eid, date: doneDate, pages, updatedAt: Date.now() }; }
        d.books[nid] = { id: nid, title: fd.title.trim(), author: fd.author.trim(), pages, coverUrl, rating: 0, note: '', createdAt: today(), completedDate: already ? doneDate : '', originalBookId: '', readingNumber: 1, entries, updatedAt: Date.now() };
      });
      if (already) { closeSheet(); afterProgress(before, fd.title.trim()); }
      else { openSheet(bookSheet(nid)); toast('Kitap sahaya çıktı ⚽'); }
    }
  } else if (kind === 'task') {
    const tid = uid();
    update((d) => { d.tasks[tid] = { id: tid, title: fd.title.trim(), symbol: newTaskEmoji, order: Object.keys(d.tasks).length, createdOn: today(), archivedOn: '', updatedAt: Date.now() }; });
    toast('Görev eklendi');
  } else if (kind === 'profile') {
    const n = (v, def) => Math.max(1, Number(v) || def);
    update((d) => Object.assign(d.profile, { name: fd.name.trim(), dailyPageGoal: n(fd.dailyPageGoal, 15), dailyVerseGoal: n(fd.dailyVerseGoal, 2), weeklyBookGoal: n(fd.weeklyBookGoal, 3), updatedAt: Date.now() }));
    toast('Ayarlar kaydedildi');
  } else if (kind === 'welcome') {
    update((d) => { d.profile.name = fd.name.trim(); d.profile.updatedAt = Date.now(); });
    closeSheet();
  } else if (kind === 'cloud-config') {
    sync.saveConfig(fd.url, fd.key);
    await sync.initSync();
    drawSheet();
  } else if (kind === 'login') {
    const mode = e.submitter?.value || 'in';
    try {
      if (mode === 'up') {
        const needsConfirm = await sync.signUp(fd.email, fd.password);
        if (needsConfirm) toast('Hesap oluşturuldu. E-postandaki onay bağlantısına tıkla, sonra giriş yap.');
      } else {
        await sync.signIn(fd.email, fd.password);
        toast('Giriş yapıldı, veriler eşitleniyor');
      }
    } catch (err) {
      alert(err.message);
    }
    drawSheet();
  }
});

subscribe(() => render());
sync.onStatus((st) => {
  $('#syncDot').dataset.s = st.configured ? (st.user ? st.status : 'signedout') : 'off';
  $('#syncDot').title = st.user ? `Bulut: ${st.user.email}` : 'Bulut: giriş yapılmadı';
  if (sheet.open && sheetRender) drawSheet();
});

render();
sync.initSync();
const s0 = getState();
if (!s0.profile.name && !live(s0.books).length) openSheet(welcomeSheet());

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
