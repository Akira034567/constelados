import { Flag, Lock, Swords, Users } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { nebulaDust } from "../game/core/nebula";
import { squadMembers } from "../game/core/save";
import { ENCOUNTERS } from "../game/data/encounters";
import { nebulaById, NEBULAE, type NebulaDef } from "../game/data/nebulae";
import { battleXp } from "../game/data/progression";
import { loadBattle } from "../store/battle";
import { abandonNebula, startNebula, useMeta } from "../store/meta";
import { Dust, LevelPill } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { TopBar } from "../ui/TopBar";

/** Cor de cada nuvem, para os cartões não serem todos iguais. */
const TINT: Record<string, string> = {
  lagoa: "#ff8fc7",
  caranguejo: "#7fe3f0",
  aguia: "#edc56b",
  "cabeca-de-cavalo": "#ff7a6b",
  carina: "#a993ff",
};

/** A nuvem de cada cartão: manchas de cor sobrepostas, como uma foto de telescópio. */
function Cloud({ tint, dim }: { tint: string; dim: boolean }) {
  return (
    <div className={`pointer-events-none absolute inset-0 ${dim ? "opacity-30 grayscale" : ""}`} aria-hidden="true">
      <div className="absolute -top-14 -right-10 size-44 rounded-full opacity-45 blur-2xl" style={{ background: `radial-gradient(circle, ${tint}, transparent 68%)` }} />
      <div className="absolute top-6 right-16 size-24 rounded-full opacity-30 blur-xl" style={{ background: `radial-gradient(circle, #ffffff, transparent 70%)` }} />
      <div className="absolute -bottom-16 -left-10 size-40 rounded-full opacity-20 blur-2xl" style={{ background: `radial-gradient(circle, ${tint}, transparent 70%)` }} />
    </div>
  );
}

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
      <TopBar back kicker="Onde as estrelas nascem" title="Nebulosas" />
      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-28">
        <p className="text-[13px] leading-snug text-dim">
          Lutas rápidas, sem mapa e com HP cheio. Rendem <strong className="font-semibold text-violet">Poeira Estelar</strong> para a Ascensão e experiência para quem lutar.
        </p>

        <div className="glass mt-3 flex items-center gap-2 rounded-[20px] p-2.5">
          <div className="flex -space-x-2">
            {members.map(({ heroId }) => (
              <Portrait key={heroId} heroId={heroId} framing="bust" className="size-10 rounded-full ring-2 ring-ink-900" />
            ))}
          </div>
          <div className="min-w-0 flex-1 pl-1">
            <div className="label !text-[9.5px]">Esquadrão</div>
            <div className="text-[13px] font-semibold">
              Nível médio <LevelPill level={avgLevel} className="ml-0.5 align-middle" />
            </div>
          </div>
          <Button variant="ghost" className="btn-ghost-line !min-h-10 !rounded-full !px-3 text-[12px]" onClick={() => go("squad")}>
            <Users size={14} /> Formação
          </Button>
        </div>

        {current && (
          <div className="glass mt-3 rounded-[22px] p-4 ring-1 ring-gold/30">
            <div className="label !text-gold">Luta em andamento</div>
            <div className="display mt-0.5 text-[19px]">{nebulaById(current.nebulaId)?.name}</div>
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
            const tint = TINT[nebula.id] ?? "#a993ff";
            const hard = avgLevel < nebula.level - 2;
            const next = i === cleared;
            const fights = new Set(nebula.encounters.map((id) => ENCOUNTERS[id]?.enemies.length ?? 0));
            return (
              <motion.li
                key={nebula.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`glass relative overflow-hidden rounded-[24px] p-4 ${open ? "" : "opacity-70"}`}
                style={next && open ? { boxShadow: `inset 0 0 0 1px ${tint}55, 0 18px 40px -14px rgba(0,0,0,0.65)` } : undefined}
              >
                <Cloud tint={tint} dim={!open} />
                <div className="relative">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold tracking-[0.2em] uppercase" style={{ color: open ? tint : undefined }}>
                      {nebula.catalog}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${open && hard ? "bg-danger/15 text-danger" : "bg-ink-950/60 text-dim"}`}
                    >
                      {open ? `Inimigos Nv ${nebula.level}` : <Lock size={11} className="inline" />}
                    </span>
                  </div>
                  <div className="display mt-1 text-[21px] leading-tight">{nebula.name}</div>
                  <p className="font-lore mt-1 line-clamp-2 text-[15px] leading-snug text-dim italic">{nebula.lore}</p>
                  {open ? (
                    <>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                        <span className="inline-flex items-center gap-1 text-dim">
                          <Dust value={nebula.dust} className="text-star" /> <span className="text-faint">+{nebulaDust(nebula, true) - nebula.dust} na meta</span>
                        </span>
                        <span className="text-dim">
                          <span className="font-semibold text-star">+{battleXp(nebula.level)}</span> XP
                        </span>
                        <span className="text-faint">{[...fights].sort((a, b) => a - b).join(" ou ")} inimigos</span>
                      </div>
                      {hard && <p className="mt-1.5 text-[12px] font-semibold text-danger">Seu esquadrão está no Nv {avgLevel}: vai ser duro.</p>}
                      <Button
                        variant={next ? "gold" : "glass"}
                        className="relative mt-3 w-full"
                        sound="confirm"
                        disabled={!!current || members.length === 0}
                        onClick={() => {
                          haptic("select");
                          enter(nebula);
                        }}
                        aria-label={`Entrar na ${nebula.name}`}
                      >
                        <Swords size={16} /> Entrar
                      </Button>
                    </>
                  ) : (
                    <p className="mt-2 text-[12px] font-semibold text-gold-soft/80">Vença a {NEBULAE[i - 1]?.name} para abrir.</p>
                  )}
                </div>
              </motion.li>
            );
          })}
        </ul>
      </div>

      {toast && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass absolute inset-x-4 bottom-32 z-30 rounded-[18px] p-3 text-center text-sm font-semibold text-danger">
          {toast}
        </motion.div>
      )}
    </>
  );
}
