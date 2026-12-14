/**
 * O relógio das animações da batalha. Anda junto com o relógio da página, mas pode correr mais
 * rápido: a velocidade da vez do Eclipse (2×, 3×) e o toque que acelera o golpe em curso. A agenda
 * dos efeitos, as peças, os efeitos visuais, os sons e as esperas da vez do Eclipse leem as horas
 * daqui, então tudo acelera junto e nada atropela nada.
 *
 * Começa igual a `performance.now()`. Trocar o ritmo não faz o relógio pular: ele segue da hora em
 * que estava, só que mais rápido (ou mais devagar).
 */
let realBase = 0;
let gameBase = 0;
let rate = 1;

export function battleNow(): number {
  return gameBase + (performance.now() - realBase) * rate;
}

export function battleRate(): number {
  return rate;
}

export function setBattleRate(next: number): void {
  if (next === rate || !(next > 0)) return;
  const now = battleNow();
  realBase = performance.now();
  gameBase = now;
  rate = next;
}

/** A hora da página em que o relógio da batalha vai marcar `at`, no ritmo de agora. */
export function realTimeOf(at: number): number {
  return realBase + (at - gameBase) / rate;
}

/** Espera `ms` do relógio da batalha, acompanhando trocas de ritmo no meio da espera. */
export function battleWait(ms: number): Promise<void> {
  const until = battleNow() + ms;
  return new Promise((resolve) => {
    const tick = () => {
      const left = until - battleNow();
      if (left <= 0) return resolve();
      setTimeout(tick, Math.max(4, Math.min(50, left / rate)));
    };
    tick();
  });
}

/** Velocidades da vez do Eclipse, na ordem em que o botão alterna. */
export const BATTLE_SPEEDS = [1, 2, 3] as const;
export type BattleSpeed = (typeof BATTLE_SPEEDS)[number];

/** O toque no campo durante a vez do Eclipse: o golpe em curso corre pelo menos assim. */
export const HURRY_RATE = 4;
