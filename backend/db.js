// db.js — SQLite database layer (built-in node:sqlite, no native modules to install).
//
// The rest of the backend talks to the database through:
//   query(sql, params)        -> { recordset, rowsAffected, insertId }
//   withTransaction(fn)       -> fn({ q }) runs atomically; throws => rollback
// Named parameters are written as @name, exactly as before.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_FILE = path.join(__dirname, '..', 'database', 'schema.sql');
const DEFAULT_FILE = path.join(__dirname, '..', 'database', 'hospital.db');

// SQL fragments for "now" (local time) in the formats we store
const NOW = "strftime('%Y-%m-%dT%H:%M:%S','now','localtime')";
const TODAY = "date('now','localtime')";

let db;

function dbFile() {
  return process.env.DB_FILE || DEFAULT_FILE;
}

function open(file = dbFile()) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const conn = new DatabaseSync(file);
  conn.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return conn;
}

function getDb() {
  if (!db) db = open();
  return db;
}

function hasSchema(conn = getDb()) {
  return !!conn.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='Admin_Users'").get();
}

function applySchema(conn = getDb()) {
  conn.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
}

function close() {
  if (db) { db.close(); db = undefined; }
}

// node:sqlite throws on unknown named parameters and on undefined/boolean values.
function bind(text, params) {
  const out = {};
  const used = new Set((text.match(/@\w+/g) || []).map((s) => s.slice(1)));
  for (const key of used) {
    let v = params[key];
    if (v === undefined) v = null;
    else if (typeof v === 'boolean') v = v ? 1 : 0;
    else if (v instanceof Date) v = v.toISOString().slice(0, 19);
    out[key] = v;
  }
  return out;
}

// Older Node 22 releases have no StatementSync.columns(), so fall back to reading the SQL text.
const RETURNS_ROWS = /^\s*(select|with|pragma|values)\b|\breturning\b/i;
function returnsRows(stmt, text) {
  return typeof stmt.columns === 'function' ? stmt.columns().length > 0 : RETURNS_ROWS.test(text);
}

function run(conn, text, params = {}) {
  const stmt = conn.prepare(text);
  const args = bind(text, params);
  try {
    if (returnsRows(stmt, text)) {
      const recordset = stmt.all(args).map((r) => ({ ...r }));
      return { recordset, recordsets: [recordset], rowsAffected: [recordset.length] };
    }
    const info = stmt.run(args);
    return {
      recordset: [], recordsets: [[]],
      rowsAffected: [Number(info.changes)],
      insertId: Number(info.lastInsertRowid),
    };
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('SQL Error:', err.message);
      console.error('Query:', text.trim().slice(0, 300));
    }
    throw err;
  }
}

async function query(text, params = {}) {
  return run(getDb(), text, params);
}

// Transactions are serialised: the connection is shared, so only one may be open at a time.
let txQueue = Promise.resolve();
function withTransaction(fn) {
  const job = txQueue.then(async () => {
    const conn = getDb();
    conn.exec('BEGIN IMMEDIATE');
    const q = async (text, params = {}) => run(conn, text, params);
    try {
      const result = await fn({ q });
      conn.exec('COMMIT');
      return result;
    } catch (err) {
      try { conn.exec('ROLLBACK'); } catch (_) { /* nothing open */ }
      throw err;
    }
  });
  txQueue = job.catch(() => {});
  return job;
}

// Make the database ready for use: create tables on a brand-new file and seed it with demo data.
async function ensureReady() {
  const conn = getDb();
  if (!hasSchema(conn)) {
    applySchema(conn);
    const { seed } = require('../scripts/seed-hms');
    await seed({ quiet: process.env.NODE_ENV === 'test' });
  }
  return conn;
}

module.exports = { query, withTransaction, getDb, open, applySchema, hasSchema, ensureReady, close, NOW, TODAY, dbFile };
