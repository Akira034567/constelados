import { expect, test, type Page } from "@playwright/test";

/** Arrasta com o mouse em passos (o Playwright emula o toque como ponteiro). */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10);
  await page.mouse.up();
}

/** Conta nova abre com a história do tutorial: estes testes pulam direto para o jogo. */
async function skipIntro(page: Page) {
  await page.getByRole("button", { name: "Pular tutorial" }).click();
  await expect(page.getByRole("dialog", { name: "Abertura" })).toBeHidden();
  // Sem tutorial pela frente, a conta nova já tem as Boas-vindas esperando: os Presentes abrem
  // sozinhos. Fecha tocando fora da folha, no alto da tela.
  const gifts = page.getByRole("dialog", { name: "Presentes" });
  await expect(gifts).toBeVisible();
  await page.mouse.click(page.viewportSize()!.width / 2, 12);
  await expect(gifts).toBeHidden();
}

async function summonTen(page: Page) {
  await page.getByRole("button", { name: /Observatório/ }).first().click();
  // Conta nova abre na Estreia: escolhe o banner antes de invocar.
  await page.getByRole("button", { name: "Escolher a Estreia" }).click();
  await page.getByRole("button", { name: "O Primeiro Trabalho: Leão" }).click();
  await page.getByRole("button", { name: "Estrear com Leão" }).click();
  await expect(page.getByText(/Sua Estreia · restam 50/)).toBeVisible();
  await page.getByRole("button", { name: /Invocar 10/ }).click();
  await expect(page.getByText("Arraste para cima")).toBeVisible();
  const vp = page.viewportSize()!;
  await drag(page, { x: vp.width / 2, y: vp.height * 0.78 }, { x: vp.width / 2, y: vp.height * 0.3 });
  await expect(page.getByRole("button", { name: "Pular" })).toBeVisible();
  await page.getByRole("button", { name: "Pular" }).click();
  await expect(page.getByText("Resultado")).toBeVisible();
  // A garantia de ★4+ a cada 10 aparece no resumo.
  await expect(page.getByLabel(/[456] estrelas/).first()).toBeVisible();
  await page.getByRole("button", { name: "Concluir" }).click();
}

