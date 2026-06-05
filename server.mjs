import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = new URL(".", import.meta.url).pathname;
const PUBLIC_DIR = join(ROOT, "public");
const DB_PATH = process.env.DB_PATH || join(ROOT, "data", "fortune.db");
const CSV_PATH = join(ROOT, "data", "fortunes.csv");
const SCHEMA_PATH = join(ROOT, "schema.sql");
const PORT = Number(process.env.PORT || 4173);

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON;");
db.exec(await readFile(SCHEMA_PATH, "utf8"));

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '"' && quoted && next === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  const headers = rows.shift();
  return rows.map((cells) =>
    Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])),
  );
}

async function seedDatabase() {
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM fortunes").get();
  if (count > 0) return;

  const rows = parseCsv(await readFile(CSV_PATH, "utf8"));
  const insert = db.prepare(`
    INSERT INTO fortunes (
      id, level, food_name, category, short_text, full_text, good_for,
      avoid_text, lucky_pairing, success_conclusion, fail_conclusion,
      is_hidden, weight, image, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  db.exec("BEGIN");
  try {
    for (const row of rows) {
      insert.run(
        row.id,
        row.level,
        row.foodName,
        row.category,
        row.shortText,
        row.fullText,
        row.goodFor,
        row.avoid,
        row.luckyPairing,
        row.successConclusion,
        row.failConclusion,
        row.isHidden.toUpperCase() === "TRUE" ? 1 : 0,
        Number(row.weight) || 1,
        row.image || "",
        row.isActive.toUpperCase() === "TRUE" ? 1 : 0,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

await seedDatabase();

const fortuneColumns = `
  id, level, food_name AS foodName, category, short_text AS shortText,
  full_text AS fullText, good_for AS goodFor, avoid_text AS avoid,
  lucky_pairing AS luckyPairing, success_conclusion AS successConclusion,
  fail_conclusion AS failConclusion, is_hidden AS isHidden, weight, image,
  is_active AS isActive, created_at AS createdAt, updated_at AS updatedAt
`;

const joinedFortuneColumns = `
  f.id, f.level, f.food_name AS foodName, f.category, f.short_text AS shortText,
  f.full_text AS fullText, f.good_for AS goodFor, f.avoid_text AS avoid,
  f.lucky_pairing AS luckyPairing, f.success_conclusion AS successConclusion,
  f.fail_conclusion AS failConclusion, f.is_hidden AS isHidden, f.weight, f.image,
  f.is_active AS isActive, f.created_at AS createdAt, f.updated_at AS updatedAt
`;

function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function normalizeFortune(input) {
  const required = [
    "id", "level", "foodName", "category", "shortText", "fullText",
    "goodFor", "avoid", "luckyPairing", "successConclusion", "failConclusion",
  ];
  for (const field of required) {
    if (!String(input[field] ?? "").trim()) throw new Error(`缺少字段：${field}`);
  }
  return {
    id: String(input.id).trim(),
    level: String(input.level).trim(),
    foodName: String(input.foodName).trim(),
    category: String(input.category).trim(),
    shortText: String(input.shortText).trim(),
    fullText: String(input.fullText).trim(),
    goodFor: String(input.goodFor).trim(),
    avoid: String(input.avoid).trim(),
    luckyPairing: String(input.luckyPairing).trim(),
    successConclusion: String(input.successConclusion).trim(),
    failConclusion: String(input.failConclusion).trim(),
    isHidden: input.isHidden ? 1 : 0,
    weight: Math.max(1, Number(input.weight) || 1),
    image: String(input.image || "").trim(),
    isActive: input.isActive === false || input.isActive === 0 ? 0 : 1,
  };
}

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * total;
  for (const item of items) {
    cursor -= item.weight;
    if (cursor <= 0) return item;
  }
  return items.at(-1);
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    return json(res, 200, { ok: true, service: "food-fortune-app" });
  }

  if (req.method === "GET" && url.pathname === "/api/fortunes") {
    const includeInactive = url.searchParams.get("all") === "1";
    const rows = db.prepare(`
      SELECT ${fortuneColumns} FROM fortunes
      ${includeInactive ? "" : "WHERE is_active = 1"}
      ORDER BY id
    `).all();
    return json(res, 200, rows);
  }

  if (req.method === "POST" && url.pathname === "/api/draw") {
    const items = db.prepare(`
      SELECT ${fortuneColumns} FROM fortunes WHERE is_active = 1
    `).all();
    if (!items.length) return json(res, 404, { error: "目前没有可抽取的签文" });
    return json(res, 200, weightedPick(items));
  }

  if (req.method === "POST" && url.pathname === "/api/collections") {
    const body = await readJson(req);
    const clientId = String(body.clientId || "").trim();
    const fortuneId = String(body.fortuneId || "").trim();
    if (!clientId || !fortuneId) return json(res, 400, { error: "缺少收藏参数" });
    db.prepare(`
      INSERT INTO collections (
        client_id, fortune_id, cup_attempts, consecutive_positive, confirmed, drawn_at
      ) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(client_id, fortune_id) DO UPDATE SET
        cup_attempts = excluded.cup_attempts,
        consecutive_positive = excluded.consecutive_positive,
        confirmed = excluded.confirmed,
        drawn_at = CURRENT_TIMESTAMP
    `).run(
      clientId,
      fortuneId,
      Number(body.cupAttempts) || 0,
      Number(body.consecutivePositive) || 0,
      body.confirmed ? 1 : 0,
    );
    return json(res, 200, { ok: true });
  }

  if (req.method === "GET" && url.pathname === "/api/collections") {
    const clientId = String(url.searchParams.get("clientId") || "").trim();
    const rows = db.prepare(`
      SELECT ${joinedFortuneColumns}, c.cup_attempts AS cupAttempts,
        c.consecutive_positive AS consecutivePositive, c.confirmed,
        c.drawn_at AS drawnAt
      FROM collections c
      JOIN fortunes f ON f.id = c.fortune_id
      WHERE c.client_id = ?
      ORDER BY c.drawn_at DESC
    `).all(clientId);
    return json(res, 200, rows);
  }

  const fortuneMatch = url.pathname.match(/^\/api\/fortunes\/([^/]+)$/);
  if (req.method === "GET" && fortuneMatch) {
    const row = db.prepare(`SELECT ${fortuneColumns} FROM fortunes WHERE id = ?`).get(
      decodeURIComponent(fortuneMatch[1]),
    );
    return row ? json(res, 200, row) : json(res, 404, { error: "找不到签文" });
  }

  if (req.method === "POST" && url.pathname === "/api/fortunes") {
    const item = normalizeFortune(await readJson(req));
    db.prepare(`
      INSERT INTO fortunes (
        id, level, food_name, category, short_text, full_text, good_for,
        avoid_text, lucky_pairing, success_conclusion, fail_conclusion,
        is_hidden, weight, image, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(...Object.values(item));
    return json(res, 201, item);
  }

  if (req.method === "PUT" && fortuneMatch) {
    const item = normalizeFortune({ ...(await readJson(req)), id: decodeURIComponent(fortuneMatch[1]) });
    const result = db.prepare(`
      UPDATE fortunes SET
        level = ?, food_name = ?, category = ?, short_text = ?, full_text = ?,
        good_for = ?, avoid_text = ?, lucky_pairing = ?, success_conclusion = ?,
        fail_conclusion = ?, is_hidden = ?, weight = ?, image = ?, is_active = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      item.level, item.foodName, item.category, item.shortText, item.fullText,
      item.goodFor, item.avoid, item.luckyPairing, item.successConclusion,
      item.failConclusion, item.isHidden, item.weight, item.image, item.isActive,
      item.id,
    );
    return result.changes ? json(res, 200, item) : json(res, 404, { error: "找不到签文" });
  }

  if (req.method === "DELETE" && fortuneMatch) {
    const result = db.prepare("DELETE FROM fortunes WHERE id = ?").run(
      decodeURIComponent(fortuneMatch[1]),
    );
    return result.changes
      ? json(res, 200, { ok: true })
      : json(res, 404, { error: "找不到签文" });
  }

  return json(res, 404, { error: "API 不存在" });
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

async function serveStatic(res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const safePath = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, "");
  const filePath = join(PUBLIC_DIR, safePath);
  if (!filePath.startsWith(PUBLIC_DIR)) return json(res, 403, { error: "禁止访问" });
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("Not a file");
    const content = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(content);
  } catch {
    json(res, 404, { error: "页面不存在" });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else await serveStatic(res, url.pathname);
  } catch (error) {
    const status = String(error.message).includes("UNIQUE") ? 409 : 400;
    json(res, status, { error: error.message || "请求失败" });
  }
});

server.listen(PORT, () => {
  console.log(`美食签文 App 已启动：http://localhost:${PORT}`);
  console.log(`后台管理：http://localhost:${PORT}/admin.html`);
});
