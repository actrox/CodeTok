#!/usr/bin/env node
/**
 * Generate CodeTok launcher icons and splash images for the Capacitor Android
 * project from the same brand SVGs used by the web build.
 */
import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICONS = join(ROOT, "public", "icons");
const RES = join(ROOT, "android", "app", "src", "main", "res");

const iconSvg = readFileSync(join(ICONS, "icon.svg"), "utf8");
const maskableSvg = readFileSync(join(ICONS, "icon-maskable.svg"), "utf8");
const iconInner = iconSvg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

function render(svg, width, target) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "DejaVu Sans",
    },
  });
  const png = resvg.render().asPng();
  writeFileSync(target, png);
  console.log(`wrote ${target} (${width}px, ${png.length} bytes)`);
}

const launcherSizes = {
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
};

for (const [density, size] of Object.entries(launcherSizes)) {
  render(iconSvg, size, join(RES, `mipmap-${density}`, "ic_launcher.png"));
  render(maskableSvg, size, join(RES, `mipmap-${density}`, "ic_launcher_round.png"));
}

const foreground = `<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108" viewBox="0 0 108 108">
  <defs>
    <linearGradient id="fgMark" x1="34" y1="28" x2="78" y2="86" gradientUnits="userSpaceOnUse">
      <stop stop-color="#8dffea"/>
      <stop offset="1" stop-color="#2ec7ad"/>
    </linearGradient>
    <filter id="fgGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="3.2" result="blur"/>
      <feColorMatrix in="blur" type="matrix" values="0 0 0 0 0.43  0 0 0 0 0.96  0 0 0 0 0.85  0 0 0 0.45 0"/>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <circle cx="54" cy="54" r="34" fill="#6ef5d9" fill-opacity="0.05"/>
  <g filter="url(#fgGlow)" transform="translate(54 54) scale(0.2109375) translate(-256 -256)">
    <path d="M198 163 122 256l76 93M314 163l76 93-76 93" fill="none" stroke="url(#fgMark)" stroke-width="33" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M280 138 232 374" fill="none" stroke="url(#fgMark)" stroke-width="30" stroke-linecap="round"/>
  </g>
</svg>`;

const foregroundSizes = {
  mdpi: 108,
  hdpi: 162,
  xhdpi: 216,
  xxhdpi: 324,
  xxxhdpi: 432,
};

for (const [density, size] of Object.entries(foregroundSizes)) {
  render(foreground, size, join(RES, `mipmap-${density}`, "ic_launcher_foreground.png"));
}

function splashSvg(width, height) {
  const shortSide = Math.min(width, height);
  const iconSize = Math.round(shortSide * 0.22);
  const iconX = Math.round((width - iconSize) / 2);
  const iconY = Math.round(height * 0.44 - iconSize / 2);
  const fontSize = Math.round(iconSize * 0.33);
  const textY = iconY + iconSize + Math.round(fontSize * 1.18);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="splashBg" cx="50%" cy="34%" r="82%">
      <stop stop-color="#12302e"/>
      <stop offset="0.42" stop-color="#081018"/>
      <stop offset="1" stop-color="#03060a"/>
    </radialGradient>
    <linearGradient id="splashGlow" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#6ef5d9" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#6ef5d9" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#splashBg)"/>
  <circle cx="${width * 0.5}" cy="${height * 0.3}" r="${shortSide * 0.38}" fill="url(#splashGlow)"/>
  <g transform="translate(${iconX} ${iconY}) scale(${iconSize / 512})">${iconInner}</g>
  <text x="${width / 2}" y="${textY}" text-anchor="middle" fill="#f2fbfd" font-family="DejaVu Sans, sans-serif" font-weight="700" font-size="${fontSize}" letter-spacing="0.5">CodeTok</text>
</svg>`;
}

const splashFiles = [
  ["drawable/splash.png", 480, 320],
  ["drawable-land-mdpi/splash.png", 480, 320],
  ["drawable-land-hdpi/splash.png", 800, 480],
  ["drawable-land-xhdpi/splash.png", 1280, 720],
  ["drawable-land-xxhdpi/splash.png", 1600, 960],
  ["drawable-land-xxxhdpi/splash.png", 1920, 1280],
  ["drawable-port-mdpi/splash.png", 320, 480],
  ["drawable-port-hdpi/splash.png", 480, 800],
  ["drawable-port-xhdpi/splash.png", 720, 1280],
  ["drawable-port-xxhdpi/splash.png", 960, 1600],
  ["drawable-port-xxxhdpi/splash.png", 1280, 1920],
];

for (const [relative, width, height] of splashFiles) {
  render(splashSvg(width, height), width, join(RES, relative));
}
