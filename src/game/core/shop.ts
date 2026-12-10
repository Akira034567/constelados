import { featuredAt } from "../data/banners";
import { shopStock, shopWeek, type ShopItem } from "../data/shop";
import { grantHero, type Grant } from "./collection";
import type { SaveData } from "./save";

/** Quanto já se comprou de cada item nesta semana (a semana passada não conta). */
export const shopBought = (save: Pick<SaveData, "shop">, now = new Date()): Record<string, number> => (save.shop.week === shopWeek(now) ? save.shop.bought : {});

/** Compras que ainda cabem no limite da semana. */
export const shopLeft = (save: SaveData, item: ShopItem, now = new Date()) => Math.max(0, item.limit - (shopBought(save, now)[item.id] ?? 0));

/** Compra um item da Loja: cobra os Astrolábios, conta no limite da semana e entrega. Muta o save. */
export function buyItem(save: SaveData, itemId: string, now = new Date()): { item: ShopItem; grant: Grant | null } {
  const item = shopStock(now).find((i) => i.id === itemId);
  if (!item) throw new Error("item fora do estoque");
  if (shopLeft(save, item, now) <= 0) throw new Error("limite da semana");
  if (save.astrolabes < item.price) throw new Error("Astrolábios insuficientes");
  const week = shopWeek(now);
  if (save.shop.week !== week) save.shop = { week, bought: {} };
  save.astrolabes -= item.price;
  save.shop.bought[item.id] = (save.shop.bought[item.id] ?? 0) + 1;
  const { reward } = item;
  save.elixirs += reward.elixirs ?? 0;
  save.dust += reward.dust ?? 0;
  save.fragments += reward.fragments ?? 0;
  if (reward.spark) {
    const banner = featuredAt(now).banner.id;
    save.gacha.spark[banner] = (save.gacha.spark[banner] ?? 0) + reward.spark;
  }
  return { item, grant: reward.heroId ? grantHero(save, reward.heroId, now) : null };
}
