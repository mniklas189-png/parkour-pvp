import {
  isCloudSave, sanitizeName, WEAPONS, WeaponId,
  type AuthReply, type CloudSave, type DataReply, type SaveReply, type AccountStatus,
} from '@vr/shared';
import { configuredServerUrl } from '../net/online';
import { onWallet, replaceWallet, walletData } from './shop';
import { profile, onProfile, replaceProfile } from './profile';
import { settings, saveSettings, onSettings } from '../engine/settings';

/**
 * Optional account. Guests play exactly as before: everything stays in this browser.
 * Signed in, the same progress (credits, items, stats, player name, loadout) is copied to the server
 * a few seconds after it changes, and pulled again when the game starts or comes back into view.
 *
 * Signing in loads the account's progress and puts this device's guest progress aside.
 * Signing out brings that guest progress back.
 */
const KEY = 'vr.account.v1';
const GUEST_KEY = 'vr.guest.v1';
const PUSH_DELAY = 3000;
const RETRY_DELAY = 20000;

interface Session { token: string; name: string; rev: number; dirty: boolean; syncedAt: number }
export type SyncState = 'idle' | 'saving' | 'synced' | 'offline';

export class AccountError extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

async function call<T>(method: string, path: string, body?: object, token?: string, timeoutMs = 60000): Promise<{ status: number; data: T }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(configuredServerUrl() + path, {
      method, redirect: 'error',
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
      // lets a save finish when the tab closes
      keepalive: method === 'PUT',
    });
    const text = await r.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!r.ok && !(method === 'PUT' && r.status === 409)) throw new AccountError(r.status, data?.error ?? `The server answered ${r.status}. Try again.`);
    if (r.status !== 204 && (!data || typeof data !== 'object')) throw new AccountError(503, 'Accounts aren’t available on this server.');
    return { status: r.status, data: data as T };
  } catch (e) {
    if (e instanceof AccountError) throw e;
    throw new AccountError(0, ctl.signal.aborted ? 'The server didn’t answer. Try again in a moment.' : 'Couldn’t reach the server. Check your connection.');
  } finally { clearTimeout(timer); }
}

function readJson<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
function readSession(): Session | null {
  const s = readJson<Session>(KEY);
  return s && typeof s.token === 'string' && typeof s.name === 'string' && Number.isInteger(s.rev) ? s : null;
}

/** JSON with sorted keys, so saves compare equal after a round trip through the database. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable((v as Record<string, unknown>)[k])).join(',') + '}';
  return JSON.stringify(v) ?? 'null';
}
const current = () => stable(snapshot());

/** This device's progress as an account save. */
export function snapshot(): CloudSave {
  return { v: 1, wallet: walletData(), profile: JSON.parse(JSON.stringify(profile)), name: settings.playerName, loadout: [settings.loadout[0], settings.loadout[1]] };
}

