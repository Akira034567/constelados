import {
  ChevronRight,
  Cloud,
  Map as MapIcon,
  Settings,
  Swords,
} from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { starterOpen } from "../game/core/collection";
import { pullsToHardPity } from "../game/core/gacha";
import { squadIds } from "../game/core/save";
import { featuredAt } from "../game/data/banners";
import { FAMILY_BONUS, familyCounts, HEROES, HERO_IDS, type HeroId } from "../game/data/heroes";
import { currentStage } from "../game/core/campaign";
import { STAGES } from "../game/data/campaign";
import { loadBattle } from "../store/battle";
import { ongoingBattle, useMeta } from "../store/meta";
import { Stars } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { useOngoingLabel } from "../ui/OngoingBattle";
import { timeLeft, useNow } from "../ui/time";
import { TopBar } from "../ui/TopBar";
import { setExpeditionView } from "./Expedition";
import { SettingsSheet } from "./SettingsSheet";

export function Home() {
  const go = useNav((s) => s.go);
  const save = useMeta((s) => s.save);
  const [settings, setSettings] = useState(false);
  const ongoing = ongoingBattle(save);
  const ongoingLabel = useOngoingLabel();
  const now = useNow();
  const window = featuredAt(now);
  const banner = window.banner;
  const featured = HEROES[banner.hero6];
  const starter = starterOpen(save);
  const families = activeFamilies(squadIds(save.squad));
  const pityLeft = pullsToHardPity(save.gacha.pity);

  // O botão principal diz em que pé está a campanha.
  const next = currentStage(save);
  const allDone = save.campaign.cleared >= STAGES.length;
  const expedition = ongoing
    ? { title: "Voltar à luta", sub: ongoingLabel ?? "", icon: Swords }
    : {
        title: allDone ? "Carta Celeste" : "Continuar",
        sub: allDone
          ? "Campanha completa · repita por estrelas"
          : `Estágio ${next.code} · ${next.name}`,
        icon: MapIcon,
      };
  const ExpeditionIcon = expedition.icon;

  return (
    <>
      <TopBar
        right={
          <IconButton aria-label="Ajustes" onClick={() => setSettings(true)}>
            <Settings size={18} />
          </IconButton>
        }
      />
      <div className="px-5 pt-1 text-center">
        <motion.h1
          className="display gold-text text-[38px] leading-none tracking-[0.2em]"
          initial={{
            opacity: 0,
            filter: "blur(8px) drop-shadow(0 0 18px rgba(237,197,107,0))",
          }}
          animate={{
            opacity: 1,
            filter: "blur(0px) drop-shadow(0 0 18px rgba(237,197,107,0.35))",
          }}
          transition={{ duration: 0.8 }}
        >
          CONSTELADOS
        </motion.h1>
        <div className="mx-auto mt-2.5 flex max-w-[260px] items-center gap-2.5">
          <span className="rule flex-1" />
          <span className="text-[10px] text-gold/80">✦</span>
          <span className="rule flex-1" />
        </div>
        <p className="font-lore mt-1.5 text-[17px] text-dim italic">
          O céu está apagando. Desperte as constelações.
        </p>
        {families.length > 0 && (
          <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
            {families.map((f) => (
              <span
                key={f}
                className="rounded-full bg-cyan/10 px-2.5 py-1 text-[11px] font-semibold text-cyan ring-1 ring-cyan/20"
              >
                {FAMILY_BONUS[f]}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* O esquadrão aparece em 3D aqui no meio; toque numa miniatura para abrir a ficha. */}
      <div className="flex-1" />

      <div className="space-y-2.5 px-4 pb-3">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            haptic("tap");
            sfx("tap");
            go("observatory");
          }}
          className="glass interactive flex w-full items-center gap-3.5 rounded-[22px] p-2.5 pr-3.5 text-left"
          aria-label={`Banner ${banner.name}: ${featured.name} em destaque`}
        >
          <span className="holo shrink-0 rounded-[16px] p-[1.5px]">
            <Portrait
              heroId={featured.id}
              framing="bust"
              className="size-[62px] rounded-[14.5px]"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="label flex items-center gap-1.5 !text-[9.5px] !text-gold">
              <span className="truncate">Em destaque · {timeLeft(window.end, now)}</span>
              {starter && (
                <span className="btn-gold shrink-0 rounded-full px-1.5 py-px text-[8.5px] !tracking-[0.12em]">
                  Estreia
                </span>
              )}
            </span>
            <span className="display block truncate text-[18px] leading-tight">
              {banner.name}
            </span>
            <span className="mt-1 flex items-center gap-2 text-[11.5px] text-dim">
              <span className="holo-text font-bold">{featured.name}</span>
              <Stars rarity={featured.rarity} size={8} />
              <span className="text-faint">·</span>
              <span className="tabular-nums">★6 em {pityLeft}</span>
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-faint" />
        </motion.button>

        <div className="flex gap-2">
          <Button
            className="h-[60px] shrink-0 flex-col !items-start !gap-0 !px-4 text-left"
            onClick={() => {
              setExpeditionView("nebulae");
              go("expedition");
            }}
          >
            <span className="flex items-center gap-1.5 text-[15px] font-bold">
              <Cloud size={16} className="text-violet" /> Nebulosas
            </span>
            <span className="text-[11px] font-medium text-dim">
              Poeira e Elixires
            </span>
          </Button>
          <Button
            variant="gold"
            className="h-[60px] flex-1 !justify-between !px-4 text-left"
            sound="confirm"
            onClick={() => {
              if (ongoing) {
                loadBattle(ongoing);
                return go("battle");
              }
              setExpeditionView("campaign");
              go("expedition");
            }}
          >
            <span className="flex min-w-0 flex-col">
              <span className="display text-[20px] leading-tight">
                {expedition.title}
              </span>
              <span className="truncate text-[11px] font-semibold opacity-75">
                {expedition.sub}
              </span>
            </span>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#241703]/12">
              <ExpeditionIcon size={19} />
            </span>
          </Button>
        </div>
      </div>
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

function activeFamilies(squad: string[]) {
  // Libra conta para as três famílias; ids que não existem mais ficam de fora.
  const counts = familyCounts(squad.filter((id): id is HeroId => (HERO_IDS as string[]).includes(id)));
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .map(([f]) => f) as (keyof typeof FAMILY_BONUS)[];
}
