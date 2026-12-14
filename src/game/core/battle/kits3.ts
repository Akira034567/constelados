import { addShield, heal, moveAlong, push, swap } from "./effects";
import { add, neighbors, opposite, swapPlan, unitAt } from "./grid";
import { allyAt, attackFx, freeCell, healOne, here, melee, selfCast, shot, stuck, type Kit } from "./skillkit";
import { canDisplace, mark } from "./status";

/** ★3 Estrela Anã: uma habilidade simples. */
export const KITS3 = {
  // Muralha: ganha 3 de escudo.
  escudo: { skill: selfCast("gold", (ctx, u) => addShield(ctx, u, 3)) },

  // Pulo: golpe colado e depois recua 1 casa, se estiver livre.
  lebre: {
    skill: melee({
      after(ctx, u, _target, d) {
        const back = add(u, opposite(d));
        if (!stuck(u) && freeCell(ctx.s, back)) moveAlong(ctx, u, [here(u), back]);
      },
    }),
  },

  // Zumbido: golpe colado que deixa o alvo marcado.
  mosca: { skill: melee({ after: (ctx, u, target) => mark(ctx, target, u) }) },

  // Ramo: cura 3 um aliado a até 2 casas.
  pomba: { skill: healOne({ range: 2, amount: 3 }) },

  // Astúcia: troca de lugar com uma unidade colada.
  raposa: {
    skill: {
      steps: 1,
      aim: "dir",
      style: "magic",
      targets: (s, u) =>
        stuck(u) ? [] : neighbors(s, u).filter((p) => {
          const other = unitAt(s, p);
          return !!other && canDisplace(s, other, { swap: true }) && !!swapPlan(s, u, other);
        }),
      resolve(ctx, u, [pick]) {
        const other = unitAt(ctx.s, pick!);
        if (!other) return;
        attackFx(ctx, u, pick!, "magic");
        swap(ctx, u, other);
      },
    },
  },

  // Gole: cura 2 um aliado colado e 2 nela mesma.
  taca: {
    skill: {
      steps: 1,
      aim: "dir",
      style: "magic",
      targets: (s, u) => neighbors(s, u).filter((p) => allyAt(s, p, u)),
      resolve(ctx, u, [pick]) {
        const ally = allyAt(ctx.s, pick!, u);
        if (!ally) return;
        attackFx(ctx, u, pick!, "magic");
        heal(ctx, ally, 2, { source: u });
        heal(ctx, u, 2, { source: u });
      },
    },
  },

  // Ângulo: tiro no primeiro inimigo em linha, até 3 casas, que o empurra 1 casa.
  triangulo: { skill: shot({ range: 3, after: (ctx, u, target, d) => push(ctx, target, d, { source: u }) }) },
} satisfies Record<string, Kit>;

