import { Outlines } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { EnemyKind } from "../data/enemies";
import { ENEMY_MODELS, useEnemyModel, type EnemyModel } from "./enemyModels";
import { GEO, glow, toon } from "./toon";
import { useQuality } from "./quality";

const SHARD = "#6b2fa0";
const SHARD_LIGHT = "#9a4fd0";
const OUTLINE = "#ff7aa8";
/** Tinta da fase 2 do Eclipse: o ouro da coroa vira vermelho. */
const ENRAGED = new THREE.Color(1, 0.32, 0.26);

/** Aro vermelho no chão: o "pedestal" dos Eclipsados, para ler de longe quem é inimigo. */
function Base({ size = 1 }: { size?: number }) {
  return <mesh geometry={GEO.ring} material={glow("#ff3b6b", 1.6)} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={size} />;
}

/**
 * Eclipsado com modelo do Meshy (`enemyModels.ts`). A peça do tabuleiro gira para a mira; este
 * desfaz o giro para o modelo, quase chato, ficar de frente para a câmera (menos o Pulsar), e o
 * inclina para trás em parte do ângulo da câmera: do alto do tabuleiro ele ficaria achatado. O Cometa
 * espelha quando mira para a direita, para a cabeça ir na frente.
 */
function ModelFigure({ kind, spec, object, phase }: { kind: EnemyKind; spec: EnemyModel; object: THREE.Object3D; phase: number }) {
  const face = useRef<THREE.Group>(null);
  const float = useRef<THREE.Group>(null);
  const tilt = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const seed = useMemo(() => Math.random() * 10, []);
  const turn = useMemo(() => ({ q: new THREE.Quaternion(), e: new THREE.Euler(), at: new THREE.Vector3() }), []);
  const enraged = kind === "eclipse" && phase >= 2;

  // Fase 2 do Eclipse: a coroa fica vermelha, como na figura de código. Os materiais vêm divididos
  // com o arquivo; esta peça troca pelos seus, tingidos, e devolve os originais ao sair da fase.
  useEffect(() => {
    if (!enraged) return;
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      swapped.push([mesh, mesh.material]);
      const tint = (m: THREE.Material) => {
        const copy = m.clone() as THREE.MeshStandardMaterial;
        copy.color?.multiply(ENRAGED);
        copy.emissive?.multiply(ENRAGED);
        return copy;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
    });
    return () => {
      for (const [mesh, original] of swapped) {
        for (const m of [mesh.material].flat()) m.dispose();
        mesh.material = original;
      }
    };
  }, [object, enraged]);

  useFrame(({ clock, camera }, delta) => {
    const t = clock.elapsedTime + seed;
    const g = face.current;
    if (g && !spec.turns && g.parent) {
      g.parent.getWorldQuaternion(turn.q);
      const yaw = turn.e.setFromQuaternion(turn.q, "YXZ").y;
      g.rotation.y = -yaw;
      const side = Math.sin(yaw);
      if (spec.mirrors && Math.abs(side) > 0.5) g.scale.x = side > 0 ? -1 : 1;
      if (tilt.current) {
        // Inclina em torno do próprio centro, para não recuar para a casa de trás.
        tilt.current.getWorldPosition(turn.at);
        const elevation = Math.atan2(camera.position.y - turn.at.y, Math.hypot(camera.position.x - turn.at.x, camera.position.z - turn.at.z));
        tilt.current.rotation.x = -Math.max(0, elevation) * (spec.lean ?? 0.55);
      }
    }
    const f = float.current;
    if (!f) return;
    // O Asteroide é pesado: não flutua.
    f.position.y = spec.y + (kind === "asteroide" ? 0 : Math.sin(t * 2.4) * 0.04);
    if (kind === "labareda") {
      // Chama que tremula.
      const k = 1 + Math.sin(t * 9) * 0.05 + Math.sin(t * 13.7) * 0.03;
      f.scale.set(1, k, 1);
    } else if (kind === "gigante") {
      // Estrela inchada que pulsa, prestes a colapsar.
      f.scale.setScalar(1 + Math.sin(t * 3.2) * 0.04);
    }
    // O anel de escudos da Anã Branca gira no próprio plano; o disco do Quasar, em torno dos jatos.
    if (spin.current && kind === "ana_branca") spin.current.rotation.z += delta * 0.35;
    if (spin.current && kind === "quasar") spin.current.rotation.y += delta * 0.5;
    // A coroa do Eclipse gira no próprio plano, de frente para a câmera.
    if (spin.current && kind === "eclipse") spin.current.rotation.z += delta * 0.3;
  });

  return (
    <group>
      {/* O Eclipse não tem aro: é o chefe, ocupa as quatro casas. */}
      {kind !== "eclipse" && <Base size={kind === "gigante" ? 1.1 : 1} />}
      <group ref={face}>
        <group ref={float} position={[0, spec.y, 0]}>
          <group ref={tilt}>
            <group ref={spin}>
              <primitive object={object} />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * Eclipsados: cristais, lentes e buracos escuros com brilho magenta, o contraste dos heróis claros.
 * Quem tem modelo pronto (`ENEMY_MODELS`) usa o modelo; a figura de código abaixo fica enquanto ele
 * carrega ou se não carregar.
 */
export function EnemyFigure({ kind, phase = 1, facing = 0 }: { kind: EnemyKind; phase?: number; facing?: number }) {
  const model = useEnemyModel(kind);
  const spec = ENEMY_MODELS[kind];
  const ref = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const pulse = useRef<THREE.Group>(null);
  const seed = useMemo(() => Math.random() * 10, []);
  const { outlines } = useQuality();

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime + seed;
    if (ref.current) ref.current.position.y = Math.sin(t * 2.4) * 0.04;
    // A coroa do Eclipse gira no próprio plano (de frente para a câmera); o resto gira em pé.
    if (spin.current) spin.current.rotation[kind === "eclipse" ? "z" : "y"] += delta * (kind === "eclipse" ? 0.6 : 1.4);
    // Chama que tremula (Labareda) e estrela que pulsa prestes a colapsar (Gigante Vermelha).
    if (pulse.current) {
      const k = kind === "labareda" ? 1 + Math.sin(t * 9) * 0.06 + Math.sin(t * 13.7) * 0.04 : 1 + Math.sin(t * 3.2) * 0.05;
      pulse.current.scale.set(kind === "labareda" ? 1 : k, k, kind === "labareda" ? 1 : k);
    }
  });

  const line = outlines ? <Outlines thickness={0.02} color={OUTLINE} /> : null;

  if (model && spec) return <ModelFigure kind={kind} spec={spec} object={model} phase={phase} />;

  if (kind === "fragmento") {
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group ref={spin} position={[0, 0.5, 0]}>
            <mesh geometry={GEO.orb} material={toon(SHARD)} scale={[0.26, 0.42, 0.26]}>
              {line}
            </mesh>
            <mesh geometry={GEO.orb} material={toon(SHARD_LIGHT)} position={[0.2, -0.12, 0.05]} rotation={[0, 0, 0.6]} scale={[0.11, 0.22, 0.11]}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={glow("#ff3b6b", 2.6)} scale={0.09} position={[0, 0.04, 0.22]} />
          </group>
        </group>
      </group>
    );
  }

  if (kind === "lente") {
    return (
      <group rotation={[0, facing, 0]}>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.55, 0]}>
            <mesh geometry={GEO.torus} material={toon(SHARD)} scale={0.26}>
              {line}
            </mesh>
            <mesh geometry={GEO.disc} material={glow("#ff4fd8", 1.8)} scale={0.2} />
            <mesh geometry={GEO.disc} material={glow("#ff4fd8", 1.8)} scale={0.2} rotation={[0, Math.PI, 0]} />
            <mesh geometry={GEO.cone} material={toon(SHARD_LIGHT)} position={[0, -0.36, 0]} rotation={[Math.PI, 0, 0]} scale={[0.07, 0.2, 0.07]} />
          </group>
        </group>
      </group>
    );
  }

  if (kind === "buraco") {
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.5, 0]}>
            <mesh geometry={GEO.sphere} scale={0.24}>
              <meshBasicMaterial color="#020108" />
            </mesh>
            <group ref={spin} rotation={[0.5, 0, 0.2]}>
              <mesh geometry={GEO.torus} material={glow("#ff8a3d", 2)} scale={[0.4, 0.4, 0.5]} rotation={[Math.PI / 2, 0, 0]} />
            </group>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "cometa") {
    // Núcleo de gelo escuro com a cauda acesa para trás (a frente da peça é +z).
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.5, 0.08]}>
            <mesh geometry={GEO.ball} material={toon("#3a2c6e")} scale={0.2}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={glow("#9fe8ff", 2.2)} scale={0.08} position={[0, 0.02, 0.16]} />
            {[
              [0, 0, 0.16, 0.62],
              [0.09, 0.05, 0.1, 0.48],
              [-0.09, -0.04, 0.1, 0.44],
            ].map(([x, y, w, len], i) => (
              <mesh
                key={i}
                geometry={GEO.cone}
                material={glow(i === 0 ? "#7fd8ff" : "#d57bff", i === 0 ? 1.8 : 1.4)}
                position={[x!, y!, -0.12 - len! / 2]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[w!, len!, w!]}
              />
            ))}
          </group>
        </group>
      </group>
    );
  }

  if (kind === "meteoro") {
    // Rocha em brasa, mais alta que os outros: vem de cima.
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group ref={spin} position={[0, 0.62, 0]}>
            <mesh geometry={GEO.ball} material={toon("#4d3440")} scale={[0.24, 0.21, 0.23]} rotation={[0.4, 0.3, 0.2]}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={toon("#5e4150")} scale={0.12} position={[0.15, 0.1, 0.06]}>
              {line}
            </mesh>
            {[
              [0.1, -0.05, 0.19],
              [-0.16, 0.04, 0.12],
              [0.02, 0.15, -0.16],
            ].map(([x, y, z], i) => (
              <mesh key={i} geometry={GEO.orb} material={glow("#ff8a3d", 2.4)} scale={0.045} position={[x!, y!, z!]} />
            ))}
          </group>
          {/* Rastro de fogo para cima e para trás: ele vem caindo. */}
          {[
            [0, 0.86, -0.16, 0.12, 0.42, "#ff6a2b"],
            [0.1, 0.8, -0.1, 0.07, 0.3, "#ffb04f"],
            [-0.1, 0.78, -0.12, 0.07, 0.28, "#ffb04f"],
          ].map(([x, y, z, w, len, c], i) => (
            <mesh key={i} geometry={GEO.cone} material={glow(c as string, 1.7)} position={[x as number, y as number, z as number]} rotation={[-0.7, 0, 0]} scale={[w as number, len as number, w as number]} />
          ))}
        </group>
      </group>
    );
  }

  if (kind === "pulsar") {
    // Núcleo brilhante com os dois feixes no eixo da mira (para a frente e para trás).
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.52, 0]}>
            <mesh geometry={GEO.sphere} material={toon(SHARD)} scale={0.17}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={glow("#a6f0ff", 2.6)} scale={0.09} />
            {[1, -1].map((side) => (
              <mesh
                key={side}
                geometry={GEO.cone}
                material={glow("#ff4fd8", 1.9)}
                position={[0, 0, side * 0.36]}
                rotation={[side * (Math.PI / 2), 0, 0]}
                scale={[0.07, 0.38, 0.07]}
              />
            ))}
            <group ref={spin}>
              <mesh geometry={GEO.torus} material={glow("#a6f0ff", 1.4)} scale={[0.3, 0.3, 0.6]} rotation={[0, 0, Math.PI / 2]} />
            </group>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "ana_branca") {
    // Estrela pequena e pálida, com um anel de escudos em volta.
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.5, 0]}>
            <mesh geometry={GEO.sphere} material={glow("#e9f1ff", 1.5)} scale={0.15} />
            <mesh geometry={GEO.torus} material={toon("#b9c6ff")} scale={[0.22, 0.22, 0.5]} rotation={[Math.PI / 2, 0, 0]}>
              {line}
            </mesh>
            <group rotation={[0.45, 0, 0.15]}>
            <group ref={spin}>
              {Array.from({ length: 6 }, (_, i) => {
                const a = (i / 6) * Math.PI * 2;
                return (
                  <mesh key={i} geometry={GEO.orb} material={toon("#d9e2ff")} position={[Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34]} scale={[0.07, 0.11, 0.03]} rotation={[0, -a + Math.PI / 2, 0]}>
                    {line}
                  </mesh>
                );
              })}
            </group>
            </group>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "magnetar") {
    // Núcleo escuro com as alças do campo magnético girando.
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.52, 0]}>
            <mesh geometry={GEO.orb} material={toon("#24183f")} scale={0.19}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={glow("#5fd0ff", 2.4)} scale={0.06} position={[0, 0, 0.17]} />
            <group ref={spin}>
              <mesh geometry={GEO.torus} material={glow("#5fd0ff", 1.7)} scale={[0.22, 0.38, 0.5]} position={[0.2, 0, 0]} />
              <mesh geometry={GEO.torus} material={glow("#5fd0ff", 1.7)} scale={[0.22, 0.38, 0.5]} position={[-0.2, 0, 0]} />
            </group>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "labareda") {
    // Chama em camadas que tremula, com um miolo escuro.
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group ref={pulse} position={[0, 0.2, 0]}>
            <mesh geometry={GEO.cone} material={glow("#ff4a2b", 1.6)} position={[0, 0.3, 0]} scale={[0.24, 0.62, 0.24]} />
            <mesh geometry={GEO.cone} material={glow("#ff9a3d", 1.9)} position={[0.12, 0.24, 0.06]} rotation={[0, 0.8, -0.35]} scale={[0.12, 0.38, 0.12]} />
            <mesh geometry={GEO.cone} material={glow("#ff9a3d", 1.9)} position={[-0.12, 0.22, -0.04]} rotation={[0, 0.3, 0.4]} scale={[0.11, 0.34, 0.11]} />
            <mesh geometry={GEO.cone} material={glow("#ffe08a", 2.2)} position={[0, 0.24, 0.05]} scale={[0.1, 0.32, 0.1]} />
            <mesh geometry={GEO.ball} material={toon(SHARD)} position={[0, 0.12, 0]} scale={0.13}>
              {line}
            </mesh>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "asteroide") {
    // Rocha pesada e irregular: não flutua, só balança.
    return (
      <group>
        <Base />
        <group position={[0, 0.4, 0]}>
          <mesh geometry={GEO.ball} material={toon("#5b5470")} scale={[0.33, 0.27, 0.3]} rotation={[0.3, 0.5, 0.1]}>
            {line}
          </mesh>
          <mesh geometry={GEO.ball} material={toon("#47405a")} scale={0.17} position={[0.2, 0.14, -0.06]} rotation={[0.8, 0, 0.4]}>
            {line}
          </mesh>
          <mesh geometry={GEO.ball} material={toon("#6a6382")} scale={0.12} position={[-0.2, 0.1, 0.12]}>
            {line}
          </mesh>
          <mesh geometry={GEO.disc} material={toon("#2e2840")} scale={0.07} position={[0.05, 0.02, 0.3]} />
          <mesh geometry={GEO.disc} material={toon("#2e2840")} scale={0.045} position={[-0.12, -0.08, 0.27]} rotation={[0, -0.4, 0]} />
          <mesh geometry={GEO.ball} material={glow("#ff3b6b", 2.2)} scale={0.05} position={[0.12, 0.08, 0.28]} />
        </group>
      </group>
    );
  }

  if (kind === "gigante") {
    // Estrela inchada e vermelha que pulsa: prestes a colapsar.
    return (
      <group>
        <Base size={1.1} />
        <group ref={ref}>
          <group ref={pulse} position={[0, 0.56, 0]}>
            <mesh geometry={GEO.sphere} material={toon("#b8323a")} scale={0.33}>
              {line}
            </mesh>
            <mesh geometry={GEO.sphere} material={glow("#ff6a3d", 1.3)} scale={0.2} position={[0, 0.02, 0.17]} />
            <mesh geometry={GEO.disc} material={toon("#7a1f2a")} scale={0.06} position={[-0.14, 0.12, 0.29]} rotation={[-0.3, -0.45, 0]} />
            <mesh geometry={GEO.disc} material={toon("#7a1f2a")} scale={0.04} position={[0.17, -0.1, 0.28]} rotation={[0.2, 0.5, 0]} />
            {/* Protuberâncias: labaredas soltas em volta, de estrela instável. */}
            <group ref={spin}>
              {[0.3, 1.5, 2.6, 3.7, 5.0].map((a, i) => (
                <mesh
                  key={i}
                  geometry={GEO.cone}
                  material={glow(i % 2 ? "#ffb04f" : "#ff6a3d", 1.8)}
                  position={[Math.cos(a) * 0.36, Math.sin(a) * 0.36 * 0.8, Math.sin(a * 2) * 0.12]}
                  rotation={[0, 0, a - Math.PI / 2]}
                  scale={[0.06, 0.16 + (i % 3) * 0.04, 0.06]}
                />
              ))}
            </group>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "espectro") {
    // Vulto que flutua alto: corpo afinando para baixo, olhos acesos e um halo com as cores do espectro.
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.52, 0]}>
            <mesh geometry={GEO.cone} material={toon("#2a1840")} rotation={[Math.PI, Math.PI / 4, 0]} scale={[0.22, 0.52, 0.22]}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={toon("#2a1840")} position={[0, 0.26, 0]} scale={0.15}>
              {line}
            </mesh>
            {[-0.055, 0.055].map((x) => (
              <mesh key={x} geometry={GEO.ball} material={glow("#7cf7ff", 2.8)} scale={0.03} position={[x, 0.28, 0.13]} />
            ))}
            <group ref={spin} position={[0, 0.44, 0]} rotation={[0.35, 0, 0]}>
              {["#ff4f6b", "#ffb34f", "#f4ff6a", "#5fff9a", "#5fc8ff", "#a66bff"].map((c, i) => {
                const a = (i / 6) * Math.PI * 2;
                return <mesh key={c} geometry={GEO.ball} material={glow(c, 1.8)} scale={0.035} position={[Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2]} />;
              })}
            </group>
          </group>
        </group>
      </group>
    );
  }

  if (kind === "quasar") {
    // Disco de acreção em volta de um núcleo negro, com os dois jatos.
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.52, 0]}>
            <mesh geometry={GEO.sphere} scale={0.15}>
              <meshBasicMaterial color="#020108" />
            </mesh>
            <group ref={spin}>
              <mesh geometry={GEO.disc} material={glow("#c060ff", 1.2)} scale={0.36} rotation={[-Math.PI / 2, 0, 0]} />
              <mesh geometry={GEO.disc} material={glow("#c060ff", 1.2)} scale={0.36} rotation={[Math.PI / 2, 0, 0]} />
              <mesh geometry={GEO.torus} material={glow("#ffd27a", 1.8)} scale={[0.24, 0.24, 0.5]} rotation={[Math.PI / 2, 0, 0]} />
            </group>
            <mesh geometry={GEO.cone} material={glow("#9ad8ff", 2)} position={[0, 0.3, 0]} scale={[0.06, 0.42, 0.06]} />
            <mesh geometry={GEO.cone} material={glow("#9ad8ff", 2)} position={[0, -0.3, 0]} rotation={[Math.PI, 0, 0]} scale={[0.06, 0.3, 0.06]} />
          </group>
        </group>
      </group>
    );
  }

  // Eclipse: disco negro com a coroa acesa; na fase 2 a coroa fica vermelha.
  const corona = phase >= 2 ? "#ff4a3d" : "#ffd27a";
  return (
    <group ref={ref}>
      <group position={[0, 1.05, 0]}>
        <mesh geometry={GEO.sphere} scale={0.62}>
          <meshBasicMaterial color="#020108" />
        </mesh>
        <group ref={spin}>
          <mesh geometry={GEO.torus} material={glow(corona, 2.4)} scale={[0.78, 0.78, 1.4]} />
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return (
              <mesh
                key={i}
                geometry={GEO.cone}
                material={glow(corona, 2)}
                position={[Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0]}
                rotation={[0, 0, a - Math.PI / 2]}
                scale={[0.06, 0.24, 0.06]}
              />
            );
          })}
        </group>
      </group>
    </group>
  );
}
