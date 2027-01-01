/**
 * Seed script: populate a running Ayna server with realistic fake members for
 * walking tests.
 *
 * Usage (from apps/server):
 *   npm run seed                           # create a new Tour group
 *   npm run seed -- --family              # create a new Family group
 *   npm run seed -- --code XXXXXXXX       # add fakes to your existing group
 *   npm run seed -- --url http://host:3000
 *
 * With --code, your phone stays as leader; fakes join as regular members.
 * Without --code, a fake leader is created; use the printed code to join from
 * your phone.
 *
 * Three walkers move every 10 s until you press Ctrl+C.
 */
import "dotenv/config";
import { normalizeJoinCode } from "@ayna/shared";

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------

function parseArgs(): { code?: string; family: boolean; url: string } {
  const args = process.argv.slice(2);
  let code: string | undefined;
  let family = false;
  let url = process.env.SERVER_URL ?? "http://localhost:3000";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--code" && args[i + 1]) {
      code = normalizeJoinCode(args[++i]);
    } else if (args[i] === "--family") {
      family = true;
    } else if (args[i] === "--url" && args[i + 1]) {
      url = args[++i];
    }
  }
  return { code, family, url };
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

async function post(url: string, path: string, body: unknown, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${url}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST ${path} → ${res.status}: ${text}`);
  }
  return res.json();
}

async function put(url: string, path: string, body: unknown, token: string) {
  const res = await fetch(`${url}${path}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok && res.status !== 204) {
    const text = await res.text();
    throw new Error(`PUT ${path} → ${res.status}: ${text}`);
  }
}

async function patch(url: string, path: string, body: unknown, token: string) {
  const res = await fetch(`${url}${path}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PATCH ${path} → ${res.status}: ${text}`);
  }
}

// ---------------------------------------------------------------------------
// Fake member definitions
// ---------------------------------------------------------------------------

// Near Masjid al-Haram (21.4225° N, 39.8262° E)
interface FakeMember {
  name: string;
  phone: string;
  /** Milliseconds in the past to backdate the position (0 = fresh now). */
  ageMs: number | null; // null = no position
  lat: number;
  lng: number;
  paused?: boolean;
  walker?: boolean;
  lost?: boolean;
}

const FAKES: FakeMember[] = [
  { name: "Khalid Rahman", phone: "+966500000010", ageMs: 30_000, lat: 21.4221, lng: 39.8258 },
  {
    name: "Fatima Al-Zahra",
    phone: "+966500000011",
    ageMs: 2 * 60_000,
    lat: 21.4232,
    lng: 39.8275,
  },
  { name: "Yusuf Karimi", phone: "+966500000012", ageMs: 4 * 60_000, lat: 21.4218, lng: 39.8248 },
  { name: "Amira Hassan", phone: "+966500000013", ageMs: 8 * 60_000, lat: 21.424, lng: 39.8265 },
  { name: "Omar Shaheen", phone: "+966500000014", ageMs: 12 * 60_000, lat: 21.421, lng: 39.8285 },
  { name: "Zainab Qasim", phone: "+966500000015", ageMs: 20 * 60_000, lat: 21.4195, lng: 39.8252 },
  { name: "Ibrahim Nouri", phone: "+966500000016", ageMs: 35 * 60_000, lat: 21.425, lng: 39.8295 },
  { name: "Mariam Idris", phone: "+966500000017", ageMs: 55 * 60_000, lat: 21.4205, lng: 39.826 },
  { name: "Hassan Paused", phone: "+966500000018", ageMs: null, lat: 0, lng: 0, paused: true },
  {
    name: "Nour Lost",
    phone: "+966500000023",
    ageMs: 3 * 60_000,
    lat: 21.42,
    lng: 39.827,
    lost: true,
  },
  {
    name: "Walker Bilal",
    phone: "+966500000020",
    ageMs: 10_000,
    lat: 21.4215,
    lng: 39.8255,
    walker: true,
  },
  {
    name: "Walker Sara",
    phone: "+966500000021",
    ageMs: 10_000,
    lat: 21.4228,
    lng: 39.827,
    walker: true,
  },
  {
    name: "Walker Daud",
    phone: "+966500000022",
    ageMs: 10_000,
    lat: 21.4235,
    lng: 39.826,
    walker: true,
  },
];

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

