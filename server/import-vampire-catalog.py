#!/usr/bin/env python3
"""Convert the discipline sheet's CSV export into the versioned database seed."""

import argparse
import csv
import json
from pathlib import Path
import re
import unicodedata

SOURCE_URL = "https://docs.google.com/spreadsheets/d/1ln-mxkyH1L_ekIYoQHNW1LXe2N-K_l2ELBTTHL3Fh90/edit?gid=766982432"

SECTION_KEYS = {
    "Cost": "cost", "Activation Cost": "activationCost", "Dice Pools": "dicePool",
    "System": "system", "Duration": "duration", "Amalgam": "amalgam",
    "Custo": "cost", "Parada de Dados": "dicePool", "Sistema": "system",
    "Duração": "duration",
    "Prerequisite": "prerequisite", "Ingredients": "ingredients",
    "Athanor Corporis": "athanorCorporis", "Calcinatio": "calcinatio",
}

# IDs follow the "Referências de fontes" legend in the discipline spreadsheet.
SOURCE_BOOKS = {
    "1": "Livro de Regras - Inglês.pdf",
    "2": "Cults of the Blood Gods",
    "2.0": "Cults of the Blood Gods",
    "3": "Vampire: The Masquerade Players Guide",
}

KINDS = {"Poder": "power", "Fórmula": "formula", "Formula": "formula",
         "Ritual": "ritual", "Cerimônia": "ceremony", "Ceremony": "ceremony"}
ALIASES = {
    "fatal precognition": "Fatal Prediction",
    "where the shroud thins": "Where the Veil Thins",
}
LEGACY_NAMES = {
    "fatal prediction": "Fatal Precognition",
    "where the veil thins": "Where the Shroud Thins",
}


def power_text(text, power_names):
    # Older exports use explicit section markers. Keep their structured fields;
    # newer exports are often prose, so retain the full text as the description.
    if not re.search(r"■\s*(?:Cost|Activation Cost|Dice Pools?|System|Duration|Amalgam|Prerequisite|Ingredients|Athanor Corporis|Calcinatio|Custo|Parada de Dados|Sistema|Duração):", text, re.I):
        details = {}
        match = re.search(r"Prerequisite Power:\s*(.+?)(?=\s+Ingredients\s*:|[.!?\n]|$)", text, re.I)
        if match:
            details["prerequisite"] = match.group(1).strip()
        return text.strip(), details
    parts = re.split(r"■\s*([^:■]+):\s*", text.strip())
    description = [parts[0].strip()] if parts[0].strip() else []
    details = {}
    for index in range(1, len(parts), 2):
        label, value = parts[index].strip(), parts[index + 1].strip()
        # In the source, requirements precede the introductory paragraph without
        # a second marker. Separate the requirement from that paragraph.
        if label == "Amalgam":
            match = re.match(r"^(.+?\s+\d)\.?\s+(.*)$", value, flags=re.S)
            if match:
                value = match[1]
                description.append(match[2])
        elif label == "Prerequisite":
            for name in power_names:
                if value.startswith(name + " "):
                    description.append(value[len(name):].strip())
                    value = name
                    break
        if label not in SECTION_KEYS:
            raise ValueError(f"Seção de poder desconhecida: {label}")
        details[SECTION_KEYS[label]] = value
    return "\n\n".join(description), details


def identifier(name):
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")


def canonical_name(name):
    return ALIASES.get(name.casefold(), name)


