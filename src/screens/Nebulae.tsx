import { Cloud, Flag, Lock, Swords } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { nebulaDust } from "../game/core/nebula";
import { squadMembers } from "../game/core/save";
import { ENCOUNTERS } from "../game/data/encounters";
import { HEROES } from "../game/data/heroes";
import { nebulaById, NEBULAE, type NebulaDef } from "../game/data/nebulae";
import { battleXp } from "../game/data/progression";
import { loadBattle } from "../store/battle";
import { abandonNebula, startNebula, useMeta } from "../store/meta";
import { Dust, LevelPill } from "../ui/bits";
import { Button } from "../ui/Button";
import { ConstellationArt } from "../ui/ConstellationArt";
import { haptic, sfx } from "../ui/feedback";
import { TopBar } from "../ui/TopBar";

/** Cor de cada nuvem, para os cartões não serem todos iguais. */
const TINT: Record<string, string> = {
  lagoa: "#ff8fc7",
  caranguejo: "#67e8f9",
  aguia: "#f5c04a",
  "cabeca-de-cavalo": "#ff6b6b",
  carina: "#a78bfa",
};

export function Nebulae() {
  const go = useNav((s) => s.go);
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const cleared = useMeta((s) => s.save.progress.nebulaCleared);
  const current = useMeta((s) => s.save.nebula);
  const runBattle = useMeta((s) => !!s.save.run?.battle);
  const [toast, setToast] = useState<string | null>(null);
  const members = squadMembers(squad);
  const avgLevel = Math.round(members.reduce((sum, m) => sum + (roster[m.heroId]?.level ?? 1), 0) / Math.max(1, members.length));

  const enter = (nebula: NebulaDef) => {
    if (runBattle) {
      sfx("error");
      setToast("Termine antes a luta da expedição.");
      setTimeout(() => setToast(null), 2400);
      return;
    }
    const battle = startNebula(nebula.id);
    loadBattle(battle);
    go("battle");
  };

  return (
    <>
      <TopBar back title="Nebulosas" />
      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-28">
        <p className="text-sm text-dim">
          Onde as estrelas nascem. Lutas rápidas, sem mapa e com HP cheio: rendem <strong className="text-violet">Poeira Estelar</strong> para a Ascensão e
          experiência para quem lutar.
        </p>

        <div className="mt-3 flex items-center gap-2">
          {members.map(({ heroId }) => (
            <div key={heroId} className="relative w-14 overflow-hidden rounded-xl">
              <ConstellationArt heroId={heroId} className="block aspect-square w-full" />
              <LevelPill level={roster[heroId]?.level ?? 1} ascension={roster[heroId]?.ascension} compact className="absolute top-0.5 left-0.5" />
              <div className="truncate bg-ink-950 py-0.5 text-center text-[10px] font-bold">{HEROES[heroId].name}</div>
            </div>
          ))}
          <Button variant="ghost" className="ml-auto !min-h-10 !px-2 text-xs" onClick={() => go("squad")}>
            Formação
          </Button>
        </div>

        {current && (
          <div className="glass mt-3 rounded-3xl p-4">
            <div className="text-[11px] font-bold tracking-widest text-gold uppercase">Luta em andamento</div>
            <div className="font-bold">{nebulaById(current.nebulaId)?.name}</div>
            <div className="mt-3 flex gap-2">
              <Button
                variant="gold"
                className="flex-1"
                sound="confirm"
                onClick={() => {
                  loadBattle(current.battle);
                  go("battle");
                }}
              >
                <Swords size={18} /> Voltar à luta
              </Button>
              <Button variant="ghost" className="text-sm" onClick={abandonNebula}>
                <Flag size={15} /> Desistir
              </Button>
            </div>
          </div>
        )}

        <ul className="mt-3 space-y-2.5">
          {NEBULAE.map((nebula, i) => {
            const open = i <= cleared;
            const tint = TINT[nebula.id] ?? "#a78bfa";
            const hard = avgLevel < nebula.level - 2;
            const fights = new Set(nebula.encounters.map((id) => ENCOUNTERS[id]?.enemies.length ?? 0));
            return (
              <motion.li
                key={nebula.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`glass relative overflow-hidden rounded-3xl p-3.5 ${open ? "" : "opacity-55"}`}
              >
                <div
                  className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full opacity-30 blur-2xl"
                  style={{ background: `radial-gradient(circle, ${tint}, transparent 70%)` }}
                />
                <div className="relative flex items-start gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl" style={{ background: `${tint}26`, color: tint }}>
                    {open ? <Cloud size={24} /> : <Lock size={20} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-extrabold">{nebula.name}</span>
                      <span className="shrink-0 text-[10px] font-bold tracking-widest text-dim">{nebula.catalog}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                      <span className={`font-bold ${open && hard ? "text-danger" : "text-star"}`}>Inimigos Nv {nebula.level}</span>
                      <span className="text-dim">
                        <Dust value={nebula.dust} className="text-star" /> (+{nebulaDust(nebula, true) - nebula.dust} na meta)
                      </span>
                      <span className="text-dim">+{battleXp(nebula.level)} XP</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-snug text-dim italic">{nebula.lore}</p>
                    {!open && <p className="mt-1 text-xs font-semibold text-gold-soft">Vença a {NEBULAE[i - 1]?.name} para abrir.</p>}
                    {open && hard && <p className="mt-1 text-xs font-semibold text-danger">Seu esquadrão está no Nv {avgLevel}: vai ser duro.</p>}
                  </div>
                </div>
                {open && (
                  <Button
                    variant={i === cleared ? "gold" : "glass"}
                    className="relative mt-3 w-full"
                    sound="confirm"
                    disabled={!!current || members.length === 0}
                    onClick={() => {
                      haptic("select");
                      enter(nebula);
                    }}
                    aria-label={`Entrar na ${nebula.name}`}
                  >
                    <Swords size={17} /> Entrar · {[...fights].sort((a, b) => a - b).join(" ou ")} inimigos
                  </Button>
                )}
              </motion.li>
            );
          })}
        </ul>
      </div>

      {toast && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass absolute inset-x-4 bottom-32 z-30 rounded-2xl p-3 text-center text-sm font-semibold text-danger">
          {toast}
        </motion.div>
      )}
    </>
  );
}
