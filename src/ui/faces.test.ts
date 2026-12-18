import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HEROES } from "../game/data/heroes";
import type { Twin } from "../game/data/twins";

/**
 * Os chips da batalha mostram o rosto recortado do conceito (`HeroFace`). Herói sem recorte cai na
 * constelação, sem erro nenhum: este teste é o que avisa. Herói novo pede caixa em
 * `scripts/rostos-conceito.json` e `npm run rostos -- <id>`.
 */
const raiz = (caminho: string) => fileURLToPath(new URL(`../../${caminho}`, import.meta.url));
const caixas: Record<string, { arquivo: string; x: number; y: number; lado: number }> = JSON.parse(
  readFileSync(raiz("scripts/rostos-conceito.json"), "utf8"),
);
const IRMAOS: Twin[] = ["castor", "polux"];
const rostos = [...Object.keys(HEROES), ...IRMAOS.map((t) => `gemeos-${t}`)];

describe("rostos dos chips", () => {
  it.each(rostos)("%s tem caixa e recorte", (id) => {
    expect(caixas[id], `sem caixa em scripts/rostos-conceito.json`).toBeDefined();
    expect(existsSync(raiz(`public/faces/${id}.webp`)), `falta public/faces/${id}.webp (npm run rostos -- ${id})`).toBe(true);
  });

  it("toda caixa aponta para um conceito que existe e tem tamanho", () => {
    for (const [id, c] of Object.entries(caixas)) {
      expect(existsSync(raiz(`docs/personagens/${c.arquivo}`)), `${id}: ${c.arquivo}`).toBe(true);
      expect(c.lado, id).toBeGreaterThan(40);
    }
  });

  it("não sobra recorte de herói que não existe", () => {
    const sobra = Object.keys(caixas).filter((id) => !rostos.includes(id));
    expect(sobra).toEqual([]);
  });
});
