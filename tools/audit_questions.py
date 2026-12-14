#!/usr/bin/env python3
"""Read-only quality audit for Iraneman question bank."""
from __future__ import annotations
import argparse, collections, difflib, json, re, sys, unicodedata
from pathlib import Path
from typing import Any

REQUIRED = ("id", "level", "cat", "name", "q", "a", "correct", "why", "ref")
ALLOWED = set(REQUIRED)
PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
PUNCT_RE = re.compile(r"""[\s\u200c\u200f\u200eـ\-‐‑‒–—،؛:!؟?.()\[\]{}«»"'\u0060_/\\\\]+""")
WORD_RE = re.compile(r"[a-z0-9\u0600-\u06ff]+")

def normalize(value: Any) -> str:
    text = unicodedata.normalize("NFKC", str(value or "")).translate(PERSIAN_DIGITS).lower()
    text = text.replace("ي", "ی").replace("ك", "ک").replace("ۀ", "ه").replace("ة", "ه")
    return PUNCT_RE.sub("", text)

def add_issue(issues, severity, code, qid, message, **extra):
    item = {"severity": severity, "code": code, "id": qid, "message": message}
    item.update(extra); issues.append(item)

def audit(data, threshold=0.88):
    issues=[]; counters=collections.Counter()
    if not isinstance(data,list):
        add_issue(issues,"error","root_not_array",None,"ریشه فایل باید آرایه‌ای از سؤال‌ها باشد.")
        return {"summary":{"total":0,"errors":1,"warnings":0},"issues":issues}
    ids={}; stems=collections.defaultdict(list); records=collections.defaultdict(list)
    stem_info={}; levels=collections.Counter(); categories=collections.Counter()
    for i,row in enumerate(data):
        if not isinstance(row,dict):
            add_issue(issues,"error","item_not_object",None,"هر عضو آرایه باید یک شیء باشد.",index=i); counters["item_not_object"]+=1; continue
        qid=row.get("id") if isinstance(row.get("id"),str) else None
        for field in REQUIRED:
            if field not in row:
                add_issue(issues,"error","missing_field",qid,f"فیلد الزامی «{field}» وجود ندارد.",field=field,index=i); counters["missing_field"]+=1
        for field in set(row)-ALLOWED:
            add_issue(issues,"warning","unexpected_field",qid,f"فیلد اضافی «{field}» وجود دارد.",field=field,index=i); counters["unexpected_field"]+=1
        for field in ("id","cat","name","q","why","ref"):
            if field in row and (not isinstance(row[field],str) or not row[field].strip()):
                add_issue(issues,"error","invalid_text_field",qid,f"فیلد «{field}» باید رشته غیرخالی باشد.",field=field,index=i); counters["invalid_text_field"]+=1
        level=row.get("level")
        if not isinstance(level,int) or isinstance(level,bool) or level not in (1,2,3):
            add_issue(issues,"error","invalid_level",qid,"سطح دشواری باید عدد صحیح ۱، ۲ یا ۳ باشد.",value=level,index=i); counters["invalid_level"]+=1
        else: levels[str(level)]+=1
        if isinstance(row.get("cat"),str): categories[row["cat"]]+=1
        options=row.get("a")
        if not isinstance(options,list):
            add_issue(issues,"error","options_not_array",qid,"فیلد a باید آرایه باشد.",index=i); counters["options_not_array"]+=1; options=[]
        if len(options)!=4:
            add_issue(issues,"error","option_count",qid,"هر سؤال باید دقیقاً چهار گزینه داشته باشد.",count=len(options),index=i); counters["option_count"]+=1
        if any(not isinstance(x,str) or not x.strip() for x in options):
            add_issue(issues,"error","empty_or_nonstring_option",qid,"همه گزینه‌ها باید رشته غیرخالی باشند.",index=i); counters["empty_or_nonstring_option"]+=1
        normalized=[normalize(x) for x in options]
        if len(set(normalized))!=len(normalized):
            add_issue(issues,"error","duplicate_options",qid,"گزینه تکراری وجود دارد.",index=i); counters["duplicate_options"]+=1
        correct=row.get("correct")
        if not isinstance(correct,int) or isinstance(correct,bool) or not 0<=correct<len(options):
            add_issue(issues,"error","correct_index",qid,"اندیس پاسخ صحیح نامعتبر یا خارج از محدوده است.",value=correct,index=i); counters["correct_index"]+=1
        if isinstance(qid,str) and qid.strip():
            if qid in ids:
                add_issue(issues,"error","duplicate_id",qid,"شناسه سؤال تکراری است.",first_index=ids[qid],index=i); counters["duplicate_id"]+=1
            else: ids[qid]=i
            if not re.fullmatch(r"q\d+",qid):
                add_issue(issues,"warning","id_format",qid,"شناسه با الگوی q به‌همراه عدد سازگار نیست.",index=i)
        q=row.get("q")
        stem=normalize(q)
        if not stem:
            add_issue(issues,"error","empty_question",qid,"متن سؤال خالی است.",index=i); counters["empty_question"]+=1
        else:
            stems[stem].append({"id":qid,"index":i,"q":q}); stem_info[stem]={"id":qid,"index":i,"q":q}
            if len(q.strip())<30:
                add_issue(issues,"warning","short_stem",qid,"صورت سؤال کوتاه است و باید از نظر کفایت بررسی شود.",question=q,index=i); counters["short_stem"]+=1
        if isinstance(correct,int) and not isinstance(correct,bool) and 0<=correct<len(options):
            ans=normalize(options[correct])
            if len(ans)>=3 and ans in stem:
                add_issue(issues,"warning","answer_leak",qid,"متن پاسخ صحیح پس از نرمال‌سازی در صورت سؤال دیده می‌شود.",question=q,answer=options[correct],index=i); counters["answer_leak"]+=1
        why=row.get("why")
        if isinstance(why,str) and why.strip() and len(why.strip())<24:
            add_issue(issues,"warning","short_explanation",qid,"توضیح پاسخ کوتاه است و نیازمند بررسی است.",index=i); counters["short_explanation"]+=1
        ref=row.get("ref")
        if isinstance(ref,str) and ref.strip().lower() in {"unknown","none","null","n/a","na"}:
            add_issue(issues,"warning","placeholder_reference",qid,"مرجع مقدار جایگزین یا نامعتبر دارد.",index=i); counters["placeholder_reference"]+=1
        try: records[json.dumps(row,ensure_ascii=False,sort_keys=True,separators=(",",":"))].append(qid or f"index:{i}")
        except (TypeError,ValueError): pass
    exact=[g for g in stems.values() if len(g)>1]
    full=[g for g in records.values() if len(g)>1]
    for g in exact:
        add_issue(issues,"warning","exact_duplicate_stem",g[0]["id"],"متن سؤال با سؤال دیگری یکسان است.",ids=[x["id"] for x in g],question=g[0]["q"])
        counters["exact_duplicate_stem_groups"]+=1
    for g in full:
        add_issue(issues,"warning","exact_duplicate_record",g[0],"کل رکورد با رکورد دیگری کاملاً یکسان است.",ids=g)
        counters["exact_duplicate_record_groups"]+=1
    # Character-trigram index avoids comparing every pair of 10,000 questions.
    gram_sets={s:{s[j:j+3] for j in range(len(s)-2)} for s in stem_info if len(s)>=12}
    gram_frequency=collections.Counter(g for grams in gram_sets.values() for g in grams)
    # Ignore very common trigrams (often generic wording) to keep candidate generation fast.
    common_limit=max(80, int(len(gram_sets)*0.02))
    postings=collections.defaultdict(set)
    for s,grams in gram_sets.items():
        for gram in grams:
            if gram_frequency[gram] <= common_limit:
                postings[gram].add(s)
    pairs=set()
    for s,grams in gram_sets.items():
        candidates=set()
        for gram in grams:
            if gram_frequency[gram] <= common_limit:
                candidates.update(postings[gram])
        for other in candidates:
            if other>s:
                pairs.add((s,other))
    near=[]
    for left,right in pairs:
        union=gram_sets[left] | gram_sets[right]
        jaccard=len(gram_sets[left] & gram_sets[right])/len(union) if union else 0
        if jaccard < 0.55:
            continue
        ratio=difflib.SequenceMatcher(None,left,right,autojunk=False).ratio()
        if ratio>=threshold: near.append({"similarity":round(ratio,4),"left":stem_info[left],"right":stem_info[right]})
    near.sort(key=lambda x:(-x["similarity"],x["left"]["index"],x["right"]["index"]))
    for p in near:
        add_issue(issues,"warning","near_duplicate_stem",p["left"]["id"],"دو صورت سؤال شباهت نوشتاری بالا دارند؛ تکرار معنایی باید انسانی بررسی شود.",other_id=p["right"]["id"],similarity=p["similarity"],questions=[p["left"]["q"],p["right"]["q"]])
        counters["near_duplicate_pairs"]+=1
    errors=sum(x["severity"]=="error" for x in issues)
    return {
      "summary":{"total":len(data),"errors":errors,"warnings":len(issues)-errors,
        "exact_duplicate_stem_groups":len(exact),"questions_in_exact_duplicate_stem_groups":sum(map(len,exact)),
        "exact_duplicate_record_groups":len(full),"near_duplicate_pairs":len(near),
        "answer_leak_candidates":counters["answer_leak"]},
      "distribution":{"levels":dict(levels),"categories":dict(categories)},
      "duplicates":{"exact_stem_groups":exact,"exact_record_groups":full,"near_duplicate_pairs":near,"similarity_threshold":threshold},
      "issues":issues,"issue_counts":dict(counters),
      "notes":["شباهت نوشتاری معادل تکرار معنایی نیست و باید انسانی بررسی شود.",
        "تطابق پاسخ با متن سؤال فقط نامزد هشدار است و ممکن است خطای مثبت باشد.",
        "ابزار صحت تاریخی پاسخ و اعتبار واقعی منبع را اثبات نمی‌کند.",
        "فایل ورودی هرگز تغییر داده نمی‌شود."]
    }

