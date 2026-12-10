/**
 * Como o navegador vê a tela, numa linha: as alturas que ele dá (tela, janela, vh/dvh/lvh/svh), as
 * margens seguras e onde o quadro do jogo ficou. O app instalado no iPhone muda isso a cada versão
 * do iOS e não dá para reproduzir fora do aparelho: um print desta linha diz o que está acontecendo.
 */
export function describeScreen(): string {
  const probe = (css: string) => {
    const el = document.createElement("div");
    el.style.cssText = `position:fixed;left:0;top:0;width:0;visibility:hidden;pointer-events:none;${css}`;
    document.body.appendChild(el);
    const style = getComputedStyle(el);
    const out = { height: el.offsetHeight, top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom) };
    el.remove();
    return out;
  };
  const unit = (u: string) => probe(`height:100${u}`).height;
  const safe = probe("padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)");
  const frame = document.querySelector(".app-frame")?.getBoundingClientRect();
  const viewport = window.visualViewport;
  const root = document.documentElement;
  const ua = navigator.userAgent;
  // O iOS 26+ congela a versão do sistema no texto do navegador; a do Safari (quando vem) é a real.
  const os = ua.match(/OS ([\d_]+) like Mac/)?.[1]?.replace(/_/g, ".");
  const safari = ua.match(/Version\/([\d.]+)/)?.[1];
  const round = (n: number | undefined) => (n === undefined ? "?" : Math.round(n));
  return [
    `tela ${screen.width}×${screen.height}`,
    `janela ${innerHeight}`,
    `visível ${round(viewport?.height)}+${round(viewport?.offsetTop)}`,
    `vh ${unit("vh")} dvh ${unit("dvh")} lvh ${unit("lvh")} svh ${unit("svh")}`,
    `seguro ${round(safe.top)}/${round(safe.bottom)}`,
    `quadro ${round(frame?.top)}–${round(frame?.bottom)}`,
    `doc ${root.scrollHeight}`,
    root.classList.contains("is-standalone") ? "instalado" : "navegador",
    `iOS ${os ?? "–"} Safari ${safari ?? "–"}`,
  ].join(" · ");
}
