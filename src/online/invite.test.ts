import { describe, expect, it } from "vitest";
import { inviteLink, inviteText, parseInvite, withoutInvite } from "./invite";

const PAGE = "https://akira034567.github.io/constelados/";

describe("convite por link", () => {
  it("o link é a página do jogo com o código da sala, sem os outros parâmetros", () => {
    expect(inviteLink({ kind: "duel", code: "K7P2QX" }, PAGE)).toBe(`${PAGE}?duelo=K7P2QX`);
    expect(inviteLink({ kind: "coop", code: "K7P2QX" }, `${PAGE}index.html?screen=arena#x`)).toBe(`${PAGE}?junto=K7P2QX`);
  });

  it("o link abre de volta no mesmo convite", () => {
    for (const invite of [{ kind: "duel", code: "ABC234" }, { kind: "coop", code: "ZZ99" }] as const)
      expect(parseInvite(new URL(inviteLink(invite, PAGE)).search)).toEqual(invite);
  });

  it("aceita o código em minúsculas e recusa o que não é código", () => {
    expect(parseInvite("?duelo=k7p2qx")).toEqual({ kind: "duel", code: "K7P2QX" });
    expect(parseInvite("?duelo=")).toBeNull();
    expect(parseInvite("?duelo=AB")).toBeNull();
    expect(parseInvite("?duelo=<script>")).toBeNull();
    expect(parseInvite("?screen=arena")).toBeNull();
  });

  it("tira só o convite da barra de endereço", () => {
    expect(withoutInvite("?duelo=K7P2QX")).toBe("");
    expect(withoutInvite("?junto=K7P2QX&ceu=aurora")).toBe("?ceu=aurora");
  });

  it("a mensagem leva o código, para quem preferir digitar", () => {
    expect(inviteText({ kind: "duel", code: "K7P2QX" })).toContain("K7P2QX");
    expect(inviteText({ kind: "duel", code: "K7P2QX" })).toMatch(/duelar/);
    expect(inviteText({ kind: "coop", code: "K7P2QX" })).not.toMatch(/duelar/);
  });
});
