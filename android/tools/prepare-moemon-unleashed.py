#!/usr/bin/env python3
"""Package the approved Moemon Unleashed designs from individual PNGs."""
import argparse
import base64
import hashlib
from io import BytesIO
import json
from pathlib import Path

from PIL import Image

# Each prefix belongs to the exact Showdown form. The counts list only approved
# designs, so a new or unfinished file in the source directory stays out.
# A range preserves the source numbers when earlier designs live in Original.
APPROVED = {
    "pikachualola": ("0025(ALOLA)", 1),
    "pikachucosplay": ("0025(COSPLAY)", 1),
    "pikachugmax": ("0025(GMAX)", 1),
    "raichumegax": ("0026(MX)", 1),
    "raichumegay": ("0026(MY)", 1),
    "tauros": ("0128", range(3, 5)),
    "taurospaldeacombat": ("0128(PALDEA-COMBAT)", 2),
    "taurospaldeablaze": ("0128(PALDEA-BLAZE)", 2),
    "taurospaldeaaqua": ("0128(PALDEA-AQUA)", 2),
    "meganiummega": ("0154(M)", 2),
    "skarmorymega": ("0227(M)", 1),
    "clefablemega": ("0036(M)", 3),
    "victreebelmega": ("0071(M)", 2),
    "staraptormega": ("0398(M)", 2),
    "garchompmegaz": ("0445(MZ)", 1),
    "heatranmega": ("0485(M)", 1),
    "excadrillmega": ("0530(M)", 2),
    "delphoxmega": ("0655(M)", 2),
    "greninjamega": ("0658(M)", 1),
    "floettemega": ("0670(M)", 2),
    "pyroarmega": ("0668(M)", 1),
    "malamarmega": ("0687(M)", 2),
    "hawluchamega": ("0701(M)", 2),
    "drampamega": ("0780(M)", 1),
    "necrozmaduskmane": ("0800(DUSK-MANE)", 2),
    "necrozmadawnwings": ("0800(DAWN-WINGS)", 2),
    "orbeetle": ("0826", 1),
    "orbeetlegmax": ("0826(GMAX)", 1),
    "indeedee": ("0876", 2),
    "indeedeef": ("0876(F)", 2),
    "zaciancrowned": ("0888(CROWNED)", 1),
    "urshifugmax": ("0892(GMAX)", 1),
    "urshifurapidstrikegmax": ("0892(RAPID-STRIKE-GMAX)", 1),
    "zarude": ("0893", 1),
    "zarudedada": ("0893(DADA)", 1),
    "glastrier": ("0896", 2),
    "calyrexice": ("0898(IR)", 2),
    "enamorus": ("0905", 2),
    "enamorustherian": ("0905(THERIAN)", 1),
    "squawkabilly": ("0931", 1),
    "squawkabillyblue": ("0931(BLUE)", 1),
    "squawkabillyyellow": ("0931(YELLOW)", 1),
    "squawkabillywhite": ("0931(WHITE)", 1),
    "bramblin": ("0946", 2),
    "brambleghast": ("0947", 2),
    "wiglett": ("0960", 1),
    "wugtrio": ("0961", 1),
    "tatsugiridroopy": ("0978(DROOPY)", 1),
    "tatsugiristretchy": ("0978(STRETCHY)", 1),
    "tatsugiricurlymega": ("0978(CURLY-MEGA)", 1),
    "tatsugiridroopymega": ("0978(DROOPY-MEGA)", 1),
    "tatsugiristretchymega": ("0978(STRETCHY-MEGA)", 1),
    "baxcaliburmega": ("0998(M)", 1),
    "gimmighoulroaming": ("0999(ROAMING)", 1),
    "ironleaves": ("1010", 2),
    "ogerpontealtera": ("1017(TEAL-TERA)", 2),
    "ogerponwellspringtera": ("1017(WELLSPRING-TERA)", 2),
    "ogerponhearthflametera": ("1017(HEARTHFLAME-TERA)", 2),
    "ogerponcornerstonetera": ("1017(CORNERSTONE-TERA)", 2),
    "ironboulder": ("1022", 2),
    "ironcrown": ("1023", 2),
    "terapagos": ("1024", 2),
    "terapagosterastal": ("1024(TERASTAL)", 2),
    "terapagosstellar": ("1024(STELLAR)", 3),
}
VIEWS = ("frente", "frente-shiny", "dorso", "dorso-shiny")


def read_sprite(path):
    with Image.open(path) as source:
        if source.format != "PNG" or source.size != (64, 64):
            raise ValueError(f"Expected a 64×64 PNG in {path.name}")
        sprite = source.convert("RGBA")
    bounds = sprite.getchannel("A").getbbox()
    if not bounds:
        raise ValueError(f"Empty sprite in {path.name}")
    output = BytesIO()
    sprite.crop(bounds).save(output, "PNG")
    return output.getvalue()


def design(source, prefix, number):
    filename = f"{prefix}-{number}"
    frames = [read_sprite(source / f"{filename}-{view}.png") for view in VIEWS]
    return {
        "id": hashlib.sha256(f"Unleashed/{filename}".encode()).hexdigest()[:16],
        "number": number,
        "frames": [base64.b64encode(frame).decode("ascii") for frame in frames],
        "sha256": hashlib.sha256(b"".join(frames)).hexdigest(),
    }


def write_pack(output, pack):
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(pack, separators=(",", ":")) + "\n")


def build(source, output):
    species = {
        name: [design(source, prefix, number) for number in (range(1, numbers + 1) if isinstance(numbers, int) else numbers)]
        for name, (prefix, numbers) in APPROVED.items()
    }
    write_pack(output, {"schema": "okayu-moemon-1", "species": species})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.source, args.output)
