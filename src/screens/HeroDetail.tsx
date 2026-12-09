import { Footprints, Heart, Shield, Swords } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { useNav } from "../app/nav";
import { heroSpin } from "../game/render/heroSpin";
import { CLASS_LABEL, FAMILY_LABEL, HEROES, heroStats, MAGNITUDE, MAX_AWAKENING, RARITY_LABEL, type AbilityText, type HeroId } from "../game/data/heroes";
import { AWAKENINGS, statText, ultCostFor } from "../game/data/awakenings";
import { CURRENT_BANNER } from "../game/data/banners";
import { ascendBlock } from "../game/core/progression";
import type { OwnedHero } from "../game/core/save";
import { ASCENSIONS, levelCap, MAX_ASCENSION, xpToNext } from "../game/data/progression";
import { ascendHero, useMeta } from "../store/meta";
import { Bar, CLASS_ICON, Dust, RARITY_COLOR, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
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
  const stats = heroStats(heroId, awakening, owned?.level ?? 1, owned?.ascension ?? 0);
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

        {owned && <Growth heroId={heroId} owned={owned} shield={stats.shield} />}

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

/** Nível, experiência e Ascensão Estelar: o que o herói ganha além dos Despertares. */
function Growth({ heroId, owned, shield }: { heroId: HeroId; owned: OwnedHero; shield: number }) {
  const go = useNav((s) => s.go);
  const dust = useMeta((s) => s.save.dust);
  const block = useMeta((s) => ascendBlock(s.save, heroId));
  const [burst, setBurst] = useState(0);
  const cap = levelCap(owned.ascension);
  const atCap = owned.level >= cap;
  const need = xpToNext(owned.level);
  const next = ASCENSIONS[owned.ascension];

  return (
    <div className="mt-3 space-y-2">
      <div className="rounded-2xl bg-ink-950/55 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-bold tracking-widest text-dim uppercase">Nível</span>
          <span className="text-xs text-dim tabular-nums">{atCap ? "no teto desta Ascensão" : `${owned.xp}/${need} XP`}</span>
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-extrabold tabular-nums">{owned.level}</span>
          <span className="text-sm font-semibold text-dim">/ {cap}</span>
          {shield > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-cyan">
              <Shield size={12} /> entra com {shield} de escudo
            </span>
          )}
        </div>
        <Bar value={atCap ? 1 : owned.xp} max={atCap ? 1 : need} color={atCap ? "linear-gradient(90deg,#a78bfa,#f5c04a)" : "#f5c04a"} className="mt-1" />
        <p className="mt-1.5 text-xs text-dim">Vença lutas na Expedição ou nas Nebulosas para ganhar experiência. Cada nível dá HP; os níveis 10, 20, 30 e 40 dão +1 de ataque.</p>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-ink-950/55 p-3">
        <motion.div
          key={burst}
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-violet/0 via-gold/30 to-violet/0"
          initial={{ x: "-100%", opacity: burst ? 1 : 0 }}
          animate={{ x: "100%", opacity: 0 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
        />
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-bold tracking-widest text-dim uppercase">Ascensão Estelar</span>
          <span className="text-base tracking-[0.2em]" aria-label={`Ascensão ${owned.ascension} de ${MAX_ASCENSION}`}>
            {ASCENSIONS.map((a) => (
              <span key={a.level} className={a.level <= owned.ascension ? "text-gold [text-shadow:0_0_8px_#f5c04a]" : "text-star/20"}>
                ✦
              </span>
            ))}
          </span>
        </div>
        <ol className="mt-1.5 space-y-1">
          {ASCENSIONS.map((a) => {
            const lit = a.level <= owned.ascension;
            return (
              <li key={a.level} className={`flex items-baseline gap-2 text-xs ${lit ? "text-star" : "text-dim"}`}>
                <span className={`w-4 shrink-0 font-extrabold ${lit ? "text-gold" : "text-faint"}`}>{"I".repeat(a.level)}</span>
                <span className="min-w-0 flex-1">
                  <strong className={lit ? "text-gold-soft" : "text-star/70"}>{a.name}:</strong> {a.desc} <span className="opacity-70">Teto Nv {a.cap}.</span>
                </span>
              </li>
            );
          })}
        </ol>
        {next ? (
          <>
            <Button
              variant={block === null ? "violet" : "glass"}
              className="mt-2.5 w-full"
              sound={null}
              disabled={block !== null}
              onClick={() => {
                ascendHero(heroId);
                setBurst((n) => n + 1);
                sfx("reveal5");
                haptic(5);
              }}
            >
              Ascender a {next.name} · <Dust value={next.cost} />
            </Button>
            <p className="mt-1.5 text-xs text-dim">
              {block === "level" && `Chegue ao Nv ${cap} para ascender.`}
              {block === "dust" && (
                <>
                  Você tem <Dust value={dust} />.{" "}
                  <button type="button" className="font-semibold text-violet underline underline-offset-2" onClick={() => go("nebulae")}>
                    Junte Poeira nas Nebulosas
                  </button>
                  .
                </>
              )}
              {block === null && "Pronto: a Ascensão abre o próximo teto de nível."}
            </p>
          </>
        ) : (
          <p className="mt-2 text-xs font-semibold text-gold-soft">Ascensão completa: brilho máximo.</p>
        )}
      </div>
    </div>
  );
}
