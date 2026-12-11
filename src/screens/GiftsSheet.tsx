import { Check, Gift, Lock } from "lucide-react";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";
import type { Grant } from "../game/core/collection";
import { dailyReady, dailyStep, welcomeOpen, welcomeReady } from "../game/core/gifts";
import { DAILY_LOGIN, nextDayStart, PICKABLE_6, WELCOME_GIFTS, type GiftReward } from "../game/data/gifts";
import { HEROES, MAX_AWAKENING, type HeroId } from "../game/data/heroes";
import { claimDailyGift, claimWelcomeGift, useMeta } from "../store/meta";
import { Astrolabes, Dust, Elixirs, Fragments, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { timeLeft, useNow } from "../ui/time";

/** Há presente para receber hoje (o Login diário ou as Boas-vindas): a bolinha no atalho do Início. */
export const giftsWaiting = (save: Parameters<typeof dailyReady>[0] & Parameters<typeof welcomeReady>[0], now = new Date()) =>
  dailyReady(save, now) || welcomeReady(save, now);

/** O presente em texto, para a confirmação ("1.000 Fragmentos"). */
export function rewardText(r: GiftReward): string {
  const parts: string[] = [];
  if (r.fragments) parts.push(`${r.fragments.toLocaleString("pt-BR")} Fragmentos`);
  if (r.elixirs) parts.push(`${r.elixirs} Elixires`);
  if (r.dust) parts.push(`${r.dust} de Poeira`);
  if (r.astrolabes) parts.push(`${r.astrolabes} Astrolábios`);
  if (r.pick6) parts.push("um ★6 à escolha");
  return parts.join(" + ");
}

function grantText(heroId: HeroId, grant: Grant | null): string {
  const name = HEROES[heroId].name;
  if (!grant || grant.kind === "new") return `${name} entrou para a coleção!`;
  if (grant.kind === "awaken") return `${name} chegou ao Despertar ${grant.awakening}.`;
  return `${name} já estava no máximo: +${grant.dust} de Poeira.`;
}

/** Os recursos do presente, um embaixo do outro (cabe numa casinha do calendário). */
function RewardStack({ reward, size = "text-[11px]" }: { reward: GiftReward; size?: string }) {
  return (
    <span className={`flex flex-col items-center gap-0.5 ${size}`}>
      {reward.fragments ? <Fragments value={reward.fragments} /> : null}
      {reward.elixirs ? <Elixirs value={reward.elixirs} size={12} /> : null}
      {reward.dust ? <Dust value={reward.dust} /> : null}
      {reward.astrolabes ? <Astrolabes value={reward.astrolabes} size={12} /> : null}
      {reward.pick6 ? <span className="holo-text font-extrabold">★6</span> : null}
    </span>
  );
}

type TileState = "done" | "today" | "later";

function Tile({ label, state, special, children }: { label: string; state: TileState; special?: boolean; children: ReactNode }) {
  return (
    <div
      className={`relative flex min-h-[74px] flex-col items-center justify-between rounded-[14px] px-1 py-1.5 text-center ${
        state === "today" ? "panel" : "well"
      } ${state === "later" ? "opacity-70" : ""} ${special ? "holo !p-[1.5px]" : ""}`}
      style={state === "today" ? { boxShadow: "inset 0 0 0 1px #edc56b88, 0 0 18px -4px #edc56b99" } : undefined}
    >
      <div className={`flex size-full flex-col items-center justify-between rounded-[12.5px] ${special ? "bg-ink-900 px-1 py-1.5" : ""}`}>
        <span className={`text-[9.5px] font-bold tracking-wide uppercase ${state === "today" ? "text-gold" : "text-dim"}`}>{label}</span>
        {children}
      </div>
      {state === "done" && (
        <span className="absolute inset-0 grid place-items-center rounded-[14px] bg-ink-950/60">
          <Check size={20} strokeWidth={3} className="text-heal" />
        </span>
      )}
    </div>
  );
}

/**
 * Presentes: as Boas-vindas (dez dias, o último com um ★6 à escolha) e o Login diário (de 15 a 30
 * Fragmentos por dia). Um presente de cada por dia; o dia vira à 0h de Brasília.
 */
export function GiftsSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const [picking, setPicking] = useState(false);
  const close = () => {
    setPicking(false);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} label="Presentes" maxHeight={0.92}>
      {picking ? <PickSix onBack={() => setPicking(false)} onDone={() => setPicking(false)} /> : <GiftsBody onPick={() => setPicking(true)} />}
    </Sheet>
  );
}