def main():
    p=argparse.ArgumentParser(description="Read-only Iraneman question bank auditor")
    p.add_argument("--input",default="data/questions.json")
    p.add_argument("--out-dir",default="reports/question-audit")
    p.add_argument("--similarity",type=float,default=0.88)
    p.add_argument("--fail-on-errors",action="store_true")
    a=p.parse_args()
    if not 0<a.similarity<=1: p.error("--similarity must be > 0 and <= 1")
    try:
        data=json.loads(Path(a.input).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        print(f"ERROR: file not found: {a.input}",file=sys.stderr); return 2
    except json.JSONDecodeError as e:
        print(f"ERROR: invalid JSON at line {e.lineno}, column {e.colno}: {e.msg}",file=sys.stderr); return 2
    report=audit(data,a.similarity); out=Path(a.out_dir); out.mkdir(parents=True,exist_ok=True)
    (out/"audit-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    s=report["summary"]
    lines=["# Iraneman question-bank audit","",f"- Total: **{s['total']:,}**",f"- Structural errors: **{s['errors']:,}**",f"- Warnings: **{s['warnings']:,}**",f"- Exact duplicate stem groups: **{s['exact_duplicate_stem_groups']:,}**",f"- Questions in exact duplicate groups: **{s['questions_in_exact_duplicate_stem_groups']:,}**",f"- Exact duplicate record groups: **{s['exact_duplicate_record_groups']:,}**",f"- Near-duplicate pairs: **{s['near_duplicate_pairs']:,}**",f"- Answer-leak candidates: **{s['answer_leak_candidates']:,}**",""]
    (out/"audit-summary.md").write_text("\n".join(lines),encoding="utf-8")
    print(json.dumps({"summary":s,"json_report":str(out/"audit-report.json"),"markdown_report":str(out/"audit-summary.md")},ensure_ascii=False,indent=2))
    return 1 if a.fail_on_errors and s["errors"] else 0
if __name__=="__main__": raise SystemExit(main())
