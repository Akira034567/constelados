/**
 * Céus da Expedição: a dificuldade. Cada Céu fixa o nível dos inimigos e multiplica os Fragmentos.
 * Vencer o Eclipse de um Céu abre o seguinte.
 */
export interface SkyDef {
  /** 1 a 5. */
  tier: number;
  numeral: string;
  name: string;
  /** Nível de todos os inimigos da expedição. */
  enemyLevel: number;
  /** Multiplicador dos Fragmentos das lutas. */
  reward: number;
}

export const SKIES: SkyDef[] = [
  { tier: 1, numeral: "I", name: "Crepúsculo", enemyLevel: 1, reward: 1 },
  { tier: 2, numeral: "II", name: "Lua Nova", enemyLevel: 10, reward: 1.25 },
  { tier: 3, numeral: "III", name: "Meia-Noite", enemyLevel: 20, reward: 1.5 },
  { tier: 4, numeral: "IV", name: "Penumbra", enemyLevel: 30, reward: 1.75 },
  { tier: 5, numeral: "V", name: "Eclipse Total", enemyLevel: 40, reward: 2 },
];

export const skyByTier = (tier: number): SkyDef => SKIES[Math.min(SKIES.length, Math.max(1, Math.floor(tier))) - 1]!;
