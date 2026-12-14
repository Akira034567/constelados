import { levelAtk, levelHp } from "./progression";

export type EnemyKind =
  | "fragmento"
  | "lente"
  | "buraco"
  | "eclipse"
  | "cometa"
  | "meteoro"
  | "pulsar"
  | "ana_branca"
  | "magnetar"
  | "labareda"
  | "asteroide"
  | "gigante"
  | "espectro"
  | "quasar";

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  desc: string;
  hp: number;
  atk: number;
  move: number;
  size: 1 | 2;
  immovable: boolean;
  /** Reduz cada dano em N (mínimo 1). Ausente: 0. */
  armor?: number;
  /** Quem ele invoca no meio da luta. O tabuleiro deixa o modelo pronto enquanto ele está em campo. */
  summons?: EnemyKind;
}

/** Ordem de apresentação (fichas, docs, retratos): os quatro da fatia vertical e depois os novos. */
export const ENEMY_ORDER: EnemyKind[] = [
  "fragmento",
  "lente",
  "buraco",
  "eclipse",
  "cometa",
  "meteoro",
  "pulsar",
  "ana_branca",
  "magnetar",
  "labareda",
  "asteroide",
  "gigante",
  "espectro",
  "quasar",
];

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
    summons: "fragmento",
  },
  cometa: {
    kind: "cometa",
    name: "Cometa",
    desc: "Investe em linha reta até dar de cara com alguém: fere e empurra 1 casa. Para na borda se não achar ninguém.",
    hp: 4,
    atk: 2,
    move: 2,
    size: 1,
    immovable: false,
  },
  meteoro: {
    kind: "meteoro",
    name: "Meteoro",
    desc: "Cai a 2 casas na mira, por cima de quem estiver no meio. Fere quem estiver lá e empurra para fora quem estiver colado na casa do impacto.",
    hp: 4,
    atk: 2,
    move: 2,
    size: 1,
    immovable: false,
  },
  pulsar: {
    kind: "pulsar",
    name: "Pulsar",
    desc: "Dispara dois feixes opostos até a borda, um para cada lado. Girá-lo troca o eixo dos dois.",
    hp: 4,
    atk: 2,
    move: 1,
    size: 1,
    immovable: false,
  },
  ana_branca: {
    kind: "ana_branca",
    name: "Anã Branca",
    desc: "Não ataca. Dá 2 de escudo a cada aliado colado nela (até 4). Afaste-a do bando.",
    hp: 5,
    atk: 0,
    move: 2,
    size: 1,
    immovable: false,
  },
  magnetar: {
    kind: "magnetar",
    name: "Magnetar",
    desc: "Repele em cruz: empurra 1 casa para longe tudo o que estiver até 3 casas. As colisões que ele causa doem 1 + o ataque dele.",
    hp: 6,
    atk: 1,
    move: 1,
    size: 1,
    immovable: false,
  },
  labareda: {
    kind: "labareda",
    name: "Labareda",
    desc: "Sopra fogo em leque: a casa da frente e as duas ao lado dela.",
    hp: 5,
    atk: 2,
    move: 2,
    size: 1,
    immovable: false,
  },
  asteroide: {
    kind: "asteroide",
    name: "Asteroide",
    desc: "Rocha lenta com armadura 1. Golpeia a casa da frente e empurra o alvo 1 casa.",
    hp: 8,
    atk: 2,
    move: 1,
    size: 1,
    immovable: false,
    armor: 1,
  },
  gigante: {
    kind: "gigante",
    name: "Gigante Vermelha",
    desc: "Golpeia uma casa vizinha. Ao cair, colapsa: causa o ataque dela + 1 nas 8 casas em volta, aliados dela inclusive.",
    hp: 6,
    atk: 2,
    move: 1,
    size: 1,
    immovable: false,
  },
  espectro: {
    kind: "espectro",
    name: "Espectro",
    desc: "Salta por cima de tudo, até 4 casas, para a casa que quiser, e golpeia uma casa vizinha. Frágil, mas fere fundo.",
    hp: 3,
    atk: 3,
    move: 4,
    size: 1,
    immovable: false,
  },
  quasar: {
    kind: "quasar",
    name: "Quasar",
    desc: "Não anda. Numa rodada carrega; na outra dispara um raio de 3 casas de largura até a borda.",
    hp: 5,
    atk: 2,
    move: 0,
    size: 1,
    immovable: false,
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
