#!/usr/bin/env python3
"""Strict answer-leak gate for Iraneman's Persian multiple-choice bank."""
from __future__ import annotations
import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
STOP = {
    "و", "یا", "از", "به", "در", "با", "را", "که", "این", "آن", "برای",
    "است", "بود", "شد", "شود", "یک", "چند", "کدام", "مورد", "نام",
    "اثر", "آثار", "گزینه", "پاسخ", "سوال", "پرسش", "کشور", "ایران",
    "ایرانی", "استان", "شهر", "کدامین", "دارد", "می", "بر",
}
PUNCT = re.compile(r"[\u200c\u200f\u200e\-‐‑‒–—،؛:!؟?.()\[\]{}«»\"'\x60_/\\\\]+")

def normalized_text(value: object) -> str:
    s = unicodedata.normalize("NFKC", str(value or "")).translate(DIGITS).lower()
    s = s.replace("ي", "ی").replace("ى", "ی").replace("ك", "ک").replace("ۀ", "ه").replace("ة", "ه")
    s = re.sub(r"[ًٌٍَُِّْـ]", "", s)
    return re.sub(r"\s+", " ", PUNCT.sub(" ", s)).strip()

def compact(value: object) -> str:
    return re.sub(r"\s+", "", normalized_text(value))

def tokens(value: object) -> set[str]:
    return set(re.findall(r"[a-z0-9\u0600-\u06ff]+", normalized_text(value)))

def answer_leak(question: str, answer: str) -> bool:
    q_compact, a_compact = compact(question), compact(answer)
    if len(a_compact) >= 3 and a_compact in q_compact:
        return True
    meaningful = {t for t in tokens(answer) if len(t) >= 2 and t not in STOP}
    return bool(meaningful) and meaningful.issubset(tokens(question))

def audit(data: object) -> dict:
    if not isinstance(data, list):
        return {"total": 0, "leak_count": 1, "leaks": [{"id": None, "reason": "root_not_array"}]}
    leaks = []
    for index, row in enumerate(data):
        if not isinstance(row, dict):
            continue
        options, correct, question = row.get("a"), row.get("correct"), row.get("q", "")
        if isinstance(options, list) and isinstance(correct, int) and not isinstance(correct, bool) and 0 <= correct < len(options):
            answer = options[correct]
            if isinstance(answer, str) and answer_leak(str(question), answer):
                leaks.append({"id": row.get("id"), "index": index, "question": question, "answer": answer})
    return {"total": len(data), "leak_count": len(leaks), "leaks": leaks}

def main() -> int:
    parser = argparse.ArgumentParser(description="Fail CI when a correct answer is disclosed by its question stem.")
    parser.add_argument("--input", default="data/questions.json")
    parser.add_argument("--json-out")
    parser.add_argument("--fail-on-leaks", action="store_true")
    args = parser.parse_args()
    try:
        data = json.loads(Path(args.input).read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    report = audit(data)
    if args.json_out:
        output = Path(args.json_out)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "leaks"} | {"sample_leaks": report["leaks"][:10]}, ensure_ascii=False, indent=2))
    return 1 if args.fail_on_leaks and report["leak_count"] else 0

if __name__ == "__main__":
    raise SystemExit(main())
