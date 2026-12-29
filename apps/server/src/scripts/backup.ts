/**
 * Backup script: copy the SQLite database to a timestamped file and prune
 * backups older than KEEP_DAYS.
 *
 * Usage (from apps/server):
 *   npm run backup
 *
 * Configure via .env:
 *   DB_PATH=./ayna.db
 *   BACKUP_DIR=./backups   (default)
 *
 * Add to cron (nightly at 02:00):
 *   0 2 * * * cd /srv/ayna/apps/server && npm run backup >> /var/log/ayna-backup.log 2>&1
 */
import "dotenv/config";
import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_PATH = process.env.DB_PATH ?? "./ayna.db";
const BACKUP_DIR = process.env.BACKUP_DIR ?? "./backups";
const KEEP_DAYS = 7;

(async () => {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const timestamp = new Date()
    .toISOString()
    .replace(/:/g, "-")
    .replace(/\..+/, "");
  const dest = path.join(BACKUP_DIR, `ayna-${timestamp}.db`);

  const db = new Database(DB_PATH, { readonly: true });
  try {
    await db.backup(dest);
    console.log(`Backup created: ${dest}`);
  } finally {
    db.close();
  }

  // Prune backups older than KEEP_DAYS
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - KEEP_DAYS);

  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith("ayna-") && f.endsWith(".db"))
    .map((f) => {
      const fullPath = path.join(BACKUP_DIR, f);
      return { name: f, fullPath, mtime: fs.statSync(fullPath).mtime };
    })
    .filter((f) => f.mtime < cutoff);

  for (const file of files) {
    fs.unlinkSync(file.fullPath);
  }

  if (files.length > 0) {
    console.log(`Pruned ${files.length} old backup(s)`);
  }
})().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
