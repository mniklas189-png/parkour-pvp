import { promises as fs, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

/**
 * Where accounts live.
 *  - DATABASE_URL set: Postgres (production; any host, e.g. Neon).
 *  - VR_DATA_DIR set, or running locally: a JSON file (dev, Docker with a volume, a VPS).
 *  - On Render without a database: no store. Its disk is wiped on every deploy and idle restart,
 *    so accounts would silently disappear. The client then shows accounts as unavailable.
 */
export interface AccountRow { id: string; name: string; key: string; pass: string; save: unknown; rev: number; created: number }
export type WriteResult = { ok: true; rev: number } | { ok: false; rev: number; save: unknown };

export interface AccountStore {
  readonly kind: 'postgres' | 'file';
  init(): Promise<void>;
  byKey(key: string): Promise<AccountRow | null>;
  byId(id: string): Promise<AccountRow | null>;
  /** Null when the name is taken. */
  create(name: string, key: string, pass: string, save: unknown): Promise<AccountRow | null>;
  /** Saves only if the account is still at baseRev, so a stale device can't overwrite newer progress. */
  writeSave(id: string, save: unknown, baseRev: number): Promise<WriteResult | null>;
  addSession(hash: string, id: string): Promise<void>;
  /** Account id for a live session, refreshing its last-seen time. */
  session(hash: string): Promise<string | null>;
  dropSession(hash: string): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Sessions expire after this long unused. */
export const SESSION_DAYS = 180;
/** Oldest sessions beyond this many per account are dropped. */
const MAX_SESSIONS = 20;
const DAY = 86_400_000;

export function pickStore(env = process.env): AccountStore | null {
  if (env.DATABASE_URL) return new PgStore(env.DATABASE_URL);
  if (env.VR_DATA_DIR) return new FileStore(env.VR_DATA_DIR);
  if (env.RENDER) return null;
  return new FileStore(path.resolve('.data'));
}

// ---------------------------------------------------------------- JSON file

interface FileData { nextId: number; accounts: AccountRow[]; sessions: Record<string, { id: string; seen: number }> }

export class FileStore implements AccountStore {
  readonly kind = 'file' as const;
  private file: string;
  private data: FileData = { nextId: 1, accounts: [], sessions: {} };
  private writing: Promise<void> | null = null;
  private dirty = false;

  constructor(dir: string) { this.file = path.join(dir, 'accounts.json'); }

  async init() {
    mkdirSync(path.dirname(this.file), { recursive: true });
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as FileData;
      if (!Array.isArray(raw.accounts) || !raw.sessions || !Number.isSafeInteger(raw.nextId)) throw new Error('Invalid account store');
      this.data = raw;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    const cutoff = Date.now() - SESSION_DAYS * DAY;
    for (const [h, s] of Object.entries(this.data.sessions)) if (s.seen < cutoff) delete this.data.sessions[h];
  }

  /** Write the whole file atomically; changes made during a write are written right after it. */
  private persist() {
    this.dirty = true;
    if (this.writing) return this.writing;
    const run = async () => {
      while (this.dirty) {
        this.dirty = false;
        const tmp = this.file + '.tmp';
        await fs.writeFile(tmp, JSON.stringify(this.data), { mode: 0o600 });
        await fs.rename(tmp, this.file);
      }
      this.writing = null;
    };
    this.writing = run().catch((e) => { this.writing = null; throw e; });
    return this.writing;
  }

  private persistQuietly() { this.persist().catch((e) => console.warn('[accounts] could not write', this.file, e)); }

  async byKey(key: string) { return this.data.accounts.find((a) => a.key === key) ?? null; }
  async byId(id: string) { return this.data.accounts.find((a) => a.id === id) ?? null; }

  async create(name: string, key: string, pass: string, save: unknown) {
    if (this.data.accounts.some(a => a.key === key)) return null;
    const row: AccountRow = { id: String(this.data.nextId++), name, key, pass, save, rev: 1, created: Date.now() };
    this.data.accounts.push(row);
    await this.persist();
    return row;
  }

  async writeSave(id: string, save: unknown, baseRev: number): Promise<WriteResult | null> {
    const a = await this.byId(id);
    if (!a) return null;
    if (a.rev !== baseRev) return { ok: false, rev: a.rev, save: a.save };
    a.save = save;
    a.rev++;
    await this.persist();
    return { ok: true, rev: a.rev };
  }

  async addSession(hash: string, id: string) {
    this.data.sessions[hash] = { id, seen: Date.now() };
    const mine = Object.entries(this.data.sessions).filter(([, s]) => s.id === id).sort((a, b) => b[1].seen - a[1].seen);
    for (const [h] of mine.slice(MAX_SESSIONS)) delete this.data.sessions[h];
    await this.persist();
  }

  async session(hash: string) {
    const s = this.data.sessions[hash];
    if (!s) return null;
    if (s.seen < Date.now() - SESSION_DAYS * DAY) { delete this.data.sessions[hash]; this.persistQuietly(); return null; }
    // Only rewrite the file for this about once a day per session.
    if (Date.now() - s.seen > DAY) { s.seen = Date.now(); this.persistQuietly(); }
    return s.id;
  }

  async dropSession(hash: string) {
    if (!this.data.sessions[hash]) return;
    delete this.data.sessions[hash];
    await this.persist();
  }

  async remove(id: string) {
    this.data.accounts = this.data.accounts.filter((a) => a.id !== id);
    for (const [h, s] of Object.entries(this.data.sessions)) if (s.id === id) delete this.data.sessions[h];
    await this.persist();
  }
}

// ---------------------------------------------------------------- Postgres

const SCHEMA = `
create table if not exists vr_accounts (
  id bigserial primary key,
  name text not null,
  name_key text not null unique,
  pass text not null,
  save jsonb,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists vr_sessions (
  token_hash text primary key,
  account_id bigint not null references vr_accounts(id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index if not exists vr_sessions_account on vr_sessions (account_id);
`;

const ROW = `id::text as id, name, name_key as key, pass, save, rev, (extract(epoch from created_at) * 1000)::float8 as created`;

export class PgStore implements AccountStore {
  readonly kind = 'postgres' as const;
  private pool: pg.Pool;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 });
    // Serverless databases close idle connections when they scale to zero. Without this handler
    // that 'error' event would crash the game server.
    this.pool.on('error', (e) => console.warn('[accounts] idle database connection closed:', e.message));
  }

  async init() {
    await this.pool.query(SCHEMA);
    await this.pool.query(`delete from vr_sessions where seen_at < now() - make_interval(days => $1)`, [SESSION_DAYS]);
  }

  private async one(sql: string, args: unknown[]): Promise<AccountRow | null> {
    const r = await this.pool.query(sql, args);
    return (r.rows[0] as AccountRow | undefined) ?? null;
  }

  byKey(key: string) { return this.one(`select ${ROW} from vr_accounts where name_key = $1`, [key]); }
  byId(id: string) { return this.one(`select ${ROW} from vr_accounts where id = $1`, [id]); }

  create(name: string, key: string, pass: string, save: unknown) {
    return this.one(`insert into vr_accounts (name, name_key, pass, save) values ($1, $2, $3, $4::jsonb)
      on conflict (name_key) do nothing returning ${ROW}`, [name, key, pass, JSON.stringify(save ?? null)]);
  }

  async writeSave(id: string, save: unknown, baseRev: number): Promise<WriteResult | null> {
    const r = await this.pool.query(`update vr_accounts set save = $2::jsonb, rev = rev + 1, updated_at = now()
      where id = $1 and rev = $3 returning rev`, [id, JSON.stringify(save), baseRev]);
    if (r.rows[0]) return { ok: true, rev: r.rows[0].rev };
    const cur = await this.byId(id);
    return cur ? { ok: false, rev: cur.rev, save: cur.save } : null;
  }

  async addSession(hash: string, id: string) {
    await this.pool.query(`insert into vr_sessions (token_hash, account_id) values ($1, $2)`, [hash, id]);
    await this.pool.query(`delete from vr_sessions where account_id = $1 and token_hash not in
      (select token_hash from vr_sessions where account_id = $1 order by seen_at desc limit $2)`, [id, MAX_SESSIONS]);
  }

  async session(hash: string) {
    const r = await this.pool.query(`update vr_sessions set seen_at = now()
      where token_hash = $1 and seen_at > now() - make_interval(days => $2) returning account_id::text as id`, [hash, SESSION_DAYS]);
    return (r.rows[0]?.id as string | undefined) ?? null;
  }

  async dropSession(hash: string) { await this.pool.query(`delete from vr_sessions where token_hash = $1`, [hash]); }
  async remove(id: string) { await this.pool.query(`delete from vr_accounts where id = $1`, [id]); }
}
