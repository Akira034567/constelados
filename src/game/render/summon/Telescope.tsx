import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useSummon } from "../../../store/summon";
import { additive, STAR_CROSS, QUAD } from "./fx";

/**
 * O telescópio do Observatório: tubo laqueado de azul-noite com anéis de latão, para-sol, ocular,
 * buscador e tripé de madeira. Ao arrastar, a coluna sobe e o tubo inclina para o céu.
 */

const BRASS = new THREE.MeshStandardMaterial({ color: "#dcb46c", metalness: 0.95, roughness: 0.24 });
const BRASS_DARK = new THREE.MeshStandardMaterial({ color: "#a37a3a", metalness: 0.9, roughness: 0.34 });
const LACQUER = new THREE.MeshStandardMaterial({ color: "#1b2a66", metalness: 0.4, roughness: 0.28 });
const WOOD = new THREE.MeshStandardMaterial({ color: "#5a3620", metalness: 0.05, roughness: 0.5 });

/** Tubo ao longo de +x: cilindro do three (em y) deitado. */
const alongX = new THREE.Euler(0, 0, -Math.PI / 2);
/** Anel em volta do eixo x. */
const aroundX = new THREE.Euler(0, Math.PI / 2, 0);

const TUBE = new THREE.CylinderGeometry(0.1, 0.084, 1.2, 40, 1, true);
const TUBE_CAP = new THREE.CircleGeometry(0.084, 32);
const SHADE = new THREE.CylinderGeometry(0.122, 0.112, 0.24, 40, 1, true);
const LENS = new THREE.CircleGeometry(0.108, 40);
const EYEPIECE = new THREE.CylinderGeometry(0.032, 0.042, 0.17, 20);
const FINDER = new THREE.CylinderGeometry(0.024, 0.02, 0.36, 16);
const LEG = new THREE.CylinderGeometry(0.018, 0.012, 1, 10);
const HUB = new THREE.CylinderGeometry(0.07, 0.085, 0.07, 24);
const COLUMN = new THREE.CylinderGeometry(0.032, 0.032, 0.5, 16);
const AXLE = new THREE.CylinderGeometry(0.022, 0.022, 0.34, 16);
const KNOB = new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16);

function ring(radius: number, tube = 0.011) {
  return new THREE.TorusGeometry(radius, tube, 10, 48);
}
/** Raio do tubo em `x` (afunila da objetiva para a ocular). */
const radiusAt = (x: number) => 0.084 + ((x + 0.6) / 1.2) * 0.016;
const RINGS: { x: number; geo: THREE.TorusGeometry }[] = [
  { x: -0.56, geo: ring(radiusAt(-0.56), 0.014) },
  { x: -0.22, geo: ring(radiusAt(-0.22)) },
  { x: 0.18, geo: ring(radiusAt(0.18)) },
  { x: 0.56, geo: ring(radiusAt(0.56), 0.013) },
  { x: 0.84, geo: ring(0.123, 0.012) },
];

