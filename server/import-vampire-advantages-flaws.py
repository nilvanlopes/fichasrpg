#!/usr/bin/env python3
"""Convert the advantages/flaws tab and its source legend into the API catalog."""

import argparse
import csv
import json
import re
from pathlib import Path


SOURCE_URL = "https://docs.google.com/spreadsheets/d/1ln-mxkyH1L_ekIYoQHNW1LXe2N-K_l2ELBTTHL3Fh90/edit"
TYPES = {"Vantagem": "advantage", "Defeito": "flaw"}
FIELDS = ("ID", "Tipo", "Categoria", "Nome", "Pontos", "Requisitos", "Resumo",
          "Fonte", "Página", "Outras fontes")
ORIGINAL_TEXT = "Conteúdo e Texto Exato"
PARENT_ID = "ID pai"
GROUP_COST = "Por subopção"


def read_rows(path, columns):
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        if not reader.fieldnames or not set(columns).issubset(reader.fieldnames):
            raise ValueError(f"{path.name}: esperava as colunas {', '.join(columns)}")
        for row in reader:
            if None in row:
                raise ValueError(f"{path.name}: linha {reader.line_num}: colunas excedentes")
            values = {column: (row[column] or "") if column == ORIGINAL_TEXT else (row[column] or "").strip()
                      for column in columns}
            if any(values.values()):
                yield reader.line_num, values


def read_source_books(path):
    books = {}
    for line, row in read_rows(path, ("Índice", "Referência")):
        index, title = row["Índice"], row["Referência"]
        if not re.fullmatch(r"[1-9][0-9]*", index) or not title or index in books:
            raise ValueError(f"{path.name}: linha {line}: fonte inválida ou duplicada")
        books[index] = title
    return books


def read_points(value):
    if value == "Sem pontos":
        return [0]
    parts = [part.strip() for part in value.split(",")]
    if any(not re.fullmatch(r"[1-6]", part) for part in parts) or len(set(parts)) != len(parts):
        raise ValueError("pontos devem ser 'Sem pontos' ou valores distintos de 1 a 6")
    return sorted(map(int, parts))


def read_reference(books, index, page):
    if index not in books:
        raise ValueError(f"fonte desconhecida: {index}")
    pages = re.fullmatch(r"([1-9][0-9]*)(?:[–-]([1-9][0-9]*))?", page)
    if not pages or (pages[2] and int(pages[2]) <= int(pages[1])):
        raise ValueError(f"página inválida: {page}")
    return {"sourceBook": books[index], "page": page.replace("-", "–")}


def read_entries(path, books, include_original_text, ids, is_suboption=False):
    fields = (*FIELDS, ORIGINAL_TEXT) if include_original_text else FIELDS
    if is_suboption:
        fields = (*fields, PARENT_ID)
    for line, row in read_rows(path, fields):
        try:
            item_id = row["ID"]
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", item_id) or item_id in ids:
                raise ValueError(f"ID inválido ou duplicado: {item_id}")
            if row["Tipo"] not in TYPES:
                raise ValueError("tipo deve ser 'Vantagem' ou 'Defeito'")
            if not all(row[field] for field in ("Nome", "Categoria", "Resumo")):
                raise ValueError("nome, categoria e resumo são obrigatórios")
            reference = read_reference(books, row["Fonte"], row["Página"])
            group_only = row["Pontos"] == GROUP_COST
            if is_suboption and (group_only or not row[PARENT_ID]):
                raise ValueError("subopção precisa ter ID pai e pontuação própria")
            entry = {
                "id": item_id,
                "type": TYPES[row["Tipo"]],
                "category": row["Categoria"],
                "name": row["Nome"],
                "points": [0] if group_only else read_points(row["Pontos"]),
                "requirements": row["Requisitos"],
                "summary": row["Resumo"],
                **reference,
            }
            if row["Outras fontes"]:
                additional = []
                for value in row["Outras fontes"].split("|"):
                    index, _, page = value.partition(":")
                    source = read_reference(books, index.strip(), page.strip())
                    if source == reference or source in additional:
                        raise ValueError(f"referência repetida: {value.strip()}")
                    additional.append(source)
                entry["additionalSources"] = additional
            if include_original_text and row[ORIGINAL_TEXT].strip():
                entry["originalText"] = row[ORIGINAL_TEXT]
            if group_only:
                entry["groupOnly"] = True
            if is_suboption:
                entry["parentId"] = row[PARENT_ID]
            ids.add(item_id)
            yield entry
        except ValueError as error:
            raise ValueError(f"{path.name}: linha {line}: {error}") from error


def import_catalog(path, legend, include_original_text=False, suboptions=None):
    books = read_source_books(legend)
    ids = set()
    roots = list(read_entries(path, books, include_original_text, ids))
    if not roots:
        raise ValueError(f"{path.name}: nenhuma opção cadastrada")
    root_ids = {entry["id"] for entry in roots}
    children = list(read_entries(suboptions, books, include_original_text, ids, is_suboption=True)) if suboptions else []
    for entry in children:
        if entry["parentId"] not in root_ids:
            raise ValueError(f"{suboptions.name}: ID pai desconhecido para {entry['id']}: {entry['parentId']}")
    parents = {entry["parentId"] for entry in children}
    for entry in roots:
        if entry.get("groupOnly") and entry["id"] not in parents:
            raise ValueError(f"{path.name}: grupo sem subopções: {entry['id']}")
    entries = [*roots, *children]
    return {"sourceUrl": SOURCE_URL, "entries": entries}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path, help="CSV da aba Vantagens e Defeitos")
    parser.add_argument("legend", type=Path, help="CSV da aba Referências de fontes")
    parser.add_argument("--suboptions", type=Path, help="CSV da aba Subopções")
    parser.add_argument("--include-original-text", action="store_true",
                        help="Inclui a coluna de texto original para importar no PostgreSQL")
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).with_name("data") / "vampire-advantages-flaws.json")
    args = parser.parse_args()
    try:
        if args.include_original_text and args.output.resolve() == parser.get_default("output").resolve():
            raise ValueError("Use --output para salvar o texto original em um arquivo separado do catálogo público")
        catalog = import_catalog(args.catalog, args.legend, args.include_original_text, args.suboptions)
        args.output.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
