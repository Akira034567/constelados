import { levelAtk, levelHp } from "./progression";

export type EnemyKind = "fragmento" | "lente" | "buraco" | "eclipse";

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  desc: string;
  hp: number;
  atk: number;
  move: number;
  size: 1 | 2;
  immovable: boolean;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  fragmento: {
    kind: "fragmento",
    name: "Fragmento",
    desc: "Estilhaço do Eclipse. Golpeia uma casa vizinha.",
    hp: 5,
    atk: 2,
    move: 3,
    size: 1,
    immovable: false,
  },
  lente: {
    kind: "lente",
    name: "Lente",
    desc: "Concentra a escuridão num laser até a borda. Acerta todos no caminho, aliados dela inclusive.",
    hp: 4,
    atk: 2,
    move: 2,
    size: 1,
    immovable: false,
  },
  buraco: {
    kind: "buraco",
    name: "Buraco Negro",
    desc: "Puxa tudo em cruz (até 3 casas) e fere quem terminar colado.",
    hp: 6,
    atk: 1,
    move: 1,
    size: 1,
    immovable: false,
  },
  eclipse: {
    kind: "eclipse",
    name: "Eclipse",
    desc: "Alterna Umbra (raio de duas colunas para baixo) e Corona (anel ao redor). Com metade do HP invoca Fragmentos e fica mais forte. Não pode ser deslocado.",
    hp: 24,
    atk: 3,
    move: 1,
    size: 2,
    immovable: true,
  },
};

/**
 * Status do inimigo no nível `level`: mesma regra de crescimento dos heróis. `boost` é o reforço dos
 * capítulos mais altos da Carta Celeste (HP multiplicado, ataque somado).
 */
export function enemyStats(kind: EnemyKind, level: number, boost?: { hp: number; atk: number }): { hp: number; atk: number } {
  const def = ENEMIES[kind];
  const hp = levelHp(def.hp, level);
  return { hp: boost ? Math.round(hp * boost.hp) : hp, atk: def.atk + levelAtk(level) + (boost?.atk ?? 0) };
}
