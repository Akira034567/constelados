import {
  ChevronRight,
  ClipboardPaste,
  Cloud,
  Gift,
  Map as MapIcon,
  Settings,
  Store,
  Swords,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { useNav } from "../app/nav";
import { starterOpen } from "../game/core/collection";
import { eventProgress, eventStars } from "../game/core/event";
import { eventAt } from "../game/data/events";
import { dayNumber } from "../game/data/gifts";
import { pullsToHardPity } from "../game/core/gacha";
import { squadIds } from "../game/core/save";
import { featuredAt } from "../game/data/banners";
import { FAMILY_BONUS, familyCounts, HEROES, HERO_IDS, type HeroId } from "../game/data/heroes";
import { currentStage } from "../game/core/campaign";
import { STAGES } from "../game/data/campaign";
import { loadBattle } from "../store/battle";
import { ongoingBattle, useMeta } from "../store/meta";
import { Astrolabes, Stars } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { useOngoingLabel } from "../ui/OngoingBattle";
import { timeLeft, useNow } from "../ui/time";
import { TopBar } from "../ui/TopBar";
import { setExpeditionView } from "./Expedition";
import { giftsWaiting, GiftsSheet } from "./GiftsSheet";
import { AccountSheet } from "./AccountSheet";
import { SettingsSheet } from "./SettingsSheet";
import { onlineConfigured } from "../online/config";
import { iosBridge, pasteInvite, useInvite } from "../online/invite";
import { Sheet } from "../ui/Sheet";
import { useOnline } from "../online/session";

/** O dia em que os Presentes já abriram sozinhos (uma vez por dia, por sessão). */
let giftsShownOn = -1;

export function Home() {
  const go = useNav((s) => s.go);
  const save = useMeta((s) => s.save);
  const [settings, setSettings] = useState(false);
  const [account, setAccount] = useState(false);
  const [gifts, setGifts] = useState(false);
  const ongoing = ongoingBattle(save);
  const ongoingLabel = useOngoingLabel();
  const now = useNow();
  const window = featuredAt(now);
  const banner = window.banner;
  const featured = HEROES[banner.hero6];
  const starter = starterOpen(save);
  const families = activeFamilies(squadIds(save.squad));
  const pityLeft = pullsToHardPity(save.gacha.pity);
  const tutorialDone = save.tutorial.intro && save.tutorial.battle && save.tutorial.level;

  // Com presente esperando, os Presentes abrem sozinhos na primeira visita do dia (depois do tutorial).
  useEffect(() => {
    const today = dayNumber(new Date());
    if (!tutorialDone || giftsShownOn === today || !giftsWaiting(useMeta.getState().save)) return;
    // Abriu por um convite: a folha do convite vem primeiro, e os Presentes ficam para a volta.
    if (useInvite.getState().invite) return;
    giftsShownOn = today;
    setGifts(true);
  }, [tutorialDone]);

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
          <>
            {onlineConfigured && <AccountButton onClick={() => setAccount(true)} />}
            <IconButton aria-label="Ajustes" onClick={() => setSettings(true)}>
              <Settings size={18} />
            </IconButton>
          </>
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
        {/* Em tela bem baixa a frase sai, para os atalhos das beiradas caberem acima do banner. */}
        <p className="font-lore mt-1.5 text-[17px] text-dim italic [@media(max-height:620px)]:hidden">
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

      {/*
        O esquadrão aparece em 3D aqui no meio; toque numa miniatura para abrir a ficha. Os atalhos
        ficam nas beiradas, no máximo dois de cada lado: assim cabem até em celular de tela baixa, sem
        escorregar para trás do banner.
      */}
      <div className="relative flex-1">
        <div className="absolute top-1 left-3 flex flex-col items-center gap-2.5">
          <GiftsButton onClick={() => setGifts(true)} />
          <ShopButton />
        </div>
        <div className="absolute top-1 right-3 flex flex-col items-center gap-2.5">
          <EventButton />
          {/* No app do iPhone, o link do convite abre no Safari: o convite vem pela área de transferência. */}
          {onlineConfigured && iosBridge() === "app" && <PasteInviteButton />}
        </div>
      </div>

      <div className="space-y-2 px-4 pb-3">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            haptic("tap");
            sfx("tap");
            go("observatory");
          }}
          className="glass interactive flex w-full items-center gap-3 rounded-[20px] p-2 pr-3 text-left"
          aria-label={`Banner ${banner.name}: ${featured.name} em destaque`}
        >
          <span className="holo shrink-0 rounded-[14px] p-[1.5px]">
            <Portrait heroId={featured.id} framing="bust" className="size-[50px] rounded-[12.5px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="label flex items-center gap-1.5 !text-[9px] !text-gold">
              <span className="truncate">Em destaque · {timeLeft(window.end, now)}</span>
              {starter && (
                <span className="btn-gold shrink-0 rounded-full px-1.5 py-px text-[8px] !tracking-[0.12em]">Estreia</span>
              )}
            </span>
            <span className="display block truncate text-[17px] leading-tight">{banner.name}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-dim">
              <span className="holo-text font-bold">{featured.name}</span>
              <Stars rarity={featured.rarity} size={7.5} />
              <span className="text-faint">·</span>
              <span className="tabular-nums">★6 em {pityLeft}</span>
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-faint" />
        </motion.button>

        {/* Os modos de luta lado a lado: Nebulosas, Arena (online) e a campanha, o botão principal. */}
        <div className="flex gap-2">
          <ModeTile
            label="Nebulosas"
            aria-label="Nebulosas: Poeira e Elixires"
            icon={<Cloud size={22} className="text-violet" />}
            ring="ring-violet/30"
            onClick={() => {
              setExpeditionView("nebulae");
              go("expedition");
            }}
          />
          {onlineConfigured && (
            <ModeTile
              label="Arena"
              aria-label="Arena Celeste: duelos e jogo em conjunto"
              icon={<Swords size={22} className="text-[#ff9b9b]" />}
              ring="ring-danger/45 shadow-[0_0_18px_-4px_rgba(255,107,107,0.45)]"
              onClick={() => go("arena")}
            />
          )}
          <Button
            variant="gold"
            className="h-16 min-w-0 flex-1 !justify-between !gap-2 !rounded-[18px] !px-3.5 text-left"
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
              <span className="display truncate text-[20px] leading-tight max-[380px]:text-[18px]">{expedition.title}</span>
              <span className="truncate text-[11px] font-semibold opacity-75">{expedition.sub}</span>
            </span>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#241703]/12 max-[380px]:size-8">
              <ExpeditionIcon size={18} />
            </span>
          </Button>
        </div>
      </div>
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
      {onlineConfigured && <AccountSheet open={account} onClose={() => setAccount(false)} />}
      <GiftsSheet open={gifts} onClose={() => setGifts(false)} />
    </>
  );
}

