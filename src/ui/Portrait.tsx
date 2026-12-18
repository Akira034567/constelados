import { useState } from "react";
import type { EnemyKind } from "../game/data/enemies";
import { HEROES, type HeroId } from "../game/data/heroes";
import type { Twin } from "../game/data/twins";
import { RARITY_COLOR } from "./bits";
import { ConstellationArt } from "./ConstellationArt";

/**
 * Retratos dos heróis 3D, fotografados do próprio modelo (`npm run portraits` gera
 * `public/portraits/`). `bust`: cabeça e ombros; `full`: corpo inteiro. Cada irmão dos Gêmeos também
 * tem o seu busto (`gemeos-castor-bust.webp`), para as peças da batalha.
 */
export type PortraitFraming = "bust" | "full";

export const portraitUrl = (heroId: HeroId, framing: PortraitFraming = "bust", twin?: Twin) =>
  `${import.meta.env.BASE_URL}portraits/${heroId}${twin ? `-${twin}` : ""}-${framing}.webp`;
export const enemyPortraitUrl = (kind: EnemyKind) => `${import.meta.env.BASE_URL}portraits/enemy-${kind}.webp`;

/** Fundo atrás do retrato: um céu na cor do herói, mais claro em cima, como luz de estúdio. */
export function portraitBackdrop(heroId: HeroId, strength = 1): string {
  const { body, accent } = HEROES[heroId].palette;
  const a = Math.round(0x55 * strength)
    .toString(16)
    .padStart(2, "0");
  const b = Math.round(0x2a * strength)
    .toString(16)
    .padStart(2, "0");
  return `radial-gradient(120% 85% at 50% 12%, ${body}${a} 0%, ${accent}${b} 38%, transparent 72%), linear-gradient(180deg, #161b3a 0%, #080b19 100%)`;
}

/** `relative` só quando quem usa não posicionou (senão o `relative` vence o `absolute inset-0` e o retrato some). */
const positioned = (className: string) => (/(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className) ? "" : "relative");

interface Props {
  heroId: HeroId;
  framing?: PortraitFraming;
  /** Um irmão só dos Gêmeos (só no busto). */
  twin?: Twin;
  /** Não despertado: só a silhueta escura. */
  silhouette?: boolean;
  /** Desenha o fundo de estúdio (desligue quando o pai já pinta o fundo). */
  backdrop?: boolean;
  /** A constelação do herói, apagada, atrás do retrato. */
  constellation?: boolean;
  className?: string;
  imgClassName?: string;
}

/** O herói em pessoa (retrato do modelo 3D), com a constelação como reserva se a imagem faltar. */
export function Portrait({ heroId, framing = "bust", twin, silhouette = false, backdrop = true, constellation = false, className = "", imgClassName = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const filter = silhouette ? "brightness(0) drop-shadow(0 0 1px rgba(160,175,230,0.55))" : undefined;
  return (
    <div className={`${positioned(className)} overflow-hidden ${className}`} style={backdrop ? { background: silhouette ? "linear-gradient(180deg,#131834,#070a17)" : portraitBackdrop(heroId) } : undefined}>
      {(constellation || failed) && (
        <ConstellationArt heroId={heroId} dim={silhouette} transparent className={`absolute inset-0 size-full ${failed ? "" : "opacity-35"}`} />
      )}
      {!failed && (
        <img
          src={portraitUrl(heroId, framing, twin)}
          alt=""
          draggable={false}
          decoding="async"
          onError={() => setFailed(true)}
          className={`pointer-events-none absolute inset-0 size-full object-cover ${framing === "full" ? "object-bottom" : "object-top"} ${
            silhouette ? "brightness-0 opacity-70" : ""
          } ${imgClassName}`}
          style={filter ? { filter } : undefined}
        />
      )}
    </div>
  );
}

/**
 * O rosto do herói recortado do conceito dele (`docs/personagens/`), para os chips da batalha: no 3D,
 * de perto, o rosto sai genérico e o que diz quem é o herói fica fora do quadro. `npm run rostos` gera
 * `public/faces/`; cada irmão dos Gêmeos tem o seu (`gemeos-castor.webp`). Sem o arquivo, a constelação.
 */
export const faceUrl = (heroId: HeroId, twin?: Twin) => `${import.meta.env.BASE_URL}faces/${heroId}${twin ? `-${twin}` : ""}.webp`;

export function HeroFace({ heroId, twin, className = "" }: { heroId: HeroId; twin?: Twin; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`${positioned(className)} overflow-hidden ${className}`} style={{ background: portraitBackdrop(heroId) }}>
      {failed ? (
        <ConstellationArt heroId={heroId} transparent className="absolute inset-0 size-full" />
      ) : (
        <img
          src={faceUrl(heroId, twin)}
          alt=""
          draggable={false}
          decoding="async"
          onError={() => setFailed(true)}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
      )}
    </div>
  );
}

/** Retrato de um Eclipsado. */
export function EnemyPortrait({ kind, className = "" }: { kind: EnemyKind; className?: string }) {
  return (
    <div className={`${positioned(className)} overflow-hidden ${className}`} style={{ background: "radial-gradient(110% 80% at 50% 25%, #5a1d4a88, transparent 70%), linear-gradient(180deg,#1a1030,#09060f)" }}>
      <img src={enemyPortraitUrl(kind)} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-contain" />
    </div>
  );
}

/** Moldura fina na cor da raridade (holográfica na ★6) em volta de qualquer conteúdo. */
export function rarityRing(rarity: 3 | 4 | 5 | 6): React.CSSProperties {
  if (rarity === 6) return {};
  return { background: `linear-gradient(160deg, ${RARITY_COLOR[rarity]}, ${RARITY_COLOR[rarity]}40 55%, ${RARITY_COLOR[rarity]}99)` };
}
