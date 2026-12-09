import { useState, type ReactNode } from "react";
import { Atelie3D } from "../art3d/Atelie3D";
import { CassiopeiaAtlas } from "../art/proto/CassiopeiaAtlas";
import { CassiopeiaDebug } from "../art/proto/CassiopeiaDebug";
import { CassiopeiaPapel } from "../art/proto/CassiopeiaPapel";
import { CassiopeiaVitral } from "../art/proto/CassiopeiaVitral";

/** Recorte do busto para as cartas. */
const BUST = "250 40 330 495";

interface StyleDef {
  key: "atlas" | "vitral" | "papel";
  letter: string;
  name: string;
  refs: string;
  pitch: string;
  Art: (props: { className?: string; viewBox?: string; stars?: boolean }) => ReactNode;
}

const STYLES: StyleDef[] = [
  {
    key: "atlas",
    letter: "A",
    name: "Atlas Celeste",
    refs: "Hevelius (1690), Bode (1801), Urania's Mirror (1824), Mucha",
    pitch:
      "Página de atlas antigo colorida à mão: nanquim de espessura variável, hachura de gravura no lado da sombra, aquarela e ouro em folha. Combina com a premissa: você é o Cartógrafo Celeste. A grade vermelha é a grade celeste real.",
    Art: CassiopeiaAtlas,
  },
  {
    key: "vitral",
    letter: "B",
    name: "Vitral Cósmico",
    refs: "Rosáceas góticas, Tiffany, Harry Clarke, Art Nouveau",
    pitch:
      "Vitral com luz atravessando: vidro manchado, chumbo escuro, rosto pintado em grisalha. O chumbo do fundo é a grade celeste real convergindo para o polo; as estrelas são cabochões ligados por chumbo dourado.",
    Art: CassiopeiaVitral,
  },
  {
    key: "papel",
    letter: "C",
    name: "Recorte de Papel",
    refs: "Tearaway, Lumino City, teatro de sombras, kirigami",
    pitch:
      "Diorama de papel recortado em camadas com sombra entre elas. Passe o mouse: cada camada se move numa profundidade (no 3D, isso vira profundidade real). Os anéis são as faixas reais de declinação; as estrelas são furos com luz vazando.",
    Art: CassiopeiaPapel,
  },
];

function Card({ style }: { style: StyleDef }) {
  const { Art } = style;
  return (
    <div className={`card card-${style.key}`}>
      <div className="card-art">
        <Art className="card-svg" viewBox={BUST} stars />
      </div>
      <div className="card-plate">
        <div className="card-name">Cassiopeia</div>
        <div className="card-title">A Rainha no Trono</div>
        <div className="card-stars" aria-label="5 estrelas">
          {"★★★★★"}
        </div>
      </div>
    </div>
  );
}

function UiSample({ style }: { style: StyleDef }) {
  return (
    <div className={`ui ui-${style.key}`}>
      <div className="ui-head">Observatório</div>
      <div className="ui-chip">
        <span className="ui-gem" /> 2000 fragmentos
      </div>
      <div className="ui-skill">
        <div className="ui-skill-name">Reflexo</div>
        <div className="ui-skill-desc">Troca de lugar duas unidades a até 3 casas.</div>
      </div>
      <button type="button" className="ui-btn ui-primary">
        Invocar ×10
      </button>
      <button type="button" className="ui-btn ui-secondary">
        Invocar ×1
      </button>
    </div>
  );
}

export function Atelie() {
  const params = new URLSearchParams(location.search);
  const view = params.get("v");
  const vb = params.get("vb")?.split(",").join(" ");
  const [stars, setStars] = useState(true);

  if (view === "debug") return <CassiopeiaDebug />;
  // O padrão agora é o 3D; os protótipos em SVG ficam em ?v=2d.
  if (view !== "2d" && !STYLES.some((s) => s.key === view)) return <Atelie3D />;
  const single = STYLES.find((s) => s.key === view);
  if (single) return <single.Art className="art" viewBox={vb} stars={stars} />;

  return (
    <main className="atelie">
      <header className="atelie-head">
        <h1>Ateliê · Constelados</h1>
        <p>
          A mesma Cassiopeia em três direções de arte. A pose, a coroa e as cinco estrelas são idênticas nas três: as estrelas estão nas posições
          reais do céu (só escala e rotação, sem distorção): <b>Caph</b> na ponta do trono, <b>Shedar</b> no coração, <b>Navi</b> na cintura,{" "}
          <b>Ruchbah</b> no joelho, <b>Segin</b> no pé. A coroa é o próprio W da constelação, nas proporções reais.
        </p>
        <label className="toggle">
          <input type="checkbox" checked={stars} onChange={(e) => setStars(e.target.checked)} /> mostrar a constelação
        </label>
      </header>
      <div className="atelie-grid">
        {STYLES.map((style) => (
          <section key={style.key} className="col">
            <h2>
              <span className="letter">{style.letter}</span> {style.name}
            </h2>
            <p className="refs">{style.refs}</p>
            <p className="pitch">{style.pitch}</p>
            <div className="frame">
              <style.Art className="big" stars={stars} />
            </div>
            <div className="extras">
              <Card style={style} />
              <UiSample style={style} />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
