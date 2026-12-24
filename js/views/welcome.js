// What people see until they're signed in. Nothing else on the site opens before that.
import { h, put } from '../dom.js';
import { mascot } from '../mascot.js';
import { explain, getStatus, save, subscribe } from '../store.js';

// Saves the name from the sign-up form once the new account is open.
function keepName(name) {
  const off = subscribe(() => { if (getStatus().ready) { off(); if (name) queueMicrotask(() => save({ settings: { name } })); } });
  return off;
}

export function welcome(cloud) {
  const el = h('div', { class: 'welcome' });
  let creating = false;
  let typed = '', called = '';
  function draw() {
    const message = h('p', { class: 'form-message', role: 'status' });
    const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true, value: typed });
    const password = h('input', { id: 'password', type: 'password', autocomplete: creating ? 'new-password' : 'current-password', required: true, minlength: 6, 'aria-describedby': creating ? 'password-hint' : undefined });
    const name = creating && h('input', { id: 'first-name', autocomplete: 'given-name', maxlength: 30, value: called });
    const show = h('button', { class: 'text-button show', type: 'button', 'aria-label': 'Show password', 'aria-pressed': 'false', onclick: () => {
      const seen = password.type === 'password';
      password.type = seen ? 'text' : 'password'; show.textContent = seen ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(seen));
    } }, 'Show');
    const go = h('button', { class: 'button', type: 'submit' }, creating ? 'Create account' : 'Sign in');
    const attempt = async (work, done = '') => {
      message.textContent = 'One moment';
      go.disabled = true;
      try { await work(); message.textContent = done; }
      catch (e) { message.textContent = /network/.test(e?.code) ? 'No connection. Connect to the internet to sign in.' : explain(e); }
      go.disabled = false;
    };
    const swap = () => { typed = email.value; called = name ? name.value : called; creating = !creating; draw(); el.querySelector(creating ? '#first-name' : typed ? '#password' : '#email').focus(); };
    const forgot = () => { if (email.reportValidity()) attempt(() => cloud.resetPassword(email.value.trim()), 'If that email has an account, a reset link is on its way.'); };
    put(el,
      mascot('happy'),
      h('h1', { tabindex: '-1' }, creating ? 'Make your account' : 'Hi, time to revise'),
      h('p', { class: 'hint' }, creating ? 'You only do this once.' : 'Sign in to pick up where you left off, on any device.'),
      h('form', { onsubmit: (e) => { e.preventDefault(); attempt(async () => {
        if (!creating) return cloud.signIn(email.value.trim(), password.value);
        const forget = keepName(name.value.trim());
        try { await cloud.signUp(email.value.trim(), password.value); } catch (error) { forget(); throw error; }
      }); } },
        creating && [h('label', { for: 'first-name' }, 'First name'), name],
        h('label', { for: 'email' }, 'Email'), email,
        h('label', { for: 'password' }, 'Password'), h('div', { class: 'password' }, password, show),
        creating && h('p', { class: 'hint', id: 'password-hint' }, 'At least 6 characters.'),
        go, message),
      h('div', { class: 'welcome-more' },
        h('button', { class: 'text-button', onclick: swap }, creating ? 'I already have an account' : 'New here? Create an account'),
        !creating && h('button', { class: 'text-button', onclick: forgot }, 'Forgot your password?')));
  }
  draw();
  return { el, title: 'Sign in' };
}

// Shown for a moment while the account and its progress load.
export function waiting() {
  const text = h('p', { role: 'status' }, 'One moment');
  const el = h('div', { class: 'welcome' }, mascot('sleepy'), text);
  return { el, title: 'Loading', problem(message) {
    text.textContent = message;
    if (!el.querySelector('button')) el.append(h('button', { class: 'button', onclick: () => location.reload() }, 'Try again'));
  } };
}
