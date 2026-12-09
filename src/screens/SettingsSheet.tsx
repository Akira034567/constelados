import { Copy, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { exportCode, type Quality } from "../game/core/save";
import { importSave, resetSave, updateSettings, useMeta } from "../store/meta";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange(value: boolean): void }) {
  return (
    <button type="button" className="flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left" onClick={() => onChange(!value)} aria-pressed={value}>
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-xs text-dim">{hint}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${value ? "bg-gold" : "bg-ink-600"}`}>
        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[left] ${value ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}

const QUALITIES: { value: Quality; label: string }[] = [
  { value: "low", label: "Baixa" },
  { value: "medium", label: "Média" },
  { value: "high", label: "Alta" },
];

export function SettingsSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const save = useMeta((s) => s.save);
  const { settings } = save;
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <Sheet open={open} onClose={onClose} title="Ajustes">
      <div className="space-y-5">
        <section>
          <h3 className="mb-2 text-xs font-bold tracking-widest text-dim uppercase">Gráficos</h3>
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-ink-950/60 p-1">
            {QUALITIES.map((q) => (
              <button
                key={q.value}
                type="button"
                className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${settings.quality === q.value ? "bg-star text-ink-950" : "text-dim"}`}
                onClick={() => updateSettings({ quality: q.value })}
              >
                {q.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-dim">Alta liga o brilho (bloom). Baixa tira o contorno e reduz a resolução.</p>
        </section>

        <section className="divide-y divide-star/10">
          <Toggle label="Som" value={settings.sound} onChange={(sound) => updateSettings({ sound })} />
          <Toggle label="Vibração" hint="Android. O iOS não permite vibrar pelo navegador." value={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} />
          <Toggle label="Reduzir movimento" hint="Sem tremor de câmera, revelação curta." value={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} />
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-bold tracking-widest text-dim uppercase">Conta</h3>
          <Button
            className="w-full"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(exportCode(save));
                setMessage("Código copiado. Cole em outro aparelho para levar sua conta.");
              } catch {
                setCode(exportCode(save));
                setMessage("Copie o código abaixo.");
              }
            }}
          >
            <Copy size={18} /> Exportar conta
          </Button>
          <textarea
            className="interactive h-20 w-full resize-none rounded-2xl bg-ink-950/70 p-3 font-mono text-xs text-star outline-none focus:ring-2 focus:ring-violet"
            placeholder="Cole aqui um código de conta"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            style={{ userSelect: "text" }}
          />
          <Button
            className="w-full"
            disabled={!code.trim()}
            onClick={() => {
              try {
                importSave(code);
                setMessage("Conta importada.");
                setCode("");
              } catch {
                setMessage("Esse código não é uma conta válida.");
              }
            }}
          >
            <Upload size={18} /> Importar conta
          </Button>
          {message && <p className="text-sm text-gold-soft">{message}</p>}
          <Button
            variant={confirmReset ? "danger" : "ghost"}
            className="w-full"
            sound={confirmReset ? "error" : "tap"}
            onClick={() => {
              if (!confirmReset) return setConfirmReset(true);
              resetSave();
              setConfirmReset(false);
              setMessage("Conta apagada. Um céu novo começa.");
            }}
          >
            <Trash2 size={18} /> {confirmReset ? "Toque de novo para apagar tudo" : "Apagar conta"}
          </Button>
        </section>
        <section className="space-y-1 text-xs text-dim">
          <h3 className="font-bold tracking-widest uppercase">Créditos</h3>
          <p>Estrelas e traçados das constelações: d3-celestial, de Olaf Frohn (licença BSD-3).</p>
          <p>Corpos e animações dos heróis 3D: Quaternius (CC0, domínio público).</p>
        </section>
        <p className="text-center text-xs text-faint">Constelados v0.1 · semente {save.seed}</p>
      </div>
    </Sheet>
  );
}
