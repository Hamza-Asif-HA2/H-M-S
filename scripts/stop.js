// scripts/stop.js — stops the server started by scripts/start.js
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const pidFile = path.join(__dirname, '..', '.server.pid');
if (!fs.existsSync(pidFile)) { console.log('No running MediCore server was found (nothing to stop).'); process.exit(0); }

const pid = Number(fs.readFileSync(pidFile, 'utf8'));
let stopped = false;
if (pid) {
  if (process.platform === 'win32') {
    stopped = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }).status === 0;
  } else {
    try { process.kill(pid, 'SIGTERM'); stopped = true; } catch { /* already gone */ }
  }
}
fs.rmSync(pidFile, { force: true });
console.log(stopped ? 'MediCore server stopped.' : 'The server was not running any more.');
