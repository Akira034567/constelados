import { Copy, GraduationCap, Trash2, Upload } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { exportCode, type Quality } from "../game/core/save";
import {
  importSave,
  replayTutorial,
  resetSave,
  updateSettings,
  useMeta,
} from "../store/meta";
import { Button } from "../ui/Button";
import { haptic } from "../ui/feedback";
import { describeScreen } from "../ui/screenProbe";
import { Sheet } from "../ui/Sheet";

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange(value: boolean): void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-14 w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left"
      onClick={() => {
        haptic("tap");
        onChange(!value);
      }}
      aria-pressed={value}
    >
      <span>
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint && <span className="block text-[12px] text-dim">{hint}</span>}
      </span>
      <span
        className={`relative h-[26px] w-[46px] shrink-0 rounded-full transition-colors ${value ? "btn-gold" : "bg-ink-600"}`}
      >
        <span
          className={`absolute top-[3px] size-5 rounded-full bg-white shadow-md transition-[left] ${value ? "left-[23px]" : "left-[3px]"}`}
        />
      </span>
    </button>
  );
}

const QUALITIES: { value: Quality; label: string }[] = [
  { value: "low", label: "Baixa" },
  { value: "medium", label: "Média" },
  { value: "high", label: "Alta" },
];

export function SettingsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose(): void;
}) {
  const save = useMeta((s) => s.save);
  const online = useMeta((s) => s.mode === "online");
  const { settings } = save;
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // Medido a cada abertura: a tela pode ter mudado (girou, o iOS ajustou a janela).
  const [screenInfo, setScreenInfo] = useState("");
  useEffect(() => {
    if (open) setScreenInfo(describeScreen());
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Ajustes">
      <div className="space-y-5">
        <section>
          <h3 className="label mb-2">Gráficos</h3>
          <div className="well grid grid-cols-3 rounded-full p-1">
            {QUALITIES.map((q) => {
              const on = settings.quality === q.value;
              return (
                <button
                  key={q.value}
                  type="button"
                  aria-pressed={on}
                  className={`relative h-10 rounded-full text-[13px] font-bold transition-colors ${on ? "text-ink-950" : "text-dim"}`}
                  onClick={() => {
                    haptic("tap");
                    updateSettings({ quality: q.value });
                  }}
                >
                  {on && (
                    <motion.span
                      layoutId="quality-pill"
                      className="btn-gold absolute inset-0 rounded-full"
                      transition={{
                        type: "spring",
                        stiffness: 520,
                        damping: 38,
                      }}
                    />
                  )}
                  <span className="relative">{q.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 px-1 text-[12px] text-dim">
            Alta liga o brilho (bloom). Baixa reduz a resolução para poupar
            bateria.
          </p>
        </section>

        <section>
          <h3 className="label mb-2">Jogo</h3>
          <div className="well divide-y divide-star/[0.06] rounded-[18px]">
            <Toggle
              label="Som"
              value={settings.sound}
              onChange={(sound) => updateSettings({ sound })}
            />
            <Toggle
              label="Vibração"
              hint="Android. O iOS não deixa vibrar pelo navegador."
              value={settings.haptics}
              onChange={(haptics) => updateSettings({ haptics })}
            />
            <Toggle
              label="Reduzir movimento"
              hint="Sem tremor de câmera, revelação curta."
              value={settings.reducedMotion}
              onChange={(reducedMotion) => updateSettings({ reducedMotion })}
            />
          </div>
          <Button
            className="mt-2 w-full text-[13px]"
            onClick={() => {
              replayTutorial();
              onClose();
            }}
          >
            <GraduationCap size={16} /> Rever o tutorial
          </Button>
        </section>

        <section className="space-y-2">
          <h3 className="label">Conta</h3>
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="w-full text-[13px]"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(exportCode(save));
                  setMessage(
                    "Código copiado. Cole em outro aparelho para levar sua conta.",
                  );
                } catch {
                  setCode(exportCode(save));
                  setMessage("Copie o código abaixo.");
                }
              }}
            >
              <Copy size={16} /> Exportar
            </Button>
            <Button
              className="w-full text-[13px]"
              disabled={!code.trim() || online}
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
              <Upload size={16} /> Importar
            </Button>
          </div>
          <textarea
            className="interactive well h-20 w-full resize-none rounded-[16px] p-3 font-mono text-xs text-star outline-none placeholder:text-faint focus:ring-2 focus:ring-gold/50"
            placeholder={online ? "A conta online não importa código" : "Cole aqui um código de conta para importar"}
            disabled={online}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            style={{ userSelect: "text" }}
          />
          {message && (
            <p className="px-1 text-[13px] text-gold-soft">{message}</p>
          )}
          <Button
            variant={confirmReset ? "danger" : "ghost"}
            className="w-full text-[13px]"
            sound={confirmReset ? "error" : "tap"}
            onClick={() => {
              if (!confirmReset) return setConfirmReset(true);
              setConfirmReset(false);
              resetSave().then(
                () => setMessage("Conta apagada. Um céu novo começa."),
                () => setMessage("Sem conexão com o servidor: a conta não foi apagada."),
              );
            }}
          >
            <Trash2 size={16} />{" "}
            {confirmReset ? "Toque de novo para apagar tudo" : "Apagar conta"}
          </Button>
        </section>

        <section className="space-y-1 text-[12px] text-dim">
          <h3 className="label mb-1.5">Créditos</h3>
          <p>
            Estrelas e traçados das constelações: d3-celestial, de Olaf Frohn
            (licença BSD-3).
          </p>
          <p>
            Corpos e animações dos heróis 3D: Quaternius (CC0, domínio público).
          </p>
        </section>
        <div className="rule" />
        <p className="display text-center text-[13px] tracking-[0.2em] text-faint">
          CONSTELADOS · v0.1 · semente {save.seed}
        </p>
        {screenInfo && (
          <p className="px-2 text-center font-mono text-[10px] leading-relaxed text-faint">
            {screenInfo}
          </p>
        )}
      </div>
    </Sheet>
  );
}