const HUB_Y = 0.78;
const LEGS = [0, 1, 2].map((i) => {
  const a = (i / 3) * Math.PI * 2 + 0.4;
  const foot = new THREE.Vector3(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
  const top = new THREE.Vector3(Math.cos(a) * 0.05, HUB_Y, Math.sin(a) * 0.05);
  const mid = foot.clone().add(top).multiplyScalar(0.5);
  const length = foot.distanceTo(top);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
  return { mid, length, quat };
});

const parentQuat = new THREE.Quaternion();
const spin = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

/** Inclinação do tubo: em repouso olhando o horizonte, no fim do arrasto apontando para o alto. */
const REST = 0.3;
const RAISED = 1.08;

export function Telescope() {
  const column = useRef<THREE.Group>(null);
  const tube = useRef<THREE.Group>(null);
  const glint = useRef<THREE.Mesh>(null);
  const glintMaterial = useMemo(() => additive(STAR_CROSS, "#cfe8ff", 1.8), []);
  const lensMaterial = useMemo(() => additive(null, "#8ccaff", 0.9), []);

  useFrame(({ clock, camera }, delta) => {
    const { aim, phase } = useSummon.getState();
    const raised = phase === "idle" || phase === "summary" ? 0 : phase === "aim" ? aim : 1;
    const k = 1 - Math.exp(-9 * Math.min(delta, 0.1));
    if (column.current) column.current.position.y = THREE.MathUtils.lerp(column.current.position.y, HUB_Y + raised * 0.32, k);
    if (tube.current) tube.current.rotation.z = THREE.MathUtils.lerp(tube.current.rotation.z, REST + (RAISED - REST) * raised, k);
    // A lente pisca, mais forte conforme aponta para o céu.
    const t = clock.elapsedTime;
    if (glint.current) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.3) * Math.sin(t * 0.7 + 1);
      glint.current.scale.setScalar(0.22 + raised * 0.28 + pulse * 0.08);
      // Sempre de frente para a câmera, girando devagar.
      glint.current.parent!.getWorldQuaternion(parentQuat);
      glint.current.quaternion.copy(parentQuat.invert().multiply(camera.quaternion)).multiply(spin.setFromAxisAngle(Z, t * 0.3));
      glintMaterial.opacity = 0.55 + raised * 0.45;
    }
  });

  return (
    <group position={[-0.95, 0, 0.75]} rotation={[0, 0.6, 0]}>
      {/* Tripé de madeira com ponteiras de latão. */}
      {LEGS.map((leg, i) => (
        <mesh key={i} geometry={LEG} material={WOOD} position={leg.mid} quaternion={leg.quat} scale={[1, leg.length, 1]} />
      ))}
      <mesh geometry={HUB} material={BRASS} position={[0, HUB_Y, 0]} />
      <group ref={column} position={[0, HUB_Y, 0]}>
        <mesh geometry={COLUMN} material={BRASS_DARK} position={[0, -0.22, 0]} />
        {/* Garfo e eixo: o tubo gira aqui. */}
        <mesh geometry={AXLE} material={BRASS} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} />
        {[-0.13, 0.13].map((z) => (
          <mesh key={z} geometry={KNOB} material={BRASS_DARK} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.06, z * 1.25]} />
        ))}
        <group ref={tube} position={[0, 0.06, 0]} rotation={[0, 0, REST]}>
          <group position={[0.18, 0, 0]}>
            <mesh geometry={TUBE} material={LACQUER} rotation={alongX} />
            <mesh geometry={TUBE_CAP} material={BRASS_DARK} rotation={[0, -Math.PI / 2, 0]} position={[-0.6, 0, 0]} />
            {RINGS.map(({ x, geo }) => (
              <mesh key={x} geometry={geo} material={BRASS} rotation={aroundX} position={[x, 0, 0]} />
            ))}
            {/* Para-sol de latão e a objetiva. */}
            <mesh geometry={SHADE} material={BRASS} rotation={alongX} position={[0.72, 0, 0]} />
            <mesh geometry={LENS} material={lensMaterial} rotation={[0, Math.PI / 2, 0]} position={[0.7, 0, 0]} />
            <mesh ref={glint} geometry={QUAD} material={glintMaterial} position={[0.88, 0, 0]} renderOrder={5} />
            {/* Ocular, inclinada para cima, e o botão de foco. */}
            <mesh geometry={EYEPIECE} material={BRASS_DARK} position={[-0.66, 0.05, 0]} rotation={[0, 0, 0.9]} />
            <mesh geometry={KNOB} material={BRASS} position={[-0.5, -0.09, 0]} />
            {/* Buscador em cima, preso por duas braçadeiras. */}
            <mesh geometry={FINDER} material={BRASS} rotation={alongX} position={[0.08, 0.15, 0]} />
            {[-0.04, 0.2].map((x) => (
              <mesh key={x} geometry={KNOB} material={BRASS_DARK} position={[x, 0.12, 0]} scale={[0.6, 1.4, 0.6]} />
            ))}
          </group>
        </group>
      </group>
    </group>
  );
}
