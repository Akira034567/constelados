import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Pos } from "../core/types";
import { bendHump, useSerpentModels, type SerpentModels } from "./serpentModels";
import { glow, toon } from "./toon";

/**
 * Corpo do Dragão no tabuleiro: cada casa do corpo é uma corcova da serpente que sai do chão e volta
 * para ele (na curva, a corcova faz a curva), e a última casa é a cauda, que sobe em gancho e termina
 * numa barbatana bifurcada. Roxo de escamas com crista dourada e estrelas, como a serpente do retrato.
 */

export const SCALE = "#6c4fc0";
export const GOLD = "#e8c46a";
const UNDER = -0.14;

type World = (x: number, y: number) => THREE.Vector3;

/** Tubo com raio variável ao longo da curva. */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, radius: (t: number) => number, segments = 32, radial = 10): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segments, false);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const n = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const r = radius(t);
    const N = frames.normals[i]!;
    const B = frames.binormals[i]!;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      n.set(0, 0, 0).addScaledVector(N, Math.cos(a)).addScaledVector(B, Math.sin(a)).normalize();
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Corcova: da borda com a casa anterior até a borda com a próxima, passando pelo centro da casa. */
class HumpCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private from: THREE.Vector3,
    private mid: THREE.Vector3,
    private to: THREE.Vector3,
    private height: number,
    private sway = new THREE.Vector3(),
  ) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = (1 - t) * (1 - t);
    const b = 2 * t * (1 - t);
    const c = t * t;
    target.set(a * this.from.x + b * this.mid.x + c * this.to.x, 0, a * this.from.z + b * this.mid.z + c * this.to.z);
    const lift = Math.sin(Math.PI * t);
    target.addScaledVector(this.sway, lift);
    target.y = UNDER + (this.height - UNDER) * lift;
    return target;
  }
}

/** Barbatana bifurcada da ponta da cauda (a forquilha do desenho). */
export const FIN = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.035, 0);
  s.quadraticCurveTo(-0.2, 0.12, -0.16, 0.3);
  s.quadraticCurveTo(-0.08, 0.16, 0, 0.12);
  s.quadraticCurveTo(0.08, 0.16, 0.16, 0.3);
  s.quadraticCurveTo(0.2, 0.12, 0.035, 0);
  s.closePath();
  return new THREE.ShapeGeometry(s, 8);
})();
const FIN_MATERIAL = (() => {
  const m = toon(GOLD).clone();
  m.side = THREE.DoubleSide;
  return m;
})();
export const SPIKE = new THREE.ConeGeometry(0.045, 0.16, 4);
export const STAR = new THREE.OctahedronGeometry(0.028, 0);
const HOLE = new THREE.CircleGeometry(0.16, 20);
const HOLE_MATERIAL = new THREE.MeshBasicMaterial({ color: "#0b0618", transparent: true, opacity: 0.55, depthWrite: false });
const UP = new THREE.Vector3(0, 1, 0);

export interface Piece {
  key: string;
  geometry: THREE.BufferGeometry;
  spikes: { at: THREE.Vector3; tilt: THREE.Quaternion }[];
  stars: THREE.Vector3[];
  holes: THREE.Vector3[];
  fin?: { at: THREE.Vector3; basis: THREE.Matrix4 };
  /** Para o modelo do Meshy: o caminho da corcova, ou de onde a cauda sai e para onde aponta. */
  hump?: { from: THREE.Vector3; mid: THREE.Vector3; to: THREE.Vector3; lean: number };
  tail?: { from: THREE.Vector3; dir: THREE.Vector3 };
}

/** Distância do centro da casa até onde a corcova entra no chão (o resto da casa fica livre). */
const FOOT = 0.34;
/** O mesmo para o modelo do Meshy, cujos pés são mais largos que o tubo. */
const MODEL_FOOT = 0.43;
/** O modelo é fino visto de cima: engrossa de lado. */
const MODEL_THICK = 1.7;
/** Comprimento da cauda do Meshy no chão, da ponta que sai do chão até a barbatana. */
const TAIL_SPAN = 0.78;

function crest(curve: THREE.Curve<THREE.Vector3>, ts: number[], radius: (t: number) => number) {
  return ts.map((t) => {
    const back = curve.getTangentAt(t).setY(0).normalize();
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(UP, back).normalize(), 0.5);
    return { at: curve.getPointAt(t).add(new THREE.Vector3(0, radius(t) + 0.04, 0)), tilt };
  });
}

function sparkles(curve: THREE.Curve<THREE.Vector3>, ts: number[], radius: (t: number) => number) {
  return ts.map((t, k) => {
    const side = new THREE.Vector3().crossVectors(curve.getTangentAt(t), UP).normalize();
    return curve
      .getPointAt(t)
      .addScaledVector(side, radius(t) * 0.8 * (k % 2 ? 1 : -1))
      .add(new THREE.Vector3(0, radius(t) * 0.55, 0));
  });
}

