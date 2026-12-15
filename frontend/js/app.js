// ============================================================
// app.js — shared client: safe HTML, auth, API client, UI helpers
// ============================================================

const API_BASE = window.HMS_API || '/api';

// ===== SAFE HTML =====
// html`<td>${value}</td>` escapes every interpolated value. Use raw() only for trusted markup.
class SafeHtml {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const raw = (s) => new SafeHtml(String(s));
function esc(v) {
  if (v instanceof SafeHtml) return v.s;
  if (Array.isArray(v)) return v.map(esc).join('');
  if (v === null || v === undefined || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += esc(vals[i]); });
  return new SafeHtml(out);
}
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const setHTML = (el, content) => { if (typeof el === 'string') el = $(el); if (el) el.innerHTML = Array.isArray(content) ? content.map(String).join('') : String(content); };

// ===== ICONS (stroke icons, 24px grid) =====
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  users: '<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.3M15.5 4.7a3.5 3.5 0 0 1 0 6.6"/>',
  bed: '<path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  steth: '<path d="M6 3v6a4 4 0 0 0 8 0V3M10 13v2a4 4 0 0 0 8 0"/><circle cx="18" cy="11" r="2"/>',
  box: '<path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="m3.5 8 8.5 4.5L20.5 8M12 12.5v8"/>',
  door: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18"/><circle cx="15" cy="12" r=".8"/>',
  pill: '<path d="m10.5 20.5-7-7a4.95 4.95 0 0 1 7-7l7 7a4.95 4.95 0 0 1-7 7z"/><path d="m8.5 8.5 7 7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
  pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
};
function icon(name, cls = '') {
  return raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`);
}

// ===== AUTH =====
const STAFF_ROLES = ['Super Admin', 'Admin', 'Receptionist', 'Finance'];
const LOGIN_PAGES = {
  staff: '/admin/login.html',
  doctor: '/doctor/doctor-login.html',
  patient: '/patient/patient-portal.html',
};
const Auth = {
  getToken() { return localStorage.getItem('hms_token'); },
  getUser() {
    try { return JSON.parse(localStorage.getItem('hms_user') || 'null'); } catch { return null; }
  },
  setSession(token, user) {
    localStorage.setItem('hms_token', token);
    localStorage.setItem('hms_user', JSON.stringify(user));
  },
  clear() { localStorage.removeItem('hms_token'); localStorage.removeItem('hms_user'); },
  group(role) { return STAFF_ROLES.includes(role) ? 'staff' : role === 'Doctor' ? 'doctor' : 'patient'; },
  tokenExpired(token) {
    try {
      const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return p.exp && p.exp * 1000 < Date.now();
    } catch { return true; }
  },
  isLoggedIn() { const t = this.getToken(); return !!t && !this.tokenExpired(t); },
  loginUrl(group, withNext = true) {
    const next = withNext ? `?next=${encodeURIComponent(location.pathname + location.search)}` : '';
    return LOGIN_PAGES[group] + next;
  },
  // Redirect to the right login page unless signed in with one of the allowed groups ('staff', 'doctor', 'patient').
  require(...groups) {
    const user = this.getUser();
    if (!this.isLoggedIn() || !user) {
      this.clear();
      location.replace(this.loginUrl(groups[0]));
      return null;
    }
    if (!groups.includes(this.group(user.role))) {
      location.replace(this.loginUrl(groups[0]));
      return null;
    }
    return user;
  },
  logout(group) {
    const g = group || (this.getUser() ? this.group(this.getUser().role) : 'staff');
    this.clear();
    location.href = LOGIN_PAGES[g];
  },
  homeFor(role) {
    return { staff: '/admin/dashboard.html', doctor: '/doctor/doctor-desk.html', patient: '/patient/patient-dashboard.html' }[this.group(role)];
  },
  // Only follow ?next= when it points to a page on this site
  safeNext(fallback) {
    const next = new URLSearchParams(location.search).get('next');
    return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
  },
};

// ===== API CLIENT =====
const API = {
  async request(method, endpoint, body = null, opts = {}) {
    const headers = {};
    if (body !== null) headers['Content-Type'] = 'application/json';
    const token = Auth.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetch(API_BASE + endpoint, { method, headers, body: body !== null ? JSON.stringify(body) : undefined });
    } catch {
      throw new Error('Cannot reach the server. Check your connection and try again.');
    }
    if (opts.blob) {
      if (!res.ok) throw new Error(res.status === 403 ? 'You do not have access to this file.' : 'Could not load the file.');
      return res.blob();
    }
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    if (res.status === 401 && !endpoint.startsWith('/auth/')) {
      const user = Auth.getUser();
      Auth.clear();
      if (user) location.replace(Auth.loginUrl(Auth.group(user.role)));
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'Request failed');
      err.status = res.status;
      err.fields = (data && data.fields) || null; // per-field messages from the server
      throw err;
    }
    return data;
  },
  get: (ep) => API.request('GET', ep),
  post: (ep, body = {}) => API.request('POST', ep, body),
  put: (ep, body = {}) => API.request('PUT', ep, body),
  patch: (ep, body = {}) => API.request('PATCH', ep, body),
  delete: (ep) => API.request('DELETE', ep),
  // Open a PDF endpoint (needs the auth header, so it can't be a plain link)
  async openPdf(endpoint) {
    const win = window.open('', '_blank');
    try {
      const blob = await API.request('GET', endpoint, null, { blob: true });
      const url = URL.createObjectURL(blob);
      if (win) win.location = url; else location.href = url;
    } catch (err) {
      if (win) win.close();
      Toast.error(err.message);
    }
  },
};

// ===== TOAST =====
const Toast = {
  container: null,
  show(message, type = 'success', duration = 4500) {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.className = 'toasts';
      this.container.setAttribute('role', 'status');
      this.container.setAttribute('aria-live', 'polite');
      document.body.appendChild(this.container);
    }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const text = document.createElement('span');
    text.textContent = message;
    const close = document.createElement('button');
    close.type = 'button'; close.setAttribute('aria-label', 'Dismiss'); close.textContent = '×';
    close.onclick = () => el.remove();
    el.append(text, close);
    this.container.appendChild(el);
    if (duration > 0) setTimeout(() => el.remove(), duration);
    return el;
  },
  success: (m) => Toast.show(m, 'success'),
  error: (m) => Toast.show(m, 'error', 7000),
  warning: (m) => Toast.show(m, 'warning'),
};

// ===== MODAL / DRAWER =====
const Modal = {
  open(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    el._returnFocus = document.activeElement;
    const target = el.querySelector('[autofocus], input, select, textarea, button.btn');
    if (target) setTimeout(() => target.focus(), 30);
  },
  close(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('open');
    if (el._returnFocus && el._returnFocus.focus) el._returnFocus.focus();
  },
  closeAll() { $$('.overlay.open').forEach((m) => m.classList.remove('open')); },
};
document.addEventListener('click', (e) => { if (e.target.classList && e.target.classList.contains('overlay')) Modal.closeAll(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') Modal.closeAll(); });

// Promise-based confirmation dialog
function confirmDialog(message, { confirmLabel = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'overlay open';
    wrap.innerHTML = String(html`
      <div class="modal" role="alertdialog" aria-modal="true" style="width:min(420px,100%)">
        <div class="modal-body"><p>${message}</p></div>
        <div class="modal-foot">
          <button type="button" class="btn btn-secondary" data-r="0">Cancel</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : ''}" data-r="1">${confirmLabel}</button>
        </div>
      </div>`);
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) done(false);
      const b = e.target.closest('[data-r]');
      if (b) done(b.dataset.r === '1');
    });
    document.body.appendChild(wrap);
    wrap.querySelector('[data-r="0"]').focus();
  });
}

// ===== THEME =====
const Theme = {
  init() {
    const saved = localStorage.getItem('hms_theme');
    if (saved) document.documentElement.setAttribute('data-theme', saved);
  },
  current() {
    const set = document.documentElement.getAttribute('data-theme');
    return set || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  },
  toggle() {
    const next = this.current() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('hms_theme', next);
    return next;
  },
};
Theme.init();

// ===== FORMAT HELPERS =====
const BADGES = {
  // payment
  Paid: 'ok', Pending: 'warn', Partial: 'info', Overdue: 'bad', Waived: '',
  // appointments / admissions / prescriptions
  Scheduled: 'info', Confirmed: 'accent', Completed: 'ok', Cancelled: 'bad', 'No-Show': 'warn',
  Admitted: 'info', Discharged: '', Transferred: 'warn', Deceased: 'bad', Active: 'ok',
  // contact messages
  New: 'warn', Read: 'info', Replied: 'ok', Archived: '',
  // resources
  Available: 'ok', Occupied: 'bad', Maintenance: 'warn', Reserved: 'info', 'In-Use': 'info', Retired: '',
  // billing types
  Consultation: 'info', Admission: 'accent', Pharmacy: 'ok', Lab: 'warn', Procedure: 'info', Emergency: 'bad',
};
const Fmt = {
  date(d) {
    if (!d) return '—';
    const x = new Date(d);
    return isNaN(x) ? '—' : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  },
  dateTime(d) {
    if (!d) return '—';
    const x = new Date(d);
    return isNaN(x) ? '—' : x.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  },
  time(t) {
    if (!t) return '—';
    const s = String(t);
    const m = s.match(/T(\d{2}:\d{2})/) || s.match(/^(\d{1,2}:\d{2})/);
    return m ? m[1].padStart(5, '0') : '—';
  },
  currency(n) { return n === null || n === undefined || n === '' ? '—' : 'PKR ' + Number(n).toLocaleString('en-PK', { maximumFractionDigits: 0 }); },
  badge(status, label) {
    const tone = BADGES[status];
    return html`<span class="badge ${tone ? 'badge-' + tone : ''}">${label || status || '—'}</span>`;
  },
  initials(name) { return String(name || '?').replace(/^(Dr\.?|Mr\.?|Mrs\.?|Ms\.?)\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); },
  today() { return new Date().toISOString().slice(0, 10); },
};

// ===== FORMS =====
// Every <form> on every page is enhanced automatically:
//  - native HTML5 attributes (required, minlength, pattern, min/max, type) drive the validation
//  - errors appear next to each field (aria-invalid + aria-describedby), the first bad field gets focus
//  - fields validate when you leave them and clear as soon as they are fixed
//  - required fields get an asterisk, textareas get a character counter, passwords a show/hide button
//  - error messages sent by the server (`fields`) are placed on the matching inputs: Form.fail(form, err)
// Extra attributes understood: data-match="#otherId" (must equal), data-after="#otherId" (must be later),
// data-digits (digits only), data-msg (custom message), data-counter.
const Form = (() => {
  const CONTROL = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=search]), select, textarea';
  let uid = 0;

  const isHidden = (el) => !!el.closest('.hidden, [hidden]');
  const fieldOf = (el) => el.closest('.field') || el.parentElement;
  function labelText(el) {
    const l = (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || fieldOf(el).querySelector('label');
    return l ? l.textContent.replace(/\*/g, '').trim() : (el.getAttribute('aria-label') || el.name || 'This field');
  }
  function errorBox(el) {
    const field = fieldOf(el);
    let box = field.querySelector(':scope > .field-error');
    if (!box) {
      box = document.createElement('div');
      box.className = 'field-error';
      box.id = `${el.id || el.name || 'f'}-err-${++uid}`;
      box.hidden = true;
      field.appendChild(box);
    }
    return box;
  }
  function message(el) {
    const v = el.validity;
    if (v.valid) return '';
    if (el.dataset.msg && !v.customError) return el.dataset.msg;
    const name = labelText(el);
    if (v.customError) return el.validationMessage;
    if (v.valueMissing) return el.tagName === 'SELECT' ? `Choose ${name.toLowerCase()}` : `${name} is required`;
    if (v.typeMismatch) return el.type === 'email' ? 'Enter a valid email address' : 'Enter a valid value';
    if (v.tooShort) return `Use at least ${el.minLength} characters (now ${el.value.length})`;
    if (v.tooLong) return `Use at most ${el.maxLength} characters`;
    if (v.patternMismatch) return el.title || 'Check the format of this value';
    if (v.rangeUnderflow) return el.type === 'date' ? `Date cannot be before ${Fmt.date(el.min)}` : `Must be at least ${el.min}`;
    if (v.rangeOverflow) return el.type === 'date' ? `Date cannot be after ${Fmt.date(el.max)}` : `Must be at most ${el.max}`;
    if (v.stepMismatch || v.badInput) return 'Enter a valid number';
    return el.validationMessage;
  }
  function setError(el, msg) {
    const box = errorBox(el);
    const field = fieldOf(el);
    const ids = new Set((el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    if (msg) {
      box.textContent = msg; box.hidden = false;
      el.setAttribute('aria-invalid', 'true');
      ids.add(box.id); field.classList.add('has-error');
    } else {
      box.textContent = ''; box.hidden = true;
      el.removeAttribute('aria-invalid');
      ids.delete(box.id); field.classList.remove('has-error');
    }
    if (ids.size) el.setAttribute('aria-describedby', [...ids].join(' ')); else el.removeAttribute('aria-describedby');
  }
  // Cross-field rules that HTML5 can't express
  function custom(el) {
    el.setCustomValidity('');
    if (!el.value) return;
    if (el.dataset.match) {
      const other = document.querySelector(el.dataset.match);
      if (other && other.value !== el.value) el.setCustomValidity(el.dataset.matchMsg || 'The values do not match');
    }
    if (el.dataset.after) {
      const other = document.querySelector(el.dataset.after);
      if (other && other.value && el.value <= other.value) el.setCustomValidity(el.dataset.afterMsg || 'Must be later than the start');
    }
  }
  function check(el) {
    if (el.disabled || isHidden(el)) { setError(el, ''); return ''; }
    custom(el);
    const msg = message(el);
    setError(el, msg);
    return msg;
  }
  function validate(form) {
    const bad = [];
    $$(CONTROL, form).forEach((el) => { if (check(el)) bad.push(el); });
    return bad;
  }
  function summaryBox(form) {
    let box = form.querySelector('.form-error');
    if (!box) {
      box = document.createElement('div');
      box.className = 'form-error hidden';
      box.setAttribute('role', 'alert');
      (form.querySelector('.modal-body, .drawer-body') || form).prepend(box);
    }
    return box;
  }
  function summary(form, msg) {
    const box = summaryBox(form);
    box.setAttribute('role', 'alert');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }
  // Show an API error: messages next to their inputs, plus a summary on top
  function fail(form, err) {
    form = typeof form === 'string' ? $(form) : form;
    const fields = (err && err.fields) || {};
    let first = null;
    const unplaced = [];
    for (const [name, msg] of Object.entries(fields)) {
      const el = form.elements[name] || form.querySelector(`#${CSS.escape(name)}`);
      if (el && el.tagName && el.matches(CONTROL)) { setError(el, msg); first = first || el; } else unplaced.push(msg);
    }
    const hasFields = Object.keys(fields).length > 0;
    summary(form, hasFields && !unplaced.length ? 'Please correct the highlighted fields.' : ((err && err.message) || 'Something went wrong'));
    if (first) first.focus();
    return err;
  }
  function clear(form) {
    form = typeof form === 'string' ? $(form) : form;
    $$(CONTROL, form).forEach((el) => { el.setCustomValidity(''); setError(el, ''); });
    summary(form, '');
  }
  function enhance(root = document) {
    $$('form', root).forEach((f) => {
      f.noValidate = true;
      if (!f.hasAttribute('autocomplete') && f.getAttribute('role') !== 'search') f.setAttribute('autocomplete', 'on');
    });
    $$(CONTROL, root).forEach((el) => {
      if (el.dataset.enhanced) return;
      el.dataset.enhanced = '1';
      const field = fieldOf(el);
      if (el.required) { field.classList.add('is-required'); el.setAttribute('aria-required', 'true'); }
      if (el.tagName === 'TEXTAREA' && el.maxLength > 0 || el.hasAttribute('data-counter')) {
        const c = document.createElement('div'); c.className = 'counter'; c.setAttribute('aria-hidden', 'true');
        const upd = () => { c.textContent = `${el.value.length} / ${el.maxLength}`; c.classList.toggle('near', el.value.length > el.maxLength * 0.9); };
        el.addEventListener('input', upd); el.form && el.form.addEventListener('reset', () => setTimeout(upd));
        field.appendChild(c); upd();
      }
      if (el.type === 'password') {
        const wrap = document.createElement('div'); wrap.className = 'input-wrap';
        el.parentNode.insertBefore(wrap, el); wrap.appendChild(el);
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'pw-toggle'; b.textContent = 'Show'; b.setAttribute('aria-pressed', 'false');
        b.setAttribute('aria-label', 'Show password');
        b.addEventListener('click', () => {
          const show = el.type === 'password';
          el.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show';
          b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        });
        wrap.appendChild(b);
      }
    });
  }

  // Delegated listeners work for forms added later (modals, drawers) as well
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.getAttribute('role') === 'search') { e.preventDefault(); return; }
    form.noValidate = true;
    const bad = validate(form);
    if (bad.length) {
      e.preventDefault(); e.stopImmediatePropagation();
      summary(form, `Please fix ${bad.length === 1 ? 'the highlighted field' : bad.length + ' highlighted fields'} and try again.`);
      bad[0].focus();
    } else summary(form, '');
  }, true);
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (el.matches && el.matches(CONTROL) && el.form && !el.form.matches('[role=search]')) {
      if (el.value === '' && !el.required) { setError(el, ''); return; }
      check(el);
    }
  });
  const relive = (e) => {
    const el = e.target;
    if (!el.matches || !el.matches(CONTROL)) return;
    if (el.hasAttribute('data-digits')) { const d = el.value.replace(/\D/g, ''); if (d !== el.value) el.value = d; }
    if (fieldOf(el).classList.contains('has-error')) check(el);
    // changing a field a "match"/"after" rule depends on re-checks that dependent field
    if (el.id) $$(`[data-match="#${CSS.escape(el.id)}"], [data-after="#${CSS.escape(el.id)}"]`).forEach((d) => { if (d.value) check(d); });
  };
  document.addEventListener('input', relive);
  document.addEventListener('change', relive);
  document.addEventListener('reset', (e) => { if (e.target instanceof HTMLFormElement) setTimeout(() => clear(e.target)); });

  let queued = false;
  const again = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; enhance(); }); };
  const start = () => { enhance(); new MutationObserver(again).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  return { validate, check, fail, clear, summary, enhance };
})();

