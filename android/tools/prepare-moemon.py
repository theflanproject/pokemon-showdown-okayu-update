#!/usr/bin/env python3
"""Build the optional Moemon pack from the user's PNG sheets, using Pillow."""

import argparse
import base64
from collections import Counter, defaultdict
from functools import lru_cache
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
DEX = ROOT / "android/app/src/main/assets/client/data/pokedex.js"
CELL = 64
PREFIX = re.compile(r"^(\d+)((?:\([^)]*\))*)(?:-(\d+))?")
FORMS = {
    "m": "mega", "mx": "megax", "my": "megay", "mz": "megaz", "ra": "alola",
    "rg": "galar", "rh": "hisui", "rp": "paldea", "gmax": "gmax",
    "r": "primal", "fem": "f", "day": "midday", "night": "midnight",
    "pom": "pompom", "fly": "flying", "fight": "fighting", "amp": "amped",
    "low": "lowkey", "rapid": "rapidstrike", "sr": "singlestrike", "rap": "rapidstrike",
    "ma": "familyofthree", "3seg": "threesegment", "art": "artisan",
    "chest": "chest", "skelly": "skeleton", "unknown": "question",
}
VIVILLON = {
    "arc": "archipelago", "con": "continental", "ele": "elegant", "gar": "garden",
    "hig": "highplains", "icy": "icysnow", "jun": "jungle", "mar": "marine",
    "mea": "meadow", "mod": "modern", "mon": "monsoon", "oce": "ocean",
    "pok": "pokeball", "pol": "polar", "riv": "river", "san": "sandstorm",
    "sav": "savanna", "tun": "tundra",
}
FORM_OVERRIDES = {
    (25, "cosb"): "belle", (25, "cosl"): "libre", (25, "cosphd"): "phd", (25, "cosr"): "rockstar",
    (79, "r"): "galar", (83, "r"): "galar", (172, "spiky"): "spikyeared",
    (351, "rain"): "rainy", (351, "snow"): "snowy", (351, "sun"): "sunny",
    (382, "p"): "primal", (383, "p"): "primal", (386, "a"): "attack", (386, "d"): "defense", (386, "s"): "speed",
    (412, "plant"): "", (413, "plant"): "", (421, "over"): "", (421, "sun"): "sunshine",
    (422, "west"): "", (423, "west"): "", (487, "alt"): "", (492, "land"): "", (493, "normal"): "",
    (550, "red"): "", (550, "blue"): "bluestriped", (550, "white"): "whitestriped",
    (585, "fall"): "autumn", (586, "fall"): "autumn", (585, "spring"): "", (586, "spring"): "",
    (648, "a"): "", (648, "aria"): "", (648, "piro"): "pirouette", (666, "mea"): "", (666, "fan"): "fancy",
    (676, "pharoah"): "pharaoh", (678, "m"): "fmega", (681, "shield"): "",
    (710, "s"): "small", (710, "med"): "", (710, "l"): "large", (710, "xl"): "super",
    (711, "s"): "small", (711, "med"): "", (711, "l"): "large", (711, "xl"): "super",
    (716, "active"): "", (718, "100"): "complete", (718, "50"): "",
    (741, "piro"): "", (745, "day"): "",
    (201, "a"): "", (201, "excl"): "exclamation", (201, "quest"): "question",
    (774, "r"): "", (774, "o"): "orange", (774, "y"): "yellow", (774, "g"): "green",
    (774, "b"): "blue", (774, "i"): "indigo", (774, "v"): "violet",
    (801, "o"): "original", (845, "gorge"): "gorging", (845, "gulp"): "gulping",
    (849, "amp"): "", (854, "phony"): "", (855, "phony"): "",
    (888, "hero"): "", (889, "hero"): "", (889, "shield"): "crowned",
    (892, "sin"): "", (898, "sr"): "shadow", (925, "3"): "", (925, "4"): "four",
    (978, "curly"): "", (999, "chest"): "", (1012, "c"): "", (1013, "c"): "", (1013, "ma"): "masterpiece",
}
ALCREMIE = {
    "va": "", "ruc": "rubycream", "ma": "matchacream", "mi": "mintcream",
    "le": "lemoncream", "sa": "saltedcream", "rus": "rubyswirl", "ca": "caramelswirl", "ra": "rainbowswirl",
}


