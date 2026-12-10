/**
 * Os Gêmeos são um herói e duas peças no tabuleiro: Castor é a peça do herói e Pólux a que entra colada
 * nele, com o id `<id do Castor>:polux` (veja `placeTwin` em `battle.ts`). Cada irmão tem o próprio
 * modelo, retrato e nome; a carta, a barra de HP e a ação são uma só.
 */
export type Twin = "castor" | "polux";

export const TWIN_NAME: Record<Twin, string> = { castor: "Castor", polux: "Pólux" };

/** Qual dos irmãos é a peça (`undefined` para quem não é dos Gêmeos). */
export const twinOf = (unit: { kind: string; id: string }): Twin | undefined =>
  unit.kind === "gemeos" ? (unit.id.endsWith(":polux") ? "polux" : "castor") : undefined;
