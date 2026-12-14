import { Crown, Grid3x3, Hourglass, Lock, Mountain, Star, Swords, Users } from "lucide-react";
import type { ReactNode } from "react";
import { useNav } from "../app/nav";
import type { BattleState } from "../game/core/battle";
import type { EnemyBoost } from "../game/core/battle/types";
import { battleInProgress, squadMembers } from "../game/core/save";
import { ENCOUNTERS } from "../game/data/encounters";
import { ENEMIES, enemyStats, type EnemyKind } from "../game/data/enemies";
import { loadBattle } from "../store/battle";
import { useMeta } from "../store/meta";
import { LevelPill } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic } from "../ui/feedback";
import { EnemyPortrait, Portrait } from "../ui/Portrait";

export interface StarRule {
  label: string;
  /** O prêmio da estrela, mostrado enquanto ela não foi ganha. */
  bonus?: ReactNode;
}

interface Props {
  /** "Capítulo I · Estágio 3", em cima do nome, na cor `tint`. */
  kicker: string;
  tint: string;
  title: string;
  level: number;
  turnGoal: number;
  encounterId: string;
  boost?: EnemyBoost;
  /** Selos ao lado do nível (Reforçados, a Distorção, o teto de Magnitude). */
  chips?: ReactNode;
  /** Um quadro entre os inimigos e o esquadrão (a regra da Distorção, a bênção do Evento). */
  note?: ReactNode;
  /** Algo a mais na linha do esquadrão, embaixo da dificuldade (a Magnitude). */
  squadExtra?: ReactNode;
  stars: number;
  rules: StarRule[];
  /** A faixa dourada do prêmio: "Primeira vitória" ou "Repetir", e o que vem. */
  reward: { label: string; items: ReactNode };
  open: boolean;
  lockedLabel: string;
  /** Algo embaixo do botão de lutar (a varredura dos estágios de 3 estrelas). */
  footer?: ReactNode;
  start(): BattleState;
  onClose(): void;
}

/**
 * A prévia de uma luta, antes de entrar: os inimigos com o HP e o ataque que vão ter, o esquadrão
 * contra o nível deles, o que cada estrela pede e o prêmio. Serve à Carta Celeste, à Elite e às
 * Provas do Evento.
 */
