// Sign in: your email, then the 6 digit code from league mail, on the same screen. A reload while reading Mail
// reopens on "Enter your code". One email, several people: "Who are you?".
import { call, session, pending } from '../api.js';
import { LOGO } from '../config.js';
import { esc, errWords } from '../ui.js';

const art = `<svg class="field-art" viewBox="0 0 520 240" aria-hidden="true">
  <path d="M260 20 480 240H40z" fill="#f6efe0"/><path d="M260 90 330 160 260 230 190 160z" fill="#cd163f"/></svg>`;

export function renderSignIn(app, done) {
  const p = pending.get();
  app.innerHTML = `<div class="signin">
    <div class="hero2">${art}
      <div class="logo"><img src="${LOGO}" alt="BLS Little League" /></div>
      <h1>BLS Little League</h1><div class="tool">Field scheduler</div>
    </div>
    <div class="panel" id="panel"></div></div>`;
  const panel = app.querySelector('#panel');

  function askEmail(prefill = '') {
    panel.innerHTML = `<h2>Sign in</h2><p class="sub">A 6 digit code comes by email from the league.</p>
      <form id="f" novalidate>
        <label class="fld"><span>Your email</span><input type="email" id="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(prefill)}" required /></label>
        <div class="err hide" id="err"></div>
        <button class="btn red wide" id="send">Send me a code</button>
      </form>`;
    const f = panel.querySelector('#f');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = panel.querySelector('#email').value.trim();
      const err = panel.querySelector('#err');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Type the whole email address.'; err.classList.remove('hide'); return; }
      const b = panel.querySelector('#send');
      b.disabled = true; b.textContent = 'Sending';
      try {
        await call('start_sign_in', { email });
        pending.set(email);
        askCode(email);
      } catch (x) {
        err.textContent = errWords(x); err.classList.remove('hide');
        b.disabled = false; b.textContent = 'Send me a code';
      }
    });
  }

  function askCode(email) {
    panel.innerHTML = `<h2>Enter your code</h2><p class="sub">If ${esc(email)} is on file, a code is on its way from the league. It works for 15 minutes.</p>
      <form id="f" novalidate>
        <label class="fld"><span>6 digit code</span><input id="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" /></label>
        <div class="err hide" id="err"></div>
        <button class="btn red wide" id="go">Sign in</button>
      </form>
      <button class="linkbtn" id="again">Send a new code</button><br />
      <button class="linkbtn" id="other">Use a different email</button>`;
    const input = panel.querySelector('#code');
    input.focus();
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
    panel.querySelector('#f').addEventListener('submit', (e) => { e.preventDefault(); finish(email, input.value); });
    panel.querySelector('#again').addEventListener('click', async () => {
      try { await call('start_sign_in', { email }); pending.set(email); showErr('A new code is on its way.'); } catch (x) { showErr(errWords(x)); }
    });
    panel.querySelector('#other').addEventListener('click', () => { pending.clear(); askEmail(''); });
  }

  const showErr = (t) => { const err = panel.querySelector('#err'); if (err) { err.textContent = t; err.classList.remove('hide'); } };

  async function finish(email, code, person) {
    if (!/^\d{6}$/.test(code)) return showErr('The code is 6 digits.');
    const b = panel.querySelector('#go');
    if (b) { b.disabled = true; b.textContent = 'Signing in'; }
    try {
      const r = (await call('finish_sign_in', { email, code, person: person || null })).data;
      if (r.choose) return choose(email, code, r.choose);
      session.set(r.token);
      pending.clear();
      done();
    } catch (x) {
      if (b) { b.disabled = false; b.textContent = 'Sign in'; }
      showErr(errWords(x));
    }
  }

  function choose(email, code, people) {
    panel.innerHTML = `<h2>Who are you?</h2><p class="sub">This email signs in more than one person.</p>
      <div class="who">${people.map((x) => `<button class="btn ghost wide" data-p="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>
      <div class="err hide" id="err"></div>`;
    panel.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => finish(email, code, b.dataset.p)));
  }

  if (p) askCode(p.email);
  else askEmail('');
}
