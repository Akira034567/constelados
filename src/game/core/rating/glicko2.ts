/**
 * Glicko-2 (Mark Glickman, "Example of the Glicko-2 system", 2013). Cada jogador tem rating, desvio
 * (RD: quanto o sistema ainda duvida do rating) e volatilidade (quanto o rating costuma oscilar).
 * No Constelados cada partida é um período de avaliação: o servidor atualiza os dois jogadores logo
 * que a partida acaba, cada um contra o rating que o outro tinha ANTES dela.
 */

/** Começo de toda conta (ver docs/MULTIJOGADOR.md, "Ranking"). */
export const DEFAULT_RATING = 1500;
export const DEFAULT_RD = 350;
export const DEFAULT_VOLATILITY = 0.06;
/** Restringe a mudança da volatilidade (o artigo sugere entre 0,3 e 1,2). */
export const TAU = 0.5;
/** Fator entre a escala do Glicko (1500/350) e a do Glicko-2 (0/2,01). */
const SCALE = 173.7178;
/** Tolerância da busca da volatilidade nova. */
const EPSILON = 0.000001;

export interface Rating {
  rating: number;
  rd: number;
  volatility: number;
}

/** Resultado de uma partida para quem é avaliado: 1 vitória, 0,5 empate, 0 derrota. */
export type Score = 0 | 0.5 | 1;

export interface Game {
  opponent: Pick<Rating, "rating" | "rd">;
  score: Score;
}

export const newRating = (): Rating => ({ rating: DEFAULT_RATING, rd: DEFAULT_RD, volatility: DEFAULT_VOLATILITY });

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/**
 * Atualiza o rating depois de um período com estes jogos. Sem jogos, só o desvio cresce (o sistema
 * passa a duvidar mais de quem não joga). Não muta a entrada.
 */
export function rate(player: Rating, games: readonly Game[], tau = TAU): Rating {
  const mu = (player.rating - DEFAULT_RATING) / SCALE;
  const phi = player.rd / SCALE;
  const sigma = player.volatility;

  if (games.length === 0) {
    return { rating: player.rating, rd: Math.sqrt(phi * phi + sigma * sigma) * SCALE, volatility: sigma };
  }

  // Passos 3 e 4: variância estimada (v) e melhora estimada (delta).
  let vInv = 0;
  let sum = 0;
  for (const game of games) {
    const muJ = (game.opponent.rating - DEFAULT_RATING) / SCALE;
    const phiJ = game.opponent.rd / SCALE;
    const gJ = g(phiJ);
    const e = expected(mu, muJ, phiJ);
    vInv += gJ * gJ * e * (1 - e);
    sum += gJ * (game.score - e);
  }
  const v = 1 / vInv;
  const delta = v * sum;

  // Passo 5: volatilidade nova pelo método de Illinois.
  const a = Math.log(sigma * sigma);
  const phi2 = phi * phi;
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi2 - v - ex)) / (2 * (phi2 + v + ex) ** 2) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi2 + v) {
    B = Math.log(delta * delta - phi2 - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; Math.abs(B - A) > EPSILON && i < 200; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);

  // Passos 6 a 8: desvio antes do período, desvio e rating novos, volta à escala do Glicko.
  const phiStar = Math.sqrt(phi2 + sigmaNew * sigmaNew);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * sum;
  return { rating: muNew * SCALE + DEFAULT_RATING, rd: phiNew * SCALE, volatility: sigmaNew };
}

/** Uma partida entre `a` e `b`, do ponto de vista de `a` (`score` é o de `a`). Devolve os dois novos. */
export function rateMatch(a: Rating, b: Rating, score: Score): [Rating, Rating] {
  const other: Score = score === 1 ? 0 : score === 0 ? 1 : 0.5;
  return [rate(a, [{ opponent: b, score }]), rate(b, [{ opponent: a, score: other }])];
}

/**
 * Inatividade: cada período sem jogar aumenta o desvio, até o desvio inicial. O servidor conta um
 * período por semana inteira sem partidas antes de atualizar.
 */
export function idle(player: Rating, periods: number): Rating {
  let out = { ...player };
  for (let i = 0; i < Math.max(0, Math.floor(periods)); i++) out = rate(out, []);
  return { ...out, rd: Math.min(DEFAULT_RD, out.rd) };
}
