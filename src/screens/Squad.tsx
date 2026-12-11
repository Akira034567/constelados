import { ChevronUp, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DEPLOY } from "../game/core/battle";
import { squadIds, type Squad as Formation } from "../game/core/save";
import { classLabel, FAMILY_BONUS, FAMILY_LABEL, familyCounts, HEROES, HERO_IDS, MAGNITUDE, type HeroId } from "../game/data/heroes";
import { squadBridge } from "../game/render/squadBridge";
import { setSquad, useMeta } from "../store/meta";
import { CLASS_ICON, LevelPill, Stars } from "../ui/bits";
import { haptic, sfx } from "../ui/feedback";
import { HeroCard } from "../ui/HeroCard";
import { heroOrder, nameFilter, SearchField, SortMenu, type SortKey } from "../ui/HeroFilters";
import { Portrait, rarityRing } from "../ui/Portrait";
import { Tip } from "../ui/Tip";
import { TopBar } from "../ui/TopBar";

/** De onde a carta saiu e onde pode cair. */
type Spot = { type: "slot"; slot: number } | { type: "bench" };

interface DragState {
  heroId: HeroId;
  from: Spot;
  x: number;
  y: number;
  over: Spot | null;
}

/** O que está embaixo do dedo: uma vaga, a bandeja ou nada. A carta fantasma não conta (sem eventos). */
function spotAt(x: number, y: number): Spot | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const drop = (el as HTMLElement).dataset?.drop;
    if (!drop) continue;
    if (drop === "bench") return { type: "bench" };
    if (drop.startsWith("slot:")) return { type: "slot", slot: Number(drop.slice(5)) };
  }
  return null;
}

const sameSpot = (a: Spot | null, b: Spot | null) => !!a && !!b && a.type === b.type && (a.type === "bench" || a.slot === (b as { slot: number }).slot);

/**
 * As quatro vagas na ordem em que ficam no tabuleiro, da esquerda para a direita. As das pontas
 * (vagas 3 e 4) ficam uma fileira à frente, mais perto dos inimigos.
 */
const ROW = [...DEPLOY.keys()].sort((a, b) => DEPLOY[a]!.x - DEPLOY[b]!.x);
const FRONT_Y = Math.min(...DEPLOY.map((p) => p.y));
const isFront = (slot: number) => DEPLOY[slot]!.y === FRONT_Y;

/** A ordem da bandeja fica como o jogador deixou ao sair e voltar (a busca não: voltar mostra todos). */
let benchSort: SortKey = "rarity";

/**
 * Mede o vão entre a Formação e a bandeja (em px a partir do topo do canvas) para a cena 3D pôr o
 * time ali. Mede de novo quando qualquer painel muda de tamanho (a dica fecha, a bandeja cresce).
 */
function useStageGap(gap: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = gap.current;
    const frame = el?.closest(".app-frame");
    if (!el || !frame) return;
    let mine: typeof squadBridge.gap = null;
    const measure = () => {
      const f = frame.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      squadBridge.gap = mine = { top: r.top - f.top, bottom: r.bottom - f.top };
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    // O vão pode só mudar de lugar (a dica fecha e a bandeja sobe): observa os vizinhos também.
    for (const child of el.parentElement?.children ?? [el]) observer.observe(child);
    // A tela entra deslizando: mede de novo quando a transição acaba.
    const timers = [250, 600].map((ms) => setTimeout(measure, ms));
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
      // Saindo e voltando depressa, o Esquadrão novo já mediu: só apaga a medida que for desta tela.
      if (squadBridge.gap === mine) squadBridge.gap = null;
    };
  }, [gap]);
}

