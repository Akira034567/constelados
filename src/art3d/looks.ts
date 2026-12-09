import * as THREE from "three";

/**
 * Materiais dos personagens 3D: renderização natural (luz, tecido e metal de verdade), com as
 * cores de cada herói. A identidade vem da paleta, das roupas e dos adereços, não de filtro.
 */

/**
 * Paradas de recoloração: [brilho da textura original (linear, 0–1), cor nova], em ordem crescente.
 * Entre duas paradas a cor se mistura suavemente.
 */
export type Ramp = [number, THREE.ColorRepresentation][];

/**
 * Recolore uma textura pelo brilho dela. É assim que a roupa marrom de camponesa do pacote vira o
 * traje real da Cassiopeia (pano escuro → violeta, couro → ouro, linho → marfim), mantendo as
 * costuras, dobras e detalhes pintados pelo artista.
 */
function injectRamp(shader: THREE.WebGLProgramParametersWithUniforms, ramp: Ramp) {
  shader.uniforms.uRampAt = { value: ramp.map(([at]) => at) };
  shader.uniforms.uRampColor = { value: ramp.map(([, color]) => new THREE.Color(color)) };
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
#define RAMP_N ${ramp.length}
uniform float uRampAt[RAMP_N];
uniform vec3 uRampColor[RAMP_N];`,
    )
    .replace(
      "#include <map_fragment>",
      /* glsl */ `#include <map_fragment>
      {
        float rl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 rc = uRampColor[0];
        for (int i = 1; i < RAMP_N; i++) rc = mix(rc, uRampColor[i], smoothstep(uRampAt[i - 1], uRampAt[i], rl));
        diffuseColor.rgb = rc;
      }`,
    );
}

export interface SurfaceOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  /** Recolore a textura pelo brilho. */
  ramp?: Ramp;
  roughness?: number;
  /** Brilho aveludado nas bordas (tecido). 0 = nenhum. */
  sheen?: number;
  sheenColor?: THREE.ColorRepresentation;
  side?: THREE.Side;
}

/** Pele, cabelo, couro e tecido: material físico, com veludo opcional. */
export function surfaceMaterial({
  color = "#ffffff",
  map = null,
  normalMap = null,
  ramp,
  roughness = 0.72,
  sheen = 0,
  sheenColor = "#ffffff",
  side = THREE.FrontSide,
}: SurfaceOptions): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color,
    map,
    normalMap,
    roughness,
    metalness: 0,
    sheen,
    sheenColor: new THREE.Color(sheenColor),
    sheenRoughness: 0.45,
    side,
  });
  if (ramp && ramp.length >= 2) {
    material.onBeforeCompile = (shader) => injectRamp(shader, ramp);
    // As cores do ramp são uniforms: o programa só muda com o número de paradas.
    material.customProgramCacheKey = () => `ramp${ramp.length}`;
  }
  return material;
}

/** Ouro polido (coroa, cintos, bordas). Precisa de um mapa de ambiente na cena para brilhar. */
export function goldMaterial(color: THREE.ColorRepresentation = "#f2bd4b", roughness = 0.26): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
}
