"""Conservative, metadata-only table mentions for bounded language context selection.

These helpers do not generate SQL, rewrite user questions, or establish database
identity. Exact physical references remain authoritative in the Java guard. A
near-match is merely an explicit assumption that the model/user can inspect.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Any

from context_index import normalize_text


class AmbiguousTableReference(Exception):
    """A name has multiple authorized meanings; no arbitrary table is selected."""


@dataclass(frozen=True)
class TableMentions:
    positions: frozenset[int]
    assumptions: tuple[str, ...] = ()


_IDENTIFIER = r'(?:"(?:[^\"]|\"\")+"|`(?:[^`]|``)+`|\[(?:[^\]]|\]\])+\]|[^\W\d]\w*)'
_QUESTION_TOKEN = re.compile(rf"(?P<name>{_IDENTIFIER})|(?P<literal>'(?:[^']|'')*')")
_QUALIFIED = re.compile(rf"(?P<schema>{_IDENTIFIER})\s*\.\s*(?P<table>{_IDENTIFIER})", re.UNICODE)
# Language stop words are relevance policy, never domain-specific table mappings.
_GENERIC = {
    "about",
    "after",
    "average",
    "before",
    "between",
    "column",
    "columns",
    "compare",
    "count",
    "distinct",
    "first",
    "from",
    "group",
    "having",
    "highest",
    "latest",
    "least",
    "limit",
    "lowest",
    "maximum",
    "minimum",
    "number",
    "order",
    "record",
    "records",
    "select",
    "show",
    "table",
    "tables",
    "their",
    "there",
    "these",
    "total",
    "trong",
    "bang",
    "ban",
    "bao",
    "nhieu",
    "ghi",
    "cua",
    "theo",
    "tong",
    "trung",
    "binh",
    "nhat",
    "thap",
    "cao",
    "dau",
    "tien",
    "lieu",
    "du",
    "cac",
    "nhung",
}


def _unquote(value: str) -> str:
    if value.startswith("["):
        return value[1:-1].replace("]]", "]")
    if value.startswith('"'):
        return value[1:-1].replace('""', '"')
    if value.startswith("`"):
        return value[1:-1].replace("``", "`")
    return value


def _fold_name(value: str) -> str:
    return normalize_text(_unquote(value))


def _repeated(value: str) -> str:
    return re.sub(r"(.)\1+", r"\1", value)


def _near_similarity(left: str, right: str, maximum: int) -> float:
    # One insertion/deletion/substitution or adjacent transposition for short names.
    # Longer names allow two edits, with a high similarity floor. Never map short
    # business abbreviations or arbitrary words by nearest-neighbor alone.
    outside_band = maximum + 1
    previous_previous = []
    previous = list(range(len(right) + 1))
    for i, a in enumerate(left, 1):
        current = [outside_band] * (len(right) + 1)
        current[0] = i
        # A path using at most maximum edits cannot leave this diagonal band.
        for j in range(max(1, i - maximum), min(len(right), i + maximum) + 1):
            b = right[j - 1]
            distance = min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a != b))
            if i > 1 and j > 1 and a == right[j - 2] and left[i - 2] == b:
                distance = min(distance, previous_previous[j - 2] + 1)
            current[j] = distance
        previous_previous, previous = previous, current
    if previous[-1] > maximum:
        return 0.0
    similarity = SequenceMatcher(None, left, right, autojunk=False).ratio()
    return similarity if similarity >= 0.8 else 0.0


def _exact_mentions(question: str, by_name: dict[str, set[int]]) -> list[str]:
    words = normalize_text(question).split()
    lengths = sorted({name.count(" ") + 1 for name in by_name}, reverse=True)
    exact = []
    matched_until: dict[str, int] = {}
    covered_end = 0
    for start in range(len(words)):
        for length in lengths:
            end = start + length
            if end > len(words):
                continue
            phrase = " ".join(words[start:end])
            if phrase not in by_name or start < matched_until.get(phrase, 0):
                continue
            matched_until[phrase] = end
            if end > covered_end:
                exact.append(phrase)
                covered_end = end
    return exact


def _mask_filter_literals(question: str) -> str:
    if "'" not in question:
        return question

    # A single-quoted token is a value unless it follows an explicit table cue.
    # Lex the quoted identifiers first so apostrophes inside them remain intact.
    def mask(match: re.Match[str]) -> str:
        if not match.group("literal"):
            return match.group(0)
        prefix = normalize_text(question[max(0, match.start() - 20) : match.start()])
        return match.group(0) if prefix.endswith(("table", "bang")) else " " * len(match.group(0))

    return _QUESTION_TOKEN.sub(mask, question)


def table_mentions(
    question: str, tables: list[dict[str, Any]], *, allow_fuzzy: bool = True
) -> TableMentions:
    by_name: dict[str, set[int]] = {}
    physical_names: dict[str, set[int]] = {}
    for position, table in enumerate(tables):
        name = normalize_text(table["name"])
        if name:
            physical_names.setdefault(name, set()).add(position)
            by_name.setdefault(name, set()).add(position)
        logical_name = normalize_text(table.get("logicalName") or "")
        if logical_name:
            by_name.setdefault(logical_name, set()).add(position)

    mention_question = _mask_filter_literals(question)
    positions: set[int] = set()
    masked = list(mention_question)
    qualified_end = 0
    # Match at token boundaries so "archive.orders" can be one physical
    # identifier, distinct from "archive"."orders".
    for identifier in re.finditer(_IDENTIFIER, mention_question):
        if identifier.start() < qualified_end:
            continue
        match = _QUALIFIED.match(mention_question, identifier.start())
        if match is None:
            continue
        qualified_end = match.end()
        schema, name = (_fold_name(match.group(key)) for key in ("schema", "table"))
        matches = {
            p for p in physical_names.get(name, ()) if normalize_text(tables[p]["schema"]) == schema
        }
        if not matches:
            # In prose, table.column is also a valid physical reference.
            matches = {
                p
                for p in by_name.get(schema, ())
                if any(normalize_text(column["name"]) == name for column in tables[p]["columns"])
            }
        if len(matches) > 1 or (not matches and name in by_name):
            raise AmbiguousTableReference()
        if matches:
            positions.update(matches)
            masked[match.start() : match.end()] = " " * (match.end() - match.start())

    masked_question = "".join(masked)
    # An exact compound mention supersedes a shorter name inside it, but a
    # separate occurrence of the shorter name may name another required table.
    exact = _exact_mentions(masked_question, by_name)
    for name in exact:
        matches = by_name[name]
        if len(matches) > 1:
            raise AmbiguousTableReference()
        positions.update(matches)

    if not allow_fuzzy:
        return TableMentions(frozenset(positions))

    names_by_length: dict[int, dict[str, set[int]]] = {}
    names_by_repetition: dict[str, set[int]] = {}
    for name, indexes in by_name.items():
        compact_name = name.replace(" ", "")
        length = len(compact_name)
        if 4 <= length <= 80:
            names_by_length.setdefault(length, {}).setdefault(compact_name, set()).update(indexes)
            names_by_repetition.setdefault(_repeated(compact_name), set()).update(indexes)

    exact_words = {word for name in exact for word in name.split()}
    assumptions = []
    # Preserve original identifier boundaries. DimCustomer, dim_customer and
    # "Customer records" each form one identifier when quoted/compound, while
    # unrelated prose words are never concatenated to invent a matching name.
    tokens = dict.fromkeys(
        _fold_name(match.group(0)) for match in re.finditer(_IDENTIFIER, masked_question)
    )
    for token in tokens:
        compact_token = token.replace(" ", "")
        if (
            token in _GENERIC
            or set(token.split()) <= exact_words
            or not 4 <= len(compact_token) <= 80
        ):
            continue
        # A collapsed repeat is already the preferred match. Otherwise only
        # look within the length range of the allowed edit distance.
        candidates = names_by_repetition.get(_repeated(compact_token))
        if candidates is None:
            possible = []
            length = len(compact_token)
            for target_length in range(max(4, length - 2), min(80, length + 2) + 1):
                maximum = 1 if min(length, target_length) < 8 else 2
                if abs(length - target_length) > maximum:
                    continue
                for name, indexes in names_by_length.get(target_length, {}).items():
                    similarity = _near_similarity(compact_token, name, maximum)
                    if similarity:
                        possible.append((similarity, indexes))
            if not possible:
                continue
            best = max(similarity for similarity, _ in possible)
            candidates = set().union(
                *(indexes for similarity, indexes in possible if similarity >= best - 0.08)
            )
        if len(candidates) > 1:
            raise AmbiguousTableReference()
        position = next(iter(candidates))
        if position in positions:
            continue
        positions.add(position)
        table = tables[position]
        assumptions.append(
            f"Tên bảng/Table: {token} → {table['schema']}.{table['name']} "
            "(khớp gần/approximate match)."
        )
    return TableMentions(frozenset(positions), tuple(assumptions))
