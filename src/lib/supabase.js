import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;

// Where the sign-in is remembered between pages. Normally that is the browser's local storage
// (unchanged, so everyone who is already signed in stays signed in). Some browsers block it
// (certain in-app browsers, strict privacy settings); without a fallback the sign-in is lost
// on every page change and the person is sent back to the login page again and again.
// Order: local storage -> session storage (lasts for the tab) -> cookies -> memory (cannot survive a page change).
function usable(getStore) {
  try {
    const s = getStore();
    const k = '__wt_probe';
    s.setItem(k, '1');
    const ok = s.getItem(k) === '1';
    s.removeItem(k);
    return ok ? s : null;
  } catch { return null; }
}

// Cookies hold at most ~4KB each, so a session is split into chunks.
const CHUNK = 3000;
const cookieStore = {
  _read(name) {
    const m = document.cookie.split('; ').find(c => c.startsWith(name + '='));
    return m ? m.slice(name.length + 1) : null;
  },
  _write(name, value, maxAge) {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${value}; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
  },
  getItem(key) {
    let out = '', i = 0, part;
    while ((part = this._read(`${key}.${i}`)) !== null) { out += part; i++; }
    if (!i) return null;
    try { return decodeURIComponent(out); } catch { return null; }
  },
  setItem(key, value) {
    this.removeItem(key);
    const enc = encodeURIComponent(value);
    for (let i = 0, n = 0; i < enc.length; i += CHUNK, n++) this._write(`${key}.${n}`, enc.slice(i, i + CHUNK), 31536000);
  },
  removeItem(key) {
    for (let i = 0; this._read(`${key}.${i}`) !== null; i++) this._write(`${key}.${i}`, '', 0);
  },
};
const cookieProbe = {
  getItem: k => cookieStore.getItem(k),
  setItem: (k, v) => cookieStore.setItem(k, v),
  removeItem: k => cookieStore.removeItem(k),
};

let storage, kind = 'memory';
if (typeof window !== 'undefined') {
  let s;
  if ((s = usable(() => window.localStorage))) { storage = s; kind = 'local'; }
  else if ((s = usable(() => window.sessionStorage))) { storage = s; kind = 'session'; }
  else if ((s = usable(() => cookieProbe))) { storage = cookieProbe; kind = 'cookie'; }
}

// 'local' | 'session' | 'cookie' | 'memory'. 'memory' means this browser cannot keep anyone signed in.
export const storageKind = kind;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, storage ? { auth: { storage } } : undefined);
