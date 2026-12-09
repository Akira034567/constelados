"""
Empacota modelos .gltf (com .bin e texturas soltas) num .glb único e leve para o jogo.

- Texturas reduzidas a no máximo MAX px (PNG otimizado); mapas que os shaders do jogo não usam
  (rugosidade, metal, oclusão) são descartados.
- Textura faltando com sufixo "_png" (erro de exportação da Quaternius) cai no arquivo sem o sufixo.

Uso: python -I scripts/pack-models.py <entrada.gltf> <saida.glb> [--max 1024]
"""

import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image

MAX = 1024


def resolve_image(folder: Path, uri: str) -> Path:
    path = folder / uri
    if path.exists():
        return path
    fallback = folder / uri.replace("_png.png", ".png")
    if fallback.exists():
        return fallback
    raise FileNotFoundError(uri)


def shrink(path: Path, limit: int) -> bytes:
    image = Image.open(path)
    image.load()
    if max(image.size) > limit:
        scale = limit / max(image.size)
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    # Sem alfa útil, RGB economiza.
    if image.mode == "RGBA" and image.getextrema()[3][0] == 255:
        image = image.convert("RGB")
    out = io.BytesIO()
    image.save(out, format="PNG", optimize=True)
    return out.getvalue()


def pack(src: Path, dst: Path, limit: int) -> None:
    doc = json.loads(src.read_text(encoding="utf-8"))
    folder = src.parent
    if len(doc.get("buffers", [])) != 1:
        raise ValueError("esperado exatamente um buffer")
    binary = bytearray((folder / doc["buffers"][0]["uri"]).read_bytes())

    # Só a cor base e a normal seguem; o resto sai dos materiais.
    for material in doc.get("materials", []):
        pbr = material.get("pbrMetallicRoughness", {})
        pbr.pop("metallicRoughnessTexture", None)
        material.pop("occlusionTexture", None)
        material.pop("emissiveTexture", None)
    used = set()
    for material in doc.get("materials", []):
        pbr = material.get("pbrMetallicRoughness", {})
        for ref in (pbr.get("baseColorTexture"), material.get("normalTexture")):
            if ref:
                used.add(doc["textures"][ref["index"]]["source"])

    views = doc.setdefault("bufferViews", [])
    for index, image in enumerate(doc.get("images", [])):
        uri = image.pop("uri", None)
        if index not in used or uri is None:
            # Imagem órfã: um pixel, para não quebrar índices.
            data = shrink_placeholder()
        else:
            data = shrink(resolve_image(folder, uri), limit)
        while len(binary) % 4:
            binary.append(0)
        views.append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(data)})
        binary.extend(data)
        image["bufferView"] = len(views) - 1
        image["mimeType"] = "image/png"

    while len(binary) % 4:
        binary.append(0)
    doc["buffers"] = [{"byteLength": len(binary)}]

    payload = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    payload += b" " * ((4 - len(payload) % 4) % 4)
    total = 12 + 8 + len(payload) + 8 + len(binary)
    with dst.open("wb") as out:
        out.write(struct.pack("<4sII", b"glTF", 2, total))
        out.write(struct.pack("<I4s", len(payload), b"JSON"))
        out.write(payload)
        out.write(struct.pack("<I4s", len(binary), b"BIN\x00"))
        out.write(binary)
    print(f"{dst.name}: {total / 1e6:.2f} MB")


def shrink_placeholder() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (1, 1), (128, 128, 255)).save(out, format="PNG")
    return out.getvalue()


if __name__ == "__main__":
    args = sys.argv[1:]
    limit = MAX
    if "--max" in args:
        i = args.index("--max")
        limit = int(args[i + 1])
        del args[i : i + 2]
    pack(Path(args[0]), Path(args[1]), limit)
