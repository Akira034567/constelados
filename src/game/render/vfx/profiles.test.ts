import { describe, expect, it } from "vitest";
import { CONSTELLATIONS } from "../../data/constellations";
import { ENEMIES, type EnemyKind } from "../../data/enemies";
import { HEROES, type HeroId } from "../../data/heroes";
import { CELL } from "./atlas";
import { ENEMY_VFX, HERO_VFX, profileOf } from "./profiles";

const HEX = /^#[0-9a-f]{6}$/i;

describe("assinaturas dos efeitos", () => {
  it("todo herói tem cor, segunda cor, desenho e arma", () => {
    for (const id of Object.keys(HEROES) as HeroId[]) {
      const p = HERO_VFX[id];
      expect(p, id).toBeDefined();
      expect(p.color, id).toMatch(HEX);
      expect(p.accent, id).toMatch(HEX);
      expect(CELL[p.motif], id).toBeTypeOf("number");
    }
    expect(Object.keys(HERO_VFX).sort()).toEqual(Object.keys(HEROES).sort());
  });

  it("todo herói tem a constelação que a ultimate desenha no céu", () => {
    for (const id of Object.keys(HEROES)) expect(CONSTELLATIONS[id]?.lines.length, id).toBeGreaterThan(0);
  });

  it("todo inimigo tem a sua energia", () => {
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      expect(ENEMY_VFX[kind].color, kind).toMatch(HEX);
      expect(CELL[ENEMY_VFX[kind].motif], kind).toBeTypeOf("number");
    }
  });

  it("peças desconhecidas caem numa assinatura neutra", () => {
    expect(profileOf("bloco", "neutral").color).toMatch(HEX);
    expect(profileOf("nao-existe", "hero").color).toMatch(HEX);
  });
});