export function Squad() {
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const [picked, setPicked] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragging = useRef(false);
  /** Depois de soltar, o navegador ainda manda um clique: este o ignora. */
  const swallowClick = useRef(false);
  const members = squadIds(squad);
  const [query, setQueryState] = useState("");
  const [sort, setSortState] = useState(benchSort);
  const setSort = (s: SortKey) => setSortState((benchSort = s));
  const benchBox = useRef<HTMLDivElement>(null);
  /** Altura da bandeja antes da busca: buscando, ela não encolhe (os heróis 3D não pulam a cada letra). */
  const [benchHeight, setBenchHeight] = useState<number | undefined>(undefined);
  const setQuery = (q: string) => {
    if (!query && q) setBenchHeight(benchBox.current?.offsetHeight);
    if (!q) setBenchHeight(undefined);
    setQueryState(q);
  };
  const stageGap = useRef<HTMLDivElement>(null);
  useStageGap(stageGap);
  const owned = HERO_IDS.filter((id) => roster[id]);
  const bench = owned.filter(nameFilter(query)).sort(heroOrder(roster, sort));
  const magnitude = members.reduce((sum, id) => sum + MAGNITUDE[HEROES[id].rarity], 0);
  // Libra conta para as três famílias.
  const families: Map<string, number> = familyCounts(members);

  // No celular, arrastar a carta não pode rolar a página junto.
  useEffect(() => {
    const block = (e: TouchEvent) => {
      if (dragging.current) e.preventDefault();
    };
    document.addEventListener("touchmove", block, { passive: false });
    return () => document.removeEventListener("touchmove", block);
  }, []);

  const commit = (next: Formation, sound: "drop" | "select" = "drop") => {
    setSquad(next);
    setPicked(null);
    haptic("select");
    sfx(sound);
  };

  /** Põe o herói na vaga: troca com quem estiver lá (se ele já está na formação) ou substitui. */
  const place = (heroId: HeroId, slot: number) => {
    const next = [...squad];
    const from = next.indexOf(heroId);
    if (from === slot) return;
    if (from >= 0) [next[from], next[slot]] = [next[slot] ?? null, next[from] ?? null];
    else next[slot] = heroId;
    commit(next);
  };

  /** Tira da formação (a vaga fica vazia). O esquadrão nunca fica sem ninguém. */
  const remove = (heroId: HeroId) => {
    const at = squad.indexOf(heroId);
    if (at < 0) return;
    if (members.length === 1) return sfx("error");
    const next = [...squad];
    next[at] = null;
    commit(next, "select");
  };

  const drop = (heroId: HeroId, from: Spot, to: Spot | null) => {
    if (!to || sameSpot(from, to)) return;
    if (to.type === "slot") return place(heroId, to.slot);
    if (from.type === "slot") remove(heroId);
  };

  /**
   * Começa a seguir o dedo. Mouse e vagas: arrasta depois de alguns pixels. Na bandeja, com o dedo,
   * é preciso segurar um instante (senão é rolagem).
   */
  const press = (e: React.PointerEvent, heroId: HeroId, from: Spot) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    const hold = e.pointerType === "touch" && from.type === "bench";
    let active = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = start;
    const activate = () => {
      active = true;
      dragging.current = true;
      haptic("select");
      sfx("pick");
      setDrag({ heroId, from, x: last.x, y: last.y, over: spotAt(last.x, last.y) });
    };
    const stop = () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      dragging.current = false;
    };
    const move = (ev: PointerEvent) => {
      last = { x: ev.clientX, y: ev.clientY };
      const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
      if (!active) {
        if (hold) {
          if (dist > 10) stop();
          return;
        }
        if (dist < 7) return;
        activate();
      }
      setDrag((d) => (d ? { ...d, x: ev.clientX, y: ev.clientY, over: spotAt(ev.clientX, ev.clientY) } : d));
    };
    const up = (ev: PointerEvent) => {
      stop();
      if (!active) return;
      swallowClick.current = true;
      setTimeout(() => (swallowClick.current = false), 0);
      setDrag(null);
      drop(heroId, from, spotAt(ev.clientX, ev.clientY));
    };
    const cancel = () => {
      stop();
      setDrag(null);
    };
    if (hold) timer = setTimeout(activate, 240);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  /** Toque numa vaga: escolhe, desiste, ou troca com a vaga escolhida antes. */
  const tapSlot = (slot: number) => {
    if (swallowClick.current) return;
    if (picked === null) {
      if (!squad[slot]) return sfx("error");
      setPicked(slot);
      haptic("select");
      sfx("select");
      return;
    }
    if (picked === slot) return setPicked(null);
    const heroId = squad[picked];
    if (heroId) place(heroId, slot);
  };

  /** Toque na carta da bandeja: entra na vaga escolhida (ou na primeira livre), ou sai. */
  const tapBench = (heroId: HeroId) => {
    if (swallowClick.current) return;
    const at = squad.indexOf(heroId);
    if (at >= 0) return remove(heroId);
    const target = picked ?? squad.indexOf(null);
    if (target < 0) {
      sfx("error");
      return;
    }
    place(heroId, target);
  };

  const fromSlot = drag?.from.type === "slot";
  const hint = drag
    ? fromSlot
      ? "Solte noutra vaga para trocar, ou na bandeja para tirar."
      : "Solte numa vaga para escalar."
    : picked !== null
      ? "Toque noutra vaga para trocar as posições."
      : // Parado, sem frase: FRENTE/TRÁS e a dica de primeira visita já dizem o que fazer.
        "";

  return (
    <>
      <TopBar kicker={`${members.length} de 4 vagas`} title="Esquadrão" />
      <div className="panel interactive mx-3 shrink-0 rounded-[26px] px-3 pt-3 pb-3">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="label">Formação</span>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.16em] text-danger/80 uppercase">
            <ChevronUp size={13} strokeWidth={2.4} /> Inimigos
          </span>
        </div>
        {/* As quatro vagas como ficam no tabuleiro: as das pontas um passo à frente. */}
        <div className="grid grid-cols-4 gap-2 pt-4">
          {ROW.map((slot) => (
            <SlotCard
              key={slot}
              slot={slot}
              front={isFront(slot)}
              heroId={squad[slot] ?? null}
              picked={picked === slot}
              lifted={drag?.from.type === "slot" && drag.from.slot === slot}
              target={!!drag && drag.over?.type === "slot" && drag.over.slot === slot && !sameSpot(drag.from, drag.over)}
              armed={!!drag}
              onTap={() => tapSlot(slot)}
              onPress={(e, heroId) => press(e, heroId, { type: "slot", slot })}
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="well shrink-0 rounded-full px-2.5 py-1 text-dim">
            Magnitude <span className="text-star">{magnitude}</span>
          </span>
          {[...families.entries()].map(([family, n]) => (
            <span key={family} className={`shrink-0 rounded-full px-2.5 py-1 ${n >= 2 ? "bg-cyan/12 text-cyan ring-1 ring-cyan/25" : "well text-dim"}`}>
              {n >= 2 ? FAMILY_BONUS[family as keyof typeof FAMILY_BONUS] : `${FAMILY_LABEL[family as keyof typeof FAMILY_LABEL]} ${n}/2`}
            </span>
          ))}
        </div>
        {/* A linha guarda a altura mesmo vazia: o painel não pula no meio do arrasto. */}
        <p className="mt-2 h-[17px] truncate px-1 text-[12px] leading-snug font-semibold text-gold-soft" aria-live="polite">
          {hint}
        </p>
      </div>

      <Tip id="squad" className="mx-3 mt-2 shrink-0">
        Toque num herói da bandeja para escalar, ou arraste até a vaga. Arraste uma vaga para outra para trocar, ou de volta à bandeja para tirar.
      </Tip>

      {/* O esquadrão em 3D aparece aqui no meio, na mesma formação: a câmera encaixa o time neste vão.
          Em tela baixa o vão guarda um mínimo, e quem cede é a bandeja (a lista dela rola). */}
      <div ref={stageGap} className="min-h-[clamp(5rem,14dvh,8.5rem)] flex-1" />

      {/* A linha da busca fica parada; só os heróis rolam (assim o menu da ordem não é cortado). */}
      <div
        ref={benchBox}
        data-drop="bench"
        className={`panel interactive relative flex max-h-[36%] min-h-0 flex-col rounded-t-[28px] !border-b-0 pt-2.5 transition-shadow ${
          fromSlot && drag?.over?.type === "bench" ? "shadow-[inset_0_0_0_2px_rgba(255,95,120,0.6)]" : ""
        }`}
        style={{ minHeight: benchHeight }}
      >
        <div className="mb-2 flex shrink-0 items-center gap-2 px-4">
          <span className="label shrink-0">Seus heróis · {owned.length}</span>
          <SearchField value={query} onChange={setQuery} placeholder="Buscar" compact />
          <SortMenu value={sort} onChange={setSort} up compact />
        </div>
        <AnimatePresence>
          {fromSlot && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-t-[28px] bg-ink-950/70 text-[13px] font-bold text-[#ffb3c1] backdrop-blur-[2px]"
            >
              Solte aqui para tirar do esquadrão
            </motion.div>
          )}
        </AnimatePresence>
        <div className="no-scrollbar min-h-0 overflow-y-auto px-4 pb-28">
          <div className="grid grid-cols-4 gap-2">
            {bench.map((id) => {
              const slot = squad.indexOf(id);
              return (
                <div
                  key={id}
                  onPointerDown={(e) => press(e, id, { type: "bench" })}
                  className={`relative transition-opacity ${drag?.heroId === id && drag.from.type === "bench" ? "opacity-30" : ""}`}
                  style={{ touchAction: "pan-y" }}
                >
                  <HeroCard
                    heroId={id}
                    owned
                    awakening={roster[id]?.awakening}
                    level={roster[id]?.level ?? 1}
                    ascension={roster[id]?.ascension}
                    slot={slot >= 0 ? slot : undefined}
                    compact
                    selected={slot >= 0}
                    silent
                    onClick={() => tapBench(id)}
                  />
                </div>
              );
            })}
          </div>
          {bench.length === 0 && <p className="py-6 text-center text-[13px] text-dim">Nenhum herói chamado “{query.trim()}”.</p>}
        </div>
      </div>

      {drag && <Ghost heroId={drag.heroId} x={drag.x} y={drag.y} />}
    </>
  );
}

/** A carta que segue o dedo, por cima de tudo. */
function Ghost({ heroId, x, y }: { heroId: HeroId; x: number; y: number }) {
  const def = HEROES[heroId];
  const host = document.querySelector(".ui-layer") ?? document.body;
  return createPortal(
    <div className="pointer-events-none fixed z-[90]" style={{ left: x, top: y, transform: "translate(-50%, -62%)" }}>
      <motion.div
        initial={{ scale: 0.9, rotate: 0 }}
        animate={{ scale: 1.08, rotate: -4 }}
        className="w-[76px] rounded-[16px] p-[2px] shadow-[0_18px_40px_rgba(0,0,0,0.6)]"
        style={rarityRing(def.rarity)}
      >
        <Portrait heroId={heroId} framing="bust" className="aspect-[3/4] w-full rounded-[14px]" />
      </motion.div>
    </div>,
    host,
  );
}

interface SlotProps {
  slot: number;
  front: boolean;
  heroId: HeroId | null;
  picked: boolean;
  /** A carta desta vaga está sendo arrastada. */
  lifted: boolean;
  /** O dedo está em cima desta vaga com uma carta. */
  target: boolean;
  /** Alguma carta está sendo arrastada (as vagas acendem como destino). */
  armed: boolean;
  onTap(): void;
  onPress(e: React.PointerEvent, heroId: HeroId): void;
}

/** Uma vaga da formação, em pé como uma carta. */
function SlotCard({ slot, front, heroId, picked, lifted, target, armed, onTap, onPress }: SlotProps) {
  const owned = useMeta((s) => (heroId ? s.save.roster[heroId] : undefined));
  const def = heroId ? HEROES[heroId] : null;
  const Icon = def ? CLASS_ICON[def.cls] : null;
  return (
    <div className={`flex flex-col items-center gap-1.5 transition-transform duration-300 ${front ? "-translate-y-3" : ""}`}>
      <motion.button
        type="button"
        data-drop={`slot:${slot}`}
        whileTap={{ scale: 0.96 }}
        animate={{ scale: target ? 1.06 : 1 }}
        onPointerDown={(e) => heroId && onPress(e, heroId)}
        onClick={onTap}
        className={`relative aspect-[3/4] w-full touch-none rounded-[16px] p-[1.5px] ${def ? "" : "bg-gold/25"} ${
          picked || target ? "shadow-[0_0_0_2px_#05070f,0_0_0_3.5px_#edc56b,0_0_20px_rgba(237,197,107,0.55)]" : ""
        }`}
        style={def ? rarityRing(def.rarity) : undefined}
        aria-label={def ? `Vaga ${slot + 1}: ${def.name}${picked ? " (escolhida para trocar)" : ""}` : `Vaga ${slot + 1} livre`}
        aria-pressed={picked}
      >
        <span className={`relative block size-full overflow-hidden rounded-[14.5px] ${def ? "" : "bg-ink-900/90"} ${lifted ? "opacity-30" : ""}`}>
          {heroId && def && Icon ? (
            <>
              <Portrait heroId={heroId} framing="bust" className="pointer-events-none !absolute inset-0" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-ink-950 via-ink-950/80 to-transparent" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-1 pb-1.5">
                <span className="display block w-full truncate text-center text-[12px] leading-tight">{def.name}</span>
                <span className="mt-0.5 flex items-center gap-1">
                  <Stars rarity={def.rarity} size={6.5} />
                </span>
              </span>
              {owned && <LevelPill level={owned.level} ascension={owned.ascension} compact className="pointer-events-none absolute top-1.5 right-1.5 !bg-ink-950/80 ring-1 ring-star/10" />}
              <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full bg-ink-950/75 ring-1 ring-star/10" title={classLabel(def)}>
                <Icon size={10} className="text-star/90" />
              </span>
            </>
          ) : (
            <span className={`pointer-events-none flex size-full flex-col items-center justify-center gap-1 border border-dashed ${armed ? "border-gold/70" : "border-gold/30"} rounded-[14.5px]`}>
              <Plus size={18} className="text-gold/70" />
              <span className="text-[10px] font-bold tracking-[0.14em] text-gold/60 uppercase">Vaga {slot + 1}</span>
            </span>
          )}
        </span>
        {def && (
          <span className="pointer-events-none absolute -bottom-1.5 left-1/2 grid size-[18px] -translate-x-1/2 place-items-center rounded-full bg-gold text-[10px] font-extrabold text-ink-950 shadow-[0_0_8px_rgba(237,197,107,0.5)]">
            {slot + 1}
          </span>
        )}
      </motion.button>
      <span className={`text-[9.5px] font-bold tracking-[0.16em] uppercase ${front ? "text-danger/70" : "text-faint"}`}>{front ? "Frente" : "Trás"}</span>
    </div>
  );
}
