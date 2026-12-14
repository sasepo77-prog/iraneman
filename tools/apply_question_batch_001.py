#!/usr/bin/env python3
"""Careful editorial pass for the first 500 Iraneman questions.
# workflow trigger revision 2

Only question wording (the q field) is changed. IDs, options, correct indices,
explanations, references, categories, and all rows after the first 500 remain intact.
"""
import json
import re
from pathlib import Path

PATH = Path("data/questions.json")
LIMIT = 500

def rewrite(q, qid):
    m = re.fullmatch(r"در این بانک اطلاعاتی، شهر (.*?) به‌عنوان مرکز کدام استان آمده است؟", q)
    if m:
        return f"شهر {m.group(1)} مرکز کدام استان ایران است؟"
    m = re.fullmatch(r"کدام گزینه با اطلاعات محلی استان (.*?) مطابقت دارد؟", q)
    if m:
        return f"کدام‌یک از گزینه‌ها از جاذبه‌ها یا ویژگی‌های شناخته‌شده استان {m.group(1)} است؟"
    m = re.fullmatch(r"(.*?) در کدام استان ایران قرار دارد یا با آن شناخته می‌شود؟", q)
    if m:
        return f"{m.group(1)} در کدام استان ایران قرار دارد؟"
    m = re.fullmatch(r"(.*?) متعلق به کدام استان است؟", q)
    if m:
        item = m.group(1)
        if int(re.sub(r"\D", "", qid) or "0") % 2:
            return f"«{item}» با کدام استان ایران شناخته می‌شود؟"
        return f"این جاذبه یا ویژگی محلی به کدام استان تعلق دارد؟ «{item}»"
    m = re.fullmatch(r"(.*?) از موارد شاخص کدام استان در دانشنامه ایران‌من است؟", q)
    if m:
        return f"«{m.group(1)}» از جاذبه‌ها یا ویژگی‌های شاخص کدام استان ایران به‌شمار می‌رود؟"
    m = re.fullmatch(r"کدام استان در اطلاعات محلی خود به (.*?) اشاره کرده است؟", q)
    if m:
        return f"«{m.group(1)}» با کدام استان ایران پیوند شناخته‌شده‌ای دارد؟"
    m = re.fullmatch(r"استان مرتبط با (.*?) کدام است؟", q)
    if m:
        return f"کدام استان ایران بیش از همه با «{m.group(1)}» شناخته می‌شود؟"
    m = re.fullmatch(r"این موضوع به کدام استان مربوط است؟ «(.*?)»", q)
    if m:
        return f"استان محل قرارگیری اثر یا پدیده توصیف‌شده در این جمله کدام است؟ «{m.group(1)}»"
    m = re.fullmatch(r"این ویژگی متعلق به کدام استان است؟ «(.*?)»", q)
    if m:
        return f"این اثر یا ویژگی را باید در کدام استان ایران جست‌وجو کرد؟ «{m.group(1)}»"
    m = re.fullmatch(r"این دانستنی به کدام استان مربوط است؟ «(.*?)»", q)
    if m:
        return f"با توجه به گزاره زیر، استان مربوط را مشخص کنید: «{m.group(1)}»"
    return q

def main():
    data = json.loads(PATH.read_text(encoding="utf-8"))
    if not isinstance(data, list) or len(data) < LIMIT:
        raise SystemExit("Unexpected question bank shape or fewer than 500 rows")
    original_ids = [x.get("id") for x in data]
    changed = []
    for row in data[:LIMIT]:
        old = row["q"]
        new = rewrite(old, row["id"])
        if row["id"] == "q19":
            new = "آرامگاه و مجموعه تاریخی شیخ صفی‌الدین در کدام استان ایران قرار دارد؟"
        if new != old:
            row["q"] = new
            changed.append(row["id"])
    if [x.get("id") for x in data] != original_ids:
        raise SystemExit("Safety check failed: question order or IDs changed")
    if len(data) != 10000:
        raise SystemExit(f"Safety check failed: expected 10000 questions, got {len(data)}")
    PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "total_questions": len(data),
        "batch": "q01–q00500",
        "changed_question_texts": len(changed),
        "changed_ids": changed,
        "other_fields_changed": False,
        "rows_after_500_changed": False
    }, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
