import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useNav } from "../app/nav";
import { useMeta } from "../store/meta";
import { Dust, Elixirs, Fragments } from "./bits";
import { IconButton } from "./Button";

interface Props {
  title?: ReactNode;
  /** Linha pequena acima do título (contexto: "Expedição · Céu II"). */
  kicker?: ReactNode;
  back?: boolean;
  right?: ReactNode;
  currencies?: boolean;
}

export function TopBar({ title, kicker, back = false, right, currencies = true }: Props) {
  const fragments = useMeta((s) => s.save.fragments);
  const dust = useMeta((s) => s.save.dust);
  const elixirs = useMeta((s) => s.save.elixirs);
  const goBack = useNav((s) => s.back);
  return (
    <header className="safe-top relative z-20 flex items-center gap-2.5 px-4 pb-2">
      {back && (
        <IconButton aria-label="Voltar" onClick={goBack}>
          <ChevronLeft size={22} />
        </IconButton>
      )}
      {title ? (
        <div className="min-w-0 flex-1">
          {kicker && <div className="label truncate !text-[9.5px] !text-gold/80">{kicker}</div>}
          <h1 className="display truncate text-[26px] leading-tight text-star max-[390px]:text-[22px] max-[360px]:text-[20px]">{title}</h1>
        </div>
      ) : (
        <div className="flex-1" />
      )}
      {currencies && (
        // Em tela estreita (iPhone SE) as moedas apertam, para o título caber inteiro.
        <div
          className="glass interactive flex h-9 shrink-0 items-center gap-2.5 rounded-full px-3 text-[12.5px] max-[360px]:gap-1.5 max-[360px]:px-2.5 max-[360px]:text-[11.5px]"
          aria-label="Moedas"
        >
          <Fragments value={fragments} />
          <span className="h-3.5 w-px bg-star/12 max-[360px]:hidden" />
          <Elixirs value={elixirs} />
          <span className="h-3.5 w-px bg-star/12 max-[360px]:hidden" />
          <Dust value={dust} />
        </div>
      )}
      {right}
    </header>
  );
}