/** Sombra do texto por cima do céu e do esquadrão em 3D. */
const OVER_SKY = "drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]";

/**
 * Atalho redondo nas beiradas, por cima do céu: o círculo de 48 px, o nome embaixo e, se houver, uma
 * linha miúda (o relógio do Evento, o saldo da Loja). Todos do mesmo tamanho, para alinharem.
 */
function RailButton({
  label,
  sub,
  onClick,
  children,
  ...rest
}: {
  label: string;
  sub?: ReactNode;
  onClick(): void;
  children: ReactNode;
  "aria-label": string;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={() => {
        haptic("tap");
        sfx("tap");
        onClick();
      }}
      className="interactive flex w-[60px] flex-col items-center"
      {...rest}
    >
      {children}
      <span className={`mt-1 text-[10px] leading-tight font-bold text-star ${OVER_SKY}`}>{label}</span>
      {sub && <span className={`text-[9px] leading-tight font-semibold text-star/75 tabular-nums ${OVER_SKY}`}>{sub}</span>}
    </motion.button>
  );
}

/** Presentes: o Login diário e as Boas-vindas, com o ponto vermelho quando há o que receber. */
function GiftsButton({ onClick }: { onClick(): void }) {
  const now = useNow();
  const daily = useMeta((s) => s.save.daily);
  const welcome = useMeta((s) => s.save.welcome);
  const waiting = giftsWaiting({ daily, welcome }, now);
  return (
    <RailButton label="Presentes" onClick={onClick} aria-label={waiting ? "Presentes: há presente para receber hoje" : "Presentes"}>
      <span className="glass relative grid size-12 place-items-center rounded-full ring-1 ring-gold/40">
        <Gift size={21} className="text-gold" />
        {waiting && (
          <span className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full bg-danger ring-2 ring-ink-950" aria-hidden="true">
            <span className="absolute inset-0 animate-ping rounded-full bg-danger/70" />
          </span>
        )}
      </span>
    </RailButton>
  );
}

/** Loja: o saldo de Astrolábios embaixo. */
function ShopButton() {
  const go = useNav((s) => s.go);
  const astrolabes = useMeta((s) => s.save.astrolabes);
  return (
    <RailButton
      label="Loja"
      sub={<Astrolabes value={astrolabes} size={9} />}
      onClick={() => go("shop")}
      aria-label={`Loja: ${astrolabes} Astrolábios`}
    >
      <span className="glass grid size-12 place-items-center rounded-full ring-1 ring-brass/40">
        <Store size={21} className="text-brass" />
      </span>
    </RailButton>
  );
}

