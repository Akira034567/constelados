import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/** Para onde a câmera está olhando, compartilhado entre as cenas para as transições serem suaves. */
const look = new THREE.Vector3(0, 1, 0);
const desired = new THREE.Vector3();
const goal = new THREE.Vector3();

export interface RigOptions {
  target: [number, number, number];
  /** Largura (em unidades do mundo) que precisa caber na tela, qualquer que seja o aparelho. */
  fitWidth: number;
  elevation: number;
  fov?: number;
  /** Rotação extra em volta do alvo, em radianos. */
  yaw?: number;
  /** Rapidez da transição (maior = mais rápido). */
  speed?: number;
}

/** Desliza a câmera até o enquadramento da cena, ajustando a distância à proporção da tela. */
export function useCameraRig(options: RigOptions | (() => RigOptions)) {
  useFrame(({ camera, size }, delta) => {
    const { target, fitWidth, elevation, fov = 40, yaw = 0, speed = 4 } = typeof options === "function" ? options() : options;
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    const aspect = size.width / size.height;
    const hHalf = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect);
    const distance = fitWidth / 2 / Math.tan(hHalf);
    const el = THREE.MathUtils.degToRad(elevation);
    goal.set(...target);
    desired.set(Math.sin(yaw) * Math.cos(el) * distance, Math.sin(el) * distance, Math.cos(yaw) * Math.cos(el) * distance).add(goal);
    const k = 1 - Math.exp(-speed * delta);
    cam.position.lerp(desired, k);
    look.lerp(goal, k);
    cam.lookAt(look);
  });
}
