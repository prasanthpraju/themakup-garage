# MAKEUP GARAGE — Local Setup & VPS Deployment Guide

## Architecture Note
This workspace runs as a unified full-stack Node.js application using **React 19 + Vite 8 + Express 4 + TypeScript + Tailwind CSS v4 + SQLite (`better-sqlite3`)**. All API routes (`/api/*`), session verification, invoice calculations, and SQLite persistence run exclusively on the Node.js server (`server.ts`).

---

## 1. Local Development

```bash
npm install
cp .env.example .env
# Edit .env and set DATABASE_PATH=./database/salon.db and a strong SESSION_SECRET

npm run db:init
npm run db:seed
npm run admin:create
npm run dev
```

Open `http://localhost:3000`.

Useful checks:
- `npm run lint` — TypeScript type-checking (`tsc --noEmit`)
- `npm test` — pure billing & Indian mobile validation unit tests
- `npm run build` — production client bundle (`dist/`)

---

## 2. Production VPS Deployment (Ubuntu / Debian)

### Prerequisites
- Node.js 20 LTS or 22 LTS + `npm`
- PM2 (`npm install -g pm2`)
- Nginx + Certbot (for HTTPS)

### Step 1: Clone & Configure Environment
```bash
sudo mkdir -p /var/www/makeup-garage
sudo chown $USER:$USER /var/www/makeup-garage
# Copy project files into /var/www/makeup-garage
cd /var/www/makeup-garage

npm ci
cp .env.example .env
```

Set production values in `.env` (never commit `.env` to Git):
```env
NODE_ENV=production
PORT=3000
APP_URL=https://billing.yourdomain.com
DATABASE_PATH=/var/lib/makeup-garage/salon.db
SESSION_SECRET=<generate with: openssl rand -hex 32>
# Optional: leave blank to create the admin via CLI (`npm run admin:create`)
ADMIN_USERNAME=
ADMIN_PASSWORD=
```

### Step 2: Persistent Database Directory & Permissions
Keep SQLite outside the web root and outside temporary/ephemeral directories:
```bash
sudo mkdir -p /var/lib/makeup-garage
sudo chown $USER:$USER /var/lib/makeup-garage
chmod 700 /var/lib/makeup-garage

npm run db:init
npm run db:seed
npm run admin:create
```
> **Single-Instance Note:** SQLite is safe for a single Node.js process using WAL mode. Do **not** run PM2 in cluster mode or share one local `.db` file across multiple server instances.

### Step 3: Build & Run with PM2
```bash
npm run build
pm2 start "npm run start" --name makeup-garage
pm2 save
pm2 startup
```

### Step 4: Nginx Reverse Proxy + HTTPS
Create `/etc/nginx/sites-available/makeup-garage`:
```nginx
server {
    listen 80;
    server_name billing.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Enable and issue a TLS certificate:
```bash
sudo ln -s /etc/nginx/sites-available/makeup-garage /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d billing.yourdomain.com
```

### Step 5: Safe SQLite Backups
Use SQLite's online backup command (safe while WAL mode is running):
```bash
mkdir -p /var/backups/makeup-garage
sqlite3 /var/lib/makeup-garage/salon.db ".backup '/var/backups/makeup-garage/salon-$(date +%F).db'"
```
Schedule this daily via `cron` and copy backups off-server.

### Step 6: Applying Updates & Migrations
```bash
cd /var/www/makeup-garage
git pull
npm ci
npm run db:init   # runs additive migrations safely without deleting data
npm run build
pm2 restart makeup-garage
```
