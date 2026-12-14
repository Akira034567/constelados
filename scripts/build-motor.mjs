// Empacota a lógica do servidor (src/server/entry.ts, que puxa o motor de src/game) num único módulo
// ESM para a função `api` do Supabase (Deno): supabase/functions/_shared/motor.js. Sem dependência
// de navegador nem de Node. O arquivo gerado não é versionado: o workflow `supabase.yml` roda isto
// antes de publicar a função, e quem serve a função local (`supabase functions serve api`) também.
//
// Uso: npm run motor
import { build } from "esbuild";
import { statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outfile = resolve(root, "supabase/functions/_shared/motor.js");

await build({
  absWorkingDir: root,
  entryPoints: ["src/server/entry.ts"],
  outfile,
  bundle: true,
  format: "esm",
  // `neutral`: nada de `node:*` nem de globais do navegador entra sem dar erro aqui.
  platform: "neutral",
  mainFields: ["module", "main"],
  target: "es2022",
  minifySyntax: true,
  minifyWhitespace: true,
  legalComments: "none",
  define: { __MOTOR_BUILD__: JSON.stringify(new Date().toISOString()) },
  banner: { js: "// Gerado por scripts/build-motor.mjs (npm run motor) a partir de src/server/entry.ts. Não edite." },
  logLevel: "warning",
});

const kb = Math.round(statSync(outfile).size / 1024);
console.log(`motor: ${outfile} (${kb} KB)`);
