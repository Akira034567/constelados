/** Erros, validação de entrada e miudezas das rotas. */
import { HEROES, type HeroId } from "../game/data/heroes";

/** Erro que vira resposta `{ erro, codigo }` com o status dado (4xx). */
export class ApiError extends Error {
  readonly status: number;
  readonly codigo: string;
  readonly extra: Record<string, unknown> | undefined;

  constructor(status: number, codigo: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.codigo = codigo;
    this.extra = extra;
  }
}

export const invalido = (message: string, codigo = "invalido") => new ApiError(400, codigo, message);
export const proibido = (message: string, codigo = "proibido") => new ApiError(403, codigo, message);
export const naoAchou = (message: string, codigo = "nao_encontrado") => new ApiError(404, codigo, message);
export const conflito = (message: string, codigo = "conflito", extra?: Record<string, unknown>) => new ApiError(409, codigo, message, extra);

export type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export function obj(v: unknown, nome: string): Obj {
  if (!isObj(v)) throw invalido(`${nome}: esperava um objeto`);
  return v;
}

export function texto(v: unknown, nome: string, max = 200): string {
  if (typeof v !== "string" || !v.trim()) throw invalido(`${nome}: esperava texto`);
  if (v.length > max) throw invalido(`${nome}: texto longo demais`);
  return v;
}

export function inteiro(v: unknown, nome: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw invalido(`${nome}: esperava um inteiro entre ${min} e ${max}`);
  return v;
}

export function lista(v: unknown, nome: string, max: number): unknown[] {
  if (!Array.isArray(v)) throw invalido(`${nome}: esperava uma lista`);
  if (v.length > max) throw invalido(`${nome}: no máximo ${max} itens`);
  return v;
}

export const isHeroId = (v: unknown): v is HeroId => typeof v === "string" && Object.prototype.hasOwnProperty.call(HEROES, v);

/** Hash curto e estável (cyrb53) de um texto. */
export function hash53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Sem letras que se confundem (0/O, 1/I/L): o código da sala é ditado em voz alta. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function codigoSala(length = 6): string {
  const buf = new Uint8Array(length);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** 0 ou 1, do sorteio criptográfico (quem começa o duelo). */
export function moeda(): 0 | 1 {
  const buf = new Uint8Array(1);
  globalThis.crypto.getRandomValues(buf);
  return (buf[0]! & 1) as 0 | 1;
}

export const iso = (d: Date) => d.toISOString();
export const addMs = (isoDate: string, ms: number) => new Date(Date.parse(isoDate) + ms).toISOString();
