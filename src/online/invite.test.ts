import { afterEach, describe, expect, it, vi } from "vitest";
import { inviteFromText, inviteLink, inviteMessage, inviteText, iosBridge, parseInvite, withoutInvite } from "./invite";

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

describe("ponte do iPhone (área de transferência)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("o texto copiado no Safari volta como o mesmo convite no app", () => {
    const invite = { kind: "duel", code: "K7P2QX" } as const;
    expect(inviteFromText(inviteMessage(invite, `${PAGE}?ceu=aurora`))).toEqual(invite);
    expect(inviteFromText(`${PAGE}?junto=ZZ99AB`)).toEqual({ kind: "coop", code: "ZZ99AB" });
  });

  it("texto sem convite não vira convite", () => {
    expect(inviteFromText("")).toBeNull();
    expect(inviteFromText("bora jogar? código K7P2QX")).toBeNull();
    expect(inviteFromText(`olha isso ${PAGE}?screen=arena`)).toBeNull();
    expect(inviteFromText("https://[quebrado ?duelo=K7P2QX")).toBeNull();
  });

  const stub = (userAgent: string, maxTouchPoints: number, standalone: boolean) => {
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
    vi.stubGlobal("document", { documentElement: { classList: { contains: (c: string) => standalone && c === "is-standalone" } } });
  };
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
  const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
  const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";

  it("só o iOS usa a ponte: no Safari copia, no app da tela inicial cola", () => {
    stub(IPHONE, 5, false);
    expect(iosBridge()).toBe("browser");
    stub(IPHONE, 5, true);
    expect(iosBridge()).toBe("app");
    stub(IPAD, 5, false);
    expect(iosBridge()).toBe("browser");
    stub(IPAD, 0, false); // Mac de verdade
    expect(iosBridge()).toBeNull();
    stub(ANDROID, 5, true);
    expect(iosBridge()).toBeNull();
  });
});