def ident(value):
    return re.sub(r"[^a-z0-9]", "", value.lower())


def read_pokedex(dex):
    command = "const d=require(process.argv[1]).BattlePokedex; process.stdout.write(JSON.stringify(d))"
    return json.loads(subprocess.check_output(["node", "-e", command, str(dex.resolve())]))


def species_index(data):
    index = defaultdict(dict)
    for key, entry in data.items():
        number = entry.get("num", 0)
        if number <= 0:
            continue
        index[number][ident(entry.get("forme", ""))] = key
        for name in entry.get("cosmeticFormes", []):
            index[number][ident(name[len(entry["name"]):])] = ident(name)
    return index


def species_for(number, tags, index):
    forms = index.get(number, {})
    if not tags:
        return forms.get("meteor" if number == 774 else "")
    tag = tags[0]
    if tag == "fem" and "f" not in forms:
        return forms.get("")
    if number == 869 and tag[:-3] in ALCREMIE:
        return forms.get(ALCREMIE[tag[:-3]])
    if number in (669, 670, 671):
        form = {"b":"blue","o":"orange","r":"","w":"white","y":"yellow","e":"eternal"}.get(tag)
        return forms.get(form)
    if number == 666:
        form = VIVILLON.get(tag, tag)
    else:
        form = tag if tag in forms else FORMS.get(tag, tag)
    form = FORM_OVERRIDES.get((number, tag), form)
    if len(tags) > 1 and not (number == 678 and tag == "m"):
        form += "".join(FORMS.get(extra, extra) for extra in tags[1:] if extra not in ("fem", "swirl"))
    return forms.get(form)


def clear_background(frame):
    """Apply crear_versiones_a's perimeter rule independently to each view."""
    right, bottom = frame.width - 1, frame.height - 1
    border = ([(x, 0) for x in range(right + 1)] +
              [(right, y) for y in range(1, bottom + 1)] +
              [(x, bottom) for x in range(right - 1, -1, -1)] +
              [(0, y) for y in range(bottom - 1, 0, -1)])
    pixels = frame.load()
    colors = Counter(pixel[:3] if pixel[3] else None for pixel in (pixels[xy] for xy in border))
    background = colors.most_common(1)[0][0]
    if background is not None:
        # A chroma-key mask removes the same color without a Python loop over the pixels.
        channels = frame.split()
        mask = channels[0].point(lambda v: 255 if v == background[0] else 0)
        for channel, color in zip(channels[1:3], background[1:]):
            mask = ImageChops.multiply(mask, channel.point(lambda v: 255 if v == color else 0))
        frame.paste((0, 0, 0, 0), (0, 0, frame.width, frame.height), mask)
    return frame


def png(frame):
    output = BytesIO()
    frame.save(output, "PNG")
    return output.getvalue()


def views(sheet, x=0, y=0):
    return [clear_background(sheet.crop((x + i * CELL, y, x + (i + 1) * CELL, y + CELL)))
            for i in range(4)]


def save_cleaned_sheet(sheet, destination):
    cleaned = Image.new("RGBA", sheet.size)
    # The two atlases duplicate individually named strips. Preserve their original grid.
    step = 65 if sheet.size == (513, 649) else CELL
    for y in range(0, sheet.height - CELL + 1, step):
        for x in range(0, sheet.width - 4 * CELL + 1, step + 3 * CELL):
            for i, frame in enumerate(views(sheet, x, y)):
                cleaned.paste(frame, (x + i * CELL, y))
    destination.parent.mkdir(parents=True, exist_ok=True)
    cleaned.save(destination)


