import { mkdir, readFile, writeFile } from "node:fs/promises";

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

const rows = parseCsv(await readFile(new URL("../data/fortunes.csv", import.meta.url), "utf8"));
const fortunes = rows.map((row) => ({
  id: row.id,
  level: row.level,
  foodName: row.foodName,
  category: row.category,
  shortText: row.shortText,
  fullText: row.fullText,
  goodFor: row.goodFor,
  avoid: row.avoid,
  luckyPairing: row.luckyPairing,
  successConclusion: row.successConclusion,
  failConclusion: row.failConclusion,
  isHidden: row.isHidden.toUpperCase() === "TRUE",
  weight: Number(row.weight) || 1,
  image: row.image || "",
  isActive: row.isActive.toUpperCase() === "TRUE",
}));

const output = new URL("../public/data/fortunes.json", import.meta.url);
await mkdir(new URL("../public/data/", import.meta.url), { recursive: true });
await writeFile(output, `${JSON.stringify(fortunes, null, 2)}\n`);
console.log(`已生成 ${fortunes.length} 条静态签文`);
