import { ChevronRight, Swords } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState, type ReactNode } from "react";
import { useNav } from "../app/nav";
import { battleInProgress } from "../game/core/save";
import { loadBattle } from "../store/battle";
import {
  completeTutorial,
  skipTutorial,
  startStage,
  useMeta,
} from "../store/meta";
import { Elixirs } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { setExpeditionView } from "./Expedition";

/** O Eclipse: um disco negro com a coroa acesa. */
function EclipseArt() {
  const id = useId();
  return (
    <svg viewBox="0 0 120 120" className="size-40" aria-hidden="true">
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset="0.42" stopColor="#f6d98c" stopOpacity="0.95" />
          <stop offset="0.56" stopColor="#ff9d6b" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ff6b8a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="60" fill={`url(#${id})`} />
      <circle
        cx="60"
        cy="60"
        r="27"
        fill="#020108"
        stroke="#f6d98c"
        strokeWidth="1.2"
      />
    </svg>
  );
}

/** Um pedaço de tabuleiro: o herói, o inimigo e as casas listradas do ataque que vem. */
function BoardArt() {
  const cells = Array.from({ length: 16 }, (_, i) => i);
  const danger = new Set([5, 6, 7]);
  return (
    <div
      className="grid grid-cols-4 gap-1 rounded-[18px] p-2 ring-1 ring-star/10"
      style={{ transform: "perspective(500px) rotateX(28deg)" }}
    >
      {cells.map((i) => (
        <span
          key={i}
          className="relative grid size-11 place-items-center rounded-[8px] bg-star/[0.06]"
          style={
            danger.has(i)
              ? {
                  background:
                    "repeating-linear-gradient(135deg, rgba(255,120,145,0.75) 0 4px, rgba(255,80,110,0.2) 4px 9px)",
                }
              : i === 9 || i === 13
                ? {
                    background: "rgba(106,213,255,0.25)",
                    boxShadow: "inset 0 0 0 1.5px #6ad5ff",
                  }
                : undefined
          }
        >
          {i === 4 && (
            <span className="size-6 rounded-full bg-danger shadow-[0_0_12px_#ff5f78]" />
          )}
          {i === 6 && (
            <span className="size-6 rounded-full bg-gold shadow-[0_0_12px_#edc56b]" />
          )}
        </span>
      ))}
    </div>
  );
}

const CARDS: {
  kicker: string;
  title: string;
  text: string;
  art: () => ReactNode;
}[] = [
  {
    kicker: "Prólogo",
    title: "O céu está apagando",
    text: "O Eclipse engole as estrelas, uma a uma. Cada constelação que se apaga vira sombra e luta contra nós.",
    art: () => <EclipseArt />,
  },
  {
    kicker: "Os Constelados",
    title: "Desperte as constelações",
    text: "Cada herói é uma constelação de verdade, com poderes próprios. Desperte novos no Observatório e monte um esquadrão de quatro.",
    art: () => (
      <div className="flex -space-x-4">
        {(["lince", "flecha", "corvo"] as const).map((id, i) => (
          <Portrait
            key={id}
            heroId={id}
            framing="bust"
            className={`size-24 rounded-full ring-2 ring-ink-950 ${i === 1 ? "z-10 -translate-y-3 scale-110" : ""}`}
          />
        ))}
      </div>
    ),
  },
  {
    kicker: "Combate",
    title: "Tática, sem sorte",
    text: "Você vê onde cada inimigo vai atacar antes de ele atacar: as casas listradas. Ande, use a habilidade e saia do caminho.",
    art: () => <BoardArt />,
  },
  {
    kicker: "Evolução",
    title: "Elixires Estelares",
    text: "As vitórias rendem Elixires. Use-os na ficha do herói para subir de nível: é assim que o esquadrão aguenta os capítulos mais altos.",
    art: () => (
      <div className="grid size-36 place-items-center rounded-full bg-heal/10 ring-1 ring-heal/30 shadow-[0_0_60px_-10px_#63e6c3]">
        <Elixirs
          value={30}
          size={34}
          className="text-[30px] font-bold text-star"
        />
      </div>
    ),
  },
];

/** A abertura: a história em quatro cartões e a primeira luta, guiada. Aparece uma vez por conta. */
export function Intro() {
  const go = useNav((s) => s.go);
  const [i, setI] = useState(0);
  const card = CARDS[i]!;
  const last = i === CARDS.length - 1;

  const next = () => {
    haptic("tap");
    sfx("whoosh");
    setI((n) => Math.min(CARDS.length - 1, n + 1));
  };
  const begin = () => {
    completeTutorial("intro");
    const save = useMeta.getState().save;
    if (battleInProgress(save) || !save.squad.some(Boolean)) {
      setExpeditionView("campaign");
      return go("expedition");
    }
    loadBattle(startStage(0));
    go("battle");
  };

  return (
    <motion.div
      className="interactive absolute inset-0 z-50 flex flex-col bg-ink-950/88 backdrop-blur-md"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-label="Abertura"
    >
      <div className="safe-top flex justify-end px-4 pt-2">
        <button
          type="button"
          onClick={skipTutorial}
          className="px-2 py-2 text-[12px] font-semibold text-dim underline underline-offset-2"
        >
          Pular tutorial
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-7 text-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={i}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.28 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.25}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) next();
              else if (info.offset.x > 60 && i > 0) setI(i - 1);
            }}
            className="flex w-full max-w-sm flex-col items-center"
          >
            <div className="grid h-52 place-items-center">{card.art()}</div>
            <div className="label mt-6 !text-gold">{card.kicker}</div>
            <h2 className="display mt-1 text-[34px] leading-tight">
              {card.title}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-star/80">
              {card.text}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="safe-bottom px-6 pb-6">
        <div className="mb-5 flex justify-center gap-2">
          {CARDS.map((_, n) => (
            <span
              key={n}
              className={`h-1.5 rounded-full transition-all ${n === i ? "w-6 bg-gold" : "w-1.5 bg-star/25"}`}
            />
          ))}
        </div>
        {last ? (
          <Button
            variant="gold"
            className="h-14 w-full text-[17px]"
            sound="confirm"
            onClick={begin}
          >
            <Swords size={18} /> Começar a primeira luta
          </Button>
        ) : (
          <Button
            variant="gold"
            className="h-14 w-full text-[17px]"
            sound={null}
            onClick={next}
          >
            Continuar <ChevronRight size={18} />
          </Button>
        )}
      </div>
    </motion.div>
  );
}
