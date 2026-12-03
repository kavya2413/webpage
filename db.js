// db.js - SQLite database (sql.js = pure JavaScript SQLite, no compiler needed)
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');

const DB_FILE = path.join(__dirname, 'data', 'apex.db');
const DEFAULT_USER_PASSWORD = 'bel@123';
const DEPARTMENTS = ['MS/NS1', 'QA', 'PMG', 'D&E-CS', 'D&E-SS', 'Finance'];

let db;

function save() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
}

async function init() {
  const SQL = await initSqlJs();
  db = fs.existsSync(DB_FILE) ? new SQL.Database(fs.readFileSync(DB_FILE)) : new SQL.Database();

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    login_name TEXT UNIQUE NOT NULL,
    department TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    html_content TEXT,
    uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  // One row per edited cell. Only the last column of a data row is ever stored here.
  db.run(`CREATE TABLE IF NOT EXISTS cell_edits (
    doc_id INTEGER NOT NULL,
    tbl INTEGER NOT NULL,
    row INTEGER NOT NULL,
    value TEXT NOT NULL,
    edited_at TEXT NOT NULL,
    edited_by TEXT NOT NULL,
    PRIMARY KEY (doc_id, tbl, row)
  )`);

  // Create the first admin account if none exists
  const admin = get('SELECT id FROM users WHERE role = ?', ['admin']);
  if (!admin) {
    run('INSERT INTO users (login_name, department, password_hash, role) VALUES (?,?,?,?)',
      ['admin', 'MS/NS1', bcrypt.hashSync('admin@123', 10), 'admin']);
    console.log('Created default admin -> login: admin  password: admin@123 (change it!)');
  }
  save();
}

function run(sql, params = []) {
  db.run(sql, params);
  const id = db.exec('SELECT last_insert_rowid() AS id')[0].values[0][0];
  save();
  return id;
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function get(sql, params = []) {
  return all(sql, params)[0];
}

module.exports = { init, run, all, get, DEPARTMENTS, DEFAULT_USER_PASSWORD };
