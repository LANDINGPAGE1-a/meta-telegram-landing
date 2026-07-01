# Meta to Telegram Landing Page

Workable landing page with admin panel, Telegram link management, and source-wise visit/click tracking.

## Run

```powershell
cd C:\Users\vidat\Documents\Codex\2026-07-01\me\outputs\meta-telegram-landing
node server.js
```

Open:

- Landing page: `http://localhost:3000/?source=meta`
- Admin panel: `http://localhost:3000/admin.html`

Default admin password:

```text
admin123
```

Admin panel me login karne ke baad **Change Admin Password** section se password change kar sakte hain.
Wahan old password, new password, aur confirm new password enter karna hoga.

Password code:

- Password setup and checking: `server.js`
- Admin password form: `public/admin.html`
- Admin password form logic: `public/admin.js`

First run par stronger password set karna ho to:

```powershell
$env:ADMIN_PASSWORD="yourStrongPassword"; node server.js
```

Note: first run ke baad password `data.json` me secure hash ke form me save hota hai. Isliye normal change admin panel se hi karein.

## Live Deploy

This app needs Node.js hosting because admin settings and click stats are saved on the server.

### Free deploy without buying a domain

Use:

- GitHub: free code upload
- Neon: free PostgreSQL database
- Render: free Node.js web service with a free `onrender.com` URL

You do not need Hostinger or a paid domain. Render will give you a URL like:

```text
https://your-app-name.onrender.com
```

### 1. Upload to GitHub

1. Create a free GitHub account.
2. Create a new repository.
3. Upload all files from this folder.

### 2. Create free Neon database

1. Create a free account at `https://neon.com`.
2. Create a new project.
3. Copy the database connection string. It looks like:

```text
postgresql://user:password@host/dbname?sslmode=require
```

### 3. Deploy on Render free web service

1. Create a free account at `https://render.com`.
2. Click **New +** then **Web Service**.
3. Connect your GitHub repository.
4. Use these settings:

- Runtime: `Node`
- Build command: `npm install`
- Start command: `npm start`

Add these environment variables:

- `ADMIN_PASSWORD=yourStrongPassword`
- `DATABASE_URL=your_neon_connection_string`

Render will deploy and give you a free live URL.

### 4. Your live links

- Landing page: `https://your-app-name.onrender.com/?source=meta`
- Admin panel: `https://your-app-name.onrender.com/admin.html`
- Telegram direct source: `https://your-app-name.onrender.com/?source=telegram`

### Paid/persistent disk deploy settings

If using paid hosting with disk/volume instead of Neon:

- Start command: `npm start`
- Environment variable: `ADMIN_PASSWORD=yourStrongPassword`
- Persistent storage variable: `DATA_DIR=/data`
- Persistent disk/volume mount path: `/data`

Without persistent storage, stats and password can reset after redeploy/restart on some hosting platforms.

## Tracking Links

Use different source names in your ads or shares:

- Meta ad: `http://your-domain.com/?source=meta`
- Telegram share: `http://your-domain.com/?source=telegram`
- Direct page: `http://your-domain.com/`

When users click the join button, `/go?source=...` records a click and redirects to your Telegram channel.
