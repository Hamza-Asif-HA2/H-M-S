// scripts/run-schema.js
// Run the SQL Server schema file (splits on GO)
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dotenv = require('dotenv');
const { buildConfig } = require('../backend/db');

// Ensure we load .env from project root (script may be run from backend/)
dotenv.config({ path: path.join(__dirname, '..', '.env') });
const cfg = { ...buildConfig(), database: 'master' };

if (!cfg.server) {
  console.error('Missing DB_SERVER in .env (expected DB_SERVER). Make sure .env is in project root.');
  process.exit(1);
}

async function run() {
  const file = path.join(__dirname, '..', 'database', 'schema.sql');
  if (!fs.existsSync(file)) return console.error('schema.sql not found');
  const content = fs.readFileSync(file, 'utf8');
  const batches = content.split(/\nGO\r?\n/gi).map(s=>s.trim()).filter(Boolean);
  try{
    console.log('Connecting to SQL Server...');
    const pool = await sql.connect(cfg);
    for (const b of batches) {
      console.log('Executing batch...');
      await pool.request().batch(b);
    }
    console.log('Schema executed successfully');
    process.exit(0);
  }catch(err){
    console.error('Error executing schema:', err.message || err);
    process.exit(1);
  }
}

run();
