/**
 * Gera os PNGs do app instalável a partir de `public/icons/icon.svg`, usando o Chromium do
 * Playwright como rasterizador (o mesmo que já roda os testes e2e). Rode com `npm run icons`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root = resolve(import.meta.dirname, "..");
const svg = readFileSync(resolve(root, "public/icons/icon.svg"), "utf8");
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const targets = [
  { file: "icon-192.png", size: 192, inset: 0 },
  { file: "icon-512.png", size: 512, inset: 0 },
  { file: "icon-180.png", size: 180, inset: 0 },
  { file: "favicon-32.png", size: 32, inset: 0 },
  // Maskable: o sistema recorta até 20% das bordas; o desenho fica na zona segura central.
  { file: "icon-maskable-512.png", size: 512, inset: 0.12 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, inset } of targets) {
  await page.setViewportSize({ width: size, height: size });
  const pad = Math.round(size * inset);
  await page.setContent(`
    <html><body style="margin:0;background:${inset ? "#070b1f" : "transparent"}">
      <img src="${dataUrl}" style="display:block;width:${size - pad * 2}px;height:${size - pad * 2}px;margin:${pad}px" />
    </body></html>`);
  await page.waitForFunction(() => document.images[0]?.complete);
  await page.screenshot({ path: resolve(root, "public/icons", file), omitBackground: !inset });
  console.log(`icons/${file}`);
}
await browser.close();
