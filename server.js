// server.js - Express backend for the APEX Portal
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const dx = require('./docxTools');
const path = require('path');
const fs = require('fs');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(express.json({ limit: '20mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 8 * 60 * 60 * 1000 } // 8 hours
}));
app.use(express.static(path.join(__dirname, 'public')));
// browser libraries used to show the Word file exactly as it looks in Word
app.use('/vendor/docx-preview.js', (req, res) => res.sendFile(path.join(__dirname, 'node_modules/docx-preview/dist/docx-preview.min.js')));
app.use('/vendor/jszip.js', (req, res) => res.sendFile(path.join(__dirname, 'node_modules/jszip/dist/jszip.min.js')));

// ---------- helpers ----------
function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please log in first' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin')
    return res.status(403).json({ error: 'Admin only' });
  next();
}
function canAccess(user, doc) {
  return doc && (user.role === 'admin' || doc.user_id === user.id);
}

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + '.docx')
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() === '.docx') cb(null, true);
    else cb(new Error('Only Word .docx files are allowed'));
  }
});

// ---------- auth ----------
app.get('/api/departments', (req, res) => res.json(db.DEPARTMENTS));

app.post('/api/login', (req, res) => {
  const { loginName, department, password } = req.body || {};
  if (!loginName || !department || !password)
    return res.status(400).json({ error: 'Login name, department and password are required' });

  const user = db.get('SELECT * FROM users WHERE login_name = ?', [loginName.trim()]);
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: 'Invalid login name or password' });
  // Normal users must pick their own department; admin may pick any
  if (user.role !== 'admin' && user.department !== department)
    return res.status(401).json({ error: 'Department does not match this user' });

  req.session.user = { id: user.id, loginName: user.login_name, department: user.department, role: user.role };
  res.json({ ok: true, user: req.session.user });
});

app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get('/api/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Not logged in' });
  res.json(req.session.user);
});

app.post('/api/change-password', requireLogin, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const user = db.get('SELECT * FROM users WHERE id = ?', [req.session.user.id]);
  if (!bcrypt.compareSync(oldPassword || '', user.password_hash))
    return res.status(400).json({ error: 'Current password is wrong' });
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(newPassword, 10), user.id]);
  res.json({ ok: true });
});

// ---------- admin: user management ----------
app.get('/api/admin/users', requireAdmin, (req, res) => {
  res.json(db.all('SELECT id, login_name, department, role, created_at FROM users ORDER BY id'));
});

app.post('/api/admin/users', requireAdmin, (req, res) => {
  const { loginName, department, password } = req.body || {};
  if (!loginName || !department) return res.status(400).json({ error: 'Login name and department are required' });
  if (!db.DEPARTMENTS.includes(department)) return res.status(400).json({ error: 'Unknown department' });
  if (db.get('SELECT id FROM users WHERE login_name = ?', [loginName.trim()]))
    return res.status(400).json({ error: 'Login name already exists' });

  const pwd = password && password.trim() ? password : db.DEFAULT_USER_PASSWORD; // default bel@123
  db.run('INSERT INTO users (login_name, department, password_hash, role) VALUES (?,?,?,?)',
    [loginName.trim(), department, bcrypt.hashSync(pwd, 10), 'user']); // only ONE admin exists (for all departments)
  res.json({ ok: true, passwordUsed: password && password.trim() ? '(custom)' : db.DEFAULT_USER_PASSWORD });
});

app.post('/api/admin/users/:id/reset-password', requireAdmin, (req, res) => {
  const pwd = req.body && req.body.password && req.body.password.trim() ? req.body.password : db.DEFAULT_USER_PASSWORD;
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(pwd, 10), req.params.id]);
  res.json({ ok: true });
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  const target = db.get('SELECT role FROM users WHERE id = ?', [req.params.id]);
  if (!target || target.role === 'admin') return res.status(400).json({ error: 'The admin account cannot be deleted' });
  db.run('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

// ---------- documents ----------
const docPath = doc => path.join(UPLOAD_DIR, doc.stored_name);

app.post('/api/documents', requireLogin, (req, res) => {
  upload.single('document')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'Please choose a .docx file' });
    try {
      const { tables } = await dx.open(fs.readFileSync(req.file.path)); // checks the file is a real .docx
      const id = db.run('INSERT INTO documents (user_id, original_name, stored_name, html_content) VALUES (?,?,?,?)',
        [req.session.user.id, req.file.originalname, req.file.filename, '']);
      res.json({ ok: true, id, tables: tables.length });
    } catch (e) {
      fs.unlink(req.file.path, () => {});
      res.status(400).json({ error: 'Could not read this Word file: ' + e.message });
    }
  });
});

