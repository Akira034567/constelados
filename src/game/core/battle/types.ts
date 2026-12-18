import type { BattleTally } from "./tally";
import type { RngState } from "../rng";
import type { Dir, Pos } from "../types";

/** `neutral`: peças que não lutam por ninguém (o bloco de pedra do Escultor). */
export type Side = "hero" | "enemy" | "neutral";

export interface Unit {
  id: string;
  side: Side;
  /** HeroId ou EnemyKind. */
  kind: string;
  x: number;
  y: number;
  size: 1 | 2;
  hp: number;
  maxHp: number;
  atk: number;
  move: number;
  /** Reduz cada dano em N (mínimo 1). */
  armor: number;
  /** Absorve dano antes do HP. */
  shield: number;
  /** Pontos de movimento restantes no turno. */
  mp: number;
  acted: boolean;
  ult: number;
  /** 0 = sem ultimate. */
  ultCost: number;
  /** Rodadas restantes de veneno (2 de dano por rodada). */
  poison: number;
  immovable: boolean;
  /** Fase do chefe e alternância das intenções. */
  phase: number;
  cycle: number;
  /** Despertares do herói (0–6). Ausente em lutas salvas antes dos Despertares especiais: vale 0. */
  awakening?: number;
  /** A Supernova do Órion ou o Renascer da Fênix (6º Despertar) já foram usados nesta luta. */
  novaUsed?: boolean;
  /** Nível (heróis e inimigos). Ausente em lutas salvas antes dos níveis: vale 1. */
  level?: number;
  /**
   * Para onde a peça olha: a última casa para onde andou ou a última mira. Ausente em lutas salvas
   * antes disso: para baixo, de frente para a câmera (ver `facingOf`).
   */
  facing?: Dir;

  // ---- estados (todos opcionais: lutas salvas antes deles valem 0/ausente)
  /** Preso: não anda e não pode ser deslocado. Rodadas restantes (desconta no fim de cada rodada). */
  rooted?: number;
  /** Marcado: leva +1 de dano de qualquer fonte. Rodadas restantes. */
  marked?: number;
  /** Quem marcou por último (Lâmina de Vidro do Microscópio, Sabedoria da Coruja). */
  markedBy?: string;
  /** Atordoado: 2 = perde o próximo ataque; 1 = já perdeu o desta rodada (só para mostrar). */
  stunned?: number;
  /** Enfraquecido: causa −1 de dano. Rodadas restantes (Garra do Leão, Pêndulo do Relógio). */
  weak?: number;
  /** Não pode ser deslocado até o próximo turno do jogador (Norte, Rochedo). */
  anchored?: boolean;
  /** Casas andadas neste turno (Galope Alado, Arranhão, Calma...). */
  walked?: number;
  /** Rodada em que levou dano pela última vez (Mordida do Cão Maior). */
  hurtTurn?: number;
  /** Rodada em que andou pela última vez (Rastreio do Índio). */
  movedTurn?: number;
  /** Camuflagem do Camaleão: nenhum inimigo o mira na próxima rodada. */
  hidden?: boolean;
  /** Bônus acumulados na luta (Trabalhos do Hércules, Cabeças da Hidra, Foco do Telescópio). */
  stacks?: number;
  /** Passivas de uma vez por luta já usadas, e marcas de poder (Gemma, Agulha, Promessa...). */
  flags?: string[];
  /** Forma do Capricórnio: Cabra (Guardião) ou Peixe (Místico). */
  form?: "cabra" | "peixe";
  /** Gêmeos: a outra peça (mesma barra de HP, mesma ação). */
  twin?: string;
  /** Dragão: as casas do corpo atrás da cabeça (x, y), da nuca para a cauda. */
  body?: Pos[];
  /** Cordão das Peixes: o aliado com quem divide dano, cura e escudo. */
  cord?: string;
  /** Quem criou a peça (o bloco do Escultor). */
  owner?: string;