# The MAIN archive omits gender labels on several female sheets.
MAIN_NAME = re.compile(r"^(\d{4})(?:-?([a-zA-Z]))?-?(?:[_-](.+))?$")
MAIN_FORMS = {
    (25, "rock"): "rockstar", (555, "zeng"): "galarzen",
    (666, "meadow"): "", (678, ""): "f", (678, "m"): "fmega",
    (710, "jumbo"): "super", (711, "jumbo"): "super",
    (666, "pokebal"): "pokeball", (901, "blood"): "bloodmoon",
    (902, ""): "f", (902, "male"): "", (916, ""): "f",
    (982, "three"): "threesegment",
}
MAIN_CREAM = {"cac": "ca", "cas": "ca", "ras": "ra", "mac": "ma", "mic": "mi",
              "lec": "le", "sac": "sa", "vac": "va"}


# These sheets depict existing species with a custom palette, pattern or costume.
PRIMARY_COSMETICS = {
    (25, "pale"), (133, "cap"), (351, "sand"), (493, "unknown"),
    (666, "blank"), (666, "bi"), (666, "les"),
}
SUPPLEMENT_COSMETICS = {(150, "shadow"), (249, "shadow"), (493, "unknown")}
# The Porygon-Z sheet has wider backs to fit the floating lettering.
PORYGON_Z_COLUMNS = (0, 64, 128, 201, 274)
# SHA-256 of the four processed frames of 0658-1[Rocket].png.
# This artwork is reserved for Greninja-Mega in Unleashed.
GRENINJA_ROCKET = "66416187b10685f0d4c89f3b84a13d090103bce29dc6f94d2e20f3d7d19b934b"
SUPPLEMENT_SECTIONS = {"1 - MAIN": "MAIN", "2- ADDITIONAL": "ADDITIONAL"}
# Only these two approved ADDITIONAL sheets are artwork for the Origin forms.
ORIGIN_SHEETS = {"Alts/0483A_Primal.png", "Alts/0484-A_Primal.png"}


@lru_cache(maxsize=16384)
def normalized_frame(data):
    with Image.open(BytesIO(base64.b64decode(data))) as image:
        frame = image.convert("RGBA")
    alpha = frame.getchannel("A")
    bounds = alpha.getbbox()
    if not bounds:
        return None
    visible = alpha.point(lambda value: 255 if value else 0)
    return Image.composite(frame, Image.new("RGBA", frame.size), visible).crop(bounds)


@lru_cache(maxsize=16384)
def frame_signature(data):
    frame = normalized_frame(data)
    if frame is not None:
        return frame.size, hashlib.sha256(frame.tobytes()).digest()


def near_duplicate(first, second):
    # The databases can carry almost identical exports of the same art. Match
    # only when tiny edits or palette rounding account for the differences.
    if abs(first.width - second.width) > 2 or abs(first.height - second.height) > 2:
        return False
    size = (max(first.width, second.width) + 4, max(first.height, second.height) + 4)
    before = Image.new("RGBA", size)
    before.paste(first, (2, 2))
    alpha = before.getchannel("A")
    for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
        after = Image.new("RGBA", size)
        after.paste(second, (dx + 2, dy + 2))
        visible = ImageChops.lighter(alpha, after.getchannel("A"))
        channels = ImageChops.difference(before, after).split()
        delta = ImageChops.lighter(ImageChops.lighter(channels[0], channels[1]),
                                   ImageChops.lighter(channels[2], channels[3]))
        histogram = delta.histogram(mask=visible)
        if sum(histogram[:7]) >= 0.97 * sum(histogram):
            return True
    return False