export function build(head: Pos, body: Pos[], world: World): Piece[] {
  const chain = [head, ...body];
  const out: Piece[] = [];
  for (let i = 1; i < chain.length; i++) {
    const cell = chain[i]!;
    const prev = chain[i - 1]!;
    const next = chain[i + 1];
    const center = world(cell.x, cell.y);
    const foot = (o: Pos) => center.clone().lerp(world(o.x, o.y), FOOT);
    const from = foot(prev);
    const base = Math.max(0.08, 0.13 - 0.009 * (i - 1));
    const key = `${i}:${cell.x},${cell.y}:${prev.x},${prev.y}:${next ? `${next.x},${next.y}` : "tail"}`;
    if (next) {
      const to = foot(next);
      const height = Math.max(0.36, 0.52 - 0.03 * (i - 1));
      // No trecho reto, as corcovas ondulam para os lados, alternando (de frente para a câmera, ficaria uma barra).
      const straight = prev.x - cell.x === cell.x - next.x && prev.y - cell.y === cell.y - next.y;
      const sway = straight ? new THREE.Vector3().crossVectors(UP, to.clone().sub(from)).normalize().multiplyScalar(i % 2 ? 0.14 : -0.14) : new THREE.Vector3();
      const curve = new HumpCurve(from, center, to, height, sway);
      const radius = (t: number) => base * (0.85 + 0.15 * Math.sin(Math.PI * t));
      const geometry = taperedTube(curve, radius);
      const wide = (o: Pos) => center.clone().lerp(world(o.x, o.y), MODEL_FOOT);
      out.push({
        key,
        geometry,
        spikes: crest(curve, [0.3, 0.5, 0.7], radius),
        stars: sparkles(curve, [0.2, 0.42, 0.62, 0.82], radius),
        holes: [from, to],
        // Reto e de frente para a câmera (ao longo de y no tabuleiro): deita o arco, alternando o lado.
        hump: { from: wide(prev), mid: center, to: wide(next), lean: straight && prev.x === next.x ? (i % 2 ? 0.55 : -0.55) : 0 },
      });
    } else {
      // Cauda: sai do chão, passa rente pela casa e sobe em gancho, de lado, até a barbatana.
      const d = center.clone().sub(from).setY(0).normalize();
      const side = new THREE.Vector3().crossVectors(UP, d).normalize();
      if (side.x < -0.01 || (Math.abs(side.x) <= 0.01 && side.z < 0)) side.negate();
      const at = (along: number, y: number, lateral: number) => from.clone().addScaledVector(d, along).addScaledVector(side, lateral).setY(y);
      const curve = new THREE.CatmullRomCurve3([at(0, UNDER, 0), at(0.16, 0.2, 0), at(0.4, 0.17, 0.05), at(0.62, 0.28, 0.12), at(0.7, 0.52, 0.18), at(0.6, 0.74, 0.2)]);
      const radius = (t: number) => Math.max(0.02, base * (1 - 0.78 * t));
      const geometry = taperedTube(curve, radius, 44);
      const tip = curve.getPointAt(1);
      const yAxis = curve.getTangentAt(1).normalize();
      const lean = d.clone().addScaledVector(side, 0.4).normalize();
      const xAxis = lean.addScaledVector(yAxis, -lean.dot(yAxis)).normalize();
      const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis);
      out.push({
        key,
        geometry,
        spikes: crest(curve, [0.22, 0.42], radius),
        stars: sparkles(curve, [0.3, 0.55, 0.75], radius),
        holes: [from],
        fin: { at: tip, basis: new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis) },
        tail: { from, dir: d },
      });
    }
  }
  return out;
}

export function SerpentBody({ head, body, world }: { head: Pos; body: Pos[]; world: World }) {
  const sig = [head, ...body].map((p) => `${p.x},${p.y}`).join("|");
  const pieces = useMemo(() => build(head, body, world), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const models = useSerpentModels();
  return (
    <group>
      {pieces.map((p) =>
        models ? (
          <ModelPiece key={p.key} piece={p} models={models} />
        ) : (
          <group key={p.key}>
            <mesh geometry={p.geometry} material={toon(SCALE)} castShadow />
            {p.spikes.map((s, k) => (
              <mesh key={k} geometry={SPIKE} material={toon(GOLD)} position={s.at} quaternion={s.tilt} />
            ))}
            {p.stars.map((s, k) => (
              <mesh key={`s${k}`} geometry={STAR} material={glow("#ffffff", 2.4)} position={s} />
            ))}
            {p.fin && <FinMesh at={p.fin.at} basis={p.fin.basis} />}
          </group>
        ),
      )}
      {pieces.flatMap((p) =>
        p.holes.map((h, k) => <mesh key={`${p.key}:h${k}`} geometry={HOLE} material={HOLE_MATERIAL} position={[h.x, 0.006, h.z]} rotation={[-Math.PI / 2, 0, 0]} />),
      )}
    </group>
  );
}

/** Uma parte do corpo com o modelo do Meshy: a corcova dobrada pelo caminho, ou a cauda girada. */
function ModelPiece({ piece, models }: { piece: Piece; models: SerpentModels }) {
  const hump = piece.hump;
  const geometry = useMemo(() => (hump ? bendHump(models.hump, hump.from, hump.mid, hump.to, hump.lean, MODEL_THICK) : null), [hump, models]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (geometry) return <mesh geometry={geometry} material={models.hump.material} castShadow />;
  const tail = piece.tail!;
  const scale = TAIL_SPAN / models.tail.span;
  return (
    <mesh
      geometry={models.tail.geometry}
      material={models.tail.material}
      position={[tail.from.x, -0.03, tail.from.z]}
      // De frente para a câmera, o gancho viraria um traço: gira uns 40° para ele aparecer.
      rotation={[0, Math.atan2(-tail.dir.z, tail.dir.x) + (Math.abs(tail.dir.z) > 0.5 ? 0.7 * Math.sign(tail.dir.z) : 0), 0]}
      scale={[scale, scale, scale * MODEL_THICK]}
      castShadow
    />
  );
}

function FinMesh({ at, basis }: { at: THREE.Vector3; basis: THREE.Matrix4 }) {
  const quaternion = useMemo(() => new THREE.Quaternion().setFromRotationMatrix(basis), [basis]);
  return <mesh geometry={FIN} material={FIN_MATERIAL} position={at} quaternion={quaternion} />;
}