/** Evento: o ★6 em destaque, as estrelas juntadas e o relógio. */
function EventButton() {
  const go = useNav((s) => s.go);
  const now = useNow();
  const event = eventAt(now);
  const stored = useMeta((s) => s.save.event);
  const stars = eventStars(eventProgress({ event: stored }, event));
  return (
    <RailButton
      label="Evento"
      sub={timeLeft(event.end, now)}
      onClick={() => go("event")}
      aria-label={`Evento: Provas de ${HEROES[event.banner.hero6].name}, ${stars} de 15 estrelas`}
    >
      <span className="holo relative mb-1 rounded-full p-[2px] shadow-[0_0_18px_rgba(255,157,226,0.35)]">
        <Portrait heroId={event.banner.hero6} framing="bust" className="size-11 rounded-full" />
        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-ink-950/90 px-1.5 py-px text-[8.5px] font-bold whitespace-nowrap text-[#ffc6ef] tabular-nums ring-1 ring-[#ff9de2]/40">
          ★ {stars}/15
        </span>
      </span>
    </RailButton>
  );
}

/**
 * Convite (só no app da tela inicial do iPhone): cola o convite que o Safari copiou e entra na sala,
 * pela folha do convite. Sem convite copiado, explica o caminho.
 */
function PasteInviteButton() {
  const go = useNav((s) => s.go);
  const [help, setHelp] = useState(false);
  return (
    <>
      <RailButton
        label="Convite"
        onClick={() => void pasteInvite().then((found) => !found && setHelp(true))}
        aria-label="Colar convite para uma sala"
      >
        <span className="glass grid size-12 place-items-center rounded-full ring-1 ring-cyan/40">
          <ClipboardPaste size={21} className="text-cyan" />
        </span>
      </RailButton>
      <Sheet open={help} onClose={() => setHelp(false)} title="Colar convite" label="Colar convite">
        <div className="space-y-3 pb-2 text-[13.5px] text-dim">
          <p>Não achei um convite copiado.</p>
          <p>
            Toque no link que mandaram para você. Ele abre no Safari: lá, toque em <b className="text-star">Copiar convite para o app</b> e
            volte aqui, no botão <b className="text-star">Convite</b>.
          </p>
          <p>Também dá para digitar o código da sala na Arena.</p>
          <Button
            className="w-full"
            onClick={() => {
              setHelp(false);
              go("arena");
            }}
          >
            <Swords size={16} className="text-[#ff9b9b]" /> Ir para a Arena
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/** Botão quadrado de um modo de luta, ao lado do botão da campanha: ícone e um nome curto. */
function ModeTile({
  label,
  icon,
  ring,
  onClick,
  ...rest
}: {
  label: string;
  icon: ReactNode;
  /** Anel (e brilho) na cor do modo. */
  ring: string;
  onClick(): void;
  "aria-label": string;
}) {
  return (
    <Button
      className={`h-16 w-[64px] shrink-0 flex-col !gap-1 !rounded-[18px] !px-0 ring-1 ${ring}`}
      onClick={onClick}
      {...rest}
    >
      {icon}
      <span className="text-[10.5px] leading-none font-bold">{label}</span>
    </Button>
  );
}

function activeFamilies(squad: string[]) {
  // Libra conta para as três famílias; ids que não existem mais ficam de fora.
  const counts = familyCounts(squad.filter((id): id is HeroId => (HERO_IDS as string[]).includes(id)));
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .map(([f]) => f) as (keyof typeof FAMILY_BONUS)[];
}

/** Avatar da conta online no topo (ou o ícone de entrar, no modo local). */
function AccountButton({ onClick }: { onClick(): void }) {
  const phase = useOnline((s) => s.phase);
  const avatar = useOnline((s) => s.profile?.avatar ?? null);
  const pending = useOnline((s) => s.sync.kind === "offline");
  return (
    <motion.button type="button" whileTap={{ scale: 0.92 }} onClick={onClick} className="interactive relative" aria-label={phase === "on" ? "Sua conta" : "Jogar online"}>
      {phase === "on" && avatar ? (
        <Portrait heroId={avatar} framing="bust" className="size-9 rounded-full ring-1 ring-gold/60" />
      ) : (
        <span className="glass grid size-9 place-items-center rounded-full">
          <UserRound size={18} className={phase === "on" ? "text-gold" : "text-dim"} />
        </span>
      )}
      {pending && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-gold ring-2 ring-ink-950" />}
    </motion.button>
  );
}
