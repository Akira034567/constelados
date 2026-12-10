import { Footprints, Heart, Lock, Shield, Swords, Telescope, Zap, ZoomIn, ZoomOut } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNav } from "../app/nav";
import { ascendBlock } from "../game/core/progression";
import type { OwnedHero } from "../game/core/save";
import { AWAKENINGS, statText, ultCostFor } from "../game/data/awakenings";
import { CURRENT_BANNER } from "../game/data/banners";
import { CLASS_LABEL, FAMILY_LABEL, HEROES, heroStats, MAGNITUDE, MAX_AWAKENING, RARITY_LABEL, type AbilityText, type HeroId } from "../game/data/heroes";
import { ASCENSIONS, levelCap, MAX_ASCENSION, xpToNext } from "../game/data/progression";
import { clampHeroZoom, heroSpin, MAX_HERO_ZOOM } from "../game/render/heroSpin";
import { ascendHero, useMeta } from "../store/meta";
import { Bar, CLASS_ICON, Dust, RARITY_COLOR, Stars, UltStars } from "../ui/bits";
import { Button } from "../ui/Button";
import { ConstellationArt } from "../ui/ConstellationArt";
import { haptic, sfx } from "../ui/feedback";
import { TopBar } from "../ui/TopBar";

type Tab = "skills" | "growth" | "awaken";
const TABS: { id: Tab; label: string }[] = [
  { id: "skills", label: "Habilidades" },
  { id: "growth", label: "Crescimento" },
  { id: "awaken", label: "Despertares" },
];

const KIND_STYLE: Record<string, { label: string; color: string; icon: typeof Swords }> = {
  skill: { label: "Habilidade", color: "#7fe3f0", icon: Swords },
  passive: { label: "Passiva", color: "#a993ff", icon: Shield },
  ult: { label: "Ultimate", color: "#edc56b", icon: Zap },
};

function Ability({ kind, ability, ult }: { kind: "skill" | "passive" | "ult"; ability: AbilityText; ult?: number }) {
  const style = KIND_STYLE[kind]!;
  const Icon = style.icon;
  return (
    <div className="well relative overflow-hidden rounded-[18px] p-3.5 pl-4">
      <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full" style={{ background: style.color, boxShadow: `0 0 10px ${style.color}` }} />
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] uppercase" style={{ color: style.color }}>
          <Icon size={12} /> {style.label}
        </span>
        {ult !== undefined && (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-dim">
            <UltStars charge={ult} cost={ult} size={10} /> {ult} cargas
          </span>
        )}
      </div>
      <div className="display mt-1 text-[18px] leading-tight text-star">{ability.name}</div>
      <p className="mt-1 text-[13px] leading-snug text-dim">{ability.desc}</p>
    </div>
  );
}

/**
 * A área livre acima da ficha, por cima da miniatura 3D: arrastar gira, pinçar (ou a roda do mouse)
 * aproxima, toque duplo alterna entre o corpo inteiro e o rosto. Os botões + e − fazem o mesmo para
 * quem não pode pinçar.
 */
