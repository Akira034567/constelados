/**
 * O relógio das animações da batalha. Anda junto com o relógio da página, mas pode correr mais
 * rápido: a velocidade da vez do Eclipse (2×, 3×) e o toque que acelera o golpe em curso. A agenda
 * dos efeitos, as peças, os efeitos visuais, os sons e as esperas da vez do Eclipse leem as horas
 * daqui, então tudo acelera junto e nada atropela nada.
 *
 * Começa igual a `performance.now()`. Trocar o ritmo não faz o relógio pular: ele segue da hora em
 * que estava, só que mais rápido (ou mais devagar).
 *
 * Além do ritmo, cabe uma **janela lenta** marcada de antemão (o golpe final em câmera lenta): entre
 * duas horas da batalha o relógio anda devagar e depois volta ao ritmo. Como ela é marcada antes, a
 * conversão para a hora da página (`realTimeOf`, que agenda os sons) já sabe dela, e o som do golpe
 * cai junto com a cena.
 */
let realBase = 0;
let gameBase = 0;
let rate = 1;
/** A janela lenta, em horas da batalha (sempre a partir de `gameBase`). */
let slow: { from: number; to: number; rate: number } | null = null;

/** A hora da página em que a batalha marca `at`, só com o ritmo (sem a janela lenta). */
const linearReal = (at: number) => realBase + (at - gameBase) / rate;

export function battleNow(): number {
  const real = performance.now();
  const plain = gameBase + (real - realBase) * rate;
  if (!slow || plain <= slow.from) return plain;
  const realFrom = linearReal(slow.from);
  const inSlow = slow.from + (real - realFrom) * slow.rate;
  if (inSlow <= slow.to) return inSlow;
  const realTo = realFrom + (slow.to - slow.from) / slow.rate;
  return slow.to + (real - realTo) * rate;
}

/** O ritmo de agora (o da janela lenta, dentro dela). */
export function battleRate(): number {
  if (slow) {
    const now = battleNow();
    if (now >= slow.from && now < slow.to) return slow.rate;
  }
  return rate;
}

/** O ritmo sem a janela lenta (a velocidade da vez do Eclipse, o toque que acelera). */
export function battleBaseRate(): number {
  return rate;
}

/** Recomeça a conta a partir de agora, sem pular; a janela lenta que já passou sai. */
function rebase(): void {
  const now = battleNow();
  realBase = performance.now();
  gameBase = now;
  if (slow && now >= slow.to) slow = null;
  else if (slow && now > slow.from) slow = { ...slow, from: now };
}

export function setBattleRate(next: number): void {
  if (next === rate || !(next > 0)) return;
  rebase();
  rate = next;
}

/**
 * Marca a câmera lenta: das horas `from` a `to` da batalha, o relógio anda em `slowRate`. Uma janela
 * nova toma o lugar da anterior; um começo que já passou vale como agora.
 */
export function slowWindow(from: number, to: number, slowRate: number): void {
  rebase();
  const start = Math.max(from, gameBase);
  slow = to > start && slowRate > 0 ? { from: start, to, rate: slowRate } : null;
}

/** Desfaz a câmera lenta marcada (saiu da luta, abriu outra). */
export function clearSlow(): void {
  rebase();
  slow = null;
}

/** A hora da página em que o relógio da batalha vai marcar `at` (com o ritmo e a janela lenta de agora). */
export function realTimeOf(at: number): number {
  if (!slow || at <= slow.from) return linearReal(at);
  const realFrom = linearReal(slow.from);
  if (at <= slow.to) return realFrom + (at - slow.from) / slow.rate;
  return realFrom + (slow.to - slow.from) / slow.rate + (at - slow.to) / rate;
}

/** Espera `ms` do relógio da batalha, acompanhando trocas de ritmo no meio da espera. */
export function battleWait(ms: number): Promise<void> {
  const until = battleNow() + ms;
  return new Promise((resolve) => {
    const tick = () => {
      const left = until - battleNow();
      if (left <= 0) return resolve();
      setTimeout(tick, Math.max(4, Math.min(50, left / battleRate())));
    };
    tick();
  });
}

/** Velocidades da vez do Eclipse, na ordem em que o botão alterna. */
export const BATTLE_SPEEDS = [1, 2, 3] as const;
export type BattleSpeed = (typeof BATTLE_SPEEDS)[number];

/** O toque no campo durante a vez do Eclipse: o golpe em curso corre pelo menos assim. */
export const HURRY_RATE = 4;
