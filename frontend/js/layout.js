// ============================================================
// layout.js — builds the app shell (signed-in pages) and the public site chrome
// Pages declare: <body data-shell="staff|doctor|patient" data-active="patients"> with a <main id="main">.
// Public pages declare: <body data-public data-active="home">.
// ============================================================

const NAV = {
  staff: [
    { label: 'Overview', items: [{ key: 'dashboard', text: 'Dashboard', href: '/admin/dashboard.html', icon: 'grid' }] },
    { label: 'Patients', items: [
      { key: 'patients', text: 'Patients', href: '/admin/patients.html', icon: 'users', roles: ['Super Admin', 'Admin', 'Receptionist'] },
      { key: 'admissions', text: 'Admissions', href: '/admin/admissions.html', icon: 'bed', roles: ['Super Admin', 'Admin', 'Receptionist'] },
      { key: 'appointments', text: 'Appointments', href: '/admin/appointments.html', icon: 'calendar', roles: ['Super Admin', 'Admin', 'Receptionist'] },
      { key: 'billing', text: 'Billing', href: '/admin/billing.html', icon: 'receipt' },
    ] },
    { label: 'Hospital', items: [
      { key: 'doctors', text: 'Doctors', href: '/admin/doctors.html', icon: 'steth', roles: ['Super Admin', 'Admin', 'Receptionist'] },
      { key: 'resources', text: 'Rooms and beds', href: '/admin/resources.html', icon: 'door', roles: ['Super Admin', 'Admin', 'Receptionist'] },
      { key: 'equipment', text: 'Equipment', href: '/admin/equipment.html', icon: 'box', roles: ['Super Admin', 'Admin', 'Receptionist'] },
      { key: 'medicines', text: 'Medicines', href: '/admin/medicines.html', icon: 'pill', roles: ['Super Admin', 'Admin', 'Finance'] },
      { key: 'messages', text: 'Messages', href: '/admin/messages.html', icon: 'mail' },
    ] },
  ],
  doctor: [
    { label: 'My work', items: [
      { key: 'desk', text: 'Desk', href: '/doctor/doctor-desk.html', icon: 'grid' },
      { key: 'rx', text: 'Prescriptions', href: '/doctor/prescriptions.html', icon: 'pill' },
    ] },
  ],
  patient: [
    { label: 'My health', items: [
      { key: 'overview', text: 'Overview', href: '/patient/patient-dashboard.html', icon: 'grid' },
      { key: 'record', text: 'Medical record', href: '/patient/patient-record.html', icon: 'file' },
      { key: 'book', text: 'Book appointment', href: '/appointment-booking.html', icon: 'calendar' },
      { key: 'settings', text: 'My details', href: '/patient/patient-settings.html', icon: 'user' },
    ] },
  ],
};

