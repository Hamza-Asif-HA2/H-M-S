// frontend/js/app.js — Global utilities, API client, auth helpers

const LOCAL_API_BASE = 'http://localhost:3001/api';
const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
const API_BASE = window.__HMS_API_BASE__
  || (window.location.protocol === 'file:'
    ? LOCAL_API_BASE
    : (isLocalHost && window.location.port !== '3001'
      ? LOCAL_API_BASE
      : '/api'));

// ===== AUTH =====
const Auth = {
  getToken()  { return localStorage.getItem('hms_token'); },
  getUser()   {
    const u = localStorage.getItem('hms_user');
    return u ? JSON.parse(u) : null;
  },
  setSession(token, user) {
    localStorage.setItem('hms_token', token);
    localStorage.setItem('hms_user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('hms_token');
    localStorage.removeItem('hms_user');
  },
  isLoggedIn() { return !!this.getToken(); },
  // decode JWT payload safely (returns null on failure)
  _parseJwt(token) {
    try {
      const part = token.split('.')[1];
      if (!part) return null;
      const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
      return JSON.parse(decodeURIComponent(escape(json)));
    } catch (e) { return null; }
  },
  requireAdmin() {
    const token = this.getToken();
    if (!token) {
      window.location.href = new URL('login.html', window.location.href).toString();
      return;
    }
    const payload = this._parseJwt(token);
    if (!payload || (payload.exp && (payload.exp * 1000) < Date.now())) {
      this.clear();
      window.location.href = new URL('login.html', window.location.href).toString();
      return;
    }
  },
  requirePatient() {
    const token = this.getToken();
    if (!token) {
      window.location.href = new URL('../patient/patient-portal.html', window.location.href).toString();
      return;
    }
    const payload = this._parseJwt(token);
    if (!payload || (payload.exp && (payload.exp * 1000) < Date.now())) {
      this.clear();
      window.location.href = new URL('../patient/patient-portal.html', window.location.href).toString();
      return;
    }
  }
};

// ===== API CLIENT =====
const API = {
  async request(method, endpoint, body = null) {
    const headers = { 'Content-Type': 'application/json' };
    const token = Auth.getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);
    try {
      const res = await fetch(API_BASE + endpoint, opts);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      return data;
    } catch (err) {
      throw err;
    }
  },
  async getBlob(endpoint) {
    const headers = {};
    const token = Auth.getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(API_BASE + endpoint, { headers });
    if (!res.ok) throw new Error('Request failed');
    return await res.blob();
  },
  get:    (ep)       => API.request('GET',    ep),
  post:   (ep, body) => API.request('POST',   ep, body),
  put:    (ep, body) => API.request('PUT',    ep, body),
  patch:  (ep, body) => API.request('PATCH',  ep, body),
  delete: (ep)       => API.request('DELETE', ep),
};

