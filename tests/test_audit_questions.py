import unittest

from tools.audit_questions import audit, normalize


def sample(**changes):
    row = {
        "id": "q1", "level": 1, "cat": "history", "name": "تاریخ",
        "q": "کدام فرمانروا پایتخت را به اصفهان منتقل کرد؟",
        "a": ["شاه عباس", "نادرشاه", "کریم‌خان", "آقامحمدخان"],
        "correct": 0, "why": "شاه عباس اول اصفهان را پایتخت صفویان کرد.",
        "ref": "w:shah-abbas"
    }
    row.update(changes)
    return row


class AuditTests(unittest.TestCase):
    def test_normalizes_arabic_persian_letters_and_spacing(self):
        self.assertEqual(normalize("ي ك ۱۲"), normalize("ی ک 12"))

    def test_detects_invalid_option_count_and_correct_index(self):
        report = audit([sample(a=["الف", "ب"], correct=3)])
        codes = {x["code"] for x in report["issues"]}
        self.assertIn("option_count", codes)
        self.assertIn("correct_index", codes)

    def test_detects_duplicate_id_and_exact_stem(self):
        first = sample()
        second = sample(id="q1", a=["الف", "ب", "پ", "ت"])
        report = audit([first, second])
        codes = {x["code"] for x in report["issues"]}
        self.assertIn("duplicate_id", codes)
        self.assertIn("exact_duplicate_stem", codes)

    def test_detects_answer_leak(self):
        report = audit([sample(q="شاه عباس کدام شهر را پایتخت کرد؟")])
        self.assertIn("answer_leak", {x["code"] for x in report["issues"]})

    def test_detects_near_duplicate_stems(self):
        first = sample(q="کدام فرمانروا پایتخت صفویان را به اصفهان منتقل کرد؟")
        second = sample(id="q2", q="کدام فرمانروای صفوی پایتخت را به شهر اصفهان منتقل کرد؟")
        report = audit([first, second], threshold=0.65)
        self.assertGreaterEqual(report["summary"]["near_duplicate_pairs"], 1)


if __name__ == "__main__":
    unittest.main()