class Account {
  private session: Session | null = readSession();
  sync: SyncState = this.session ? (this.session.dirty ? 'offline' : 'synced') : 'idle';
  /** Whether this server keeps accounts. Null until asked. */
  enabled: boolean | null = null;
  /** Shown as a toast, e.g. when another device's progress was loaded. */
  onNotice: (msg: string) => void = () => {};
  onProgressLoaded: () => void = () => {};
  private listeners = new Set<() => void>();
  private applying = false;
  private lastJson = this.session ? current() : '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pushing: Promise<void> | null = null;
  private lastPull = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    // A storage event already has a matching save in its originating tab.
    onWallet(external => { if (!external) this.changed(); });
    onProfile(() => this.changed());
    onSettings((_, external) => { if (!external) this.changed(); });
    // Another tab signed in/out or synced: follow it.
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      const next = readSession();
      const switched = next?.token !== this.session?.token;
      const updated = next?.rev !== this.session?.rev;
      clearTimeout(this.timer);
      this.session = next;
      this.lastJson = next ? current() : '';
      this.setSync(next ? (next.dirty ? 'saving' : 'synced') : 'idle');
      if (next?.dirty) this.schedule(RETRY_DELAY);
      if (switched || updated) setTimeout(() => this.onProgressLoaded(), 0);
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.session) return;
      if (document.hidden) { if (this.session.dirty) void this.push(); }
      else if (Date.now() - this.lastPull > 30_000) void this.pull();
    });
    if (this.session) setTimeout(() => void this.pull(), 1500);
  }

  get signedIn() { return !!this.session; }
  get name() { return this.session?.name ?? ''; }
  get syncedAt() { return this.session?.syncedAt ?? 0; }
  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { for (const f of this.listeners) f(); }
  private setSync(s: SyncState) { this.sync = s; this.emit(); }
  private persist() {
    try { if (this.session) localStorage.setItem(KEY, JSON.stringify(this.session)); else localStorage.removeItem(KEY); } catch { /* storage disabled */ }
  }

  /** Asks the server once whether it keeps accounts (this also wakes a sleeping free server). */
  async checkEnabled(): Promise<boolean | null> {
    if (this.enabled !== null) return this.enabled;
    try { this.enabled = (await call<AccountStatus>('GET', '/account/status')).data?.enabled === true; }
    catch { return null; }
    this.emit();
    return this.enabled;
  }

  // ---- signing in and out

  async register(name: string, password: string) {
    const save = snapshot();
    const r = await call<AuthReply>('POST', '/account/register', { name, password, save });
    this.begin(r.data);
    this.lastJson = stable(save);
    this.changed();
  }

  async signIn(name: string, password: string) {
    const r = await call<AuthReply>('POST', '/account/login', { name, password });
    this.begin(r.data);
    if (r.data.save) this.apply(r.data.save);
    else { this.session!.dirty = true; this.persist(); void this.push(); }
  }

  /** Saves anything unsynced (briefly), ends the session and brings back the guest progress. */
  async signOut(discard = false) {
    const s = this.session;
    if (!s) return;
    if (!discard && s.dirty) await Promise.race([this.push(), new Promise((r) => setTimeout(r, 8000))]);
    if (this.session !== s) return;
    if (!discard && s.dirty) throw new Error('Some progress hasn’t synced.');
    void call('POST', '/account/logout', undefined, s.token, 10000).catch(() => {});
    this.toGuest();
  }

  async deleteAccount(password: string) {
    const s = this.session;
    if (!s) return;
    await call('POST', '/account/delete', { password }, s.token);
    if (this.session === s) this.toGuest();
  }

  private begin(r: AuthReply) {
    if (this.session || readSession()) throw new AccountError(409, 'Already signed in. Reload to continue.');
    const session = { token: r.token, name: r.account.name, rev: r.rev, dirty: false, syncedAt: Date.now() };
    try {
      localStorage.setItem(GUEST_KEY, JSON.stringify(snapshot()));
      localStorage.setItem(KEY, JSON.stringify(session));
    } catch {
      throw new AccountError(0, 'Enable browser storage and free up space to sign in without losing guest progress.');
    }
    this.enabled = true;
    this.session = session;
    this.setSync('synced');
  }

  private toGuest() {
    clearTimeout(this.timer);
    this.session = null;
    this.pushing = null;
    this.persist();
    const guest = readJson<unknown>(GUEST_KEY);
    this.apply(isCloudSave(guest) ? guest : null);
    try { localStorage.removeItem(GUEST_KEY); } catch { /* */ }
    this.lastJson = '';
    this.setSync('idle');
  }

  /** Load a save into the game. Null starts a fresh guest. */
  private apply(save: CloudSave | null) {
    this.applying = true;
    try {
      replaceWallet(save?.wallet ?? null);
      replaceProfile(save?.profile ?? null);
      if (save) settings.playerName = sanitizeName(save.name);
      const [p, s] = save?.loadout ?? [];
      // Unowned guns fall back to the starters when the loadout is checked against the wallet.
      settings.loadout = p && s && WEAPONS[p as WeaponId]?.slot === 'primary' && WEAPONS[s as WeaponId]?.slot === 'secondary' ? [p, s] : ['kestrel', 'p9'];
      saveSettings();
    } finally { this.applying = false; }
    this.lastJson = current();
  }

  // ---- syncing

  private changed() {
    const s = this.session;
    if (this.applying || !s) return;
    if (current() === this.lastJson) return;
    if (!s.dirty) { s.dirty = true; this.persist(); }
    this.setSync('saving');
    this.schedule(PUSH_DELAY);
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.push(), ms);
  }

  private expire(msg: string) {
    this.toGuest();
    this.onNotice(msg);
  }

  /** Sends the current progress. Another device's newer save wins and is loaded instead. */
  push(): Promise<void> {
    if (this.pushing) return this.pushing;
    const s = this.session;
    if (!s?.dirty) return Promise.resolve();
    clearTimeout(this.timer);
    const save = snapshot(), json = stable(save);
    this.setSync('saving');
    let task: Promise<void> | undefined;
    task = (async () => {
      try {
        const r = await call<SaveReply & DataReply>('PUT', '/account/data', { save, rev: s.rev }, s.token, 30000);
        if (this.session !== s) return;
        s.rev = r.data.rev;
        if (r.status === 409 && r.data.save && stable(r.data.save) !== json) {
          // Another device saved first. Its progress wins.
          s.dirty = false;
          this.apply(r.data.save);
          this.onNotice('Loaded newer progress saved on another device.');
        } else {
          // Saved (or the newer save was this same progress, e.g. from another tab).
          this.lastJson = json;
          // Changes made while this save was on its way still need sending, and so does a save
          // that met an empty account at a newer rev.
          s.dirty = current() !== json || (r.status === 409 && !r.data.save);
        }
        s.syncedAt = Date.now();
        this.persist();
        this.setSync(s.dirty ? 'saving' : 'synced');
        if (s.dirty) this.schedule(PUSH_DELAY);
      } catch (e) {
        if (this.session !== s) return;
        if (e instanceof AccountError && e.status === 401) { this.expire('You were signed out. Sign in again to load your account.'); return; }
        this.setSync('offline');
        this.schedule(RETRY_DELAY);
      } finally { if (this.pushing === task) this.pushing = null; }
    })();
    this.pushing = task;
    return task;
  }

  /** Loads the account's progress if another device saved since. */
  async pull() {
    const s = this.session;
    if (!s) return;
    this.lastPull = Date.now();
    if (s.dirty) return this.push();
    try {
      const r = await call<DataReply>('GET', '/account/data', undefined, s.token);
      if (this.session !== s) return;
      s.name = r.data.account.name;
      // If something changed meanwhile, the next save meets the newer rev and loads it instead.
      if (s.dirty || r.data.rev < s.rev) return;
      if (r.data.rev > s.rev) {
        s.rev = r.data.rev;
        if (r.data.save) { this.apply(r.data.save); this.onProgressLoaded(); }
      }
      s.syncedAt = Date.now();
      this.persist();
      this.setSync('synced');
    } catch (e) {
      if (this.session !== s) return;
      if (e instanceof AccountError && e.status === 401) { this.expire('You were signed out. Sign in again to load your account.'); return; }
      this.setSync('offline');
    }
  }
}

export const account = new Account();