(async () => {
  const { code: rawCode, family, url } = parseArgs();
  let joinCode: string;

  let leaderToken: string | undefined;

  if (rawCode) {
    joinCode = rawCode;
    console.log(`Using existing group with code: ${joinCode}`);
  } else {
    const type = family ? "family" : "tour";
    console.log(`Creating ${type} group…`);
    const data = await post(url, "/groups", {
      name: "Ayna Seed Group",
      type,
      trip_ends_at: Date.now() + 7 * 24 * 60 * 60 * 1000,
      creator_name: "Seed Leader",
      creator_phone: "+966500000001",
      hotel_name: "Hilton Makkah Convention",
      hotel_name_ar: "هيلتون مكة المكرمة",
      hotel_address: "Ibrahim Al Khalil Rd, Makkah",
      hotel_address_ar: "طريق إبراهيم الخليل، مكة المكرمة",
    });
    joinCode = data.group.join_code;
    leaderToken = data.token;
    console.log(`\n  Join code : ${joinCode}`);
    console.log(`  Leader token: ${data.token}`);
    console.log(`\n  Share the code with your phone to join as a member.\n`);
  }

  console.log("Adding fake members…");

  const walkers: Array<{ token: string; lat: number; lng: number; bearing: number }> = [];

  for (const fake of FAKES) {
    let memberData: { token: string };
    try {
      memberData = await post(url, "/groups/join", {
        code: joinCode,
        name: fake.name,
        phone: fake.phone,
      });
    } catch (err) {
      console.warn(`  ⚠ Could not add ${fake.name}: ${err}`);
      continue;
    }

    const token = memberData.token;

    if (fake.paused) {
      await patch(url, "/me", { paused: true }, token);
      console.log(`  ✓ ${fake.name} (paused)`);
      continue;
    }

    if (fake.ageMs === null) {
      console.log(`  ✓ ${fake.name} (no location)`);
      continue;
    }

    const nowMs = Date.now();
    await put(
      url,
      "/me/position",
      {
        lat: fake.lat,
        lng: fake.lng,
        accuracy: 10 + Math.round(Math.random() * 30),
        battery_level: 0.3 + Math.round(Math.random() * 70) / 100,
        recorded_at: nowMs - fake.ageMs,
        sent_at: nowMs,
      },
      token,
    );

    if (fake.lost) {
      // POST /me/lost using a dummy alert_id
      const alertId = crypto.randomUUID();
      await post(
        url,
        "/me/lost",
        {
          alert_id: alertId,
          recorded_at: nowMs - fake.ageMs,
          sent_at: nowMs,
        },
        token,
      ).catch((e: unknown) => console.warn("  ⚠ lost:", e));
    }

    const ageMin = Math.round(fake.ageMs / 60_000);
    const ageLabel =
      ageMin === 0
        ? "fresh"
        : ageMin < 5
          ? `${ageMin}m (fresh)`
          : ageMin < 15
            ? `${ageMin}m (aging)`
            : `${ageMin}m (stale)`;

    if (fake.walker) {
      walkers.push({ token, lat: fake.lat, lng: fake.lng, bearing: Math.random() * 360 });
      console.log(`  ✓ ${fake.name} (walker – ${ageLabel})`);
    } else if (fake.lost) {
      console.log(`  ✓ ${fake.name} (LOST – ${ageLabel})`);
    } else {
      console.log(`  ✓ ${fake.name} (${ageLabel})`);
    }
  }

  // Set a meeting point and a no-phone member if we created the group
  if (leaderToken) {
    try {
      await put(
        url,
        "/group/meeting-point",
        {
          lat: 21.4229,
          lng: 39.826,
          note: "First floor, near Gate 79",
        },
        leaderToken,
      );
      console.log("  ✓ Meeting point set (Gate 79, first floor)");
    } catch (e: unknown) {
      console.warn("  ⚠ Could not set meeting point:", e);
    }

    try {
      await post(url, "/members", { name: "Layla No-Phone" }, leaderToken);
      console.log("  ✓ Layla No-Phone (no smartphone)");
    } catch (e: unknown) {
      console.warn("  ⚠ Could not add no-phone member:", e);
    }
  }

  if (walkers.length === 0) {
    console.log("\nSeed complete.");
    process.exit(0);
  }

  console.log(
    `\nSeed data ready. ${walkers.length} walker(s) moving every 10 s. Press Ctrl+C to stop.\n`,
  );

  const interval = setInterval(async () => {
    for (const walker of walkers) {
      // Move ~5 m per step in the walker's bearing
      walker.lat += Math.cos((walker.bearing * Math.PI) / 180) * 0.000045;
      walker.lng += Math.sin((walker.bearing * Math.PI) / 180) * 0.000055;
      // Slight random turn each step
      walker.bearing += (Math.random() - 0.5) * 20;

      const now = Date.now();
      await put(
        url,
        "/me/position",
        {
          lat: walker.lat,
          lng: walker.lng,
          accuracy: 10 + Math.round(Math.random() * 15),
          battery_level: 0.3 + Math.round(Math.random() * 70) / 100,
          recorded_at: now - 1000,
          sent_at: now,
        },
        walker.token,
      ).catch((err: unknown) => {
        console.warn("Walker update failed:", err);
      });
    }
  }, 10_000);

  process.on("SIGINT", () => {
    clearInterval(interval);
    console.log("\nStopped walkers. Seed data remains in the database.");
    process.exit(0);
  });
})();
