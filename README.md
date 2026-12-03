# APEX Portal

Home page with 9 buttons (3 x 3). **APEX Data Input** opens a login page
(Login Name, Department, Password). After login, users upload a Word (.docx)
file, edit it in the browser, save it, and download it back as Word.

- Frontend: HTML, CSS, JavaScript (`public/`)
- Backend: Node.js + Express (`server.js`)
- Database: SQLite (`data/apex.db`, created automatically, via `db.js`)

## Run in VS Code

1. Install **Node.js LTS** (version 18 or newer) from https://nodejs.org
   Check in a terminal: `node -v`
2. Unzip this folder and open it in VS Code: **File > Open Folder > apex-portal**
3. Open the terminal: **Terminal > New Terminal** (or Ctrl + `)
4. Install packages (first time only):
   ```
   npm install
   ```
5. Start the server:
   ```
   npm start
   ```
   For auto-restart while you edit code: `npm run dev`
6. Open **http://localhost:3000** in your browser.
7. Stop the server with **Ctrl + C** in the terminal.

## First login

| Who   | Login name | Password   |
|-------|------------|------------|
| Admin | `admin`    | `admin@123` (change it after first login) |
| Users | created by admin (any name, any department) | `bel@123` by default, or any password the admin types |

There is **one admin** for all departments. Every other account is a user.

The admin can pick any department at login. Normal users must pick their own department.

## How it works

1. Admin logs in -> **Admin Panel** -> creates users (blank password = `bel@123`).
2. User clicks **APEX Data Input** -> logs in -> uploads the `.docx`.
3. The document opens looking like the original Word file.
   - In every table, **only the last column of each data row is editable** (yellow cells).
   - The header row and all other rows/columns cannot be changed.
4. Click a yellow cell, type the new value, press **Enter**. The cell is saved to the
   database with the **date, time and user name** shown under the value.
5. **Download as Word** gives the original file with only those edited cells changed
   (plus the small date/time line). **Original** gives the untouched upload.
6. Users see only their own documents; the admin sees everyone's.

## Folder structure

```
apex-portal/
├── server.js          backend API
├── db.js              database setup
├── docxTools.js       reads the Word file and writes edited cells back
├── package.json
├── public/            frontend pages
│   ├── index.html     9-button home page
│   ├── login.html
│   ├── dashboard.html upload + document list
│   ├── editor.html    edit the Word document
│   ├── admin.html     user management
│   ├── coming-soon.html  placeholder for the other 8 buttons
│   └── style.css
├── uploads/           original .docx files (auto-created)
└── data/apex.db       SQLite database (auto-created)
```

## Notes

- To reset everything, stop the server and delete `data/` and `uploads/`.
- To change departments, edit `DEPARTMENTS` in `db.js`.
- To link the other 8 buttons to real pages, edit the `buttons` list in `public/index.html`.
- Change the port: `set PORT=4000 && npm start` (Windows CMD) or `PORT=4000 npm start` (Mac/Linux).
- Before using on a shared network, change `SESSION_SECRET` in `server.js` and the admin password.
- Only `.docx` is supported (not old `.doc`).
- The browser view is a close preview; the downloaded file is the real original with the edits.