function GiftsBody({ onPick }: { onPick(): void }) {
  const now = useNow();
  const welcome = useMeta((s) => s.save.welcome);
  const daily = useMeta((s) => s.save.daily);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 2600);
  };
  const until = timeLeft(nextDayStart(now), now);

  const welcomeToday = welcomeReady({ welcome }, now);
  const nextWelcome = WELCOME_GIFTS[welcome.claimed];
  const takeWelcome = () => {
    if (nextWelcome?.pick6) return onPick();
    try {
      const { reward } = claimWelcomeGift();
      haptic("select");
      sfx("reward");
      flash(`Boas-vindas: ${rewardText(reward)}!`);
    } catch {
      sfx("error");
    }
  };

  const dailyToday = dailyReady({ daily }, now);
  const step = dailyStep({ daily });
  const takeDaily = () => {
    try {
      const reward = claimDailyGift();
      haptic("select");
      sfx("reward");
      flash(`Login diário: ${rewardText(reward)}!`);
    } catch {
      sfx("error");
    }
  };

  return (
    <div className="relative pb-2">
      <div className="flex items-center gap-2.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold/12 ring-1 ring-gold/35">
          <Gift size={21} className="text-gold" />
        </span>
        <div className="min-w-0">
          <div className="label !text-[9.5px] !text-gold">Presentes · viram em {until}</div>
          <h2 className="display text-[24px] leading-tight">Presentes do dia</h2>
        </div>
      </div>

      {welcomeOpen({ welcome }) && (
        <section className="mt-3">
          <div className="flex items-baseline justify-between">
            <h3 className="display text-[18px] text-gold-soft">Boas-vindas</h3>
            <span className="text-[11px] font-semibold text-dim tabular-nums">
              {welcome.claimed} de {WELCOME_GIFTS.length} recebidos
            </span>
          </div>
          <p className="text-[12px] leading-snug text-dim">Um presente por dia, sem pressa: faltar um dia não perde nada. No 10º, você escolhe um ★6.</p>
          <div className="mt-2 grid grid-cols-5 gap-1.5">
            {WELCOME_GIFTS.map((reward, i) => {
              const state: TileState = i < welcome.claimed ? "done" : i === welcome.claimed && welcomeToday ? "today" : "later";
              return (
                <Tile key={i} label={`Dia ${i + 1}`} state={state} special={reward.pick6}>
                  <RewardStack reward={reward} />
                </Tile>
              );
            })}
          </div>
          <Button variant={welcomeToday ? "gold" : "glass"} className="mt-2 h-12 w-full text-[15px]" sound="confirm" disabled={!welcomeToday} onClick={takeWelcome}>
            {welcomeToday ? (
              nextWelcome?.pick6 ? (
                <>Escolher o ★6</>
              ) : (
                <>
                  <Gift size={16} /> Receber o dia {welcome.claimed + 1}
                </>
              )
            ) : (
              <>
                <Lock size={14} /> Dia {welcome.claimed + 1} em {until}
              </>
            )}
          </Button>
        </section>
      )}

      <section className="mt-4">
        <div className="flex items-baseline justify-between">
          <h3 className="display text-[18px] text-cyan">Login diário</h3>
          <span className="text-[11px] font-semibold text-dim">Todo dia, para sempre</span>
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1">
          {DAILY_LOGIN.map((reward, i) => {
            // A semana de presentes: os de antes do próximo, nesta volta, já saíram. Quem recebeu hoje
            // o 7º fecha a semana: tudo marcado até amanhã, quando ela recomeça.
            const weekDone = !dailyToday && daily.count > 0 && step === 0;
            const state: TileState = weekDone || i < step ? "done" : i === step && dailyToday ? "today" : "later";
            return (
              <Tile key={i} label={`${i + 1}º`} state={state}>
                <RewardStack reward={reward} size="text-[10.5px]" />
              </Tile>
            );
          })}
        </div>
        <Button variant={dailyToday ? "gold" : "glass"} className="mt-2 h-12 w-full text-[15px]" sound="confirm" disabled={!dailyToday} onClick={takeDaily}>
          {dailyToday ? (
            <>
              Receber <Fragments value={DAILY_LOGIN[step]!.fragments ?? 0} />
            </>
          ) : (
            <>
              <Check size={15} /> Recebido hoje · volta em {until}
            </>
          )}
        </Button>
      </section>

      {/* Por cima do cabeçalho: o aviso não empurra os botões (um segundo toque cairia no lugar errado). */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass absolute inset-x-0 top-0 z-10 flex min-h-11 items-center justify-center rounded-[16px] px-3 py-2 text-center text-[13px] font-semibold text-gold-soft"
          role="status"
        >
          {toast}
        </motion.div>
      )}
    </div>
  );
}

