import type { IncomingMessage, ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import { isIP } from 'node:net';
import {
  CATALOG, EMOTES, itemKey, usernameProblem, usernameKey, passwordProblem, isCloudSave, SAVE_MAX_BYTES, USERNAME_MAX, PASSWORD_MAX,
  type AccountInfo, type AccountStatus, type AuthReply, type DataReply, type SaveReply,
} from '@vr/shared';
import { AccountStore, AccountRow } from './store';

/**
 * Optional accounts over plain HTTP (the game connection never needs one).
 *  GET  /account/status     { enabled }
 *  POST /account/register   { name, password, save? }  -> AuthReply
 *  POST /account/login      { name, password }         -> AuthReply
 *  POST /account/logout     (Bearer)
 *  GET  /account/data       (Bearer)                   -> DataReply
 *  PUT  /account/data       (Bearer) { save, rev }     -> { rev } | 409 DataReply
 *  POST /account/delete     (Bearer) { password }
 * No email is collected, so there is no password reset.
 */
const BODY_MAX = SAVE_MAX_BYTES + 4096;

// ---- passwords: scrypt, salted, parameters stored with the hash
const SCRYPT = { N: 16384, r: 8, p: 1 };
function scrypt(password: string, salt: Buffer, len: number, o = SCRYPT) {
  return new Promise<Buffer>((res, rej) => crypto.scrypt(password.normalize('NFC'), salt, len, { ...o, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));
}
export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 32);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkPassword(password: string, stored: string) {
  const [alg, n, r, p, salt, key] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(password, Buffer.from(salt, 'base64'), want.length, { N: +n, r: +r, p: +p });
  return crypto.timingSafeEqual(got, want);
}
// Unknown usernames still cost one hash, so response times don't reveal which names exist.
let dummyHash: Promise<string> | null = null;

// ---- sessions: random bearer tokens, only their hash is stored
const newToken = () => crypto.randomBytes(32).toString('base64url');
const tokenHash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

// ---- rate limits: token buckets
class Buckets {
  private map = new Map<string, { n: number; t: number }>();
  constructor(private cap: number, private perSec: number) {}
  private level(key: string, now: number) {
    const b = this.map.get(key) ?? { n: this.cap, t: now };
    b.n = Math.min(this.cap, b.n + ((now - b.t) / 1000) * this.perSec);
    b.t = now;
    this.map.set(key, b);
    return b;
  }
  /** Spend one token; false when the bucket is empty. */
  take(key: string) {
    const now = Date.now();
    const b = this.level(key, now);
    if (this.map.size > 20_000) this.prune(now);
    if (b.n < 1) return false;
    b.n -= 1;
    return true;
  }
  /** True when a token is left, without spending it. */
  has(key: string) { return this.level(key, Date.now()).n >= 1; }
  private prune(now: number) {
    for (const [k, b] of this.map) if (b.n + ((now - b.t) / 1000) * this.perSec >= this.cap) this.map.delete(k);
  }
}
const authByIp = new Buckets(10, 1 / 20); // sign-up / sign-in / delete: burst of 10, then one per 20 s
const failsByName = new Buckets(8, 1 / 60); // wrong passwords for one account, from any address
const requestsByIp = new Buckets(60, 2);
const savesByAccount = new Buckets(20, 1 / 3);

class HttpError extends Error { constructor(public status: number, msg: string, public extra?: object) { super(msg); } }

function clientIp(req: IncomingMessage) {
  // Trust only the hop added by the hosting proxy. Direct clients control their own headers.
  if (process.env.RENDER || process.env.VR_TRUST_PROXY === '1') {
    const header = req.headers['x-forwarded-for'];
    const last = (Array.isArray(header) ? header.at(-1) : header)?.split(',').at(-1)?.trim();
    if (last && isIP(last)) return last;
  }
  return req.socket.remoteAddress || '?';
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      // Keep draining an oversized body (without storing it) so the 413 reply can still be sent.
      if (size > BODY_MAX) { chunks.length = 0; reject(new HttpError(413, 'Save is too large.')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (size > BODY_MAX) return;
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        resolve(v);
      } catch { reject(new HttpError(400, 'Bad request.')); }
    });
    req.on('error', reject);
  });
}