  // ---- multijogador (ausentes no PvE de um jogador)
  /**
   * Duelo: o time da peça (0 embaixo, 1 em cima, no referencial absoluto). Ausente: herói é o time 0
   * e inimigo o 1 (`teamOf`). A aliança é sempre relacional (`isAlly`, `isFoe`): `side` só diz que peça é.
   */
  team?: 0 | 1;
  /** Cooperativo: quem comanda a peça (0 = anfitrião, 1 = convidado). */
  player?: 0 | 1;
  /**
   * Duelo: provocado por esta peça (Provocação do Lince, Cão de Guarda...). Na próxima ativação, se
   * agir, a habilidade tem de alcançá-la quando houver um alvo válido que alcance.
   */
  taunted?: string;
  /** Duelo: quem usou habilidade que alcançou a peça desde o começo da vez do time dela (Olho de Aldebaran, Arcturo...). */
  aimedBy?: string[];
}

/**
 * - `strike`: golpe na casa da frente (Fragmento, Gigante Vermelha, Espectro);
 * - `beam`: laser até a borda (Lente);
 * - `pull`: puxa em cruz (Buraco Negro);
 * - `umbra` e `corona`: os dois ataques do Eclipse;
 * - `charge`: investe até a primeira peça da linha, fere e empurra (Cometa);
 * - `lob`: cai a 2 casas, por cima, e espalha os vizinhos do impacto (Meteoro);
 * - `twin`: dois lasers opostos (Pulsar);
 * - `shield`: escudo nos aliados colados (Anã Branca);
 * - `repel`: empurra para longe em cruz (Magnetar);
 * - `flare`: leque de 3 casas à frente (Labareda);
 * - `bash`: golpe que empurra (Asteroide);
 * - `wide`: raio de 3 casas de largura (Quasar).
 */
export type IntentKind =
  | "strike"
  | "beam"
  | "pull"
  | "umbra"
  | "corona"
  | "charge"
  | "lob"
  | "twin"
  | "shield"
  | "repel"
  | "flare"
  | "bash"
  | "wide";

/**
 * Intenção telegrafada. É relativa à unidade (posição + direção): empurrar, girar ou trocar o
 * inimigo de lugar muda onde o ataque cai.
 */
export interface Intent {
  unitId: string;
  kind: IntentKind;
  dir: Dir;
}

export type BattlePhase = "player" | "enemy" | "won" | "lost";

export interface BattleState {
  w: number;
  h: number;
  turn: number;
  turnGoal: number;
  phase: BattlePhase;
  units: Unit[];
  intents: Intent[];
  rng: RngState;
  nextId: number;
  /** A Caçada do Órion já devolveu a ação neste turno. */
  huntUsed: boolean;
  /** Próxima intenção a resolver na fase inimiga. */
  enemyCursor: number;
  /** Efeitos presos a casas do tabuleiro (Breu, Névoa, Fonte, Tela, Eixo do Céu). Ausente: nenhum. */
  fields?: Field[];
  /** Reforço dos inimigos nos capítulos mais altos (multiplica o HP, soma no ataque). Ausente: nenhum. */
  enemyBoost?: EnemyBoost;
  /**
   * Destroços: casas tomadas por pedra, fora do jogo como se fossem a borda (ninguém entra, raio
   * para, empurrão bate). Ausente: nenhum.
   */
  walls?: Pos[];
  /** O que cada peça fez até aqui (dano, cura, abates) e o primeiro herói a cair. Ausente: nada ainda. */
  tally?: BattleTally;
  /**
   * Os comandos do jogador desde o começo, na ordem (`applyCommand` anexa). Com a luta inicial, refaz
   * a luta inteira (`replayBattle`): é o que o servidor confere antes de pagar. Ausente: nenhum ainda.
   */
  log?: Command[];
  /**
   * Duelo (PvP): as regras que no PvE falam da intenção do inimigo valem entre heróis (tabela em
   * `pvp/rules.ts`), e o fim da luta é do duelo, não daqui. Ausente: PvE.
   */
  pvp?: PvpBattle;
  /**
   * O estado está girado 180° (a vista do time 1 no duelo, `duelView`). As consultas e os comandos do
   * motor aceitam e devolvem coordenadas dele; por dentro, o motor resolve no referencial absoluto.
   */
  flipped?: boolean;
  /** Raide: os dois Eclipses Gêmeos. O que cair sozinho volta com metade do HP no fim da rodada. */
  twinEclipses?: [string, string];
}