// ===== TOAST NOTIFICATIONS =====
const Toast = {
  container: null,
  init() {
    if (!document.querySelector('.toast-container')) {
      this.container = document.createElement('div');
      this.container.className = 'toast-container';
      document.body.appendChild(this.container);
    } else {
      this.container = document.querySelector('.toast-container');
    }
  },
  show(message, type = 'success', duration = 4000) {
    if (!this.container) this.init();
    const icons = { success: '✓', error: '✗', warning: '⚠', loading: '⟳' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span class="toast-icon">${icons[type] || '✓'}</span>
      <span class="toast-msg">${message}</span>
      <button class="toast-close" onclick="this.parentElement.remove()">×</button>
    `;
    this.container.appendChild(toast);
    if (duration > 0) setTimeout(() => toast.remove(), duration);
    return toast;
  },
  success: (msg) => Toast.show(msg, 'success'),
  error:   (msg) => Toast.show(msg, 'error'),
  warning: (msg) => Toast.show(msg, 'warning'),
  loading: (msg) => Toast.show(msg, 'loading', -1),
};

// ===== MODAL =====
const Modal = {
  open(id)  { document.getElementById(id)?.classList.add('open'); },
  close(id) { document.getElementById(id)?.classList.remove('open'); },
  closeAll() { document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('open')); }
};
document.addEventListener('click', e => { if (e.target.classList.contains('modal-overlay')) Modal.closeAll(); });

// ===== LOADER =====
const Loader = {
  show() {
    let l = document.getElementById('global-loader');
    if (!l) {
      l = document.createElement('div');
      l.id = 'global-loader'; l.className = 'loader-overlay';
      l.innerHTML = '<div class="loader"><div class="loader-ring"></div><p style="color:var(--slate);font-size:.85rem">Loading...</p></div>';
      document.body.appendChild(l);
    }
    l.style.display = 'flex';
  },
  hide() { const l = document.getElementById('global-loader'); if (l) l.style.display = 'none'; }
};

// ===== NAVBAR SCROLL =====
window.addEventListener('scroll', () => { const nav = document.querySelector('.navbar'); if (nav) nav.classList.toggle('scrolled', window.scrollY > 50); });

// ===== HAMBURGER & PAGE INIT =====
document.addEventListener('DOMContentLoaded', () => {
  Toast.init();
  const hamburger = document.querySelector('.nav-hamburger');
  const nav = document.querySelector('.navbar');
  hamburger?.addEventListener('click', () => nav.classList.toggle('nav-mobile-open'));
  const links = document.querySelectorAll('.nav-links a');
  links.forEach(l => { if (l.href === window.location.href) l.classList.add('active'); });
  const observer = new IntersectionObserver(entries => { entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('animate-fade-up'); }); }, { threshold: 0.1 });
  document.querySelectorAll('[data-animate]').forEach(el => observer.observe(el));
});

// ===== TABS =====
function initTabs(containerId) {
  const container = document.getElementById(containerId); if (!container) return;
  const btns = container.querySelectorAll('.tab-btn'); const contents = container.querySelectorAll('.tab-content');
  btns.forEach((btn, i) => btn.addEventListener('click', () => { btns.forEach(b => b.classList.remove('active')); contents.forEach(c => c.classList.remove('active')); btn.classList.add('active'); contents[i]?.classList.add('active'); }));
  btns[0]?.classList.add('active'); contents[0]?.classList.add('active');
}

// ===== FORMAT HELPERS =====
const Fmt = {
  date(d)    { return d ? new Date(d).toLocaleDateString('en-PK', {year:'numeric',month:'short',day:'numeric'}) : '—'; },
  time(t)    {
    if (!t) return '—';
    try {
      if (typeof t === 'string') {
        // ISO datetime e.g. 1970-01-01T11:30:00.000Z
        if (t.includes('T')) {
          const dt = new Date(t);
          if (!isNaN(dt)) {
            const hh = String(dt.getUTCHours()).padStart(2, '0');
            const mm = String(dt.getUTCMinutes()).padStart(2, '0');
            return `${hh}:${mm}`;
          }
          const part = (t.split('T')[1] || '').trim();
          return part ? part.slice(0,5) : '—';
        }
        // plain time string like '11:30:00' or '11:30'
        return t.length >= 5 ? t.slice(0,5) : t;
      }
      if (t instanceof Date) return t.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' });
      return String(t).slice(0,5);
    } catch (e) { return '—'; }
  },
  currency(n){ return n != null ? 'PKR ' + Number(n).toLocaleString() : '—'; },
  status(s)  {
    const map = {
      'Available':'badge-green','Occupied':'badge-red','Admitted':'badge-red',
      'Discharged':'badge-slate','Scheduled':'badge-blue','Confirmed':'badge-blue',
      'Completed':'badge-green','Cancelled':'badge-red','In-Use':'badge-amber',
      'Maintenance':'badge-amber','Paid':'badge-green','Pending':'badge-amber',
      'Partial':'badge-amber','Overdue':'badge-red',
    };
    return `<span class="badge ${map[s]||'badge-slate'} badge-dot">${s}</span>`;
  },
  bloodGroup(bg) { return `<span class="badge badge-red">${bg}</span>`; }
};

// ===== OCCUPANCY RING =====
function renderOccupancyRing(element, occupied, total) {
  const pct = total > 0 ? Math.round((occupied / total) * 100) : 0;
  const r = 36, circ = 2 * Math.PI * r;
  const fill = circ - (pct / 100) * circ;
  const color = pct > 85 ? 'var(--red)' : pct > 60 ? 'var(--amber)' : 'var(--emerald)';
  element.innerHTML = `
    <svg viewBox="0 0 90 90" width="90" height="90">
      <circle class="ring-bg" cx="45" cy="45" r="${r}"/>
      <circle class="ring-fill" cx="45" cy="45" r="${r}"
        stroke="${color}" stroke-dasharray="${circ}"
        stroke-dashoffset="${fill}"/>
    </svg>
    <div class="ring-text">
      <span class="ring-pct">${pct}%</span>
      <span class="ring-sub">${occupied}/${total}</span>
    </div>`;
}

// ===== SIMPLE SEARCH FILTER =====
function initTableSearch(inputId, tableId) {
  const input = document.getElementById(inputId); const table = document.getElementById(tableId); if (!input || !table) return;
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase();
    table.querySelectorAll('tbody tr').forEach(row => { row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none'; });
  });
}