def add_distinct_design(variants, candidate, compare_nearby=True):
    views = tuple(map(frame_signature, candidate["frames"]))
    if not any(views):
        return "blank"
    for variant in variants:
        existing = tuple(map(frame_signature, variant["frames"]))
        pairs = [i for i, pair in enumerate(zip(existing, views)) if all(pair)]
        if not pairs:
            continue
        exact = all(existing[i] == views[i] for i in pairs)
        if exact and len(pairs) == sum(view is not None for view in views):
            return "duplicate"
        if exact and len(pairs) == sum(view is not None for view in existing):
            # Complete a partial design using the other source without changing its saved ID.
            for i, view in enumerate(existing):
                if view is None:
                    variant["frames"][i] = candidate["frames"][i]
            variant["sha256"] = hashlib.sha256(
                b"".join(base64.b64decode(frame) for frame in variant["frames"])
            ).hexdigest()
            return "completed"
        if (compare_nearby and len(pairs) == sum(view is not None for view in views) and
                all(existing[i] == views[i] or near_duplicate(normalized_frame(variant["frames"][i]),
                    normalized_frame(candidate["frames"][i])) for i in pairs)):
            return "near_duplicate"
    variants.append(candidate)
    return "added"


def supplement_form(number, suffix, folder, index):
    tag = ident(suffix[0])
    forms = index.get(number, {})
    if number == 869 and len(suffix) == 2:
        cream = MAIN_CREAM.get(tag, tag)
        return forms.get(ALCREMIE.get(cream))
    if (number, tag) in MAIN_FORMS:
        return forms.get(MAIN_FORMS[number, tag])
    if folder == "Gigantamax" and tag == "g":
        tag = "gmax"
    if folder == "Alts":
        # These names describe artwork. Only assign a distinct form when the
        # sheet explicitly matches one the simulator supports.
        tag = {"hfemale": "hisui", "ftherian": "therian"}.get(tag, tag)
        return forms.get(tag) or forms.get("")
    if (number, tag) in SUPPLEMENT_COSMETICS:
        return forms.get("")
    return forms.get(tag) or species_for(number, [tag] if tag else [], index)


def add_supplement(source, index, entries):
    added = {}
    audit = {"counts": {}, "updates": [], "skipped": []}
    sections = [(source / name, label) for name, label in SUPPLEMENT_SECTIONS.items() if (source / name).is_dir()]
    if not sections:
        sections = [(source, "MAIN")]
    for directory, label in sections:
        counts = Counter()
        for path in sorted(directory.rglob("*")):
            if path.suffix.lower() != ".png" or not path.is_file():
                continue
            relative = path.relative_to(directory).as_posix()
            match = MAIN_NAME.fullmatch(path.stem)
            number = int(match[1]) if match else 0
            suffix = ((match[3] if match else None) or "").split("_")
            tag = ident(suffix[0])
            if "masc" in path.name.lower() or (number != 902 and tag in {"male", "malem", "whitem"}):
                counts["masc_skipped"] += 1
                continue
            if label == "ADDITIONAL" and relative in ORIGIN_SHEETS:
                form = index.get(number, {}).get("origin")
            else:
                form = supplement_form(number, suffix, path.parent.name, index) if number else None
            if not form:
                counts["unmapped"] += 1
                audit["skipped"].append({"source": label, "file": relative, "reason": "unmapped species or form"})
                continue
            with Image.open(path) as image:
                if image.size == (274, CELL) and relative == "4. Generation IV/0474B.png":
                    sheet = image.convert("RGBA")
                    sprites = [clear_background(sheet.crop((left, 0, right, CELL)))
                               for left, right in zip(PORYGON_Z_COLUMNS, PORYGON_Z_COLUMNS[1:])]
                elif image.width == 4 * CELL and image.height in (CELL, 2 * CELL):
                    # Use the first row of animated sheets as their static design.
                    sprites = views(image.convert("RGBA"))
                else:
                    counts["invalid_size"] += 1
                    audit["skipped"].append({"source": label, "file": relative, "reason": f"size {image.size}"})
                    continue
            frames = [png(frame.crop(frame.getbbox() or (0, 0, 1, 1))) for frame in sprites]
            letter = (match[2] or "A").upper()
            candidate = {
                "id": hashlib.sha256(f"{label}/{relative}".encode()).hexdigest()[:16],
                "number": ord(letter) - ord("A") + 1,
                "frames": [base64.b64encode(frame).decode() for frame in frames],
                "sha256": hashlib.sha256(b"".join(frames)).hexdigest(),
            }
            new_form = form not in entries
            variants = entries.get(form, [])
            result = add_distinct_design(variants, candidate, compare_nearby=number != 869)
            counts[result] += 1
            if result == "added" and new_form:
                entries[form] = variants
                added[form] = relative if label == "MAIN" else f"{label}/{relative}"
            if result in {"added", "completed"}:
                audit["updates"].append({"source": label, "file": relative, "species": form, "action": result})
        audit["counts"][label] = dict(counts)
    return added, audit


