import { Footprints, Heart, Swords } from "lucide-react";
import { useRef } from "react";
import { useNav } from "../app/nav";
import { heroSpin } from "../game/render/heroSpin";
import { CLASS_LABEL, FAMILY_LABEL, HEROES, heroStats, MAGNITUDE, MAX_AWAKENING, RARITY_LABEL, type AbilityText } from "../game/data/heroes";
import { AWAKENINGS, statText, ultCostFor } from "../game/data/awakenings";
import { CURRENT_BANNER } from "../game/data/banners";
import { useMeta } from "../store/meta";
import { CLASS_ICON, RARITY_COLOR, Stars } from "../ui/bits";
import { TopBar } from "../ui/TopBar";

function Ability({ kind, ability }: { kind: string; ability: AbilityText }) {
  return (
    <div className="rounded-2xl bg-ink-950/55 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-bold">{ability.name}</span>
        <span className="text-[10px] font-bold tracking-widest text-dim uppercase">{kind}</span>
      </div>
      <p className="mt-0.5 text-sm leading-snug text-dim">{ability.desc}</p>
    </div>
  );
}

export function HeroDetail() {
  const heroId = useNav((s) => s.heroId);
  const owned = useMeta((s) => (heroId ? s.save.roster[heroId] : undefined));
  const drag = useRef<{ x: number; t: number } | null>(null);
  if (!heroId) return null;
  const def = HEROES[heroId];
  const awakening = owned?.awakening ?? 0;
  const stats = heroStats(heroId, awakening);
  const Icon = CLASS_ICON[def.cls];
  const inBanner = CURRENT_BANNER.featured6.includes(heroId) || CURRENT_BANNER.featured5.includes(heroId);

  return (
    <>
      <TopBar back currencies={false} />
      {/* Área de arrasto para girar a miniatura 3D. */}
      <div
        className="interactive min-h-0 flex-1 touch-none"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, t: performance.now() };
          heroSpin.dragging = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dt = Math.max(1, performance.now() - drag.current.t);
          heroSpin.angle += dx * 0.012;
          heroSpin.velocity = ((dx * 0.012) / dt) * 1000;
          drag.current = { x: e.clientX, t: performance.now() };
        }}
        onPointerUp={() => {
          drag.current = null;
          heroSpin.dragging = false;
        }}
        onPointerCancel={() => {
          drag.current = null;
          heroSpin.dragging = false;
        }}
      />
      <section className="glass interactive no-scrollbar safe-bottom max-h-[52%] overflow-y-auto rounded-t-[30px] px-5 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Stars rarity={def.rarity} size={14} />
            <h2 className={`text-3xl leading-tight font-extrabold ${def.rarity === 6 ? "holo-text" : ""}`}>{def.name}</h2>
            <p className="text-sm text-dim">{def.title}</p>
          </div>
          <div className="shrink-0 text-right text-xs">
            <div className="font-bold" style={{ color: RARITY_COLOR[def.rarity] }}>
              {RARITY_LABEL[def.rarity]}
            </div>
            <div className="text-dim">Magnitude {MAGNITUDE[def.rarity]}</div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full bg-ink-950/60 px-2.5 py-1">
            <Icon size={13} /> {CLASS_LABEL[def.cls]}
          </span>
          <span className="rounded-full bg-ink-950/60 px-2.5 py-1">{FAMILY_LABEL[def.family]}</span>
          {!owned && <span className="rounded-full bg-violet/25 px-2.5 py-1 text-violet">Não despertado{inBanner ? " · no banner atual" : ""}</span>}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { icon: Heart, label: "HP", value: stats.hp },
            { icon: Swords, label: "Ataque", value: stats.atk },
            { icon: Footprints, label: "Movimento", value: stats.move },
          ].map(({ icon: StatIcon, label, value }) => (
            <div key={label} className="rounded-2xl bg-ink-950/55 py-2">
              <StatIcon size={15} className="mx-auto text-dim" />
              <div className="text-xl font-extrabold tabular-nums">{value}</div>
              <div className="text-[10px] tracking-wider text-dim uppercase">{label}</div>
            </div>
          ))}
        </div>

        <div className="mt-3 space-y-2">
          <Ability kind="Habilidade" ability={def.skill} />
          {def.passive && <Ability kind="Passiva" ability={def.passive} />}
          {def.ult && <Ability kind={`Ultimate · ${ultCostFor(heroId, awakening)} cargas`} ability={def.ult} />}
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-bold tracking-widest text-dim uppercase">Despertares</span>
            <span className="text-gold-soft">
              {awakening}/{MAX_AWAKENING}
            </span>
          </div>
          <div className="flex gap-1.5">
            {Array.from({ length: MAX_AWAKENING }, (_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 rounded-full ${i < awakening ? "bg-gold shadow-[0_0_8px_#f5c04a]" : "bg-star/10"}`}
              />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-dim">
            Cada duplicata acende uma estrela: +1 HP; o 3º e o 6º dão +1 de ataque.
            {AWAKENINGS[heroId][0]!.special && " Nesta constelação, cada estrela também é um poder."}
          </p>
          {AWAKENINGS[heroId][0]!.special && (
            <ol className="mt-2 space-y-1.5">
              {AWAKENINGS[heroId].map((node) => {
                const lit = node.level <= awakening;
                return (
                  <li key={node.level} className={`rounded-2xl p-2.5 ${lit ? "bg-gold/10 ring-1 ring-gold/40" : "bg-ink-950/45"}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={`font-bold ${lit ? "text-gold-soft" : "text-star/70"}`}>
                        {node.level}. {node.name}
                      </span>
                      <span className="text-[10px] font-bold tracking-widest text-dim uppercase">{node.star ?? "a coroa inteira"}</span>
                    </div>
                    <p className={`mt-0.5 text-xs leading-snug ${lit ? "text-star/85" : "text-dim"}`}>
                      {node.desc} <span className="opacity-70">({statText(node.level)})</span>
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <p className="mt-4 mb-2 text-sm leading-relaxed text-star/80 italic">“{def.lore}”</p>
      </section>
    </>
  );
}
