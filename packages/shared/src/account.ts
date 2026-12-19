/**
 * Optional accounts: the rules the sign-up form and the server both check.
 * Playing as a guest needs none of this. An account only keeps a copy of the save in the cloud.
 */
import { sanitizeChat } from './social';

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 16;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
/** Largest cloud save the server keeps (JSON bytes). A full save is a few kilobytes. */
export const SAVE_MAX_BYTES = 64 * 1024;

/** Why a username can't be used, or null if it is fine. */
export function usernameProblem(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return 'Enter a username.';
  const s = raw.trim();
  if (s.length < USERNAME_MIN) return `Usernames need at least ${USERNAME_MIN} characters.`;
  if (s.length > USERNAME_MAX) return `Usernames can have up to ${USERNAME_MAX} characters.`;
  if (!/^[A-Za-z0-9_.-]+$/.test(s)) return 'Use letters, numbers, dots, dashes and underscores only.';
  if (sanitizeChat(s) !== s) return 'That username isn’t allowed.';
  return null;
}

/** Usernames are unique regardless of case: "Nova" and "nova" are the same account. */
export const usernameKey = (s: string) => s.trim().toLowerCase();

export function passwordProblem(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return 'Enter a password.';
  if (raw.length < PASSWORD_MIN) return `Passwords need at least ${PASSWORD_MIN} characters.`;
  if (raw.length > PASSWORD_MAX) return `Passwords can have up to ${PASSWORD_MAX} characters.`;
  return null;
}

/**
 * What an account keeps: one device's progress, written by the client.
 * The server stores it as is (size-capped). The client re-validates it when loading.
 */
export interface CloudSave {
  v: 1;
  wallet: Record<string, unknown>;
  profile: Record<string, unknown>;
  name: string;
  loadout: [string, string];
}

/** Light shape check for an untrusted save. */
export function isCloudSave(x: unknown): x is CloudSave {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const s = x as Record<string, unknown>;
  const obj = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  return s.v === 1 && obj(s.wallet) && obj(s.profile) && typeof s.name === 'string'
    && Array.isArray(s.loadout) && s.loadout.length === 2 && s.loadout.every((l) => typeof l === 'string');
}

export interface AccountInfo { name: string; created: number }
/** GET /account/status */
export interface AccountStatus { enabled: boolean }
/** POST /account/register and /account/login */
export interface AuthReply { token: string; account: AccountInfo; save: CloudSave | null; rev: number }
/** GET /account/data */
export interface DataReply { account: AccountInfo; save: CloudSave | null; rev: number }
/** PUT /account/data: 200 { rev } or 409 DataReply when another device saved first. */
export interface SaveReply { rev: number }
