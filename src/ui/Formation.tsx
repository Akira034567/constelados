import { ChevronUp, Pencil, Plus, Swords } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { DEPLOY } from "../game/core/battle";
import { padSquad, squadIds, squadMembers, TEAM_COUNT, type Squad } from "../game/core/save";
import { FAMILY_BONUS, FAMILY_LABEL, familyCounts, HEROES, HERO_IDS, MAGNITUDE, type HeroId } from "../game/data/heroes";
import { setTeam, useMeta } from "../store/meta";
import { FAMILY_COLOR, FAMILY_ICON, HeroTags, LevelPill, Stars } from "./bits";
import { Button } from "./Button";
import { haptic, sfx } from "./feedback";
import { HeroCard } from "./HeroCard";
import { heroOrder, nameFilter, SearchField, SortMenu, type SortKey } from "./HeroFilters";
import { Portrait, rarityRing } from "./Portrait";
import { Sheet } from "./Sheet";

// O menu de formação de antes de cada luta: até TEAM_COUNT times montados, um deles o da vez. Toda
// troca já fica salva (`setTeam`), e o time mexido por último é o que entra na próxima luta.

/**
 * As quatro vagas na ordem em que ficam no tabuleiro, da esquerda para a direita. As das pontas
 * (vagas 3 e 4) ficam uma fileira à frente, mais perto dos inimigos.
 */
const ROW = [...DEPLOY.keys()].sort((a, b) => DEPLOY[a]!.x - DEPLOY[b]!.x);
const FRONT_Y = Math.min(...DEPLOY.map((p) => p.y));
const isFront = (slot: number) => DEPLOY[slot]!.y === FRONT_Y;

/** A ordem da lista fica como o jogador deixou, entre uma abertura e outra (a busca não). */
let rosterSort: SortKey = "rarity";

const teamLabel = (i: number) => `Time ${i + 1}`;

/** Nível médio da formação (o que a prévia compara com o nível dos inimigos). */
function averageLevel(squad: Squad, roster: ReturnType<typeof useMeta.getState>["save"]["roster"]): number {
  const members = squadMembers(squad);
  return Math.round(members.reduce((sum, m) => sum + (roster[m.heroId]?.level ?? 1), 0) / Math.max(1, members.length));
}

/** Dificuldade pela diferença de nível (inimigos − time). */
function difficulty(gap: number): { label: string; className: string } {
  if (gap > 4) return { label: "Muito difícil: evolua com Elixires", className: "text-danger" };
  if (gap > 1) return { label: "Desafiador", className: "text-gold-soft" };
  return { label: "Equilibrado", className: "text-heal" };
}

// ------------------------------------------------------------------ peças