export function FightPreview(p: Props) {
  const go = useNav((s) => s.go);
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const busy = useMeta((s) => battleInProgress(s.save));
  const encounter = ENCOUNTERS[p.encounterId]!;
  const members = squadMembers(squad);
  const avgLevel = Math.round(members.reduce((sum, m) => sum + (roster[m.heroId]?.level ?? 1), 0) / Math.max(1, members.length));
  const gap = p.level - avgLevel;
  const counts = new Map<EnemyKind, number>();
  for (const e of encounter.enemies) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);

  const fight = () => {
    haptic("select");
    loadBattle(p.start());
    p.onClose();
    go("battle");
  };

  return (
    <div>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="label !text-[9.5px]" style={{ color: p.tint }}>
            {p.kicker}
          </div>
          <h2 className="display text-[26px] leading-tight">{p.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-danger/12 px-2 py-0.5 text-danger ring-1 ring-danger/20">Inimigos Nv {p.level}</span>
            {p.chips}
            {encounter.size && (
              <span className="inline-flex items-center gap-1 rounded-full bg-cyan/10 px-2 py-0.5 text-cyan ring-1 ring-cyan/25">
                <Grid3x3 size={10} /> {encounter.size.w}×{encounter.size.h}
              </span>
            )}
            {!!encounter.walls?.length && (
              <span className="inline-flex items-center gap-1 rounded-full bg-star/[0.06] px-2 py-0.5 text-star/80 ring-1 ring-star/15">
                <Mountain size={10} /> {encounter.walls.length} {encounter.walls.length === 1 ? "destroço" : "destroços"}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-star/[0.06] px-2 py-0.5 text-dim">
              <Hourglass size={10} /> Meta: {p.turnGoal} turnos
            </span>
          </div>
        </div>
        <span className="flex shrink-0 gap-0.5 pt-1" aria-label={`${p.stars} de 3 estrelas`}>
          {[1, 2, 3].map((n) => (
            <Star key={n} size={18} className={n <= p.stars ? "fill-gold text-gold drop-shadow-[0_0_6px_#edc56b]" : "text-star/20"} />
          ))}
        </span>
      </div>

      <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(4, Math.max(3, counts.size))}, minmax(0, 1fr))` }}>
        {[...counts.entries()].map(([kind, n]) => {
          const def = ENEMIES[kind];
          const st = enemyStats(kind, p.level, p.boost);
          const armor = (def.armor ?? 0) + (p.boost?.armor ?? 0);
          const shield = p.boost?.shield ?? 0;
          return (
            <div key={kind} className="well rounded-[16px] p-2 text-center">
              <div className="relative mx-auto size-14">
                <EnemyPortrait kind={kind} className="size-full rounded-[12px]" />
                {n > 1 && <span className="absolute -right-1.5 -bottom-1 rounded-full bg-danger px-1.5 text-[10.5px] font-extrabold text-white">×{n}</span>}
              </div>
              <div className="mt-1 truncate text-[12px] font-semibold">{def.name}</div>
              <div className="text-[10.5px] text-dim tabular-nums">
                <span className="text-heal">{st.hp}</span> HP · <span className="text-danger">{st.atk}</span> ATQ
              </div>
              {(armor > 0 || shield > 0) && (
                <div className="text-[10px] text-dim tabular-nums">
                  {armor > 0 && (
                    <>
                      <span className="text-star">{armor}</span> ARM
                    </>
                  )}
                  {armor > 0 && shield > 0 && " · "}
                  {shield > 0 && (
                    <>
                      <span className="text-cyan">{shield}</span> ESC
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {p.note}

      {/* O esquadrão contra o nível da luta. */}
      <div className="well mt-2 flex items-center gap-2 rounded-[16px] p-2.5">
        <div className="flex -space-x-2">
          {members.map(({ heroId }) => (
            <Portrait key={heroId} heroId={heroId} framing="bust" className="size-9 rounded-full ring-2 ring-ink-900" />
          ))}
        </div>
        <div className="min-w-0 flex-1 pl-1 text-[12px] leading-tight">
          <span className="text-dim">Seu esquadrão</span> <LevelPill level={avgLevel} className="ml-0.5 align-middle" />
          <div className={`mt-0.5 font-semibold ${gap > 4 ? "text-danger" : gap > 1 ? "text-gold-soft" : "text-heal"}`}>
            {gap > 4 ? "Muito difícil: evolua com Elixires" : gap > 1 ? "Desafiador" : "Equilibrado"}
          </div>
          {p.squadExtra}
        </div>
        <Button
          variant="ghost"
          className="btn-ghost-line !min-h-9 !rounded-full !px-3 text-[12px]"
          onClick={() => {
            p.onClose();
            go("squad");
          }}
        >
          <Users size={13} /> Formação
        </Button>
      </div>

      {/* Estrelas e prêmios. */}
      <ul className="well mt-2 divide-y divide-star/[0.06] rounded-[16px] px-3 text-[12.5px]">
        {p.rules.map((rule, i) => (
          <li key={rule.label} className="flex items-center gap-2 py-2">
            <Star size={14} className={i < p.stars ? "shrink-0 fill-gold text-gold" : "shrink-0 text-star/25"} />
            <span className={`flex-1 ${i < p.stars ? "text-star" : "text-dim"}`}>{rule.label}</span>
            {i >= p.stars && rule.bonus}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between gap-2 rounded-[16px] bg-gold/[0.06] px-3 py-2.5 text-[12.5px] ring-1 ring-gold/15">
        <span className="inline-flex items-center gap-1.5 font-semibold text-gold-soft">
          <Crown size={14} /> {p.reward.label}
        </span>
        <span className="flex items-center gap-3">{p.reward.items}</span>
      </div>

      <Button variant="gold" className="mt-4 h-14 w-full text-[17px]" sound="confirm" disabled={!p.open || busy || members.length === 0} onClick={fight}>
        {p.open ? (
          <>
            <Swords size={18} /> {busy ? "Termine a luta em andamento" : "Lutar"}
          </>
        ) : (
          <>
            <Lock size={16} /> {p.lockedLabel}
          </>
        )}
      </Button>
      {p.footer}
    </div>
  );
}