app.get('/api/documents', requireLogin, (req, res) => {
  const u = req.session.user;
  const sql = `SELECT d.id, d.original_name, d.uploaded_at, d.updated_at, u.login_name, u.department
               FROM documents d JOIN users u ON u.id = d.user_id`;
  res.json(u.role === 'admin'
    ? db.all(sql + ' ORDER BY d.id DESC')
    : db.all(sql + ' WHERE d.user_id = ? ORDER BY d.id DESC', [u.id]));
});

// document info + all saved cell edits
app.get('/api/documents/:id', requireLogin, (req, res) => {
  const doc = db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!canAccess(req.session.user, doc)) return res.status(404).json({ error: 'Document not found' });
  res.json({
    id: doc.id, original_name: doc.original_name,
    edits: db.all('SELECT tbl, row, value, edited_at, edited_by FROM cell_edits WHERE doc_id = ?', [doc.id])
  });
});

// the original Word file (the browser draws it)
app.get('/api/documents/:id/file', requireLogin, (req, res) => {
  const doc = db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!canAccess(req.session.user, doc)) return res.status(404).send('Document not found');
  res.sendFile(docPath(doc));
});

// Save ONE cell. Allowed only for the last column of a data row (never the header row).
app.put('/api/documents/:id/cell', requireLogin, async (req, res) => {
  const doc = db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!canAccess(req.session.user, doc)) return res.status(404).json({ error: 'Document not found' });
  const tbl = Number(req.body.table), row = Number(req.body.row);
  const value = String(req.body.value == null ? '' : req.body.value).trim().slice(0, 500);
  try {
    const { tables } = await dx.open(fs.readFileSync(docPath(doc)));
    const rows = tables[tbl] ? dx.kids(tables[tbl], 'tr') : [];
    if (!Number.isInteger(tbl) || !Number.isInteger(row) || row < 1 || row >= rows.length)
      return res.status(400).json({ error: 'Only data rows can be edited (not the header row)' });
    const editedAt = new Date().toISOString();
    db.run('INSERT OR REPLACE INTO cell_edits (doc_id, tbl, row, value, edited_at, edited_by) VALUES (?,?,?,?,?,?)',
      [doc.id, tbl, row, value, editedAt, req.session.user.loginName]);
    db.run('UPDATE documents SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [doc.id]);
    res.json({ ok: true, tbl, row, value, edited_at: editedAt, edited_by: req.session.user.loginName });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Download: the ORIGINAL Word file with only the edited last-column cells changed
app.get('/api/documents/:id/download', requireLogin, async (req, res) => {
  const doc = db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!canAccess(req.session.user, doc)) return res.status(404).send('Document not found');
  const edits = db.all('SELECT tbl, row, value, edited_at, edited_by FROM cell_edits WHERE doc_id = ?', [doc.id]);
  const buffer = await dx.applyEdits(fs.readFileSync(docPath(doc)), edits);
  const name = doc.original_name.replace(/\.docx$/i, '') + '_edited.docx';
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(name)}"`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.send(buffer);
});

app.get('/api/documents/:id/original', requireLogin, (req, res) => {
  const doc = db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!canAccess(req.session.user, doc)) return res.status(404).send('Document not found');
  res.download(docPath(doc), doc.original_name);
});

app.delete('/api/documents/:id', requireLogin, (req, res) => {
  const doc = db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!canAccess(req.session.user, doc)) return res.status(404).json({ error: 'Document not found' });
  fs.unlink(docPath(doc), () => {});
  db.run('DELETE FROM cell_edits WHERE doc_id = ?', [doc.id]);
  db.run('DELETE FROM documents WHERE id = ?', [doc.id]);
  res.json({ ok: true });
});

db.init().then(() => {
  app.listen(PORT, () => console.log(`APEX Portal running at http://localhost:${PORT}`));
});