def assign_meowstic_designs(entries):
    """Use the selected existing artwork once per Meowstic form."""
    assignments = {
        "meowsticf": ("meowstic", "50ce8b6db4e66781", "08b00a0ffa515281"),
        "meowsticfmega": ("meowsticmmega", "93005cc2d432b193", "42f690306c1255f6"),
    }
    updates = {}
    for female, (male, first, second) in assignments.items():
        if female not in entries:
            continue
        variants = {design["id"]: design for design in entries[female]}
        if first not in variants or second not in variants:
            raise ValueError(f"{female}: use the original sheets and the matching Sprite sets with --supplement")
        updates[male] = [dict(variants[first], number=1)]
        updates[female] = [dict(variants[second], number=2)]
    entries.update(updates)


def assign_oinkologne_designs(entries):
    """Keep the selected shiny for the male design and one female design."""
    if "oinkolognef" not in entries:
        return
    variants = {design["id"]: design for design in entries["oinkolognef"]}
    kept_female, moved_male = "6231dc92d9c944df", "e426b2e863016e93"
    if kept_female not in variants or moved_male not in variants:
        raise ValueError("oinkolognef: use the matching original sheets and Sprite sets")
    entries["oinkolognef"] = [variants[kept_female]]
    entries["oinkologne"] = [variants[moved_male]]


def beta_forms(data, entries):
    mappings = {}
    for identifier, pokemon in data.items():
        if pokemon.get("num", 0) <= 0:
            continue
        source = ident(pokemon.get("baseSpecies", pokemon["name"]))
        if source in entries and identifier != source and identifier not in entries:
            mappings[identifier] = [source, pokemon.get("forme", "").lower().startswith("mega")]
        if identifier in entries:
            for name in pokemon.get("cosmeticFormes", []):
                form = ident(name)
                if form not in entries:
                    mappings[form] = [identifier, False]
    return dict(sorted(mappings.items()))


