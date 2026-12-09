import * as THREE from "three";
import type { Weights } from "./garments";
import type { BodyMesh } from "./shell";

/**
 * Pesos de osso por proximidade: uma peça solta (capuz, capa, rabo de cavalo, asa) se mexe como a
 * pele mais perto dela. Média dos vértices da pele num raio, mais forte para os mais perto, só com os
 * ossos permitidos (um capuz não deve seguir o braço que passa perto).
 */
export class SkinLookup {
  private readonly cell: number;
  private readonly grid = new Map<number, number[]>();
  private readonly allowed: Set<number>;
  /** Caixa dos vértices guardados (m) e das células (índices). */
  private readonly box = new THREE.Box3();
  private readonly lo = [Infinity, Infinity, Infinity];
  private readonly hi = [-Infinity, -Infinity, -Infinity];

  constructor(
    private readonly body: BodyMesh,
    keep: string[],
    cell = 0.03,
  ) {
    this.cell = cell;
    this.allowed = new Set(keep.map((n) => body.bone(n)));
    const p = new THREE.Vector3();
    for (let i = 0; i < body.count; i++) {
      if (body.weight(i, this.allowed) < 0.5) continue;
      body.p(i, p);
      this.box.expandByPoint(p);
      const c = [Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell)] as const;
      for (let a = 0; a < 3; a++) {
        this.lo[a] = Math.min(this.lo[a]!, c[a]!);
        this.hi[a] = Math.max(this.hi[a]!, c[a]!);
      }
      const key = this.key(...c);
      const list = this.grid.get(key);
      if (list) list.push(i);
      else this.grid.set(key, [i]);
    }
  }

  private key(i: number, j: number, k: number) {
    return ((i + 1024) * 2048 + (j + 1024)) * 2048 + (k + 1024);
  }

  /** Pesos no ponto `p` (espaço do personagem, em repouso). */
  at(p: THREE.Vector3, radius = 0.04): Weights {
    const { body, cell, lo, hi } = this;
    const q = new THREE.Vector3();
    // Um raio menor que a distância até a caixa dos vértices não acha nada: nem procura.
    const reach = this.box.isEmpty() ? Infinity : this.box.distanceToPoint(p);
    for (let r = radius; r < 0.6; r *= 1.6) {
      if (r < reach) continue;
      const sum = new Map<number, number>();
      let total = 0;
      const n = Math.ceil(r / cell);
      const ci = Math.floor(p.x / cell);
      const cj = Math.floor(p.y / cell);
      const ck = Math.floor(p.z / cell);
      for (let i = Math.max(ci - n, lo[0]!); i <= Math.min(ci + n, hi[0]!); i++) {
        for (let j = Math.max(cj - n, lo[1]!); j <= Math.min(cj + n, hi[1]!); j++) {
          for (let k = Math.max(ck - n, lo[2]!); k <= Math.min(ck + n, hi[2]!); k++) {
            const list = this.grid.get(this.key(i, j, k));
            if (!list) continue;
            for (const v of list) {
              const d2 = body.p(v, q).distanceToSquared(p);
              if (d2 > r * r) continue;
              const w = 1 / (d2 + 1e-5);
              for (let c = 0; c < 4; c++) {
                const bone = body.skinIndex.getComponent(v, c);
                const bw = body.skinWeight.getComponent(v, c);
                if (bw < 1e-4 || !this.allowed.has(bone)) continue;
                sum.set(bone, (sum.get(bone) ?? 0) + bw * w);
                total += bw * w;
              }
            }
          }
        }
      }
      if (total > 0) return [...sum.entries()].map(([b, w]) => [body.boneNames[b]!, w / total]);
    }
    return [[keepFallback(this.body, this.allowed), 1]];
  }
}

function keepFallback(body: BodyMesh, allowed: Set<number>): string {
  return body.boneNames[[...allowed][0]!]!;
}

/** Ossos do tronco e da cabeça (sem braços e pernas). */
export const TRUNK = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head"];
