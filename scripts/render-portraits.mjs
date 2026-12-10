/**
 * Fotografa os heróis 3D e os Eclipsados para a interface (`public/portraits/*.webp`).
 *
 *   npm run portraits            # todos
 *   npm run portraits -- orion   # só alguns
 *
 * Sobe o Vite, abre `portraits.html` no Chromium do Playwright (WebGL por software, então roda em
 * qualquer máquina) e salva o que a página devolve. Rode de novo sempre que a arte de um herói mudar.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "public/portraits");
mkdirSync(out, { recursive: true });

// Todo herói com modelo final, na ordem de `STATIC_HEROES`.
const registry = readFileSync(resolve(root, "src/game/render/staticHeroes.ts"), "utf8");
const HEROES = [...registry.matchAll(/^\s+([a-z_]+): \{ close:/gm)].map((m) => m[1]);
// Todo Eclipsado, na ordem de `ENEMY_ORDER`.
const enemyData = readFileSync(resolve(root, "src/game/data/enemies.ts"), "utf8");
const ENEMIES = [...enemyData.match(/ENEMY_ORDER: EnemyKind\[\] = \[([^\]]*)\]/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
const only = process.argv.slice(2);
const pick = (ids) => (only.length ? ids.filter((id) => only.includes(id)) : ids);
// Os Gêmeos são duas peças na batalha: cada irmão tem também o seu busto (`gemeos-castor-bust.webp`).
const TWINS = { gemeos: ["castor", "polux"] };
const twinBusts = pick(Object.keys(TWINS)).flatMap((id) => TWINS[id].map((twin) => ({ id, twin })));
const each = (ids) => ids.map((id) => ({ id }));

const server = await createServer({ root, server: { port: 5188, strictPort: false, host: "127.0.0.1" }, logLevel: "warn" });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

try {
  const jobs = [
    { framing: "bust", kind: "hero", subjects: [...each(pick(HEROES)), ...twinBusts] },
    { framing: "full", kind: "hero", subjects: each(pick(HEROES)) },
    { framing: "enemy", kind: "enemy", subjects: each(pick(ENEMIES)) },
  ];
  for (const { framing, kind, subjects } of jobs) {
    if (!subjects.length) continue;
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error("  erro na página:", e.message));
    await page.goto(`${base}portraits.html?framing=${framing}`);
    await page.waitForFunction(() => window.portraitsReady === true, null, { timeout: 60_000 });
    for (const { id, twin } of subjects) {
      const url = await page.evaluate((subject) => window.shoot(subject), { kind, id, twin });
      const file = kind === "enemy" ? `enemy-${id}.webp` : `${id}${twin ? `-${twin}` : ""}-${framing}.webp`;
      writeFileSync(resolve(out, file), Buffer.from(url.split(",")[1], "base64"));
      console.log(`  ${file}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
