// scripts/run-schema.js — create (or re-create) the SQLite database file from database/schema.sql.
//   npm run setup        creates database/hospital.db with the tables only
//   npm run setup:demo   creates it and fills it with demo data
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const db = require('../backend/db');

async function main() {
  const file = db.dbFile();
  if (file !== ':memory:') {
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
  }
  db.applySchema();
  console.log(`Database created: ${path.relative(process.cwd(), file) || file}`);
  if (process.argv.includes('--seed')) await require('./seed-hms').seed();
  db.close();
}

main().catch((err) => { console.error('Error creating the database:', err.message || err); process.exit(1); });
