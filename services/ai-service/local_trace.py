"""Optional OTLP/HTTP client for the isolated Compose collector only."""
import http.client
import json
import queue
import re
import secrets
import threading
import time

_PARENT = re.compile(r"00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})")


def child(header, started, ended):
    """Continue a sampled W3C parent without exporting headers, baggage or input."""
    match = _PARENT.fullmatch(header or "")
    if not match:
        return None
    trace, parent, flags = match.groups()
    # The sampled bit can coexist with other flags, including random trace IDs.
    if not (int(flags, 16) & 1) or not int(trace, 16) or not int(parent, 16):
        return None
    return {"traceId": trace, "parentSpanId": parent, "spanId": secrets.token_hex(8),
            "kind": 2, "name": "operation", "startTimeUnixNano": str(started),
            "endTimeUnixNano": str(max(started, ended))}


class LocalExporter:
    def __init__(self):
        self.pending = queue.Queue(maxsize=64)
        threading.Thread(target=self._send, daemon=True).start()

    def finish(self, header, started):
        span = child(header, started, time.time_ns())
        if span:
            try:
                self.pending.put_nowait(span)
            except queue.Full:
                pass  # Telemetry must never hold up an investigation.

    def _send(self):
        while True:
            span = self.pending.get()
            payload = {"resourceSpans": [{
                "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "reconcile-ai"}}]},
                "scopeSpans": [{"scope": {"name": "local.inference"}, "spans": [span]}],
            }]}
            conn = http.client.HTTPConnection("collector", 4318, timeout=2)
            try:
                conn.request("POST", "/v1/traces", json.dumps(payload), {"Content-Type": "application/json"})
                conn.getresponse().read(1024)
            except (OSError, http.client.HTTPException):
                pass
            finally:
                conn.close()
                self.pending.task_done()
