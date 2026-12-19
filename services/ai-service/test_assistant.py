"""Independent synthetic intent examples. No transactions, accounts or URLs."""
import os
import unittest
from unittest.mock import Mock
from rag import MODEL, assist


class AssistantTests(unittest.TestCase):
    def test_fail_closed(self):
        self.assertEqual("UNAVAILABLE", assist({}, None)["status"])
        engine = Mock()
        for payload in ({"question": "x"*301}, {"question": "ok", "url": "other"},
                        {"classification": "MISSING_ORDER", "choices": []}):
            self.assertEqual("INSUFFICIENT_EVIDENCE", assist(payload, engine)["status"])
        engine.rank.assert_not_called()
        engine.choose.assert_not_called()
        for rank in ((0, .01), (-1, .9), (3, float("nan"))):
            engine.rank.return_value = rank
            self.assertNotIn("topic", assist({"question": "Example"}, engine))
        engine.choose.return_value = "Invented step"
        self.assertNotIn("choice", assist({"classification": "PARTIAL", "choices": ["A", "B"]}, engine))

    @unittest.skipUnless(os.getenv("TEST_AI_MODELS") == "1", "optional local models")
    def test_real_local_models(self):
        from inference import Inference
        engine = Inference()
        cases = [
            ("What is the payout amount difference?", "difference"),
            ("Why was this case flagged?", "reason"),
            ("What is my next review step?", "next"),
            ("Which contract clause applies?", "agreement"),
            ("Show me the source records", "records"),
        ]
        for question, topic in cases:
            with self.subTest(topic=topic):
                self.assertEqual(topic, assist({"question": question}, engine).get("topic"))
        result = assist({"classification": "MISSING_ORDER", "choices": [
            "Check the order file.", "Inspect the provider reference."]}, engine)
        self.assertEqual(MODEL, result.get("model"))
        self.assertIn(result.get("choice"), [0, 1])


if __name__ == "__main__":
    unittest.main()
