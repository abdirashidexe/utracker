# Ayna Server – Deployment Guide

This guide targets a Ubuntu 22.04+ VPS with a domain name pointing at it.
Caddy provides automatic HTTPS. PM2 keeps the server running.

---

## 1. Provision the VPS

- **OS:** Ubuntu 22.04 LTS
- **RAM:** 512 MB minimum; 1 GB recommended
- **Open ports:** 22 (SSH), 80 (HTTP → Caddy redirect), 443 (HTTPS)
- **Block port 3000** from the public internet (Caddy proxies it)

```bash
ufw allow 22 && ufw allow 80 && ufw allow 443
ufw enable
```

---

## 2. Install Node.js 22

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # should print v22.x.x
```

---

## 3. Clone the repo and install dependencies

```bash
sudo mkdir -p /srv/ayna && sudo chown $USER:$USER /srv/ayna
cd /srv/ayna
git clone https://github.com/<your-org>/utracker.git .
npm ci
```

---

## 4. Create the server .env

```bash
cp apps/server/.env.example apps/server/.env
nano apps/server/.env
```

Set at minimum:

```
PORT=3000
DB_PATH=/srv/ayna/data/ayna.db
TRUST_PROXY=1
EXPO_ACCESS_TOKEN=<token from expo.dev>
BACKUP_DIR=/srv/ayna/backups
```

Create the data directory:

```bash
mkdir -p /srv/ayna/data /srv/ayna/backups
```

---

## 5. Install and configure PM2

```bash
sudo npm install -g pm2

# Start the server
cd /srv/ayna/apps/server
pm2 start ecosystem.config.cjs --env production

# Save the process list and enable startup on reboot
pm2 save
pm2 startup   # copy and run the printed command as root
```

Useful PM2 commands:

```bash
pm2 status           # check the process is online
pm2 logs ayna-server # tail logs
pm2 restart ayna-server
pm2 reload ayna-server   # zero-downtime reload
```

---

## 6. Install and configure Caddy

```bash
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy
```

Create `/etc/caddy/Caddyfile`:

```
your-domain.com {
    reverse_proxy localhost:3000
}
```

Replace `your-domain.com` with your actual domain. Caddy automatically
provisions and renews a Let's Encrypt TLS certificate.

```bash
sudo systemctl reload caddy
sudo systemctl enable caddy
```

Smoke test:

```bash
curl https://your-domain.com/health
# Expected: {"ok":true,"service":"ayna-server","timestamp":"..."}
```

---

## 7. Update the mobile app .env

In `apps/mobile/.env`:

```
EXPO_PUBLIC_API_URL=https://your-domain.com
```

Rebuild the EAS development or production profile after changing this.

---

## 8. Nightly backups

The backup script creates a timestamped copy of the SQLite database using
better-sqlite3's online backup API and prunes copies older than 7 days.

Add to the server user's crontab (`crontab -e`):

```
0 2 * * * cd /srv/ayna/apps/server && npm run backup >> /var/log/ayna-backup.log 2>&1
```

Verify backups appear in `$BACKUP_DIR` (default `/srv/ayna/backups`).

---

## 9. Restore from a backup

```bash
pm2 stop ayna-server
cp /srv/ayna/backups/ayna-<timestamp>.db /srv/ayna/data/ayna.db
pm2 start ayna-server
curl https://your-domain.com/health
```

---

## 10. Updating the server

```bash
cd /srv/ayna
git pull
npm ci
pm2 reload ayna-server
```

---

## Security notes

- The database file (`DB_PATH`) should be readable only by the server user.
- Keep `EXPO_ACCESS_TOKEN` out of version control (it's in `.env`, which is
  gitignored).
- Rotate the access token at expo.dev if it is ever exposed.
- The rate limiter is in-process; a restart resets it. For higher security,
  back it with Redis in a future hardening pass.
