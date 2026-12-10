import { useEffect, useState } from "react";

/** A hora de agora, atualizada a cada `every` ms (a rotação dos banners troca sozinha na tela). */
export function useNow(every = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "21 dez". */
export const shortDate = (date: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;

/** Último dia de uma janela que termina em `end` (a virada é à meia-noite). */
export const lastDay = (end: Date) => new Date(end.getTime() - 1);

/** "11d 4h", "5h 20min", "12min". */
export function timeLeft(until: Date, now: Date): string {
  const minutes = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return `${hours}h ${minutes % 60}min`;
  return `${minutes}min`;
}