function Stage3DArea({ heroId }: { heroId: HeroId }) {
  const area = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; t: number } | null>(null);
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const tap = useRef<{ x: number; y: number; t: number; moved: boolean; last: number }>({ x: 0, y: 0, t: 0, moved: false, last: 0 });
  const [zoom, setZoomShown] = useState(1);

  const setZoom = (z: number) => {
    const next = clampHeroZoom(z);
    // Saindo do corpo inteiro: a miniatura para de girar e se vira de frente.
    if (heroSpin.zoom <= 1.05 && next > 1.05) {
      heroSpin.faceFront = true;
      heroSpin.velocity = 0;
    }
    heroSpin.zoom = next;
    setZoomShown(Math.round(heroSpin.zoom * 10) / 10);
  };

  // Cada herói abre de corpo inteiro; sair da ficha também desfaz o zoom.
  useEffect(() => {
    setZoom(1);
    return () => {
      heroSpin.zoom = 1;
      heroSpin.pinching = false;
      heroSpin.faceFront = false;
    };
  }, [heroId]);

  // Onde fica o meio da área livre: a cena centraliza o rosto ali ao aproximar.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => {
      const frame = el.closest(".app-frame")?.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (frame && frame.height > 0 && r.height > 0) heroSpin.freeCenter = ((r.top + r.bottom) / 2 - frame.top) / frame.height;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const timer = setTimeout(measure, 400);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const release = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) {
      pinch.current = null;
      heroSpin.pinching = false;
    }
    const rest = [...pointers.current.values()][0];
    if (rest) {
      // Sobrou um dedo depois da pinça: volta a girar dali, sem pulo.
      drag.current = { x: rest.x, t: performance.now() };
      return;
    }
    drag.current = null;
    heroSpin.dragging = false;
    // Toque duplo: corpo inteiro ↔ rosto. Conta do soltar do primeiro ao apertar do segundo.
    const now = performance.now();
    if (e.type === "pointerup" && !tap.current.moved && now - tap.current.t < 300) {
      if (tap.current.t - tap.current.last < 300) {
        setZoom(heroSpin.zoom > 1.4 ? 1 : 2.4);
        tap.current.last = 0;
      } else tap.current.last = now;
    }
  };

  return (
    <div
      ref={area}
      className="interactive relative min-h-0 flex-1 touch-none"
      aria-label="Miniatura 3D: arraste para girar, pince para aproximar"
      onPointerDown={(e) => {
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        e.currentTarget.setPointerCapture(e.pointerId);
        heroSpin.dragging = true;
        if (pointers.current.size === 1) {
          drag.current = { x: e.clientX, t: performance.now() };
          tap.current = { ...tap.current, x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
        } else {
          // Segundo dedo: começa a pinça e para de girar.
          drag.current = null;
          tap.current.moved = true;
          pinch.current = { dist: Math.max(1, spread()), zoom: heroSpin.zoom };
          heroSpin.pinching = true;
          heroSpin.velocity = 0;
        }
      }}
      onPointerMove={(e) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > 8) tap.current.moved = true;
        if (pinch.current) {
          setZoom(pinch.current.zoom * (spread() / pinch.current.dist));
          return;
        }
        if (!drag.current) return;
        const dx = e.clientX - drag.current.x;
        const dt = Math.max(1, performance.now() - drag.current.t);
        if (dx !== 0) heroSpin.faceFront = false;
        heroSpin.angle += dx * 0.012;
        heroSpin.velocity = ((dx * 0.012) / dt) * 1000;
        drag.current = { x: e.clientX, t: performance.now() };
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onWheel={(e) => setZoom(heroSpin.zoom * Math.exp(-e.deltaY * 0.0015))}
    >
      <div className="absolute right-3 bottom-3 flex flex-col gap-2" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          aria-label="Aproximar"
          disabled={zoom >= MAX_HERO_ZOOM}
          onClick={() => {
            haptic("tap");
            setZoom(heroSpin.zoom + 0.7);
          }}
          className="glass grid size-11 place-items-center rounded-full text-star transition-opacity disabled:opacity-35"
        >
          <ZoomIn size={18} />
        </button>
        <button
          type="button"
          aria-label="Afastar"
          disabled={zoom <= 1}
          onClick={() => {
            haptic("tap");
            setZoom(heroSpin.zoom - 0.7);
          }}
          className="glass grid size-11 place-items-center rounded-full text-star transition-opacity disabled:opacity-35"
        >
          <ZoomOut size={18} />
        </button>
      </div>
    </div>
  );
}

