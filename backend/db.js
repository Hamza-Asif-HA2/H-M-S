// db.js — SQL Server connection using mssql
const sql = require('mssql');

function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }

  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }

  return fallback;
}

// Accept host, host:port, host,port, or named instances like localhost\SQLEXPRESS.
function parseServerAndPort(serverValue) {
  const rawServer = (serverValue || 'localhost').trim();
  const hasCommaPort = rawServer.includes(',');
  const hasColonPort = !hasCommaPort && rawServer.includes(':') && !rawServer.includes('://');

  let server = rawServer;
  let portText;

  if (hasCommaPort) {
    [server, portText] = rawServer.split(',', 2);
  } else if (hasColonPort) {
    [server, portText] = rawServer.split(':', 2);
  }

  const trimmedServer = server.trim();
  const parsedPort = portText ? Number.parseInt(portText, 10) : undefined;
  const hasNamedInstance = trimmedServer.includes('\\');
  const defaultPort = process.env.DB_PORT
    ? Number.parseInt(process.env.DB_PORT, 10)
    : (!hasNamedInstance ? 1433 : undefined);
  const port = Number.isInteger(parsedPort) ? parsedPort : defaultPort;

  return {
    server: trimmedServer,
    port: Number.isInteger(port) ? port : undefined,
  };
}

function buildConfig() {
  const { server, port } = parseServerAndPort(process.env.DB_SERVER);
  const isAzureSql = /\.database\.windows\.net$/i.test(server);
  const encrypt = parseBoolean(process.env.DB_ENCRYPT, isAzureSql);
  const trustServerCertificate = parseBoolean(
    process.env.DB_TRUST_SERVER_CERTIFICATE,
    !encrypt
  );

  return {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    server,
    ...(port ? { port } : {}),
    database: process.env.DB_NAME || 'HospitalDB',
    options: {
      encrypt,
      trustServerCertificate,
      enableArithAbort: true,
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };
}

const config = buildConfig();

let pool;

async function getPool() {
  if (!pool) {
    pool = await sql.connect(config);
    console.log('✅ Connected to SQL Server');
  } 
  return pool;
}

async function query(queryStr, params = {}) {
  const p = await getPool();
  const request = p.request();
  // Bind parameters
  for (const [key, val] of Object.entries(params)) {
    request.input(key, val);
  }
  try {
    return await request.query(queryStr);
  } catch (err) {
    console.error('SQL Query Error:', err.message);
    console.error('Query:', queryStr);
    throw err;
  }
}

async function execProc(procName, params = {}) {
  const p = await getPool();
  const request = p.request();
  for (const [key, val] of Object.entries(params)) {
    request.input(key, val);
  }
  try {
    return await request.execute(procName);
  } catch (err) {
    console.error('SQL ExecProc Error:', err.message);
    console.error('Proc:', procName);
    throw err;
  }
}

// Run fn(tx) inside a SQL transaction. fn receives a helper `q(text, params)` bound to the transaction.
async function withTransaction(fn) {
  const p = await getPool();
  const tx = new sql.Transaction(p);
  await tx.begin();
  const q = async (text, params = {}) => {
    const request = new sql.Request(tx);
    for (const [key, val] of Object.entries(params)) request.input(key, val);
    return request.query(text);
  };
  const proc = async (name, inputs = {}, outputs = {}) => {
    const request = new sql.Request(tx);
    for (const [key, [type, val]] of Object.entries(inputs)) request.input(key, type, val);
    for (const [key, type] of Object.entries(outputs)) request.output(key, type);
    return request.execute(name);
  };
  try {
    const result = await fn({ q, proc, tx });
    await tx.commit();
    return result;
  } catch (err) {
    try { await tx.rollback(); } catch (_) { /* already rolled back */ }
    throw err;
  }
}

module.exports = { sql, getPool, query, execProc, withTransaction, buildConfig };
