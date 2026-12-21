import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CATALOG, EMOTES, itemKey, type CloudSave } from '@vr/shared';

const PORT = 19000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(path.join(tmpdir(), 'vr-accounts-'));
let proc: ChildProcess;
// Runs against the JSON file store by default. Set VR_TEST_DATABASE_URL to an empty Postgres database to test that store instead.
const DB = process.env.VR_TEST_DATABASE_URL;
const storeEnv = { DATABASE_URL: DB ?? '', VR_DATA_DIR: dir, VR_TRUST_PROXY: '1' };

async function start(env: Record<string, string>, port = PORT) {
  const p = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/index.ts'], { env: { ...process.env, VR_HOST: '127.0.0.1', PORT: String(port), ...env }, stdio: 'pipe' });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return p; } catch { /* */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  p.kill();
  throw new Error('server did not start');
}

beforeAll(async () => { proc = await start(storeEnv); }, 20000);
afterAll(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

const save = (credits: number): CloudSave => ({ v: 1, wallet: { credits, owned: ['weapon:longbow'] }, profile: { kills: 3 }, name: 'Nova', loadout: ['longbow', 'p9'] });
// Each test client gets its own forwarded address, so the per-address sign-in limit doesn't spill between tests.
let ipSeq = 0;
function api(ip = `10.0.0.${++ipSeq}`) {
  return async (method: string, url: string, body?: object, token?: string) => {
    const r = await fetch(BASE + url, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
}

describe('accounts', () => {
  it('answers the CORS preflight the browser sends before JSON or Authorization requests', async () => {
    const r = await fetch(BASE + '/account/data', { method: 'OPTIONS', headers: { origin: 'https://example.github.io', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization,content-type' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-methods')).toContain('PUT');
    expect(r.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('reports accounts as enabled with a store', async () => {
    const r = await api()('GET', '/account/status');
    expect(r.body).toEqual({ enabled: true });
  });

  it('grants the full collection once by account key, independent of display name', async () => {
    const call = api();
    const credentials = { name: 'Cuziamcat', password: 'test password' };
    const reg = await call('POST', '/account/register', { ...credentials, save: save(1500) });
    const data = (await call('GET', '/account/data', undefined, reg.body.token)).body;
    expect(data.save.profile).toEqual({ kills: 3 });
    expect(data.save.wallet.credits).toBe(100_000_000);
    const owned = data.save.wallet.owned;
    expect(new Set(owned).size).toBe(owned.length);
    for (const i of [...CATALOG, ...EMOTES.filter(e => e.price).map(e => ({ kind: 'emote' as const, id: e.id }))])
      expect(owned).toContain(itemKey(i.kind, i.id));
    data.save.wallet.credits -= 500;
    expect((await call('PUT', '/account/data', { save: data.save, rev: data.rev }, reg.body.token)).status).toBe(200);
    expect((await call('POST', '/account/login', credentials)).body.save.wallet.credits).toBe(99_999_500);
    const other = await call('POST', '/account/register', { ...credentials, name: 'OtherUser', save: { ...save(1500), name: 'cuziamcat' } });
    expect((await call('GET', '/account/data', undefined, other.body.token)).body.save.wallet.credits).toBe(1500);
  });

  it('registers, signs in, syncs and rejects stale saves', async () => {
    const call = api();
    const reg = await call('POST', '/account/register', { name: 'Nova_1', password: 'correct horse', save: save(1500) });
    expect(reg.status).toBe(201);
    expect(reg.body.account.name).toBe('Nova_1');
    expect(reg.body.rev).toBe(1);
    expect(reg.body.save.wallet.credits).toBe(1500);
    const a = reg.body.token as string;

    // same name in another case is taken
    expect((await call('POST', '/account/register', { name: 'nova_1', password: 'whatever123' })).status).toBe(409);

    // wrong password / unknown user give the same answer
    const bad = await call('POST', '/account/login', { name: 'NOVA_1', password: 'wrong password' });
    const unknown = await call('POST', '/account/login', { name: 'nobody_here', password: 'wrong password' });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bad.body.error).toBe(unknown.body.error);

    // second device signs in (case-insensitive) and gets the save
    const login = await call('POST', '/account/login', { name: 'NOVA_1', password: 'correct horse' });
    expect(login.status).toBe(200);
    expect(login.body.save.wallet.credits).toBe(1500);
    const b = login.body.token as string;
    expect(b).not.toBe(a);

    // device A saves first
    const put = await call('PUT', '/account/data', { save: save(1800), rev: 1 }, a);
    expect(put).toEqual({ status: 200, body: { rev: 2 } });
    // device B still thinks it's at rev 1: conflict returns the newer save instead of overwriting it
    const stale = await call('PUT', '/account/data', { save: save(900), rev: 1 }, b);
    expect(stale.status).toBe(409);
    expect(stale.body.rev).toBe(2);
    expect(stale.body.save.wallet.credits).toBe(1800);
    const got = await call('GET', '/account/data', undefined, b);
    expect(got.body.save.wallet.credits).toBe(1800);

    // passwords and tokens are never stored in plain text
    if (!DB) {
      const file = readFileSync(path.join(dir, 'accounts.json'), 'utf8');
      expect(file).not.toContain('correct horse');
      expect(file).not.toContain(a);
    }

    // signing out ends only that session
    expect((await call('POST', '/account/logout', undefined, a)).status).toBe(204);
    expect((await call('GET', '/account/data', undefined, a)).status).toBe(401);
    expect((await call('GET', '/account/data', undefined, b)).status).toBe(200);
  });

  it('validates names, passwords and saves', async () => {
    const call = api();
    expect((await call('POST', '/account/register', { name: 'ab', password: 'longenough' })).status).toBe(400);
    expect((await call('POST', '/account/register', { name: 'has space', password: 'longenough' })).status).toBe(400);
    expect((await call('POST', '/account/register', { name: 'shithead', password: 'longenough' })).status).toBe(400);
    expect((await call('POST', '/account/register', { name: 'okname', password: 'short' })).status).toBe(400);
    expect((await call('POST', '/account/register', { name: 'okname', password: 'longenough', save: { junk: true } })).status).toBe(400);
    const big = { ...save(1), profile: { pad: 'x'.repeat(70_000) } };
    expect((await call('POST', '/account/register', { name: 'okname', password: 'longenough', save: big })).status).toBe(413);
    const multibyte = { ...save(1), profile: { pad: 'é'.repeat(33_000) } };
    expect((await call('POST', '/account/register', { name: 'okname', password: 'longenough', save: multibyte })).status).toBe(413);
    expect((await call('GET', '/account/data', undefined, 'not-a-token')).status).toBe(401);
  });

  it('deletes an account only with its password', async () => {
    const call = api();
    const reg = await call('POST', '/account/register', { name: 'Leaving', password: 'goodbye123' });
    const t = reg.body.token;
    expect((await call('POST', '/account/delete', { password: 'nope' }, t)).status).toBe(401);
    expect((await call('POST', '/account/delete', { password: 'goodbye123' }, t)).status).toBe(204);
    expect((await call('GET', '/account/data', undefined, t)).status).toBe(401);
    expect((await call('POST', '/account/login', { name: 'Leaving', password: 'goodbye123' })).status).toBe(401);
    // the name is free again
    expect((await call('POST', '/account/register', { name: 'leaving', password: 'another123' })).status).toBe(201);
  });

  it('slows down repeated sign-in attempts', async () => {
    const call = api();
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await call('POST', '/account/login', { name: 'Nova_1', password: 'guess' + i })).status);
    expect(codes).toContain(429);
    // the account itself is now protected from other addresses too
    const other = await api()('POST', '/account/login', { name: 'Nova_1', password: 'correct horse' });
    expect(other.status).toBe(429);
  });

  it('keeps accounts after a restart', async () => {
    proc.kill();
    await new Promise((r) => proc.once('exit', r));
    proc = await start(storeEnv);
    const r = await api()('POST', '/account/login', { name: 'leaving', password: 'another123' });
    expect(r.status).toBe(200);
  }, 20000);

  it('turns accounts off on Render without a database, since its disk is wiped on restart', async () => {
    const port = PORT + 1000;
    const p = await start({ RENDER: 'true', VR_DATA_DIR: '', DATABASE_URL: '' }, port);
    try {
      const s = await (await fetch(`http://127.0.0.1:${port}/account/status`)).json();
      expect(s).toEqual({ enabled: false });
      const r = await fetch(`http://127.0.0.1:${port}/account/login`, { method: 'POST', body: '{}' });
      expect(r.status).toBe(503);
    } finally { p.kill(); }
  }, 20000);
});