export function HeroDetail() {
  const heroId = useNav((s) => s.heroId);
  const owned = useMeta((s) => (heroId ? s.save.roster[heroId] : undefined));
  const [tab, setTab] = useState<Tab>("skills");
  if (!heroId) return null;
  const def = HEROES[heroId];
  const awakening = owned?.awakening ?? 0;
  const stats = heroStats(heroId, awakening, owned?.level ?? 1, owned?.ascension ?? 0);
  const Icon = CLASS_ICON[def.cls];
  const inBanner = CURRENT_BANNER.featured6.includes(heroId) || CURRENT_BANNER.featured5.includes(heroId);
  const ultCost = def.ult ? ultCostFor(heroId, awakening) : 0;
  const rarityColor = RARITY_COLOR[def.rarity];

  return (
    <>
      <TopBar back currencies={false} />
      <Stage3DArea heroId={heroId} />
      <section className="glass interactive no-scrollbar safe-bottom max-h-[56%] overflow-y-auto rounded-t-[30px] !border-b-0 px-5 pt-4">
        {/* Cabeçalho: raridade, nome, título. */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Stars rarity={def.rarity} size={12} />
              <span className={`text-[10px] font-bold tracking-[0.18em] uppercase ${def.rarity === 6 ? "holo-text" : ""}`} style={def.rarity === 6 ? undefined : { color: rarityColor }}>
                {RARITY_LABEL[def.rarity]}
              </span>
            </div>
            <h2 className={`display mt-1 text-[36px] leading-[1.05] ${def.rarity === 6 ? "holo-text" : "text-star"}`}>{def.name}</h2>
            <p className="font-lore text-[18px] leading-tight text-dim italic">{def.title}</p>
          </div>
          <div className="mt-1 size-[74px] shrink-0 opacity-90">
            <ConstellationArt heroId={heroId} lit={awakening} transparent className="size-full" />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px] font-semibold">
          <span className="well inline-flex items-center gap-1.5 rounded-full px-2.5 py-1">
            <Icon size={13} className="text-dim" /> {CLASS_LABEL[def.cls]}
          </span>
          <span className="well rounded-full px-2.5 py-1">{FAMILY_LABEL[def.family]}</span>
          <span className="well rounded-full px-2.5 py-1 text-dim">
            Magnitude <span className="text-star">{MAGNITUDE[def.rarity]}</span>
          </span>
          {!owned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet/15 px-2.5 py-1 text-violet ring-1 ring-violet/30">
              <Lock size={11} /> Não despertado{inBanner ? " · no banner" : ""}
            </span>
          )}
        </div>

        {/* Números de combate. */}
        <div className={`mt-3 grid gap-2 ${def.ult ? "grid-cols-4" : "grid-cols-3"}`}>
          {[
            { icon: Heart, label: "HP", value: stats.hp, color: "#63e6c3" },
            { icon: Swords, label: "Ataque", value: stats.atk, color: "#ff8a9c" },
            { icon: Footprints, label: "Movim.", value: stats.move, color: "#6ad5ff" },
          ].map(({ icon: StatIcon, label, value, color }) => (
            <div key={label} className="well rounded-[16px] py-2 text-center">
              <StatIcon size={14} className="mx-auto" style={{ color }} />
              <div className="mt-0.5 text-[22px] leading-none font-extrabold tabular-nums">{value}</div>
              <div className="mt-1 text-[9.5px] font-bold tracking-[0.14em] text-dim uppercase">{label}</div>
            </div>
          ))}
          {def.ult && (
            <div className="well flex flex-col items-center justify-center rounded-[16px] py-2 text-center">
              <UltStars charge={ultCost} cost={ultCost} size={10} className="h-[14px]" />
              <div className="mt-0.5 text-[22px] leading-none font-extrabold text-gold-soft tabular-nums">{ultCost}</div>
              <div className="mt-1 text-[9.5px] font-bold tracking-[0.14em] text-dim uppercase">Ultimate</div>
            </div>
          )}
        </div>

        {/* Abas: mantém a ficha curta, cada assunto no seu lugar. */}
        <div className="well sticky top-0 z-10 mt-4 grid grid-cols-3 rounded-full p-1 backdrop-blur-md" role="tablist">
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  haptic("tap");
                  sfx("tap");
                  setTab(t.id);
                }}
                className={`relative h-9 rounded-full text-[12.5px] font-bold transition-colors ${on ? "text-ink-950" : "text-dim"}`}
              >
                {on && <motion.span layoutId="ficha-tab" className="btn-gold absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 520, damping: 38 }} />}
                <span className="relative">{t.label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className="mt-3 pb-4">
            {tab === "skills" && (
              <div className="space-y-2">
                <Ability kind="skill" ability={def.skill} />
                {def.passive && <Ability kind="passive" ability={def.passive} />}
                {def.ult && <Ability kind="ult" ability={def.ult} ult={ultCost} />}
                <figure className="pt-3 text-center">
                  <div className="mx-auto mb-2 flex max-w-[180px] items-center gap-2">
                    <span className="rule flex-1" />
                    <span className="text-[9px] text-gold/70">✦</span>
                    <span className="rule flex-1" />
                  </div>
                  <blockquote className="font-lore px-2 text-[17px] leading-snug text-star/80 italic">“{def.lore}”</blockquote>
                </figure>
              </div>
            )}
            {tab === "growth" && (owned ? <Growth heroId={heroId} owned={owned} shield={stats.shield} /> : <Locked inBanner={inBanner} />)}
            {tab === "awaken" && <Awakenings heroId={heroId} awakening={awakening} />}
          </motion.div>
        </AnimatePresence>
      </section>
    </>
  );
}

