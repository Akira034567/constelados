import { ChevronRight, Cloud, Map as MapIcon, Settings, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { emptyPity, HARD_PITY } from "../game/core/gacha";
import { squadIds } from "../game/core/save";
import { CURRENT_BANNER } from "../game/data/banners";
import { FAMILY_BONUS, HEROES } from "../game/data/heroes";
import { loadBattle } from "../store/battle";
import { useMeta } from "../store/meta";
import { Stars } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { TopBar } from "../ui/TopBar";
import { SettingsSheet } from "./SettingsSheet";

export function Home() {
  const go = useNav((s) => s.go);
  const save = useMeta((s) => s.save);
  const [settings, setSettings] = useState(false);
  const run = save.run;
  const pity = save.gacha.pity[CURRENT_BANNER.id] ?? emptyPity();
  const featured = HEROES[CURRENT_BANNER.featured6[0]!];
  const families = activeFamilies(squadIds(save.squad));
  const nebula = save.nebula;

  return (
    <>
      <TopBar
        right={
          <IconButton aria-label="Ajustes" onClick={() => setSettings(true)}>
            <Settings size={20} />
          </IconButton>
        }
      />
      <div className="px-5">
        <motion.h1
          className="text-[34px] leading-none font-extrabold tracking-[0.14em] text-gold-soft [text-shadow:0_0_24px_rgba(245,192,74,0.45)]"
          initial={{ opacity: 0, filter: "blur(8px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.8 }}
        >
          CONSTELADOS
        </motion.h1>
        <p className="mt-1 text-sm text-dim">O céu está apagando. Desperte as constelações.</p>
        {families.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {families.map((f) => (
              <span key={f} className="glass rounded-full px-2.5 py-1 text-[11px] font-semibold text-cyan">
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
          whileTap={{ scale: 0.97 }}
          onClick={() => go("observatory")}
          className="glass interactive flex w-full items-center gap-3 rounded-3xl p-3 text-left"
        >
          <span className="holo grid size-14 shrink-0 place-items-center rounded-2xl text-ink-950">
            <Sparkles size={26} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold tracking-widest text-gold uppercase">Banner</span>
            <span className="block truncate font-bold">{CURRENT_BANNER.name}</span>
            <span className="flex items-center gap-1.5 text-xs text-dim">
              {featured.name} <Stars rarity={featured.rarity} size={9} /> · ★6 garantido em {HARD_PITY - pity.since6}
            </span>
          </span>
          <ChevronRight className="shrink-0 text-dim" />
        </motion.button>

        <div className="flex gap-2">
          <Button
            className="h-16 shrink-0 flex-col !gap-0 !px-4"
            onClick={() => {
              if (nebula) {
                loadBattle(nebula.battle);
                return go("battle");
              }
              go("nebulae");
            }}
          >
            <Cloud size={20} className="text-violet" />
            <span className="text-xs">{nebula ? "Voltar à luta" : "Nebulosas"}</span>
          </Button>
          <Button
            variant="gold"
            className="h-16 flex-1 text-lg"
            sound="confirm"
            onClick={() => {
              if (run?.battle) {
                loadBattle(run.battle);
                return go("battle");
              }
              go("expedition");
            }}
          >
            <MapIcon size={22} />
            {run?.battle ? "Voltar à luta" : run?.status === "active" ? "Continuar expedição" : "Expedição"}
          </Button>
        </div>
      </div>
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

function activeFamilies(squad: string[]) {
  const counts = new Map<string, number>();
  for (const id of squad) {
    const family = HEROES[id as keyof typeof HEROES]?.family;
    if (family) counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return ([...counts.entries()].filter(([, n]) => n >= 2).map(([f]) => f) as (keyof typeof FAMILY_BONUS)[]).filter((f) => f !== "zodiaco");
}