// ===== SMALL HELPERS =====
function formValues(form) {
  const out = {};
  new FormData(form).forEach((v, k) => { out[k] = typeof v === 'string' ? v.trim() : v; });
  return out;
}
async function withBusy(btn, fn) {
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Working…'; }
  try { return await fn(); } finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
}
function emptyState(title, text = '') { return html`<div class="empty"><strong>${title}</strong>${text}</div>`; }
function skeletonRows(n = 5) { return raw(Array.from({ length: n }, () => '<div class="skeleton" style="height:18px;margin:14px 16px"></div>').join('')); }
function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function filterTable(inputId, tableId) {
  const input = document.getElementById(inputId);
  const table = document.getElementById(tableId);
  if (!input || !table) return;
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase();
    $$('tbody tr', table).forEach((row) => { row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none'; });
  });
}
function initTabs(root) {
  const el = typeof root === 'string' ? document.getElementById(root) : root;
  if (!el) return;
  const tabs = $$('.tab', el);
  const panels = $$('.tab-panel', el);
  const activate = (i) => {
    tabs.forEach((t, j) => { t.classList.toggle('active', i === j); t.setAttribute('aria-selected', i === j); });
    panels.forEach((p, j) => p.classList.toggle('active', i === j));
  };
  tabs.forEach((t, i) => t.addEventListener('click', () => activate(i)));
  activate(0);
  return activate;
}


// ---- Mobile tables: copy each column heading onto its cells so CSS can stack rows as cards ----
(function () {
  let queued = false;
  function labelTables() {
    queued = false;
    document.querySelectorAll('table.data').forEach((t) => {
      const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      if (!heads.length) return;
      t.querySelectorAll('tbody tr').forEach((tr) => {
        [...tr.children].forEach((td, i) => {
          if (td.tagName === 'TD' && !td.hasAttribute('colspan') && td.getAttribute('data-label') === null) td.setAttribute('data-label', heads[i] || '');
        });
      });
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(labelTables); } };
  document.addEventListener('DOMContentLoaded', () => {
    queue();
    new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
  });
})();
