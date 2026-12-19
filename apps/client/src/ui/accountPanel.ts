import { usernameProblem, passwordProblem, USERNAME_MAX, PASSWORD_MAX } from '@vr/shared';
import { account } from '../game/account';
import { h, clear } from './dom';
import { ICONS } from './icons';
import './account.css';

type Mode = 'idle' | 'create' | 'signin' | 'delete';

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(t).toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
}

function syncLine() {
  switch (account.sync) {
    case 'saving': return 'Saving to your account…';
    case 'offline': return 'Can’t reach the server. Your progress stays on this device and syncs when it’s back.';
    case 'synced': return `Progress saved to your account ${ago(account.syncedAt)}.`;
    default: return '';
  }
}

/**
 * The account card at the top of the Profile screen. Optional: guests see one short invitation.
 * It redraws itself; onSwapped runs after sign-in or sign-out replaced the progress on screen.
 */
export function accountPanel(opts: { toast: (msg: string) => void; onSwapped: () => void }): HTMLElement {
  const root = h('section', { class: 'acct', 'aria-label': 'Account' });
  let mode: Mode = 'idle';
  let busy = false;

  const icon = () => h('i', { class: 'acct-ico', 'aria-hidden': 'true', innerHTML: ICONS.cloud });
  const copy = (title: string | Node, text: string, cls = '') => h('div', { class: 'acct-copy' }, h('b', null, title), h('small', { class: cls }, text));
  const go = (m: Mode) => {
    mode = m;
    // Only ask whether this server keeps accounts once the player wants one. Viewing Profile stays offline.
    if ((m === 'create' || m === 'signin') && account.enabled === null) void account.checkEnabled();
    render();
    root.querySelector<HTMLInputElement>('input')?.focus();
  };

  function render() {
    clear(root);
    root.classList.toggle('on', account.signedIn);
    root.classList.toggle('form', mode !== 'idle');
    if (mode === 'create' || mode === 'signin' || mode === 'delete') { root.appendChild(form(mode)); return; }

    if (account.signedIn) {
      root.append(icon(),
        copy(h('span', null, 'Signed in as ', h('em', null, account.name)), syncLine(), 'acct-sync'),
        h('div', { class: 'acct-actions' },
          h('button', { class: 'btn small', onclick: signOut }, 'Sign out'),
          h('button', { class: 'btn small acct-danger', onclick: () => go('delete') }, 'Delete account')));
      return;
    }
    if (account.enabled === false) {
      root.append(icon(), copy('Accounts aren’t available here', 'This server doesn’t keep accounts yet. Your progress is saved in this browser.'));
      return;
    }
    root.append(icon(),
      copy('Save your progress', 'Optional. An account keeps your credits, items and stats safe and lets you play on any device. You can keep playing as a guest.'),
      h('div', { class: 'acct-actions' },
        h('button', { class: 'btn primary small', onclick: () => go('create') }, 'Create account'),
        h('button', { class: 'btn small', onclick: () => go('signin') }, 'Sign in')));
  }

  function form(m: 'create' | 'signin' | 'delete') {
    const msg = h('p', { class: 'acct-msg', role: 'status', 'aria-live': 'polite' });
    const show = (text: string, error = false) => { msg.textContent = text; msg.classList.toggle('err', error); };
    const user = m === 'delete' ? null : h('input', { type: 'text', name: 'username', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', maxLength: USERNAME_MAX, 'aria-label': 'Username' });
    const pass = h('input', { type: 'password', name: 'password', autocomplete: m === 'create' ? 'new-password' : 'current-password', maxLength: PASSWORD_MAX, 'aria-label': 'Password' });
    const submitLabel = m === 'create' ? 'Create account' : m === 'signin' ? 'Sign in' : 'Delete for good';
    const submit = h('button', { type: 'submit', class: 'btn small ' + (m === 'delete' ? 'acct-danger' : 'primary') }, submitLabel);
    const cancel = h('button', { type: 'button', class: 'btn small', onclick: () => { if (!busy) go('idle'); } }, 'Cancel');

    const run = async (e: Event) => {
      e.preventDefault();
      if (busy) return;
      const name = user?.value.trim() ?? '', pw = pass.value;
      const problem = m === 'create' ? usernameProblem(name) ?? passwordProblem(pw)
        : m === 'signin' ? (!name || !pw ? 'Enter your username and password.' : null)
        : (!pw ? 'Enter your password to confirm.' : null);
      if (problem) { show(problem, true); (problem.includes('assword') ? pass : user ?? pass).focus(); return; }
      busy = true;
      for (const el of [user, pass, submit, cancel]) if (el) el.disabled = true;
      show(m === 'create' ? 'Creating your account…' : m === 'signin' ? 'Signing in…' : 'Deleting your account…');
      const slow = setTimeout(() => show('Waking up the server. Free servers can take up to a minute…'), 3500);
      try {
        if (m === 'create') await account.register(name, pw);
        else if (m === 'signin') await account.signIn(name, pw);
        else await account.deleteAccount(pw);
        clearTimeout(slow);
        busy = false;
        mode = 'idle';
        opts.toast(m === 'create' ? `Account created. Signed in as ${account.name}.` : m === 'signin' ? `Signed in as ${account.name}.` : 'Account deleted. Back to this device’s guest progress.');
        opts.onSwapped();
      } catch (err) {
        clearTimeout(slow);
        busy = false;
        for (const el of [user, pass, submit, cancel]) if (el) el.disabled = false;
        show(err instanceof Error ? err.message : 'Something went wrong. Try again.', true);
        (m === 'create' && /username/i.test(String((err as Error)?.message)) ? user! : pass).focus();
      }
    };

    const title = m === 'create' ? 'Create account' : m === 'signin' ? 'Sign in' : `Delete ${account.name}?`;
    const text = m === 'create'
      ? 'Your current progress moves into the account. There’s no email, so there’s no password reset: keep your password somewhere safe.'
      : m === 'signin'
        ? 'Loads your account’s progress. This device’s guest progress is kept aside and comes back when you sign out.'
        : 'This removes the account and its saved progress from the server for good. Enter your password to confirm.';
    const field = (label: string, input: HTMLInputElement, hint?: string) => h('label', { class: 'acct-field' }, h('span', null, label), input, hint && h('small', null, hint));
    return h('form', { class: 'acct-form', onsubmit: run, novalidate: true },
      copy(title, text),
      h('div', { class: 'acct-fields' },
        user && field('Username', user, m === 'create' ? '3–16 letters, numbers, . - _' : undefined),
        field('Password', pass, m === 'create' ? 'At least 8 characters' : undefined)),
      h('div', { class: 'acct-actions' }, submit, cancel,
        m !== 'delete' && h('button', { type: 'button', class: 'acct-switch', onclick: () => { if (!busy) go(m === 'create' ? 'signin' : 'create'); } },
          m === 'create' ? 'Have an account? Sign in' : 'New here? Create an account')),
      msg);
  }

  async function signOut(e: Event) {
    const btn = e.currentTarget as HTMLButtonElement;
    if (busy) return;
    busy = true;
    btn.disabled = true;
    btn.textContent = 'Signing out…';
    try {
      await account.signOut();
    } catch {
      if (!window.confirm('Progress hasn’t synced yet. Sign out and lose unsaved changes?')) {
        busy = false;
        render();
        return;
      }
      await account.signOut(true);
    }
    busy = false;
    opts.toast('Signed out. Back to this device’s guest progress.');
    opts.onSwapped();
  }

  const off = account.onChange(() => {
    if (!root.isConnected) { off(); return; }
    if (busy) return;
    if (account.enabled === false && !account.signedIn) mode = 'idle';
    if (mode === 'idle') render();
  });
  render();
  return root;
}
