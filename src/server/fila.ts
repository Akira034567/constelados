/**
 * Fila do ranqueado. O pareamento de verdade é a função `parear_fila` do Postgres (atômica, com
 * `for update skip locked`); aqui ficam a mesma janela de rating e o prazo da escolha, para a rota
 * responder ao app e para o armazenamento de memória dos testes.
 */

/** Janela de rating (pontos) de quem espera há `esperaS` segundos: 100, +5 por segundo, até 400. Igual a `janela_fila` no SQL. */
export const janelaFila = (esperaS: number) => Math.min(400, 100 + 5 * Math.max(0, esperaS));

/** Quem não chama `duelo.fila` há mais que isto não é pareado (o app chama a cada ~3 s). */
export const FILA_PRESENCA_MS = 20_000;
