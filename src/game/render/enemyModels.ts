import { useEffect, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ENEMIES, type EnemyKind } from "../data/enemies";
import { disposeModel, freeDecodedAfterUpload, sharedModels, type SharedModel } from "./sharedModels";

/**
 * Eclipsados com modelo pronto: todos. Gerados no Meshy a partir da arte de cada um e reduzidos por
 * `scripts/reduce-enemy.mjs` (uns 800 triângulos, 1600 no Eclipse; `public/models/enemies/<tipo>.glb`).
 * A figura montada em código em `EnemyFigure` serve de reserva enquanto o arquivo chega.
 */
export interface EnemyModel {
  /** Maior medida da peça (m) depois da escala. */
  size: number;
  /** Altura do centro da peça (m), antes da flutuação. */
  y: number;
  /**
   * Gira com a mira do inimigo. Só o Pulsar: os feixes dele saem no eixo da mira. Os outros vieram de
   * arte 2D e são quase chatos; de lado sumiriam, então ficam sempre de frente para a câmera.
   */
  turns?: boolean;
  /** Espelha quando mira para a direita (o Cometa tem a cabeça à esquerda e a cauda à direita). */
  mirrors?: boolean;
  /**
   * Quanto do ângulo da câmera a peça inclina para trás (padrão 0,55). A Lente vai quase toda: o
   * disco aceso fica fundo dentro do anel, e de cima a borda o esconderia. O Asteroide também, para
   * mostrar as crateras, que estão na frente. O Quasar não inclina: o disco dele é deitado, e inclinar
   * o poria de lado para a câmera.
   */
  lean?: number;
}

export const ENEMY_MODELS: Partial<Record<EnemyKind, EnemyModel>> = {
  fragmento: { size: 0.92, y: 0.56 },
  lente: { size: 0.95, y: 0.58, lean: 0.95 },
  // O anel é largo: maior que os outros para a esfera não ficar miúda.
  buraco: { size: 1.08, y: 0.56 },
  // Chefe 2×2: ocupa as quatro casas e fica no alto, sem o aro de inimigo (ver `EnemyFigure`).
  eclipse: { size: 2.1, y: 1.08 },
  cometa: { size: 1.0, y: 0.58, mirrors: true },
  // Vem de cima: mais alto que os outros.
  meteoro: { size: 0.78, y: 0.66 },
  labareda: { size: 0.92, y: 0.55 },
  // Os feixes são metade do comprimento: maior que os outros para o núcleo não sumir.
  pulsar: { size: 1.3, y: 0.55, turns: true },
  // Pesado: fica baixo e não flutua (ver `EnemyFigure`).
  asteroide: { size: 0.95, y: 0.44, lean: 0.9 },
  ana_branca: { size: 0.86, y: 0.58 },
  magnetar: { size: 0.98, y: 0.56 },
  gigante: { size: 0.96, y: 0.62 },
  espectro: { size: 1.08, y: 0.66 },
  quasar: { size: 0.98, y: 0.6, lean: 0 },
};

const HOSTED: Record<string, string> = JSON.parse(import.meta.env.VITE_MODEL_URLS ?? "{}");

/** Onde está o arquivo: `public/models/enemies/`, ou a URL que o build passar em `VITE_MODEL_URLS`. */
const modelUrl = (kind: EnemyKind) => HOSTED[`enemies/${kind}.glb`] ?? `${import.meta.env.BASE_URL}models/enemies/${kind}.glb`;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** O modelo já escalado e centrado na origem (a peça põe na altura certa). */
async function readModel(kind: EnemyKind): Promise<THREE.Object3D> {
  const model = ENEMY_MODELS[kind]!;
  const { scene } = await loader.loadAsync(modelUrl(kind));
  freeDecodedAfterUpload(scene);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = model.size / Math.max(size.x, size.y, size.z);
  scene.scale.setScalar(scale);
  scene.position.copy(center).multiplyScalar(-scale);
  const root = new THREE.Group();
  root.add(scene);
  return root;
}

/**
 * Os modelos carregados, divididos pelas peças em cena: cada tipo tem 3 texturas 1024² (12 MB de
 * imagem decodificada, 16 MB na placa de vídeo), que antes ficavam para sempre e iam junto da luta
 * para o início e a invocação. Agora a imagem é fechada depois de subir, e o modelo sai da placa
 * quando a última peça do tipo sai de cena.
 */
const models = sharedModels<THREE.Object3D>({
  load: (kind) => readModel(kind as EnemyKind),
  dispose: (root) => disposeModel(root, true),
});

/** O modelo de um tipo para uma peça em cena (devolva com `releaseEnemyModel`), ou `null` sem modelo pronto. */
export function retainEnemyModel(kind: EnemyKind): SharedModel<THREE.Object3D> | null {
  return ENEMY_MODELS[kind] ? models.retain(kind) : null;
}

export function releaseEnemyModel(model: SharedModel<THREE.Object3D>) {
  models.release(model);
}

/** Só espera o modelo carregar (os retratos, antes de fotografar a peça); sem peça em cena, ele sai logo. */
export function loadEnemyModel(kind: EnemyKind): Promise<THREE.Object3D> | null {
  return ENEMY_MODELS[kind] ? models.load(kind) : null;
}

/**
 * O que uma peça em cena segura: o modelo do próprio tipo e o de quem ela invoca no meio da luta (o
 * Eclipse, Fragmentos). Sem isso, com os primeiros Fragmentos já mortos, o modelo deles teria saído da
 * placa, e a invocação apareceria com a figura de código enquanto o arquivo carregava de novo.
 */
export function retainForPiece(kind: EnemyKind): { model: SharedModel<THREE.Object3D> | null; release(): void } {
  const model = retainEnemyModel(kind);
  const summons = ENEMIES[kind].summons;
  const ready = summons ? retainEnemyModel(summons) : null;
  return {
    model,
    release() {
      if (model) releaseEnemyModel(model);
      if (ready) releaseEnemyModel(ready);
    },
  };
}

/** Uma cópia do modelo para esta peça (divide malha e textura com o arquivo), ou `null` enquanto carrega. */
export function useEnemyModel(kind: EnemyKind): THREE.Object3D | null {
  const [object, setObject] = useState<{ kind: EnemyKind; root: THREE.Object3D } | null>(null);
  useEffect(() => {
    const piece = retainForPiece(kind);
    let live = true;
    // Falhou (sem rede): fica a figura de código, e a próxima peça tenta de novo.
    piece.model?.value.then(
      (template) => live && setObject({ kind, root: template.clone() }),
      () => undefined,
    );
    return () => {
      live = false;
      piece.release();
    };
  }, [kind]);
  return object?.kind === kind ? object.root : null;
}