const Shell = {
  mount() {
    let group = document.body.dataset.shell;
    if (!group) return;
    // "auto" pages are shared by several roles and show each role its own navigation
    const shared = group === 'auto';
    const user = shared ? Auth.require('patient', 'staff', 'doctor') : Auth.require(group);
    if (!user) return;
    if (shared) group = Auth.group(user.role);
    const active = shared ? { patient: 'record', staff: 'patients', doctor: 'desk' }[group] : document.body.dataset.active;
    const main = document.getElementById('main');

    const sections = NAV[group]
      .map((s) => ({ ...s, items: s.items.filter((i) => !i.roles || i.roles.includes(user.role)) }))
      .filter((s) => s.items.length);
    const nav = sections.map((s) => html`
      <div class="nav-label">${s.label}</div>
      ${s.items.map((i) => html`<a class="nav-link ${i.key === active ? 'active' : ''}" href="${i.href}" ${i.key === active ? raw('aria-current="page"') : ''}>${icon(i.icon)}<span>${i.text}</span></a>`)}
    `);

    const app = document.createElement('div');
    app.className = 'app';
    app.innerHTML = String(html`
      <aside class="sidebar" id="sidebar" aria-label="Main navigation">
        <a class="brand" href="${Auth.homeFor(user.role)}"><span class="brand-mark">${icon('pulse')}</span>MediCore</a>
        ${nav}
        <div class="sidebar-foot">
          <div class="user-chip"><span class="avatar">${Fmt.initials(user.name)}</span><div style="min-width:0"><strong>${user.name}</strong><span>${user.role}</span></div></div>
          <div class="row">
            <button type="button" class="btn btn-secondary btn-sm" id="theme-btn" style="flex:1">${icon('moon')}<span>Theme</span></button>
            <button type="button" class="btn btn-secondary btn-sm" id="logout-btn" style="flex:1">${icon('logout')}<span>Sign out</span></button>
          </div>
        </div>
      </aside>
      <div class="scrim" id="scrim"></div>
      <div style="min-width:0">
        <header class="topbar">
          <button type="button" class="btn btn-secondary btn-sm" id="nav-btn" aria-label="Open menu">${icon('menu')}</button>
          <strong class="brand" style="padding:0">MediCore</strong>
          <span class="avatar" style="width:32px;height:32px;font-size:.8rem">${Fmt.initials(user.name)}</span>
        </header>
      </div>`);
    const col = app.lastElementChild;
    document.body.prepend(app);
    col.appendChild(main);

    const toggle = () => app.classList.toggle('nav-open');
    $('#nav-btn').onclick = toggle;
    $('#scrim').onclick = toggle;
    $('#logout-btn').onclick = () => Auth.logout(group);
    $('#theme-btn').onclick = () => Theme.toggle();
    $$('.nav-link', app).forEach((a) => a.addEventListener('click', () => app.classList.remove('nav-open')));
    window.currentUser = user;
  },
};

const PublicSite = {
  mount() {
    if (!document.body.hasAttribute('data-public')) return;
    const active = document.body.dataset.active;
    const user = Auth.isLoggedIn() ? Auth.getUser() : null;
    const link = (key, href, text) => html`<a href="${href}" class="${key === active ? 'active' : ''}">${text}</a>`;
    const nav = document.createElement('header');
    nav.className = 'pub-nav';
    nav.innerHTML = String(html`
      <div class="pub-nav-inner">
        <a class="brand" href="/index.html" style="padding:0"><span class="brand-mark">${icon('pulse')}</span>MediCore</a>
        <button type="button" class="btn btn-secondary btn-sm menu-btn" id="pub-menu" aria-label="Menu">${icon('menu')}</button>
        <nav class="pub-links" aria-label="Main">
          ${link('home', '/index.html', 'Home')}
          ${link('about', '/about.html', 'About')}
          ${link('contact', '/contact.html', 'Contact')}
          ${link('book', '/appointment-booking.html', 'Book a visit')}
          ${user
            ? html`<a class="btn btn-sm" href="${Auth.homeFor(user.role)}">My workspace</a>`
            : html`<a class="btn btn-secondary btn-sm" href="/patient/patient-portal.html">Patient sign in</a>`}
          <button type="button" class="theme-toggle" id="pub-theme" aria-label="Switch light or dark theme" title="Switch theme">${icon('moon')}</button>
        </nav>
      </div>`);
    document.body.prepend(nav);
    $('#pub-theme').onclick = () => Theme.toggle();
    $('#pub-menu').onclick = () => nav.classList.toggle('open');

    const foot = document.createElement('footer');
    foot.className = 'footer';
    foot.innerHTML = String(html`
      <div class="container footer-grid">
        <div><a class="brand" href="/index.html" style="padding:0 0 10px"><span class="brand-mark">${icon('pulse')}</span>MediCore</a>
          <p>Hospital management for admissions, appointments, prescriptions and billing in one place.</p></div>
        <div><h4>Visit</h4><a href="/appointment-booking.html">Book an appointment</a><a href="/patient/patient-portal.html">Patient portal</a><a href="/patient/patient-register.html">Register as a patient</a></div>
        <div><h4>Staff</h4><a href="/admin/login.html">Administration</a><a href="/doctor/doctor-login.html">Doctor desk</a><a href="/contact.html">Contact</a></div>
      </div>`);
    document.body.appendChild(foot);
  },
};

Shell.mount();
PublicSite.mount();