/** O 10º presente das Boas-vindas: o jogador escolhe qualquer ★6. */
function PickSix({ onBack, onDone }: { onBack(): void; onDone(): void }) {
  const roster = useMeta((s) => s.save.roster);
  const [chosen, setChosen] = useState<HeroId | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const status = (id: HeroId) => {
    const owned = roster[id];
    if (!owned) return "Novo na coleção";
    if (owned.awakening >= MAX_AWAKENING) return "No máximo: vira Poeira";
    return `Despertar ${owned.awakening} → ${owned.awakening + 1}`;
  };
  const take = () => {
    if (!chosen) return;
    try {
      const { grant } = claimWelcomeGift(chosen);
      haptic("select");
      sfx(grant?.kind === "new" ? "unlock" : "reward");
      setResult(grantText(chosen, grant));
    } catch {
      sfx("error");
    }
  };

  if (result && chosen)
    return (
      <div className="pb-2 text-center">
        <span className="holo mx-auto block w-fit rounded-[22px] p-[2px]">
          <Portrait heroId={chosen} framing="bust" className="size-32 rounded-[20px]" />
        </span>
        <div className="mt-3 label !text-[9.5px] !text-gold">Boas-vindas · Dia 10</div>
        <h2 className="display text-[26px] leading-tight">{HEROES[chosen].name}</h2>
        <p className="mt-1 text-[13px] text-gold-soft">{result}</p>
        <Button variant="gold" className="mt-4 h-12 w-full text-[15px]" onClick={onDone}>
          Fechar
        </Button>
      </div>
    );

  return (
    <div className="pb-2">
      <div className="label !text-[9.5px] !text-gold">Boas-vindas · Dia 10</div>
      <h2 className="display text-[24px] leading-tight">Escolha o seu ★6</h2>
      <p className="text-[12px] text-dim">Qualquer um. Se você já o tem, ele ganha mais um Despertar.</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {PICKABLE_6.map((id) => {
          const on = id === chosen;
          return (
            <motion.button
              key={id}
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                haptic("tap");
                sfx("select");
                setChosen(id);
              }}
              aria-pressed={on}
              aria-label={`${HEROES[id].name}: ${status(id)}`}
              className={`relative overflow-hidden rounded-[16px] text-left ${on ? "holo p-[2px]" : "panel p-0"}`}
            >
              <div className={`overflow-hidden ${on ? "rounded-[14px] bg-ink-900" : ""}`}>
                <Portrait heroId={id} framing="bust" className="aspect-square w-full" />
                <div className="px-1.5 pt-1 pb-1.5">
                  <div className="truncate text-[12px] font-bold">{HEROES[id].name}</div>
                  <div className="truncate text-[9.5px] text-dim">{status(id)}</div>
                </div>
              </div>
              <span className="absolute top-1 left-1 rounded-full bg-ink-950/70 px-1 py-px backdrop-blur-sm">
                <Stars rarity={6} size={7} compact />
              </span>
            </motion.button>
          );
        })}
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="glass" className="h-12 shrink-0 !px-4 text-[14px]" onClick={onBack}>
          Voltar
        </Button>
        <Button variant="gold" className="h-12 flex-1 text-[15px]" sound="confirm" disabled={!chosen} onClick={take}>
          {chosen ? `Levar ${HEROES[chosen].name}` : "Toque num herói"}
        </Button>
      </div>
    </div>
  );
}