export interface PvpBattle {
  /** A peça em ativação (o Castor, nos Gêmeos), ou null entre ativações. */
  active: string | null;
}

export interface EnemyBoost {
  hp: number;
  atk: number;
  /** Escudo com que cada inimigo entra (Distorções da Elite). */
  shield?: number;
  /** Armadura somada à de cada inimigo. */
  armor?: number;
  /** Movimento somado (quem não anda continua parado). */
  move?: number;
}

/** `eclipse`: as casas que o Eclipse tomou na morte súbita do duelo (`power`: o dano no fim da rodada). */
export type FieldKind = "breu" | "nevoa" | "fonte" | "tela" | "eixo" | "eclipse";

/** Efeito numa área do tabuleiro. `turns`: rodadas restantes (desconta no fim de cada rodada). */
export interface Field {
  kind: FieldKind;
  cells: Pos[];
  owner: string;
  turns: number;
  /** Força do efeito (cura da Fonte, dano da Tela). */
  power?: number;
}

export type SkillSlot = "skill" | "ult";

export type Command =
  | { type: "move"; unitId: string; to: Pos }
  | { type: "skill"; unitId: string; slot: SkillSlot; picks: Pos[] }
  /** Duas Naturezas do Capricórnio: troca de forma sem gastar ação. */
  | { type: "transform"; unitId: string }
  | { type: "endTurn" };

export type FxStyle = "melee" | "shot" | "beam" | "magic" | "gold" | "dark";

export type BattleEvent =
  | { t: "move"; id: string; path: Pos[] }
  | { t: "attack"; id: string; to: Pos; style: FxStyle }
  | { t: "beam"; from: Pos; to: Pos; style: FxStyle }
  | { t: "damage"; id: string; amount: number; hp: number; blocked: number }
  | { t: "heal"; id: string; amount: number; hp: number }
  | { t: "push"; id: string; from: Pos; to: Pos }
  | { t: "bump"; id: string; dir: Dir }
  | { t: "teleport"; id: string; from: Pos; to: Pos }
  | { t: "death"; id: string }
  | { t: "poison"; id: string; turns: number }
  | { t: "buff"; id: string; label: string }
  | { t: "ult"; id: string }
  | { t: "refund"; id: string }
  | { t: "taunt"; id: string; by: string }
  | { t: "spawn"; id: string }
  | { t: "bossPhase"; id: string }
  /** `turns`: quartos de volta no sentido horário (3 = anti-horário). */
  | { t: "rotate"; center: Pos; turns: 1 | 2 | 3 }
  /** Um poder de Despertar disparou (o rótulo vem de `awakeningLabel`). */
  | { t: "awaken"; id: string; level: number }
  /** O inimigo perdeu a intenção deste turno. */
  | { t: "stun"; id: string }
  | { t: "supernova"; id: string; hp: number }
  /** A Gigante Vermelha caiu e colapsou (o dano vem nos eventos seguintes). */
  | { t: "collapse"; id: string }
  | { t: "intent"; id: string }
  /** Estado novo ou que saiu (preso, marcado, atordoado...). */
  | { t: "status"; id: string; status: "rooted" | "marked" | "stunned" | "weak" | "cleanse"; turns: number }
  /** Um herói caído voltou (Primavera da Virgem). */
  | { t: "revive"; id: string; at: Pos; hp: number }
  /** Uma peça entrou no tabuleiro (bloco do Escultor). */
  | { t: "summon"; id: string; at: Pos }
  /** Um efeito de casa apareceu ou disparou. */
  | { t: "field"; kind: FieldKind; cells: Pos[] }
  /** O Capricórnio trocou de forma. */
  | { t: "form"; id: string; form: "cabra" | "peixe" }
  /** Dano que não passou (Pele de Nemeia, Carapaça, Cauda Solta...). */
  | { t: "immune"; id: string; label: string }
  | { t: "phase"; phase: BattlePhase; turn: number };

export interface StepResult {
  state: BattleState;
  events: BattleEvent[];
}