def parse_row(row, power_names):
    name, power_name = row["Nome da Disciplina"].strip(), row["Nome do Poder"].strip()
    raw_kind = row.get("Tipo", "Poder").strip() or "Poder"
    if raw_kind not in KINDS:
        raise ValueError(f"Tipo de poder desconhecido: {raw_kind}")
    kind = KINDS[raw_kind]
    description, details = power_text(row.get("Conteúdo e Texto Exato", ""), power_names)
    details["kind"] = kind
    source_reference = row.get("Fonte", "").strip()
    explicit_book = row.get("Livro", "").strip()
    source_book = explicit_book or SOURCE_BOOKS.get(source_reference)
    if source_reference:
        details["sourceReference"] = source_reference
    if source_book:
        details["sourceBook"] = source_book
    source_page = row.get("Página", "").strip()
    if source_page:
        details["sourcePage"] = source_page
    display_name = canonical_name(power_name)
    # The former sheet title is retained as an alias for already-saved sheets.
    aliases = [old_name for old_key, old_name in LEGACY_NAMES.items()
               if canonical_name(old_name).casefold() == display_name.casefold()]
    legacy_slug = identifier(aliases[0]) if aliases else identifier(display_name)
    if aliases:
        details["aliases"] = aliases
    return {
        "id": f"{identifier(name)}--{legacy_slug}",
        "name": display_name,
        "_sourceName": power_name,
        "level": int(row["Nível"]),
        "description": description,
        "details": details,
    }


def edition_record(power):
    details = dict(power["details"])
    details.pop("aliases", None)
    details.pop("editions", None)
    return {"name": power.get("_sourceName", power["name"]), "level": power["level"],
            "description": power["description"], "details": details}


def convert(filename):
    disciplines = {}
    with open(filename, encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        required = {"Nome da Disciplina", "Nome do Poder", "Nível"}
        if not required.issubset(reader.fieldnames or []):
            raise ValueError("CSV sem as colunas Nome da Disciplina, Nome do Poder e Nível")
        rows = list(reader)
        power_names = sorted((row["Nome do Poder"].strip() for row in rows), key=len, reverse=True)
        positions = {}
        for line, row in enumerate(rows, start=2):
            name, power_name = row["Nome da Disciplina"].strip(), row["Nome do Poder"].strip()
            discipline_id = identifier(name)
            discipline = disciplines.setdefault(discipline_id, {"id": discipline_id, "name": name, "powers": []})
            if discipline["name"] != name:
                raise ValueError(f"Nomes de disciplinas conflitantes na linha {line}")
            try:
                power = parse_row(row, power_names)
            except (TypeError, ValueError) as error:
                raise ValueError(f"Poder inválido na linha {line}: {error}") from error
            if not name or not power_name or not 1 <= power["level"] <= 5:
                raise ValueError(f"Poder inválido na linha {line}")
            key = (discipline_id, canonical_name(power_name).casefold())
            if key not in positions:
                positions[key] = len(discipline["powers"])
                discipline["powers"].append(power)
                continue
            existing = discipline["powers"][positions[key]]
            # Source 3 (Players Guide) is the primary edition when a power was
            # reprinted. Keep every other row as a non-recursive edition record.
            current_source = existing["details"].get("sourceReference", "")
            candidate_source = power["details"].get("sourceReference", "")
            if candidate_source == "3" and current_source != "3":
                previous = edition_record(existing)
                existing.clear()
                existing.update(power)
                existing["details"].setdefault("editions", []).append(previous)
            else:
                existing["details"].setdefault("editions", []).append(edition_record(power))
    if not disciplines:
        raise ValueError("CSV sem poderes de disciplinas")
    for discipline in disciplines.values():
        for power in discipline["powers"]:
            power.pop("_sourceName", None)
        discipline["powers"].sort(key=lambda power: (power["level"], power["name"]))
    return sorted(disciplines.values(), key=lambda discipline: discipline["name"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file")
    parser.add_argument("--source-url", default=SOURCE_URL)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "data/vampire-disciplines.json")
    args = parser.parse_args()
    catalog = {"sourceUrl": args.source_url, "disciplines": convert(args.csv_file)}
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    count = sum(len(d["powers"]) for d in catalog["disciplines"])
    editions = sum(len(p["details"].get("editions", [])) for d in catalog["disciplines"] for p in d["powers"])
    print(f"{len(catalog['disciplines'])} disciplinas, {count} poderes e {editions} edições preservadas ({count + editions} registros)")