def write_missing(destination, data, entries, added):
    sections = {"Especies base": [], "Formas alternativas": []}
    additions = []
    beta_rows = []
    beta = beta_forms(data, entries)
    incomplete = []
    counts = Counter()
    cosmetic_ids = {ident(name) for pokemon in data.values() for name in pokemon.get("cosmeticFormes", [])}
    for key, pokemon in sorted(data.items(), key=lambda item: (item[1].get("num", 0), item[1]["name"])):
        number = pokemon.get("num", 0)
        if number <= 0:
            continue
        formes = [] if key in cosmetic_ids else [(key, pokemon["name"], bool(pokemon.get("baseSpecies") or pokemon.get("forme")))]
        formes.extend((ident(name), name, True) for name in pokemon.get("cosmeticFormes", []))
        for form_id, name, alternative in formes:
            section = "Formas alternativas" if alternative else "Especies base"
            design_name = pokemon.get("baseForme") if form_id == key else None
            label = f"{name} ({design_name})" if design_name else name
            row = f"| {number} | {label} | `{form_id}` |"
            if form_id in added:
                additions.append(row)
            counts[section] += 1
            if form_id in beta:
                source, invert = beta[form_id]
                effect = "Paleta invertida" if invert else "Sprite base"
                beta_rows.append(row.rstrip("|") + f"| {data[source]['name']} | {effect} |")
                continue
            if form_id not in entries:
                sections[section].append(row)
                continue
            frames = entries[form_id]
            # The exporter writes a fully transparent 1×1 PNG for a missing view.
            coverage = [
                any(base64.b64decode(variant["frames"][i])[16:24] != b"\x00\x00\x00\x01\x00\x00\x00\x01"
                    for variant in frames)
                for i in range(4)
            ]
            if not all(coverage):
                absent = ("frontal normal", "frontal variocolor", "trasera normal", "trasera variocolor")
                incomplete.append(row.rstrip("|") + "| " + ", ".join(x for x, drawn in zip(absent, coverage) if not drawn) + " |")

    lines = [
        "# Pokémon y formas de Showdown sin equivalente Moemon",
        "",
        "Inventario del Dex incluido en Okayu para Android, comparado con el paquete Moemon de la compilación actual.",
        "Incluye las variantes cosméticas que Showdown enumera como formas. Los alias de nombre,",
        "los diseños alternativos de una misma forma y el estado variocolor no cuentan como formas distintas.",
        "El alcance se limita a especies oficiales con número de Pokédex Nacional y sus formas.",
        "",
        "| Grupo | Sin sprite incluso con Beta | Total en el Dex |", "| --- | ---: | ---: |",
    ]
    lines.extend(f"| {section} | {len(rows)} | {counts[section]} |" for section, rows in sections.items())
    lines.extend(["", f"## Formas cubiertas por Moemon Beta ({len(beta_rows)})", "",
                  "Estas formas reutilizan sprites cuando se activa **Moemon Beta**. Las megas alternan entre la paleta normal y la variocolor.",
                  "", "| Nº nacional | Pokémon o forma | ID de Showdown | Sprite de origen | Tratamiento |",
                  "| ---: | --- | --- | --- | --- |", *beta_rows])
    if additions:
        lines.extend(["", f"## Huecos cubiertos por Sprite sets ({len(additions)})", "",
                      "| Nº nacional | Pokémon o forma | ID de Showdown |", "| ---: | --- | --- |", *additions])
    for section, rows in sections.items():
        lines.extend(["", f"## {section}", "", "| Nº nacional | Pokémon o forma | ID de Showdown |", "| ---: | --- | --- |", *rows])
    if incomplete:
        lines.extend(["", "## Equivalentes con vistas incompletas", "",
                      "| Nº nacional | Pokémon o forma | ID de Showdown | Vistas que faltan |",
                      "| ---: | --- | --- | --- |", *incomplete])
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text("\n".join(lines) + "\n")


