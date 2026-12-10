import { Check, Compass, FlaskConical, Gem, Sparkles, Swords, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { eliteAny } from "../game/core/elite";
import { shopBought } from "../game/core/shop";
import type { Grant } from "../game/core/collection";
import { featuredAt } from "../game/data/banners";
import { HEROES, MAX_AWAKENING } from "../game/data/heroes";
import { shopStock, shopWeekEnd, type ShopItem } from "../game/data/shop";
import { buyShopItem, useMeta } from "../store/meta";
import { Astrolabes, RARITY_COLOR, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { timeLeft, useNow } from "../ui/time";
import { Tip } from "../ui/Tip";
import { TopBar } from "../ui/TopBar";
import { setCampaignTrack, setExpeditionView } from "./Expedition";

/** O ícone e a cor de cada recurso da Loja. */
const ITEM_LOOK: Record<string, { icon: LucideIcon; color: string }> = {
  elixir: { icon: FlaskConical, color: "#63e6c3" },
  poeira: { icon: Sparkles, color: "#a993ff" },
  fragmentos: { icon: Gem, color: "#7fe3f0" },
  faisca: { icon: Sparkles, color: "#ff9de2" },
};

/** O que a compra de um herói vira: novo, mais um Despertar ou Poeira (já no máximo). */
function heroStatus(awakening: number | undefined): string {
  if (awakening === undefined) return "Novo na coleção";
  if (awakening >= MAX_AWAKENING) return "No máximo: vira Poeira";
  return `Despertar ${awakening} → ${awakening + 1}`;
}

function grantLine(item: ShopItem, grant: Grant | null): string {
  const heroId = item.reward.heroId;
  if (!heroId || !grant) return `${item.name} na conta.`;
  const name = HEROES[heroId].name;
  if (grant.kind === "new") return `${name} entrou para a coleção!`;
  if (grant.kind === "awaken") return `${name} chegou ao Despertar ${grant.awakening}.`;
  return `${name} já estava no máximo: +${grant.dust} de Poeira.`;
}

/**
 * Loja de Astrolábios: dois heróis da semana (um ★5 e um ★4) e os recursos de sempre, com limite
 * semanal. Vira toda segunda à 0h, junto com a rotação dos banners.
 */
export function Shop() {
  const go = useNav((s) => s.go);
  const now = useNow();
  const balance = useMeta((s) => s.save.astrolabes);
  const roster = useMeta((s) => s.save.roster);
  const shop = useMeta((s) => s.save.shop);
  const eliteOpen = useMeta((s) => eliteAny(s.save));
  const [picked, setPicked] = useState<ShopItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const stock = shopStock(now);
  const bought = shopBought({ shop }, now);
  const left = (item: ShopItem) => Math.max(0, item.limit - (bought[item.id] ?? 0));
  const heroes = stock.filter((i) => i.reward.heroId);
  const basics = stock.filter((i) => !i.reward.heroId);
  const featured = HEROES[featuredAt(now).banner.hero6];

  const buy = (item: ShopItem) => {
    try {
      const { grant } = buyShopItem(item.id);
      haptic("select");
      sfx(grant?.kind === "new" ? "unlock" : "reward");
      setToast(grantLine(item, grant));
      setTimeout(() => setToast(null), 2600);
    } catch {
      sfx("error");
    }
    setPicked(null);
  };

  return (
    <>
      <TopBar back kicker={`Renova em ${timeLeft(shopWeekEnd(now), now)}`} title="Loja" />
      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-28">
        <div className="panel relative flex items-center gap-3 overflow-hidden rounded-[24px] p-3.5">
          <div className="pointer-events-none absolute -top-14 -right-10 size-44 rounded-full opacity-30 blur-3xl" style={{ background: "radial-gradient(circle, #e8a768, transparent 65%)" }} />
          <span className="relative grid size-12 shrink-0 place-items-center rounded-full bg-brass/12 ring-1 ring-brass/35">
            <Compass size={24} className="text-brass" />
          </span>
          <div className="relative min-w-0 flex-1">
            <div className="label !text-[9.5px] !text-brass">Astrolábios</div>
            <div className="display text-[28px] leading-none tabular-nums">{balance.toLocaleString("pt-BR")}</div>
            <div className="mt-0.5 text-[11px] text-dim">Ganhos na Elite e nas Provas do Evento.</div>
          </div>
          {eliteOpen && (
            <Button
              variant="glass"
              className="relative !min-h-10 shrink-0 !rounded-full !px-3 text-[12px]"
              onClick={() => {
                setExpeditionView("campaign");
                setCampaignTrack("elite");
                go("expedition");
              }}
            >
              <Swords size={13} /> Elite
            </Button>
          )}
        </div>

        <Tip id="shop" className="mt-2.5">
          O estoque e os limites viram toda <strong>segunda à 0h</strong>. Os dois heróis da semana saem como no Observatório: novos ou mais
          um Despertar.
        </Tip>

        <h2 className="label mt-4 mb-2 !text-[10px]">Heróis da semana</h2>
        <div className="grid grid-cols-2 gap-2.5">
          {heroes.map((item) => {
            const heroId = item.reward.heroId!;
            const hero = HEROES[heroId];
            const soldOut = left(item) === 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={soldOut ? undefined : { scale: 0.97 }}
                onClick={() => {
                  haptic("tap");
                  sfx(soldOut ? "error" : "select");
                  if (!soldOut) setPicked(item);
                }}
                className={`panel relative flex flex-col overflow-hidden rounded-[22px] text-left ${soldOut ? "opacity-55" : ""}`}
                style={{ boxShadow: `inset 0 0 0 1px ${RARITY_COLOR[hero.rarity]}44` }}
                aria-label={`${hero.name}, ${item.price} Astrolábios${soldOut ? " (comprado)" : ""}`}
              >
                <Portrait heroId={heroId} framing="bust" className="aspect-[4/3] w-full" />
                <div className="absolute inset-x-0 top-0 flex justify-between p-2">
                  <span className="rounded-full bg-ink-950/70 px-1.5 py-0.5 backdrop-blur-sm">
                    <Stars rarity={hero.rarity} size={9} />
                  </span>
                </div>
                <div className="p-2.5 pt-2">
                  <div className="display truncate text-[18px] leading-tight">{hero.name}</div>
                  <div className="truncate text-[11px] text-dim">{heroStatus(roster[heroId]?.awakening)}</div>
                  <div className="mt-2 flex items-center justify-between">
                    {soldOut ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold text-heal">
                        <Check size={13} strokeWidth={3} /> Comprado
                      </span>
                    ) : (
                      <Astrolabes value={item.price} className={`text-[14px] ${balance < item.price ? "text-dim" : ""}`} />
                    )}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>

        <h2 className="label mt-4 mb-2 !text-[10px]">Recursos</h2>
        <div className="space-y-2">
          {basics.map((item) => {
            const look = ITEM_LOOK[item.id] ?? { icon: Sparkles, color: "#edc56b" };
            const Icon = look.icon;
            const n = left(item);
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={n === 0 ? undefined : { scale: 0.98 }}
                onClick={() => {
                  haptic("tap");
                  sfx(n === 0 ? "error" : "select");
                  if (n > 0) setPicked(item);
                }}
                className={`panel flex w-full items-center gap-3 rounded-[20px] p-2.5 pr-3 text-left ${n === 0 ? "opacity-55" : ""}`}
                aria-label={`${item.name}, ${item.price} Astrolábios, restam ${n} de ${item.limit}`}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-[14px]" style={{ background: `${look.color}18`, boxShadow: `inset 0 0 0 1px ${look.color}40` }}>
                  <Icon size={20} style={{ color: look.color }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold">{item.name}</span>
                  <span className="block truncate text-[11px] text-dim">{item.id === "faisca" ? `No destaque de ${featured.name}: 150 levam o ★6.` : item.desc}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <Astrolabes value={item.price} className={`text-[14px] ${balance < item.price ? "text-dim" : ""}`} />
                  <span className={`text-[10.5px] font-semibold tabular-nums ${n === 0 ? "text-faint" : "text-dim"}`}>
                    {n === 0 ? "Esgotado" : `Restam ${n}/${item.limit}`}
                  </span>
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <Sheet open={!!picked} onClose={() => setPicked(null)}>
        {picked && <Confirm item={picked} balance={balance} awakening={picked.reward.heroId ? roster[picked.reward.heroId]?.awakening : undefined} onBuy={() => buy(picked)} />}
      </Sheet>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass absolute inset-x-4 bottom-32 z-30 rounded-[18px] p-3 text-center text-[13px] font-semibold text-gold-soft"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Confirm({ item, balance, awakening, onBuy }: { item: ShopItem; balance: number; awakening: number | undefined; onBuy(): void }) {
  const heroId = item.reward.heroId;
  const short = balance < item.price;
  const look = ITEM_LOOK[item.id];
  const Icon = look?.icon ?? Sparkles;
  return (
    <div className="pb-2">
      <div className="flex items-center gap-3">
        {heroId ? (
          <Portrait heroId={heroId} framing="bust" className="size-16 shrink-0 rounded-[16px]" />
        ) : (
          <span className="grid size-16 shrink-0 place-items-center rounded-[16px]" style={{ background: `${look?.color ?? "#edc56b"}18` }}>
            <Icon size={28} style={{ color: look?.color }} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="label !text-[9.5px] !text-brass">Loja de Astrolábios</div>
          <h2 className="display truncate text-[24px] leading-tight">{item.name}</h2>
          <p className="text-[12px] text-dim">{heroId ? heroStatus(awakening) : item.desc}</p>
        </div>
      </div>
      <div className="well mt-3 flex items-center justify-between rounded-[16px] px-3 py-2.5 text-[13px]">
        <span className="text-dim">Saldo depois</span>
        <Astrolabes value={Math.max(0, balance - item.price)} className={short ? "text-danger" : ""} />
      </div>
      <Button variant="gold" className="mt-3 h-14 w-full text-[17px]" sound="confirm" disabled={short} onClick={onBuy}>
        {short ? (
          `Faltam ${item.price - balance} Astrolábios`
        ) : (
          <>
            Comprar por <Compass size={17} /> {item.price}
          </>
        )}
      </Button>
    </div>
  );
}
