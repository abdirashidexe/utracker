import "dotenv/config";
import { openDb } from "./db";
import { createApp } from "./app";
import { ExpoPushSender } from "./push";
import { purgeExpired } from "./retention";

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const DB_PATH = process.env.DB_PATH ?? "./ayna.db";
const TRUST_PROXY = process.env.TRUST_PROXY === "1";

const db = openDb(DB_PATH);
const pushSender = new ExpoPushSender(db, process.env.EXPO_ACCESS_TOKEN);
const app = createApp({ db, trustProxy: TRUST_PROXY, pushSender });

// Hourly retention purge – runs until the process exits
const purgeTimer = setInterval(
  () => {
    const { deletedGroups } = purgeExpired(db, Date.now());
    if (deletedGroups > 0) {
      console.log(`[retention] Deleted ${deletedGroups} expired group(s)`);
    }
  },
  60 * 60 * 1000,
);
// unref so the timer doesn't prevent graceful shutdown
purgeTimer.unref();

app.listen(PORT, () => {
  console.log(`Ayna server listening on port ${PORT}`);
});
