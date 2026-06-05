import { cp, mkdir, rm } from "node:fs/promises";

await import("./build-static-data.mjs");

const source = new URL("../public/", import.meta.url);
const output = new URL("../dist-pages/", import.meta.url);

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, {
  recursive: true,
  filter(path) {
    return !/\/admin\.(html|css|js)$/.test(path);
  },
});

console.log("GitHub Pages 发布包已生成，管理后台未包含在内");