/** Ainda não despertado: o caminho para tê-lo. */
function Locked({ inBanner }: { inBanner: boolean }) {
  const go = useNav((s) => s.go);
  return (
    <div className="well rounded-[18px] p-4 text-center">
      <Telescope size={22} className="mx-auto text-gold" />
      <p className="mt-2 text-sm text-dim">
        Esta constelação ainda dorme. Desperte-a no Observatório{inBanner ? ": ela está no banner atual, com chance aumentada." : "."}
      </p>
      <Button variant="gold" className="mt-3 w-full" onClick={() => go("observatory")}>
        Ir ao Observatório
      </Button>
    </div>
  );
}

/** Os seis Despertares: a constelação com as estrelas acesas e, nas ★5 e ★6, o poder de cada uma. */
function Awakenings({ heroId, awakening }: { heroId: HeroId; awakening: number }) {
  const nodes = AWAKENINGS[heroId];
  const special = nodes[0]!.special;
  return (
    <div>
      <div className="well flex items-center gap-3 rounded-[18px] p-3">
        <div className="size-[96px] shrink-0">
          <ConstellationArt heroId={heroId} lit={awakening} className="size-full rounded-[14px]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] leading-none font-bold text-gold-soft tabular-nums">{awakening}</span>
            <span className="text-sm text-dim">/ {MAX_AWAKENING} estrelas acesas</span>
          </div>
          <div className="mt-2 flex gap-1.5">
            {Array.from({ length: MAX_AWAKENING }, (_, i) => (
              <span key={i} className={`h-1.5 flex-1 rounded-full ${i < awakening ? "bg-gold shadow-[0_0_8px_#edc56b]" : "bg-star/10"}`} />
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-snug text-dim">Cada cópia repetida acende uma estrela: +1 HP; a 3ª e a 6ª dão +1 de ataque.</p>
        </div>
      </div>
      {special ? (
        <ol className="mt-2 space-y-1.5">
          {nodes.map((node) => {
            const lit = node.level <= awakening;
            return (
              <li key={node.level} className={`flex gap-3 rounded-[16px] p-3 ${lit ? "bg-gold/[0.07] ring-1 ring-gold/30" : "well"}`}>
                <span
                  className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-extrabold ${
                    lit ? "bg-gold text-ink-950 shadow-[0_0_12px_rgba(237,197,107,0.6)]" : "bg-star/8 text-faint ring-1 ring-star/10"
                  }`}
                >
                  {node.level}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`display text-[15.5px] leading-tight ${lit ? "text-gold-soft" : "text-star/75"}`}>{node.name}</span>
                    <span className="shrink-0 text-[9.5px] font-bold tracking-[0.14em] text-dim uppercase">{node.star ?? "a coroa inteira"}</span>
                  </span>
                  <span className={`mt-0.5 block text-[12.5px] leading-snug ${lit ? "text-star/85" : "text-dim"}`}>
                    {node.desc} <span className="text-faint">· {statText(node.level)}</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-2 px-1 text-[12px] text-faint">Nas Supergigantes (★5) e Novas (★6), cada estrela também é um poder.</p>
      )}
    </div>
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
    <div className="space-y-2">
      <div className="well rounded-[18px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="label">Nível</span>
          <span className="text-[11.5px] text-dim tabular-nums">{atCap ? "no teto desta Ascensão" : `${owned.xp} / ${need} XP`}</span>
        </div>
        <div className="mt-0.5 flex items-baseline gap-1">
          <span className="text-[30px] leading-none font-bold tabular-nums">{owned.level}</span>
          <span className="text-sm font-semibold text-faint">/ {cap}</span>
          {shield > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-semibold text-cyan">
              <Shield size={12} /> entra com {shield} de escudo
            </span>
          )}
        </div>
        <Bar value={atCap ? 1 : owned.xp} max={atCap ? 1 : need} color={atCap ? "linear-gradient(90deg,#a993ff,#edc56b)" : "linear-gradient(90deg,#c9963d,#fbe5a8)"} className="mt-2 !h-2" />
        <p className="mt-2 text-[12px] leading-snug text-dim">Vença na Expedição ou nas Nebulosas. Cada nível dá HP; os níveis 10, 20, 30 e 40 dão +1 de ataque.</p>
      </div>

      <div className="well relative overflow-hidden rounded-[18px] p-3.5">
        <motion.div
          key={burst}
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-violet/0 via-gold/30 to-violet/0"
          initial={{ x: "-100%", opacity: burst ? 1 : 0 }}
          animate={{ x: "100%", opacity: 0 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="label">Ascensão Estelar</span>
          <span className="text-[15px] tracking-[0.25em]" aria-label={`Ascensão ${owned.ascension} de ${MAX_ASCENSION}`}>
            {ASCENSIONS.map((a) => (
              <span key={a.level} className={a.level <= owned.ascension ? "text-gold [text-shadow:0_0_8px_#edc56b]" : "text-star/20"}>
                ✦
              </span>
            ))}
          </span>
        </div>
        <ol className="mt-2 space-y-1.5">
          {ASCENSIONS.map((a) => {
            const lit = a.level <= owned.ascension;
            const nextOne = a.level === owned.ascension + 1;
            return (
              <li key={a.level} className={`flex items-start gap-2.5 rounded-[12px] px-2 py-1.5 text-[12.5px] ${nextOne ? "bg-star/[0.04]" : ""}`}>
                <span className={`display w-6 shrink-0 pt-px text-center text-[13px] ${lit ? "text-gold" : "text-faint"}`}>{"I".repeat(a.level)}</span>
                <span className={`min-w-0 flex-1 leading-snug ${lit ? "text-star" : "text-dim"}`}>
                  <strong className={`font-semibold ${lit ? "text-gold-soft" : "text-star/75"}`}>{a.name}</strong> · {a.desc} <span className="text-faint">Teto Nv {a.cap}.</span>
                </span>
              </li>
            );
          })}
        </ol>
        {next ? (
          <>
            <Button
              variant={block === null ? "violet" : "glass"}
              className="mt-3 w-full"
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
            <p className="mt-2 text-center text-[12px] text-dim">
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
          <p className="mt-2 text-center text-[12px] font-semibold text-gold-soft">Ascensão completa: brilho máximo.</p>
        )}
      </div>
    </div>
  );
}
