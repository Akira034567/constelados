"""
Enxuga o pacote de animações: só as animações pedidas e só as trilhas de rotação (o jogo usa só
as rotações dos ossos, ver `retarget` em src/art3d/hero3d.ts). Sai a malha do manequim, os
materiais e tudo o que ficou sem uso; os nós (o esqueleto, pelos nomes) ficam.

Uso: python -I scripts/slim-anims.py <entrada.glb> <saida.glb> Idle_Loop Walk_Formal_Loop ...
"""

import json
import struct
import sys
from pathlib import Path


def read_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    magic, _version, _length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise ValueError("não é um .glb")
    offset = 12
    doc, binary = None, b""
    while offset < len(data):
        size, kind = struct.unpack_from("<I4s", data, offset)
        chunk = data[offset + 8 : offset + 8 + size]
        if kind == b"JSON":
            doc = json.loads(chunk)
        elif kind == b"BIN\x00":
            binary = chunk
        offset += 8 + size
    if doc is None:
        raise ValueError("sem JSON")
    return doc, binary


def write_glb(path: Path, doc: dict, binary: bytes) -> None:
    text = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    binary += b"\x00" * (-len(binary) % 4)
    total = 12 + 8 + len(text) + 8 + len(binary)
    out = struct.pack("<4sII", b"glTF", 2, total)
    out += struct.pack("<I4s", len(text), b"JSON") + text
    out += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    path.write_bytes(out)


def slim(src: Path, dst: Path, keep: list[str]) -> None:
    doc, binary = read_glb(src)
    animations = [a for a in doc.get("animations", []) if a["name"] in keep]
    missing = set(keep) - {a["name"] for a in animations}
    if missing:
        raise ValueError(f"animações que não existem: {sorted(missing)}")

    # Só rotações; os samplers e acessores que sobrarem são renumerados.
    used_accessors: list[int] = []

    def accessor(index: int) -> int:
        if index not in used_accessors:
            used_accessors.append(index)
        return used_accessors.index(index)

    for anim in animations:
        channels = [c for c in anim["channels"] if c["target"]["path"] == "rotation"]
        samplers = []
        for channel in channels:
            sampler = dict(anim["samplers"][channel["sampler"]])
            sampler["input"] = accessor(sampler["input"])
            sampler["output"] = accessor(sampler["output"])
            channel["sampler"] = len(samplers)
            samplers.append(sampler)
        anim["channels"] = channels
        anim["samplers"] = samplers

    # Um bufferView novo por acessor, com os bytes copiados em sequência.
    views, accessors, chunks = [], [], []
    offset = 0
    for old in used_accessors:
        acc = dict(doc["accessors"][old])
        view = doc["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
        size = {5126: 4, 5123: 2, 5125: 4, 5121: 1, 5122: 2, 5120: 1}[acc["componentType"]]
        stride = view.get("byteStride", comps * size)
        if stride != comps * size:
            raise ValueError("acessor intercalado não suportado")
        length = acc["count"] * comps * size
        chunk = binary[start : start + length]
        pad = -offset % 4
        if pad:
            chunks.append(b"\x00" * pad)
            offset += pad
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": length})
        chunks.append(chunk)
        offset += length
        acc["bufferView"] = len(views) - 1
        acc.pop("byteOffset", None)
        accessors.append(acc)

    nodes = []
    for node in doc["nodes"]:
        node = {k: v for k, v in node.items() if k not in ("mesh", "skin")}
        nodes.append(node)

    out = {
        "asset": doc["asset"],
        "scene": doc.get("scene", 0),
        "scenes": doc["scenes"],
        "nodes": nodes,
        "animations": animations,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": offset}],
    }
    write_glb(dst, out, b"".join(chunks))
    print(f"{src.name}: {src.stat().st_size / 1e6:.2f} MB -> {dst.name}: {dst.stat().st_size / 1e6:.2f} MB, {len(animations)} animações")


if __name__ == "__main__":
    if len(sys.argv) < 4:
        print(__doc__)
        sys.exit(1)
    slim(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:])