/** As abas dos times: o número e quatro pontinhos, acesos onde há herói. */
function TeamTabs({ view, onPick }: { view: number; onPick(i: number): void }) {
  const teams = useMeta((s) => s.save.teams);
  return (
    <div role="tablist" aria-label="Times" className="grid grid-cols-5 gap-1.5">
      {Array.from({ length: TEAM_COUNT }, (_, i) => {
        const ids = squadIds(teams[i] ?? []);
        const on = i === view;
        return (
          <motion.button
            key={i}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${teamLabel(i)}${ids.length ? `: ${ids.map((id) => HEROES[id].name).join(", ")}` : ", vazio"}`}
            whileTap={{ scale: 0.94 }}
            onClick={() => onPick(i)}
            className={`flex h-10 flex-col items-center justify-center gap-[3px] rounded-[14px] ${on ? "btn-gold text-[#241703]" : "well text-dim"}`}
          >
            <span className="text-[12.5px] leading-none font-extrabold">{i + 1}</span>
            <span className="flex gap-[2px]" aria-hidden="true">
              {(teams[i] ?? padSquad([])).map((id, slot) => (
                <span key={slot} className={`size-[4px] rounded-full ${id ? (on ? "bg-[#241703]" : "bg-gold") : on ? "bg-[#241703]/25" : "bg-star/15"}`} />
              ))}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

/** Magnitude e as famílias do time: a que já tem 2 acende com o bônus; as outras mostram quanto falta. */
function Synergy({ squad, magnitude = true, className = "" }: { squad: Squad; magnitude?: boolean; className?: string }) {
  const members = squadIds(squad);
  const families = familyCounts(members);
  const total = members.reduce((sum, id) => sum + MAGNITUDE[HEROES[id].rarity], 0);
  if (!magnitude && families.size === 0) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-[11px] font-semibold ${className}`}>
      {magnitude && (
        <span className="well shrink-0 rounded-full px-2.5 py-1 text-dim">
          Magnitude <span className="text-star">{total}</span>
        </span>
      )}
      {[...families.entries()].map(([family, n]) => {
        const Icon = FAMILY_ICON[family];
        const color = FAMILY_COLOR[family];
        const on = n >= 2;
        return (
          <span
            key={family}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 ${on ? "" : "well text-dim"}`}
            style={on ? { color, background: `${color}1c`, boxShadow: `inset 0 0 0 1px ${color}55` } : undefined}
          >
            <Icon size={11} style={{ color }} strokeWidth={2.2} />
            {on ? FAMILY_BONUS[family] : `${FAMILY_LABEL[family]} ${n}/2`}
          </span>
        );
      })}
    </div>
  );
}

/** Uma vaga do time, em pé como uma carta: retrato, tipo e associação, nível, nome e estrelas. */
function SlotCard({ slot, heroId, picked, onTap }: { slot: number; heroId: HeroId | null; picked: boolean; onTap(): void }) {
  const owned = useMeta((s) => (heroId ? s.save.roster[heroId] : undefined));
  const def = heroId ? HEROES[heroId] : null;
  const front = isFront(slot);
  return (
    <div className={`flex flex-col items-center gap-1.5 transition-transform duration-300 ${front ? "-translate-y-2.5" : ""}`}>
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={onTap}
        className={`relative aspect-[3/4] w-full rounded-[16px] p-[1.5px] ${def ? "" : "bg-gold/25"} ${
          picked ? "shadow-[0_0_0_2px_#05070f,0_0_0_3.5px_#edc56b,0_0_20px_rgba(237,197,107,0.55)]" : ""
        }`}
        style={def ? rarityRing(def.rarity) : undefined}
        aria-label={def ? `Vaga ${slot + 1}: ${def.name}${picked ? " (escolhida para trocar)" : ""}` : `Vaga ${slot + 1} livre`}
        aria-pressed={picked}
      >
        <span className={`relative block size-full overflow-hidden rounded-[14.5px] ${def ? "" : "bg-ink-900/90"}`}>
          {heroId && def ? (
            <>
              <Portrait heroId={heroId} framing="bust" className="pointer-events-none !absolute inset-0" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-ink-950 via-ink-950/80 to-transparent" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-1 pb-1.5">
                <span className="display block w-full truncate text-center text-[12px] leading-tight">{def.name}</span>
                <Stars rarity={def.rarity} size={6.5} className="mt-0.5" />
              </span>
              <HeroTags heroId={heroId} size={8.5} className="pointer-events-none absolute top-1 left-1" />
              {owned && <LevelPill level={owned.level} ascension={owned.ascension} compact className="pointer-events-none absolute right-1 bottom-[34%] !bg-ink-950/80 ring-1 ring-star/10" />}
            </>
          ) : (
            <span className="pointer-events-none flex size-full flex-col items-center justify-center gap-1 rounded-[14.5px] border border-dashed border-gold/30">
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

// ------------------------------------------------------------------ o menu

interface SheetProps {
  open: boolean;
  onClose(): void;
  /** O nome da luta, em cima ("Nebulosa da Lagoa"). Sem ele, "Formação". */
  title?: string;
  /** O time que abre na tela (um vazio, tocado no resumo). Sem ele, o da vez. */
  initialView?: number;
  /** Com ele, o botão do pé é o de lutar (com `fightLabel`); sem ele, "Pronto". */
  onFight?(): void;
  fightLabel?: string;
  /** Por que não dá para lutar agora (outra luta em andamento). */
  blocked?: string;
}

/**
 * O menu de formação: as abas dos times, as quatro vagas como ficam no tabuleiro, a sinergia e os
 * heróis do jogador com tipo e associação. Toque num herói da lista para escalar (na vaga escolhida
 * ou na primeira livre) ou tirar; toque em duas vagas para trocar as posições.
 */
export function FormationSheet({ open, onClose, title, initialView, onFight, fightLabel = "Lutar", blocked }: SheetProps) {
  const teams = useMeta((s) => s.save.teams);
  const roster = useMeta((s) => s.save.roster);
  const [view, setView] = useState(() => useMeta.getState().save.team);
  const [picked, setPicked] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSortState] = useState(rosterSort);
  const setSort = (s: SortKey) => setSortState((rosterSort = s));

  // Cada abertura começa no time da vez (ou no que foi tocado), sem vaga escolhida nem busca.
  useEffect(() => {
    if (!open) return;
    setView(initialView ?? useMeta.getState().save.team);
    setPicked(null);
    setQuery("");
  }, [open, initialView]);

  const formation = teams[view] ?? padSquad([]);
  const members = squadIds(formation);
  const owned = HERO_IDS.filter((id) => roster[id]);
  const list = owned.filter(nameFilter(query)).sort(heroOrder(roster, sort));

  /** Grava o time (e o escolhe, se tiver alguém). O time da vez nunca fica vazio. */
  const commit = (next: Squad, sound: "drop" | "select" = "drop") => {
    if (squadIds(next).length === 0) return sfx("error");
    setTeam(view, next);
    setPicked(null);
    haptic("select");
    sfx(sound);
  };

  /** Põe o herói na vaga: troca com quem estiver lá (se ele já está no time) ou substitui. */
  const place = (heroId: HeroId, slot: number) => {
    const next = [...formation];
    const from = next.indexOf(heroId);
    if (from === slot) return;
    if (from >= 0) [next[from], next[slot]] = [next[slot] ?? null, next[from] ?? null];
    else next[slot] = heroId;
    commit(next);
  };

  const remove = (heroId: HeroId) => {
    const at = formation.indexOf(heroId);
    if (at < 0) return;
    const next = [...formation];
    next[at] = null;
    commit(next, "select");
  };

  /** Toque numa vaga: escolhe, desiste, ou troca com a vaga escolhida antes. */
  const tapSlot = (slot: number) => {
    if (picked === null) {
      if (!formation[slot]) return sfx("error");
      setPicked(slot);
      haptic("select");
      sfx("select");
      return;
    }
    if (picked === slot) return setPicked(null);
    const heroId = formation[picked];
    if (heroId) place(heroId, slot);
  };

  /** Toque num herói da lista: entra na vaga escolhida (ou na primeira livre), ou sai do time. */
  const tapHero = (heroId: HeroId) => {
    if (formation.includes(heroId)) return remove(heroId);
    const target = picked ?? formation.indexOf(null);
    if (target < 0) return sfx("error");
    place(heroId, target);
  };

  /** Troca de aba: um time montado já vira o da vez; um vazio só abre para montar. */
  const pickTab = (i: number) => {
    if (i === view) return;
    haptic("tap");
    sfx("tab");
    setView(i);
    setPicked(null);
    const t = teams[i];
    if (t && squadIds(t).length > 0) setTeam(i, t);
  };

  const hint =
    picked !== null
      ? "Toque noutra vaga para trocar as posições."
      : members.length === 0
        ? `${teamLabel(view)} vazio: toque nos heróis para escalar.`
        : "Toque num herói para escalar ou tirar.";

  return (
    <Sheet open={open} onClose={onClose} label="Formação" maxHeight={0.92}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="display min-w-0 truncate text-[22px] leading-tight">{title ?? "Formação"}</h2>
        <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold tracking-[0.16em] text-danger/80 uppercase">
          <ChevronUp size={13} strokeWidth={2.4} /> Inimigos
        </span>
      </div>
      <TeamTabs view={view} onPick={pickTab} />
      {/* As quatro vagas como ficam no tabuleiro: as das pontas um passo à frente. */}
      <div className="mt-1 grid grid-cols-4 gap-2 pt-4">
        {ROW.map((slot) => (
          <SlotCard key={slot} slot={slot} heroId={formation[slot] ?? null} picked={picked === slot} onTap={() => tapSlot(slot)} />
        ))}
      </div>
      <Synergy squad={formation} className="mt-2.5" />
      <p className="mt-1.5 h-[17px] truncate px-0.5 text-[12px] leading-snug font-semibold text-gold-soft" aria-live="polite">
        {hint}
      </p>

      <div className="mt-2 flex items-center gap-2">
        <span className="label shrink-0">
          <span className="max-[380px]:hidden">Seus </span>heróis · {owned.length}
        </span>
        <SearchField value={query} onChange={setQuery} placeholder="Buscar" compact />
        <SortMenu value={sort} onChange={setSort} compact />
      </div>
      {/* Tela alta: a lista rola sozinha e as vagas ficam à vista. Tela baixa (iPhone SE): a folha rola inteira. */}
      <div className="no-scrollbar mt-2 px-0.5 pt-0.5 pb-3 [@media(min-height:720px)]:max-h-[34dvh] [@media(min-height:720px)]:overflow-y-auto">
        <div className="grid grid-cols-4 gap-2">
          {list.map((id) => {
            const slot = formation.indexOf(id);
            return (
              <HeroCard
                key={id}
                heroId={id}
                owned
                awakening={roster[id]?.awakening}
                level={roster[id]?.level ?? 1}
                ascension={roster[id]?.ascension}
                slot={slot >= 0 ? slot : undefined}
                compact
                selected={slot >= 0}
                silent
                onClick={() => tapHero(id)}
              />
            );
          })}
        </div>
        {list.length === 0 && <p className="py-6 text-center text-[13px] text-dim">Nenhum herói chamado “{query.trim()}”.</p>}
      </div>

      {/* Preso ao pé: na tela baixa a folha rola, e o botão de lutar não pode sumir junto. */}
      <div className="sticky -bottom-4 z-10 -mx-5 bg-gradient-to-t from-ink-900 via-ink-900/95 to-transparent px-5 pt-4 pb-5">
        {onFight ? (
          <Button variant="gold" className="h-14 w-full text-[17px]" sound="confirm" disabled={members.length === 0 || !!blocked} onClick={onFight}>
            <Swords size={18} /> {blocked ?? (members.length === 0 ? `Escale alguém no ${teamLabel(view)}` : fightLabel)}
          </Button>
        ) : (
          <Button variant="glass" className="h-12 w-full text-[15px]" onClick={onClose}>
            Pronto
          </Button>
        )}
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------ o resumo

/** Um rosto do time, com o tipo e a associação embaixo (vaga livre: um +). */
function MiniSlot({ heroId }: { heroId: HeroId | null }) {
  return (
    <div className="flex w-[46px] shrink-0 flex-col items-center gap-1">
      {heroId ? (
        <span className="block size-10 rounded-full p-[1.5px]" style={rarityRing(HEROES[heroId].rarity)}>
          <Portrait heroId={heroId} framing="bust" className="size-full rounded-full" />
        </span>
      ) : (
        <span className="grid size-10 place-items-center rounded-full border border-dashed border-gold/30 text-gold/60">
          <Plus size={13} />
        </span>
      )}
      {heroId ? <HeroTags heroId={heroId} size={7.5} className="!px-[4px] !py-[2px]" /> : <span className="h-[13px]" />}
    </div>
  );
}

/**
 * O time da vez, em resumo, para a prévia de uma luta (e para o online): as abas dos times (um toque
 * troca), os rostos com tipo e associação, o nível contra o dos inimigos e a sinergia. "Editar" abre o
 * menu inteiro.
 */
export function TeamBlock({ level, extra, className = "" }: { level?: number; extra?: ReactNode; className?: string }) {
  const team = useMeta((s) => s.save.team);
  const teams = useMeta((s) => s.save.teams);
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const [editing, setEditing] = useState<number | null>(null);
  const avg = averageLevel(squad, roster);
  const diff = level === undefined ? null : difficulty(level - avg);

  /** Time montado: vira o da vez num toque. Vazio: abre o menu nele, para montar. */
  const pick = (i: number) => {
    const t = teams[i];
    if (t && squadIds(t).length > 0) {
      if (i === team) return;
      haptic("tap");
      sfx("tab");
      setTeam(i, t);
      return;
    }
    haptic("tap");
    setEditing(i);
  };

  return (
    <div className={`well rounded-[16px] p-2.5 ${className}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="label">Seu time</span>
        <Button variant="ghost" className="btn-ghost-line !min-h-8 !rounded-full !px-3 text-[12px]" onClick={() => setEditing(team)} aria-label="Editar os times">
          <Pencil size={12} /> Editar
        </Button>
      </div>
      <TeamTabs view={team} onPick={pick} />
      <div className="mt-2.5 flex items-start gap-1">
        {ROW.map((slot) => (
          <MiniSlot key={slot} heroId={squad[slot] ?? null} />
        ))}
        <div className="min-w-0 flex-1 pt-0.5 pl-1.5 text-[12px] leading-tight">
          <LevelPill level={avg} className="align-middle" />
          {diff && <div className={`mt-1 font-semibold ${diff.className}`}>{diff.label}</div>}
          {extra}
        </div>
      </div>
      <Synergy squad={squad} magnitude={false} className="mt-2" />
      <FormationSheet open={editing !== null} initialView={editing ?? undefined} onClose={() => setEditing(null)} />
    </div>
  );
}
