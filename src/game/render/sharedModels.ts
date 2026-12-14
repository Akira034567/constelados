import * as THREE from "three";

/**
 * Memória dos modelos carregados de arquivo: as imagens decodificadas, que só servem para subir para a
 * placa de vídeo, e os modelos divididos entre as peças (inimigos, corpo do Dragão), que saem da placa
 * quando a última peça sai de cena. Os heróis têm o próprio conjunto (`heroModels.ts`), com as mesmas regras.
 */

/** Cada textura dos materiais das malhas de `root`. */
export function texturesOf(root: THREE.Object3D): Set<THREE.Texture> {
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  return textures;
}

/**
 * A imagem decodificada de uma textura só serve para subir para a placa de vídeo. Guardada depois
 * disso, ela ocupava a memória uma segunda vez (16 MB por imagem 2048², 4 MB por imagem 1024²), e
 * no celular a memória da placa e a do resto são uma só: com alguns modelos na tela, o navegador ficava
 * sem espaço para as texturas (que saíam pretas) ou derrubava a página. Assim que todas as texturas que
 * usam a imagem subiram, ela é fechada.
 *
 * Fechada, a imagem não sobe de novo. O three.js só sobe outra vez se a imagem mudar de versão ou se os
 * parâmetros da textura mudarem, e nenhum dos dois acontece com um modelo pronto. Por isso, um modelo
 * descartado da placa não é usado de novo (o próximo pedido carrega o arquivo), e a placa de vídeo
 * perdida é tratada à parte (`resetHeroModels`, `resetSharedModels`).
 */
export function freeDecodedAfterUpload(root: THREE.Object3D) {
  if (typeof ImageBitmap === "undefined") return;
  const bySource = new Map<THREE.Texture["source"], THREE.Texture[]>();
  for (const texture of texturesOf(root)) {
    if (!(texture.source.data instanceof ImageBitmap)) continue;
    const list = bySource.get(texture.source);
    if (list) list.push(texture);
    else bySource.set(texture.source, [texture]);
  }
  for (const [source, textures] of bySource) {
    const pending = new Set(textures);
    for (const texture of textures) {
      texture.onUpdate = () => {
        texture.onUpdate = null;
        pending.delete(texture);
        if (pending.size === 0) (source.data as ImageBitmap).close();
      };
    }
  }
}

/**
 * Libera a memória de vídeo de um modelo. Geometrias e texturas divididas com um arquivo carregado só
 * perdem a cópia na placa: voltam a subir se outro modelo usar. Com `final`, ninguém mais vai usar: as
 * imagens decodificadas também são soltas na hora, sem esperar a coleta.
 */
export function disposeModel(root: THREE.Object3D, final = false) {
  const textures = texturesOf(root);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  });
  for (const t of textures) {
    t.dispose();
    const image: unknown = t.source.data;
    if (final && typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
  }
}

/**
 * Quanto um modelo sem peças em cena espera antes de sair da placa. Uma peça que volta logo (tentar a
 * fase de novo, o Eclipse invocando Fragmentos) reaproveita o carregado; sair da luta solta tudo.
 */
export const LINGER_MS = 5000;

/** Um modelo carregado e dividido entre as peças: peça com `retain`, devolva com `release`. */
export interface SharedModel<T> {
  readonly key: string;
  readonly value: Promise<T>;
}

interface Entry<T> extends SharedModel<T> {
  users: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Já saiu da placa: não volta a ser usado nem é descartado de novo. */
  dropped: boolean;
}

const stores: { reset(): void }[] = [];

/**
 * Modelos carregados de arquivo e divididos entre as peças em cena. Antes, cada um ficava na memória
 * para sempre: cada tipo de inimigo visto somava 12 MB de imagens decodificadas e 16 MB na placa de
 * vídeo, e iam junto para o início e a invocação.
 *
 * A conta é do modelo carregado, não do nome: depois de `resetSharedModels`, o mesmo nome volta a ser
 * carregado do zero, e soltar uma peça da placa anterior não pode descartar o modelo da nova.
 */
export function sharedModels<T>({ load, dispose, linger = LINGER_MS }: { load(key: string): Promise<T>; dispose(value: T): void; linger?: number }) {
  const entries = new Map<string, Entry<T>>();

  const drop = (entry: Entry<T>) => {
    if (entry.dropped) return;
    entry.dropped = true;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (entries.get(entry.key) === entry) entries.delete(entry.key);
    entry.value.then(dispose, () => undefined);
  };

  /** Sem peças: sai depois de `linger`, a não ser que alguém peça antes. De uma placa antiga, sai já. */
  const idle = (entry: Entry<T>) => {
    if (entries.get(entry.key) !== entry) return drop(entry);
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => entry.users === 0 && drop(entry), linger);
  };

  const get = (key: string): Entry<T> => {
    let entry = entries.get(key);
    if (!entry) {
      const created: Entry<T> = { key, value: load(key), users: 0, timer: undefined, dropped: false };
      created.value.then(
        // Carregado sem ninguém contando (`load`): não fica para sempre.
        () => created.users === 0 && idle(created),
        // Falhou (sem rede): o próximo pedido tenta de novo.
        () => entries.get(key) === created && entries.delete(key),
      );
      entries.set(key, created);
      entry = created;
    }
    return entry;
  };

  const store = {
    /** O modelo para uma peça que entrou em cena (devolva com `release` quando ela sair). */
    retain(key: string): SharedModel<T> {
      const entry = get(key);
      clearTimeout(entry.timer);
      entry.timer = undefined;
      entry.users++;
      return entry;
    },
    release(model: SharedModel<T>) {
      const entry = model as Entry<T>;
      entry.users--;
      if (entry.users === 0) idle(entry);
    },
    /** Só carrega, sem contar uma peça: se ninguém pedir, sai depois de `linger`. */
    load(key: string): Promise<T> {
      return get(key).value;
    },
    /** A placa de vídeo foi perdida: os próximos pedidos carregam do zero. */
    reset() {
      entries.clear();
    },
  };
  stores.push(store);
  return store;
}

/**
 * A placa de vídeo foi perdida e o canvas vai ser montado de novo. As imagens dos modelos já foram
 * fechadas depois de subir e não sobem de novo: cada modelo pedido daqui em diante é carregado do zero.
 * Os que ainda estão em cena saem quando a cena desmontar.
 */
export function resetSharedModels() {
  for (const store of stores) store.reset();
}
