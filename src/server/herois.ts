/** Os heróis que a conta leva para uma luta online, como estão agora na coleção dela. */
import type { HeroSetup } from "../game/core/battle";
import { heroSetup } from "../game/core/party";
import { SQUAD_SIZE, type SaveData } from "../game/core/save";
import { HEROES, MAGNITUDE } from "../game/data/heroes";
import { invalido, isHeroId } from "./util";

/**
 * Formação de até `vagas` posições (`null` = vaga vazia): cada herói vira um `HeroSetup` com nível,
 * Despertares e Ascensão da conta, na vaga da posição (somada a `primeiraVaga`). Lança se a formação
 * não vale (herói que a conta não tem, repetido, nenhum, demais).
 */
export function heroisDaFormacao(
  save: SaveData,
  formacao: readonly unknown[],
  opts: { vagas?: number; max?: number; primeiraVaga?: number } = {},
): HeroSetup[] {
  const vagas = opts.vagas ?? SQUAD_SIZE;
  const max = opts.max ?? vagas;
  if (formacao.length === 0 || formacao.length > vagas) throw invalido(`a formação tem de 1 a ${vagas} vagas`, "formacao_invalida");
  const vistos = new Set<string>();
  const herois: HeroSetup[] = [];
  formacao.forEach((id, vaga) => {
    if (id === null) return;
    if (!isHeroId(id)) throw invalido("herói desconhecido na formação", "formacao_invalida");
    const owned = save.roster[id];
    if (!owned) throw invalido("a formação só aceita heróis da sua coleção", "formacao_invalida");
    if (vistos.has(id)) throw invalido("herói repetido na formação", "formacao_invalida");
    vistos.add(id);
    herois.push(heroSetup({ heroId: id, awakening: owned.awakening, level: owned.level, ascension: owned.ascension, slot: (opts.primeiraVaga ?? 0) + vaga }));
  });
  if (herois.length === 0) throw invalido("a formação precisa de pelo menos um herói", "formacao_invalida");
  if (herois.length > max) throw invalido(`no máximo ${max} heróis`, "formacao_invalida");
  return herois;
}

/** Soma das Magnitudes (★3 = 1 ... ★6 = 4), para mostrar a força de uma defesa. */
export const poderDe = (herois: readonly HeroSetup[]) => herois.reduce((s, h) => s + MAGNITUDE[HEROES[h.heroId].rarity], 0);