function checkSave(save: unknown) {
  if (!isCloudSave(save)) throw new HttpError(400, 'Save data is not valid.');
  if (Buffer.byteLength(JSON.stringify(save)) > SAVE_MAX_BYTES) throw new HttpError(413, 'Save is too large.');
  return save;
}

const info = (a: AccountRow): AccountInfo => ({ name: a.name, created: a.created });

export function accountRoutes(store: AccountStore | null) {
  let ready: Promise<void> | null = null;
  // Retry a failed database connection on the next request instead of disabling accounts until restart.
  const init = () => (ready ??= store!.init().catch((e) => { ready = null; console.warn('[accounts] store unavailable:', e.message); throw new HttpError(503, 'Accounts are unavailable right now. Try again soon.'); }));
  if (store) void init().then(() => console.log(`[accounts] using ${store.kind} store`), () => {});
  else console.log('[accounts] disabled: set DATABASE_URL to enable accounts on this host');

  // Apply once on authenticated reads, including sessions opened before deployment.
  async function grantCollection(acc: AccountRow): Promise<AccountRow> {
    if (acc.key !== 'cuziamcat') return acc;
    const previous = isCloudSave(acc.save) ? acc.save : null;
    const wallet = previous?.wallet ?? {};
    if (wallet.collectionGranted === true) return acc;
    const owned = new Set(Array.isArray(wallet.owned) ? wallet.owned : []);
    for (const { kind, id } of CATALOG) owned.add(itemKey(kind, id));
    for (const emote of EMOTES) if (emote.price) owned.add(itemKey('emote', emote.id));
    const credits = typeof wallet.credits === 'number' ? wallet.credits : 0;
    const save = checkSave({
      ...(previous ?? { v: 1, profile: {}, name: acc.name, loadout: ['kestrel', 'p9'] }),
      wallet: { ...wallet, ver: 2, credits: Math.max(100_000_000, credits), owned: [...owned], collectionGranted: true },
    });
    const result = await store!.writeSave(acc.id, save, acc.rev);
    if (!result) throw new HttpError(401, 'Sign in again.');
    return { ...acc, save: result.ok ? save : result.save, rev: result.rev };
  }

  async function auth(req: IncomingMessage) {
    const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
    if (!m) throw new HttpError(401, 'Sign in again.');
    const hash = tokenHash(m[1]);
    const id = await store!.session(hash);
    const acc = id && await store!.byId(id);
    if (!acc) throw new HttpError(401, 'Your session expired. Sign in again.');
    return { acc, hash };
  }

  async function startSession(acc: AccountRow): Promise<AuthReply> {
    const token = newToken();
    await store!.addSession(tokenHash(token), acc.id);
    return { token, account: info(acc), save: isCloudSave(acc.save) ? acc.save : null, rev: acc.rev };
  }

  async function verify(acc: AccountRow | null, password: string, nameKey: string) {
    if (!failsByName.has(nameKey)) throw new HttpError(429, 'Too many wrong passwords for this account. Try again in a few minutes.');
    let ok = false;
    if (acc) ok = await checkPassword(password, acc.pass);
    else await checkPassword(password, await (dummyHash ??= hashPassword('not a real password')));
    if (!ok) { failsByName.take(nameKey); throw new HttpError(401, 'Wrong username or password.'); }
  }

  async function route(req: IncomingMessage, url: string, ip: string): Promise<{ status: number; body?: object }> {
    if (url === '/account/status' && req.method === 'GET') {
      if (store) await init().catch(() => {});
      return { status: 200, body: { enabled: !!store && !!ready } satisfies AccountStatus };
    }
    if (!store) throw new HttpError(503, 'Accounts aren’t set up on this server.');
    if (!requestsByIp.take(ip)) throw new HttpError(429, 'Too many requests. Slow down a little.');
    await init();

    if (url === '/account/register' && req.method === 'POST') {
      if (!authByIp.take(ip)) throw new HttpError(429, 'Too many attempts. Try again in a minute.');
      const b = await readJson(req);
      const problem = usernameProblem(b.name) ?? passwordProblem(b.password);
      if (problem) throw new HttpError(400, problem);
      const name = (b.name as string).trim();
      const save = b.save == null ? null : checkSave(b.save);
      const acc = await store.create(name, usernameKey(name), await hashPassword(b.password as string), save);
      if (!acc) throw new HttpError(409, 'That username is taken.');
      return { status: 201, body: await startSession(acc) };
    }
    if (url === '/account/login' && req.method === 'POST') {
      if (!authByIp.take(ip)) throw new HttpError(429, 'Too many attempts. Try again in a minute.');
      const b = await readJson(req);
      if (typeof b.name !== 'string' || typeof b.password !== 'string' || !b.name.trim() || !b.password) throw new HttpError(400, 'Enter your username and password.');
      if (b.name.trim().length > USERNAME_MAX || b.password.length > PASSWORD_MAX) throw new HttpError(401, 'Wrong username or password.');
      const key = usernameKey(b.name);
      const acc = await store.byKey(key);
      await verify(acc, b.password, key);
      return { status: 200, body: await startSession(await grantCollection(acc!)) };
    }
    if (url === '/account/logout' && req.method === 'POST') {
      const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
      if (m) await store.dropSession(tokenHash(m[1]));
      return { status: 204 };
    }
    if (url === '/account/data' && req.method === 'GET') {
      const acc = await grantCollection((await auth(req)).acc);
      return { status: 200, body: { account: info(acc), save: isCloudSave(acc.save) ? acc.save : null, rev: acc.rev } satisfies DataReply };
    }
    if (url === '/account/data' && req.method === 'PUT') {
      const { acc } = await auth(req);
      if (!savesByAccount.take(acc.id)) throw new HttpError(429, 'Saving too often.');
      const b = await readJson(req);
      const save = checkSave(b.save);
      const rev = Number(b.rev);
      if (!Number.isInteger(rev)) throw new HttpError(400, 'Bad request.');
      const r = await store.writeSave(acc.id, save, rev);
      if (!r) throw new HttpError(401, 'Your session expired. Sign in again.');
      if (!r.ok) return { status: 409, body: { account: info(acc), save: isCloudSave(r.save) ? r.save : null, rev: r.rev } satisfies DataReply };
      return { status: 200, body: { rev: r.rev } satisfies SaveReply };
    }
    if (url === '/account/delete' && req.method === 'POST') {
      if (!authByIp.take(ip)) throw new HttpError(429, 'Too many attempts. Try again in a minute.');
      const { acc } = await auth(req);
      const b = await readJson(req);
      await verify(acc, typeof b.password === 'string' ? b.password : '', acc.key);
      await store.remove(acc.id);
      return { status: 204 };
    }
    throw new HttpError(404, 'Not found.');
  }

  /** Handles /account/*. Returns false for any other path. */
  return function handle(req: IncomingMessage, res: ServerResponse): boolean {
    const url = (req.url ?? '').split('?')[0];
    if (url !== '/account' && !url.startsWith('/account/')) return false;
    if (req.method === 'OPTIONS') {
      // CORS preflight: the client sends JSON bodies and an Authorization header from another origin.
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type, authorization',
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return true;
    }
    const ip = clientIp(req);
    route(req, url, ip).then(({ status, body }) => {
      if (body) { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); }
      else { res.writeHead(status); res.end(); }
    }, (e: unknown) => {
      const status = e instanceof HttpError ? e.status : 500;
      if (!(e instanceof HttpError)) console.error('[accounts]', e);
      if (res.headersSent) return;
      res.writeHead(status, { 'content-type': 'application/json', ...(status === 413 ? { connection: 'close' } : {}) });
      res.end(JSON.stringify({ error: e instanceof HttpError ? e.message : 'Something went wrong. Try again.' }));
    });
    return true;
  };
}
