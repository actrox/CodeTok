#!/usr/bin/env node
import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICONS = join(ROOT, "public", "icons");

const jobs = [
  { source: "icon.svg", target: "icon-192.png", size: 192 },
  { source: "icon.svg", target: "icon-512.png", size: 512 },
  { source: "icon.svg", target: "apple-icon.png", size: 180 },
  { source: "icon-maskable.svg", target: "icon-maskable-512.png", size: 512 },
];

for (const job of jobs) {
  const svg = readFileSync(join(ICONS, job.source), "utf8");
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: job.size },
  });
  const png = resvg.render().asPng();
  writeFileSync(join(ICONS, job.target), png);
  console.log(`wrote icons/${job.target} (${job.size}px, ${png.length} bytes)`);
}
