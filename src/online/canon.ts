/**
 * JSON com as chaves em ordem, em qualquer profundidade. O canal devolve o comando como o Postgres o
 * guardou (`jsonb`), e o `jsonb` não guarda a ordem das chaves: `{ type, unitId, to }` volta como
 * `{ to, type, unitId }`. Comparar pelo texto cru faria o app não reconhecer o próprio comando.
 */
export function canonJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return v;
    const entries = Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries);
  });
}

/** O mesmo comando, não importa a ordem das chaves. */
export const sameCommand = (a: unknown, b: unknown): boolean => canonJson(a) === canonJson(b);
