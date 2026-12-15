// scripts/start.js — one command to run the project on any computer.
// Installs dependencies if needed, starts the server in the background, waits until it
// answers, then opens the browser. Stop it with `npm run stop` (or stop.bat / ./stop.sh).
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..');
const pidFile = path.join(root, '.server.pid');
const logFile = path.join(root, 'server.log');
function fail(msg) { console.error('\n' + msg + '\n'); process.exit(1); }

// 1. Node version (node:sqlite needs 22.13+)
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) {
  fail(`Node.js ${process.versions.node} is too old. Install Node.js 22.13 or newer from https://nodejs.org and run this again.`);
}

// 2. Dependencies
if (!fs.existsSync(path.join(root, 'node_modules', 'express'))) {
  console.log('Installing dependencies (first run only)...');
  const r = spawnSync('npm', ['install'], { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) fail('npm install failed. Check your internet connection and try again.');
}

// Loaded only after the install above, so a fresh computer does not need it beforehand
require('dotenv').config({ path: path.join(root, '.env') });
const port = process.env.PORT || 3001;
const url = `http://localhost:${port}`;

const ping = () => new Promise((resolve) => {
  http.get(`${url}/api/health`, (res) => { res.resume(); resolve(res.statusCode === 200); }).on('error', () => resolve(false));
});
function open() {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref(); } catch { /* the URL is printed anyway */ }
}

(async () => {
  // 3. Already running?
  if (await ping()) { console.log(`MediCore is already running at ${url}`); open(); return; }

  // 4. Start the server in the background
  const log = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, [path.join(root, 'backend', 'index.js')], {
    cwd: root, detached: true, stdio: ['ignore', log, log], windowsHide: true,
  });
  fs.writeFileSync(pidFile, String(child.pid));
  child.unref();

  process.stdout.write('Starting MediCore');
  for (let i = 0; i < 60; i++) {
    if (await ping()) {
      console.log(`\n\nMediCore is running at ${url}`);
      console.log('Demo logins are in README.md (admin / Admin@12345).');
      console.log('Stop it with: npm run stop');
      open();
      return;
    }
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, 500));
  }
  fail(`The server did not start. See ${logFile} for details.`);
})();