test("conta nova: invocar, montar esquadrão e lutar com toque", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?reset=1&seed=e2e");
  await skipIntro(page);
  await expect(page.getByRole("heading", { name: "CONSTELADOS" })).toBeVisible();
  await expect(page.getByText("2.000")).toBeVisible();

  await summonTen(page);
  await expect(page.getByText("1.000").first()).toBeVisible();

  await page.getByRole("button", { name: /Coleção/ }).first().click();
  await expect(page.getByText(/Coleção \d+\/\d+/)).toBeVisible();

  // Expedição: o primeiro estágio da Carta Celeste.
  await page.getByRole("button", { name: /Expedição/ }).last().click();
  await page.getByRole("button", { name: /^Estágio 1-1: Sírius/ }).click();
  await page.getByRole("button", { name: "Lutar" }).click();
  await expect(page.getByRole("banner").getByText(/Turno 1/)).toBeVisible();
  await page.waitForFunction(() => !!window.__constelados?.cellToScreen);
  await page.screenshot({ path: info.outputPath("batalha.png") });

  // Arrasta um herói até uma casa alcançável. A peça fica onde foi pega e acompanha o dedo: pegando
  // no centro, o dedo solta no centro do destino.
  const plan = await page.evaluate(() => {
    const { battle, core } = window.__constelados!;
    const state = battle!.useBattle.getState().state!;
    for (const hero of core!.heroes(state)) {
      const options = [...core!.moveOptions(state, hero.id).values()].map((p) => p[p.length - 1]!).filter((p) => p.x !== hero.x || p.y !== hero.y);
      const target = options.find((p) => p.y < hero.y) ?? options[0];
      if (target) return { id: hero.id, from: { x: hero.x, y: hero.y }, to: target };
    }
    return null;
  });
  expect(plan).not.toBeNull();
  const from = await page.evaluate((p) => window.__constelados!.cellToScreen!(p.x, p.y), plan!.from);
  const to = await page.evaluate((p) => window.__constelados!.cellToScreen!(p.x, p.y), plan!.to);
  await drag(page, from, to);
  await expect
    .poll(() => page.evaluate((id) => {
      const u = window.__constelados!.battle!.useBattle.getState().state!.units.find((unit) => unit.id === id)!;
      return { x: u.x, y: u.y };
    }, plan!.id))
    .toEqual(plan!.to);

  // Desfazer devolve o herói.
  await page.getByRole("button", { name: "Desfazer movimento" }).click();
  await expect
    .poll(() => page.evaluate((id) => {
      const u = window.__constelados!.battle!.useBattle.getState().state!.units.find((unit) => unit.id === id)!;
      return { x: u.x, y: u.y };
    }, plan!.id))
    .toEqual(plan!.from);

  // Mira por arrasto: arma uma habilidade de direção e arrasta do herói para o alvo; soltar dispara.
  const aim = await page.evaluate(() => {
    const { battle, core } = window.__constelados!;
    const state = battle!.useBattle.getState().state!;
    for (const hero of core!.heroes(state)) {
      if (core!.skillLogic(hero, "skill")?.aim !== "dir") continue;
      const target = core!.skillTargets(state, hero.id, "skill")[0];
      if (target) return { id: hero.id, from: { x: hero.x, y: hero.y }, target };
    }
    return null;
  });
  expect(aim).not.toBeNull();
  await page.evaluate((id) => {
    const { battle } = window.__constelados!;
    battle!.select(id);
    battle!.beginSkill("skill");
  }, aim!.id);
  const heroAt = await page.evaluate((p) => window.__constelados!.cellToScreen!(p.x, p.y), aim!.from);
  const aimAt = await page.evaluate((p) => window.__constelados!.cellToScreen!(p.x, p.y), aim!.target);
  // Em tela baixa, o painel que sai animando cobre a fileira de baixo por um instante: espera o
  // tabuleiro ficar livre sob o dedo.
  await expect.poll(() => page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.tagName, heroAt)).toBe("CANVAS");
  await page.mouse.move(heroAt.x, heroAt.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(heroAt.x + ((aimAt.x - heroAt.x) * i) / 10, heroAt.y + ((aimAt.y - heroAt.y) * i) / 10);
  await expect.poll(() => page.evaluate(() => window.__constelados!.battle!.useBattle.getState().aim?.target ?? null)).toEqual(aim!.target);
  await page.screenshot({ path: info.outputPath("mira.png") });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate((id) => window.__constelados!.battle!.useBattle.getState().state!.units.find((u) => u.id === id)!.acted, aim!.id))
    .toBe(true);

  // Encerrar com herói ainda pronto pede confirmação: o primeiro toque só arma, o segundo encerra.
  await page.getByRole("button", { name: "Encerrar turno", exact: true }).click();
  await expect(page.getByRole("banner").getByText(/Turno 1/)).toBeVisible();
  await page.getByRole("button", { name: "Confirmar encerrar turno" }).click();
  await expect(page.getByRole("banner").getByText(/Turno 2/)).toBeVisible({ timeout: 30_000 });

  // Daqui em diante um piloto automático guloso termina a luta pelas ações da própria interface.
  for (let round = 0; round < 30; round++) {
    const phase = await page.evaluate(async () => {
      const { battle, core } = window.__constelados!;
      const store = battle!.useBattle;
      const wait = () => new Promise<void>((resolve) => {
        const check = () => (store.getState().busy ? setTimeout(check, 50) : resolve());
        check();
      });
      await wait();
      let state = store.getState().state!;
      if (state.phase !== "player") return state.phase;
      for (const hero of core!.heroes(state)) {
        state = store.getState().state!;
        if (state.phase !== "player") break;
        for (const slot of ["ult", "skill"] as const) {
          const unit = state.units.find((u) => u.id === hero.id)!;
          if (unit.acted || !core!.canUse(state, hero.id, slot)) continue;
          battle!.select(hero.id);
          battle!.beginSkill(slot);
          // Escolhe alvos até a prévia aparecer e confirma.
          for (let i = 0; i < 3 && store.getState().mode === "target"; i++) {
            const s = store.getState();
            const targets = core!.skillTargets(s.state!, hero.id, slot, s.picks);
            if (targets.length === 0) break;
            battle!.tapCell(targets[0]!);
          }
          if (store.getState().mode === "confirm") {
            battle!.confirmSkill();
            await wait();
          } else battle!.cancelSkill();
          break;
        }
      }
      state = store.getState().state!;
      if (state.phase === "player") battle!.endTurn();
      await wait();
      return store.getState().state?.phase ?? "gone";
    });
    if (phase === "won" || phase === "lost") break;
  }

  await expect(page.getByText(/^(Vitória|Derrota)$/)).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: info.outputPath("resultado.png") });
  await page.getByRole("button", { name: /Mapa/ }).click();
  await expect(page.getByRole("tab", { name: /Carta Celeste/ })).toBeVisible();

  expect(errors).toEqual([]);
});

