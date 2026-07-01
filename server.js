const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.DATA_DIR || ROOT;
const DATA_FILE = path.join(DATA_DIR, "data.json");
const DATABASE_URL = process.env.DATABASE_URL || "";
const PORT = Number(process.env.PORT || 3000);
const INITIAL_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const defaultData = {
  settings: {
    telegramLink: "https://t.me/your_channel",
    headline: "Join Our Telegram Channel",
    subheadline: "Daily updates, offers, and important alerts directly on Telegram.",
    buttonText: "Join Telegram Now",
  },
  stats: {
    visits: {},
    clicks: {},
    recent: [],
  },
  admin: {
    passwordSalt: "",
    passwordHash: "",
  },
};

let pgPool = null;
let dbReady = false;

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 120_000, 32, "sha256").toString("hex");
}

function createPasswordRecord(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return {
    passwordSalt: salt,
    passwordHash: hashPassword(password, salt),
  };
}

function buildInitialData() {
  const data = structuredClone(defaultData);
  data.admin = createPasswordRecord(INITIAL_ADMIN_PASSWORD);
  return data;
}

function normalizeData(data) {
  const normalized = {
    settings: { ...defaultData.settings, ...(data?.settings || {}) },
    stats: { ...defaultData.stats, ...(data?.stats || {}) },
    admin: { ...defaultData.admin, ...(data?.admin || {}) },
  };
  if (!normalized.admin.passwordSalt || !normalized.admin.passwordHash) {
    normalized.admin = createPasswordRecord(INITIAL_ADMIN_PASSWORD);
  }
  return normalized;
}

async function getPool() {
  if (!DATABASE_URL) return null;
  if (!pgPool) {
    const { Pool } = require("pg");
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false },
    });
  }
  if (!dbReady) {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS landing_data (
        id INTEGER PRIMARY KEY,
        data JSONB NOT NULL
      )
    `);
    const result = await pgPool.query("SELECT data FROM landing_data WHERE id = 1");
    if (!result.rows.length) {
      await pgPool.query("INSERT INTO landing_data (id, data) VALUES (1, $1)", [buildInitialData()]);
    }
    dbReady = true;
  }
  return pgPool;
}

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(buildInitialData(), null, 2));
    return;
  }

  const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (!data.admin?.passwordSalt || !data.admin?.passwordHash) {
    data.admin = createPasswordRecord(INITIAL_ADMIN_PASSWORD);
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  }
}

async function readData() {
  const pool = await getPool();
  if (pool) {
    const result = await pool.query("SELECT data FROM landing_data WHERE id = 1");
    return normalizeData(result.rows[0]?.data);
  }

  ensureDataFile();
  try {
    return normalizeData(JSON.parse(fs.readFileSync(DATA_FILE, "utf8")));
  } catch {
    return buildInitialData();
  }
}

async function writeData(data) {
  const normalized = normalizeData(data);
  const pool = await getPool();
  if (pool) {
    await pool.query(
      "INSERT INTO landing_data (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data",
      [normalized]
    );
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(normalized, null, 2));
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function getSource(url) {
  const raw = url.searchParams.get("source") || url.searchParams.get("utm_source") || "direct";
  return raw.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "direct";
}

async function addEvent(type, source, req) {
  const data = await readData();
  const bucket = type === "click" ? data.stats.clicks : data.stats.visits;
  bucket[source] = (bucket[source] || 0) + 1;
  data.stats.recent.unshift({
    type,
    source,
    at: new Date().toISOString(),
    ip: (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").toString().split(",")[0],
    ua: (req.headers["user-agent"] || "").slice(0, 140),
  });
  data.stats.recent = data.stats.recent.slice(0, 100);
  await writeData(data);
  return data;
}

async function verifyAdminPassword(password) {
  const data = await readData();
  const suppliedHash = hashPassword(password, data.admin.passwordSalt);
  return (
    suppliedHash.length === data.admin.passwordHash.length &&
    crypto.timingSafeEqual(Buffer.from(suppliedHash), Buffer.from(data.admin.passwordHash))
  );
}

async function requireAdmin(req, res) {
  const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const ok = await verifyAdminPassword(supplied);
  if (!ok) {
    sendJson(res, 401, { error: "Admin password required" });
  }
  return ok;
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (req.method === "GET" && url.pathname === "/api/settings") {
      sendJson(res, 200, (await readData()).settings);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/visit") {
      await addEvent("visit", getSource(url), req);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && url.pathname === "/go") {
      const data = await addEvent("click", getSource(url), req);
      res.writeHead(302, { Location: data.settings.telegramLink });
      res.end();
      return;
    }

    if (url.pathname.startsWith("/api/admin/")) {
      if (!(await requireAdmin(req, res))) return;

      if (req.method === "GET" && url.pathname === "/api/admin/stats") {
        const data = await readData();
        delete data.admin;
        sendJson(res, 200, data);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/admin/settings") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const data = await readData();
        data.settings = {
          ...data.settings,
          telegramLink: String(body.telegramLink || data.settings.telegramLink).trim(),
          headline: String(body.headline || data.settings.headline).trim(),
          subheadline: String(body.subheadline || data.settings.subheadline).trim(),
          buttonText: String(body.buttonText || data.settings.buttonText).trim(),
        };
        if (!/^https:\/\/t\.me\/|^https:\/\/telegram\.me\//.test(data.settings.telegramLink)) {
          sendJson(res, 400, { error: "Telegram link must start with https://t.me/ or https://telegram.me/" });
          return;
        }
        await writeData(data);
        sendJson(res, 200, data.settings);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/admin/reset-stats") {
        const data = await readData();
        data.stats = { visits: {}, clicks: {}, recent: [] };
        await writeData(data);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/admin/change-password") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const oldPassword = String(body.oldPassword || "");
        const newPassword = String(body.newPassword || "");
        const confirmPassword = String(body.confirmPassword || "");

        if (!(await verifyAdminPassword(oldPassword))) {
          sendJson(res, 400, { error: "Old password is wrong" });
          return;
        }
        if (newPassword.length < 6) {
          sendJson(res, 400, { error: "New password must be at least 6 characters" });
          return;
        }
        if (newPassword !== confirmPassword) {
          sendJson(res, 400, { error: "New passwords do not match" });
          return;
        }

        const data = await readData();
        data.admin = createPasswordRecord(newPassword);
        await writeData(data);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    serveStatic(req, res, decodeURIComponent(url.pathname));
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Landing page: http://localhost:${PORT}/?source=meta`);
  console.log(`Admin panel:  http://localhost:${PORT}/admin.html`);
  console.log(`Initial admin password: ${INITIAL_ADMIN_PASSWORD}`);
  console.log(DATABASE_URL ? "Storage: PostgreSQL database" : `Storage: ${DATA_FILE}`);
});
