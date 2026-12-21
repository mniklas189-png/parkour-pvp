import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('account progress', () => {
  const request = vi.fn();
  const data = new Map<string, string>();

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    data.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost' });
    vi.stubGlobal('fetch', request.mockReset());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function register() {
    const { account, snapshot } = await import('../../apps/client/src/game/account');
    const { award, wallet } = await import('../../apps/client/src/game/shop');
    request.mockResolvedValueOnce(Response.json({ account: { name: 'Nova' }, token: 'test', rev: 1, save: snapshot() }));
    await account.register('Nova', 'test only');
    return { account, snapshot, award, wallet };
  }

  it('saves the chosen portrait with the account and restores the guest picture on sign-out', async () => {
    const { profile, selectArt, replaceProfile } = await import('../../apps/client/src/game/profile');
    const { buy, award } = await import('../../apps/client/src/game/shop');
    replaceProfile({ xp: 100 });
    expect(profile.portrait).toBe('runner');
    expect(buy('skin', 'warden')).toBe(true);
    expect(selectArt('portrait', 'warden')).toBe(true);
    const { account } = await register();
    award(1500);
    expect(buy('skin', 'nightfall')).toBe(true);
    expect(selectArt('portrait', 'nightfall')).toBe(true);
    request.mockResolvedValueOnce(Response.json({ rev: 2 }));
    await account.push();
    expect(JSON.parse(request.mock.lastCall![1].body).save.profile.portrait).toBe('nightfall');
    request.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await account.signOut();
    expect(profile.portrait).toBe('warden');
    replaceProfile({ xp: 100, portrait: 'unknown' });
    expect(profile).toMatchObject({ xp: 100, portrait: 'runner' });
  });

  it('keeps unsynced credits on failed sign-out and retries the save', async () => {
    const { account, award, wallet } = await register();
    award(100);
    request.mockRejectedValueOnce(new Error('offline'));
    await expect(account.signOut()).rejects.toThrow('synced');
    expect(account.signedIn).toBe(true);
    expect(account.sync).toBe('offline');
    expect(wallet.credits).toBe(1600);
    request.mockResolvedValueOnce(Response.json({ rev: 2 }));
    await vi.advanceTimersByTimeAsync(20000);
    expect(account.sync).toBe('synced');
    expect(JSON.parse(request.mock.lastCall![1].body).save.wallet.credits).toBe(1600);
    request.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await account.signOut();
    expect(wallet.credits).toBe(1500);
  });

  it('loads the newer save on conflict and does not send it back as a local edit', async () => {
    const { account, snapshot, award, wallet } = await register();
    const save = snapshot();
    save.wallet.credits = 2000;
    award(50);
    request.mockResolvedValueOnce(Response.json({ rev: 2, save }, { status: 409 }));
    await account.push();
    expect(wallet.credits).toBe(2000);
    await vi.advanceTimersByTimeAsync(30000);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('ignores a delayed read that predates a successful save', async () => {
    const { account, snapshot, award, wallet } = await register();
    const stale = snapshot();
    let finish!: (value: Response) => void;
    request.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
    const pull = account.pull();
    award(250);
    request.mockResolvedValueOnce(Response.json({ rev: 2 }));
    await account.push();
    finish(Response.json({ account: { name: 'Nova' }, save: stale, rev: 1 }));
    await pull;
    expect(wallet.credits).toBe(1750);
    expect(JSON.parse(data.get('vr.account.v1')!).rev).toBe(2);
  });
});
