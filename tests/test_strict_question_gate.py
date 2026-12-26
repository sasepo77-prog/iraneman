import unittest
from tools.strict_question_gate import answer_leak, audit, tokens

class StrictQuestionGateTests(unittest.TestCase):
    def test_detects_answer_written_in_question(self):
        self.assertTrue(answer_leak("مرکز اداری استان قزوین کدام شهر است؟", "قزوین"))

    def test_detects_arabic_persian_variant(self):
        self.assertTrue(answer_leak("نام كوه دماوند چیست؟", "دماوند"))

    def test_detects_all_meaningful_answer_tokens(self):
        self.assertTrue(answer_leak("کدام شاعر شاهنامه را سرود؟", "شاهنامه"))

    def test_tokenizer_preserves_word_boundaries(self):
        self.assertEqual(tokens("شهر تاریخی ایران"), {"شهر", "تاریخی", "ایران"})

    def test_does_not_flag_unrelated_question(self):
        self.assertFalse(answer_leak("کدام شهر در دامنه‌های الوند قرار دارد؟", "همدان"))

    def test_bank_audit_reports_leak(self):
        data=[{"id":"q1","q":"مرکز استان قزوین کدام شهر است؟","a":["قزوین","رشت","یزد","قم"],"correct":0}]
        self.assertEqual(audit(data)["leak_count"], 1)

if __name__ == "__main__":
    unittest.main()
