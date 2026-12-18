import { useState } from "react";
import type { EnemyKind } from "../game/data/enemies";
import { HEROES, type HeroId } from "../game/data/heroes";
import type { Twin } from "../game/data/twins";
import { RARITY_COLOR } from "./bits";
import { ConstellationArt } from "./ConstellationArt";
import { bustFace } from "./portraitFaces";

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
  /**
   * Close no rosto (só no busto): a imagem fica `zoom` vezes a largura do quadro, com o rosto no meio
   * dele (na altura `--face-y` do pai, se houver: 50% por padrão). Com `"css"`, o zoom vem da variável
   * CSS `--zoom` do pai (que pode mudar com a tela, como em `short:[--zoom:1.5]`).
   */
  zoom?: number | "css";
  className?: string;
  imgClassName?: string;
}

/** O zoom do close como valor de CSS: o número, ou a variável `--zoom` do pai. */
const zoomOf = (zoom: number | "css" | undefined) => (typeof zoom === "number" ? String(zoom) : "var(--zoom, 1.8)");

/**
 * O `transform` do close: leva o rosto do busto (`bustFace`) ao ponto do quadro onde a imagem foi
 * posta (`left: 50%`, `top: --face-y`). Na horizontal, a trava impede que a imagem deixe um vão na
 * lateral do quadro: rosto muito no canto do busto (a Virgem, o Buril) fica um pouco fora do meio.
 */
function closeTransform(heroId: HeroId, twin: Twin | undefined, zoom: string): string {
  const [x, y] = bustFace(heroId, twin);
  const edge = `calc(50% / ${zoom})`;
  return `translate(calc(-1 * clamp(${edge}, ${x * 100}%, calc(100% - ${edge}))), -${y * 100}%)`;
}

/** O herói em pessoa (retrato do modelo 3D), com a constelação como reserva se a imagem faltar. */
export function Portrait({ heroId, framing = "bust", twin, silhouette = false, backdrop = true, constellation = false, zoom, className = "", imgClassName = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const close = framing === "bust" && zoom !== undefined;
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
          className={`pointer-events-none absolute ${close ? "left-1/2 h-auto max-w-none" : `inset-0 size-full object-cover ${framing === "full" ? "object-bottom" : "object-top"}`} ${
            silhouette ? "brightness-0 opacity-70" : ""
          } ${imgClassName}`}
          style={
            close
              ? {
                  // A largura sai da do quadro; o deslocamento em % é da própria imagem (quadrada).
                  width: `calc(${zoomOf(zoom)} * 100%)`,
                  top: "var(--face-y, 50%)",
                  transform: closeTransform(heroId, twin, zoomOf(zoom)),
                  filter,
                }
              : filter
                ? { filter }
                : undefined
          }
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
