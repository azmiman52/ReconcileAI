import threading
import unittest
from urllib.request import Request, urlopen
from rag import HTTPServer, RagHandler
from local_trace import child


class MetricsTests(unittest.TestCase):
    def test_only_sampled_parent_identifiers(self):
        trace, span = "a"*32, "b"*16
        valid = f"00-{trace}-{span}-01"
        for header in (None, valid[:-1]+"0", valid+"extra", valid.replace(trace, "0"*32),
                       valid.replace(span, "0"*16), "not-a-trace"):
            self.assertIsNone(child(header, 100, 200))
        event = child(valid, 100, 99)
        self.assertIsNone(child(valid[:-2]+"02", 100, 200))
        self.assertEqual(child(valid[:-2]+"03", 100, 200)["parentSpanId"], span)
        self.assertEqual(event["parentSpanId"], span)
        self.assertEqual(event["traceId"], trace)
        self.assertEqual(event["endTimeUnixNano"], "100")
        self.assertNotIn("attributes", event)

    def test_scoped_counters_and_privacy(self):
        with HTTPServer(("127.0.0.1", 0), RagHandler) as server:
            server.engine = None
            origin = "http://127.0.0.1:" + str(server.server_port)
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                for route in ("/assist", "/assist", "/explain"):
                    with urlopen(Request(origin + route, b'{"question":"private-marker"}',
                                         {"Content-Type": "application/json"}), timeout=3) as response:
                        self.assertEqual(response.status, 200)
                with urlopen(origin + "/metrics", timeout=3) as response:
                    text = response.read().decode()
                self.assertIn("reconcile_ai_ready 0", text)
                self.assertIn('seconds_count{operation="assist",outcome="UNAVAILABLE"} 2', text)
                self.assertIn('seconds_sum{operation="assist",outcome="UNAVAILABLE"}', text)
                self.assertIn('seconds_count{operation="explain",outcome="INSUFFICIENT_EVIDENCE"} 1', text)
                self.assertNotIn("private-marker", text)
                self.assertNotIn("question", text)
            finally:
                server.shutdown()
                thread.join()
