// Bulut senkronu (Supabase). Uygulama bulut olmadan da tam çalışır;
// ayarlar girilip giriş yapılınca veriler cihazlar arasında birleşir.
import { getState, applyRemote, subscribe } from './store.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const CFG_KEY = 'kod-sync-config';
const TABLE = 'reading_state';
let client = null;
let user = null;
let channel = null;
let pushTimer = null;
let busy = false;
let status = 'off'; // off | signedout | syncing | ok | error
let lastError = '';
const statusListeners = new Set();

export function getConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
    return { url: c.url || SUPABASE_URL || '', key: c.key || SUPABASE_ANON_KEY || '' };
  } catch {
    return { url: SUPABASE_URL || '', key: SUPABASE_ANON_KEY || '' };
  }
}
export function saveConfig(url, key) {
  localStorage.setItem(CFG_KEY, JSON.stringify({ url: url.trim(), key: key.trim() }));
}

export const syncStatus = () => ({ status, user, error: lastError, configured: !!client });
export function onStatus(fn) { statusListeners.add(fn); fn(syncStatus()); return () => statusListeners.delete(fn); }
function setStatus(s, err = '') {
  status = s;
  lastError = err;
  statusListeners.forEach((fn) => fn(syncStatus()));
}

export async function initSync() {
  const { url, key } = getConfig();
  if (!url || !key) { setStatus('off'); return; }
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch (e) {
    client = null;
    setStatus('error', 'Bulut kütüphanesi yüklenemedi. İnternet bağlantısını kontrol et.');
    return;
  }
  const { data } = await client.auth.getSession();
  user = data.session?.user || null;
  client.auth.onAuthStateChange((_e, session) => {
    const was = user?.id;
    user = session?.user || null;
    if (user && user.id !== was) start();
    if (!user) stop();
  });
  if (user) start(); else setStatus('signedout');
}

function start() {
  syncNow();
  if (channel) client.removeChannel(channel);
  channel = client
    .channel('state-' + user.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${user.id}` }, (payload) => {
      if (payload.new?.data) applyRemote(payload.new.data);
    })
    .subscribe();
}
function stop() {
  if (channel && client) client.removeChannel(channel);
  channel = null;
  setStatus(client ? 'signedout' : 'off');
}

export async function signIn(email, password) {
  if (!client) throw new Error('Önce bulut ayarlarını kaydet.');
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(trError(error.message));
}
export async function signUp(email, password) {
  if (!client) throw new Error('Önce bulut ayarlarını kaydet.');
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(trError(error.message));
  return !data.session; // true ise e-posta onayı gerekiyor
}
export async function signOut() {
  if (client) await client.auth.signOut();
  user = null;
  stop();
}

function trError(m) {
  if (/Invalid login/i.test(m)) return 'E-posta ya da şifre hatalı.';
  if (/Email not confirmed/i.test(m)) return 'E-posta adresi henüz onaylanmadı. Gelen kutundaki bağlantıya tıkla.';
  if (/already registered/i.test(m)) return 'Bu e-posta ile zaten hesap var. "Giriş yap"ı kullan.';
  if (/Password should be/i.test(m)) return 'Şifre en az 6 karakter olmalı.';
  return m;
}

// Buluttakini çek, yereldekiyle birleştir, sonucu geri yaz.
export async function syncNow() {
  if (!client || !user || busy) return;
  busy = true;
  setStatus('syncing');
  try {
    const { data, error } = await client.from(TABLE).select('data').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (data?.data) applyRemote(data.data);
    const { error: upErr } = await client
      .from(TABLE)
      .upsert({ user_id: user.id, data: getState(), updated_at: new Date().toISOString() });
    if (upErr) throw upErr;
    setStatus('ok');
  } catch (e) {
    setStatus('error', e.message || String(e));
  } finally {
    busy = false;
  }
}

subscribe((_s, meta) => {
  if (!meta.local || !client || !user) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncNow, 1500);
});
window.addEventListener('online', () => syncNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
