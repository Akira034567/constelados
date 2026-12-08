import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useNav } from "../app/nav";
import { useMeta } from "../store/meta";
import { Dust, Fragments } from "./bits";
import { IconButton } from "./Button";

interface Props {
  title?: ReactNode;
  back?: boolean;
  right?: ReactNode;
  currencies?: boolean;
}

export function TopBar({ title, back = false, right, currencies = true }: Props) {
  const fragments = useMeta((s) => s.save.fragments);
  const dust = useMeta((s) => s.save.dust);
  const goBack = useNav((s) => s.back);
  return (
    <header className="safe-top relative z-20 flex items-center gap-2 px-4 pb-2">
      {back && (
        <IconButton aria-label="Voltar" onClick={goBack}>
          <ChevronLeft size={22} />
        </IconButton>
      )}
      {title && <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold tracking-wide">{title}</h1>}
      {!title && <div className="flex-1" />}
      {currencies && (
        <div className="glass interactive flex items-center gap-3 rounded-full px-3.5 py-2 text-sm">
          <Fragments value={fragments} />
          <Dust value={dust} />
        </div>
      )}
      {right}
    </header>
  );
}