test("o save sobrevive ao recarregar", async ({ page }) => {
  await page.goto("./?reset=1&seed=persist");
  await skipIntro(page);
  await summonTen(page);
  await page.reload();
  await expect(page.getByText("1.000").first()).toBeVisible();
});

test("a formação escolhida no menu de antes da luta vale na batalha (Nebulosa)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?reset=1&seed=formacao");
  await skipIntro(page);
  await page.getByRole("button", { name: /Expedição/ }).last().click();
  await page.getByRole("tab", { name: /Nebulosas/ }).click();
  await page.getByRole("button", { name: "Entrar na Nebulosa da Lagoa" }).click();
  // Entrar abre o menu de formação, já no Time 1.
  const menu = page.getByRole("dialog", { name: "Formação" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("tab", { name: /^Time 1/ })).toHaveAttribute("aria-selected", "true");
  // Toque em duas vagas: o Lince sai da vaga 1 para a 4, que estava livre.
  await menu.getByRole("button", { name: /^Vaga 1: Lince/ }).click();
  await menu.getByRole("button", { name: /^Vaga 4 livre/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__constelados!.meta!.useMeta.getState().save.squad))
    .toEqual([null, "flecha", "corvo", "lince"]);
  // O Time 2 começa vazio: escalar o Corvo nele o deixa como o time da vez, e voltar ao 1 o traz de volta.
  await menu.getByRole("tab", { name: /^Time 2/ }).click();
  await menu.getByRole("button", { name: /^Corvo/ }).click();
  await expect.poll(() => page.evaluate(() => window.__constelados!.meta!.useMeta.getState().save.team)).toBe(1);
  await menu.getByRole("tab", { name: /^Time 1/ }).click();
  await expect.poll(() => page.evaluate(() => window.__constelados!.meta!.useMeta.getState().save.team)).toBe(0);
  await menu.getByRole("button", { name: "Lutar" }).click();
  await expect(page.getByRole("banner").getByText(/Turno 1/)).toBeVisible();
  const placed = await page.evaluate(() => {
    const { battle, core } = window.__constelados!;
    return core!.heroes(battle!.useBattle.getState().state!).map((u) => ({ id: u.id, x: u.x, y: u.y }));
  });
  const deploy = await page.evaluate(() => window.__constelados!.core!.DEPLOY);
  expect(placed).toEqual([
    { id: "h:flecha", ...deploy[1]! },
    { id: "h:corvo", ...deploy[2]! },
    { id: "h:lince", ...deploy[3]! },
  ]);
  expect(errors).toEqual([]);
});