def build(source, output, dex, cleaned, missing, supplement):
    data = read_pokedex(dex)
    index = species_index(data)
    designs = defaultdict(list)
    masc, atlases, unresolved = [], [], []
    cosmetics = []
    for path in sorted(source.rglob("*")):
        if not path.is_file() or path.suffix.lower() != ".png":
            continue
        relative = path.relative_to(source)
        if "masc" in relative.as_posix().lower():
            masc.append(relative.as_posix())
            continue
        with Image.open(path) as image:
            sheet = image.convert("RGBA")
        if sheet.size in ((512, 640), (513, 649)):
            atlases.append(relative.as_posix())
            if cleaned:
                save_cleaned_sheet(sheet, cleaned / relative)
            continue
        if sheet.size != (256, 64):
            unresolved.append({"file": relative.as_posix(), "reason": f"size {sheet.size}"})
            continue
        sprites = views(sheet)
        if cleaned:
            destination = cleaned / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            strip = Image.new("RGBA", (256, 64))
            for i, frame in enumerate(sprites):
                strip.paste(frame, (i * CELL, 0))
            strip.save(destination)
        frames = [png(frame.crop(frame.getbbox() or (0, 0, 1, 1))) for frame in sprites]
        match = PREFIX.match(path.stem)
        raw_tags = re.findall(r"\(([^)]*)\)", match[2]) if match else []
        if match and int(match[1]) == 201:
            raw_tags = [{"!": "exclamation", "?": "question"}.get(tag, tag) for tag in raw_tags]
        tags = [ident(tag) for tag in raw_tags]
        species = species_for(int(match[1]), tags, index) if match else None
        cosmetic = bool(match and tags and (int(match[1]), tags[0]) in PRIMARY_COSMETICS)
        if cosmetic:
            species = species_for(int(match[1]), [], index)
            cosmetics.append({"file": relative.as_posix(), "species": species})
        extra_design = path.parent.name == "Magikarp Jump"
        if extra_design:
            species = "magikarp"
        if not species:
            unresolved.append({"file": relative.as_posix(), "reason": "unmapped form"})
            continue
        variant = int(match[3] or 1)
        priority = 2 if cosmetic or extra_design or path.parent.name.lower() == "non-canon" else int(bool(tags))
        if int(match[1]) == 869 and tags and tags[0].endswith("str"):
            priority = 0
        designs[species].append((priority == 2, variant, priority, relative.as_posix(), frames))

    entries = {}
    for species, variants in sorted(designs.items()):
        entries[species] = []
        seen = set()
        for _, variant, _, relative, frames in sorted(variants):
            digest = hashlib.sha256(b"".join(frames)).hexdigest()
            if digest in seen:
                continue
            seen.add(digest)
            entries[species].append({
                "id": hashlib.sha256(relative.encode()).hexdigest()[:16],
                "number": variant,
                "frames": [base64.b64encode(data).decode() for data in frames],
                "sha256": digest,
            })
    if not entries:
        raise SystemExit("No matching Moemon sheets found.")
    added, audit = add_supplement(supplement, index, entries) if supplement else ({}, {})
    assign_meowstic_designs(entries)
    assign_oinkologne_designs(entries)
    if "greninja" in entries:
        entries["greninja"] = [
            design for design in entries["greninja"] if design["sha256"] != GRENINJA_ROCKET
        ]
        if not entries["greninja"]:
            del entries["greninja"]
    entries = dict(sorted(entries.items()))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({"schema": "okayu-moemon-1", "species": entries}, separators=(",", ":")))
    output.with_suffix(".beta.json").write_text(json.dumps(beta_forms(data, entries), separators=(",", ":")) + "\n")
    report = {
        "species": len(entries), "designs": sum(map(len, entries.values())),
        "masc_skipped": masc, "reference_atlases": atlases, "unmapped": unresolved,
        "cosmetics": cosmetics,
    }
    if supplement:
        report["supplement_added"] = added
        report["supplement_audit"] = audit
    output.with_suffix(".report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    if missing:
        write_missing(missing, data, entries, added)
    print(f"{report['species']} forms, {report['designs']} designs, {len(masc)} MASC skipped,"
          f" {len(unresolved)} unmapped sheets, {output.stat().st_size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--pokedex", type=Path, default=DEX)
    parser.add_argument("--supplement", type=Path, help="Add distinct designs from an extracted Sprite sets directory (MAIN and ADDITIONAL)")
    parser.add_argument("--missing", type=Path, help="Write a Markdown inventory of missing Showdown forms")
    parser.add_argument("--cleaned", type=Path, help="Also write cleaned sheets to this directory")
    args = parser.parse_args()
    if args.cleaned and args.cleaned.resolve().is_relative_to(args.source.resolve()):
        parser.error("The cleaned directory must be outside the source directory.")
    build(args.source, args.output, args.pokedex, args.cleaned, args.missing, args.supplement)
