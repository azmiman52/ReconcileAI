"""Internal sidecar. Java authenticates the caller and supplies scoped facts."""
from datetime import date
from http.server import HTTPServer
import json
import os
import re
from uuid import UUID

from retriever import Handler

MODEL = "smollm2-135m-int8+minilm-l6-v2"
TEXTS = (
    "A 1.5% processing fee could explain the difference. Verify the settlement before deciding.",
    "The difference matches the 1.5% processing fee. Check whether the fee was applied.",
)
EXPLANATION = re.compile(
    r"(?:A|The) 1\.5% processing fee (?:could|may) (?:explain|account for) the (?:difference|shortfall)\. "
    r"(?:Check|Verify) the settlement before (?:deciding|approval)\."
)
TOOLS = {
    "find_processing_fee": "Which processing fee applies to the order value?",
    "find_settlement_deduction": "What fee is deducted from this merchant settlement?",
}
PASSAGE = re.compile(r"A 1\.5% processing fee applies to settlements from ([0-9-]{10}) through ([0-9-]{10}) inclusive\.")
AMOUNTS = ("expectedIdr", "receivedIdr", "differenceIdr")
FIELDS = {*AMOUNTS, "orgId", "orderId", "settlementId", "date", "clause", "passage"}


def validated(data):
    if not isinstance(data, dict) or set(data) != FIELDS | {"refs"}:
        return False
    if not all(isinstance(data[k], str) and 0 < len(data[k]) <= 200 for k in FIELDS):
        return False
    if not all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", data[k])
               for k in ("orderId", "settlementId")):
        return False
    if not all(re.fullmatch(r"[1-9][0-9]{0,11}", data[k]) for k in AMOUNTS):
        return False
    expected, received, diff = (int(data[k]) for k in AMOUNTS)
    if diff != expected - received or diff * 10000 != expected * 150:
        return False
    refs = data["refs"]
    if not isinstance(refs, list) or len(refs) != 3 or refs[2] != data["clause"]:
        return False
    for ref, kind in zip(refs, ("orders", "settlements")):
        if not isinstance(ref, str) or not re.fullmatch(kind + r":[1-9][0-9]{0,4}", ref):
            return False
        if not 2 <= int(ref.split(":")[1]) <= 10001:
            return False
    match = PASSAGE.fullmatch(data["passage"])
    if not match or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", data["date"]):
        return False
    try:
        UUID(data["orgId"])
        start, end = map(date.fromisoformat, match.groups())
        if data["clause"] == "DEMO-1 §4.2":
            if (start, end) != (date(2026, 12, 1), date(2026, 12, 31)):
                return False
        elif not re.fullmatch(r"[A-Za-z0-9 ._-]{1,100} v[1-9][0-9]*", data["clause"]):
            return False
        return start <= date.fromisoformat(data["date"]) <= end
    except ValueError:
        return False


def lookup(engine, tool, data):
    # The model has no access to a DB identifier, arbitrary query or URL.
    if tool not in TOOLS:
        return None
    passages = ["Weekly reports are available on Fridays.", data["passage"],
                "Disputes must include the original invoice."]
    index, score = engine.rank(TOOLS[tool], passages)
    if index != 1 or not 0.25 <= score <= 1.000001:
        return None
    return passages[index], data["clause"]


def result(status, explanation="", refs=None):
    return {"status": status, "explanation": explanation, "refs": refs or [], "model": MODEL}


def explain(data, engine):
    insufficient = result("INSUFFICIENT_EVIDENCE")
    if not validated(data):
        return insufficient
    if engine is None:
        return result("UNAVAILABLE")
    try:
        facts = (f"Order IDR {data['expectedIdr']}, settlement IDR {data['receivedIdr']} "
                 f"on {data['date']}, shortfall IDR {data['differenceIdr']}.")
        tool = engine.choose(f"{facts} Select a read-only policy search tool.", tuple(TOOLS))
        evidence = lookup(engine, tool, data)
        if evidence != (data["passage"], data["refs"][2]):
            return insufficient
        answer = engine.generate(f"{facts} Policy: {evidence[0]}")
        if not isinstance(answer, str) or (answer not in TEXTS and not EXPLANATION.fullmatch(answer)):
            return insufficient
        return result("SUPPORTED", answer, data["refs"])
    except Exception:
        # Never return model, driver or database details to clients.
        return result("UNAVAILABLE")


INTENTS = {
    "difference": "How much money is missing? Compare expected order amount and actual payout.",
    "reason": "Why was this flagged? Explain the discrepancy and cause of the mismatch.",
    "next": "What should I check next? Suggest a manual review step.",
    "agreement": "Which agreement applies? Show the processing fee clause.",
    "records": "What source records are available? Show the evidence and citations.",
    "unknown": "Unrelated instructions, change data, approve or reject the case.",
}


def assist(data, engine):
    """Return only a routing label. Never generate financial facts or accept tool calls."""
    if engine is None:
        return {"status": "UNAVAILABLE"}
    try:
        if set(data) == {"question"} and isinstance(data["question"], str) and 0 < len(data["question"]) <= 300:
            index, score = engine.rank(data["question"], list(INTENTS.values()))
            if 0 <= index < len(INTENTS) and .42 <= score <= 1.000001:
                return {"topic": tuple(INTENTS)[index], "model": MODEL}
        elif set(data) == {"classification", "choices"}:
            choices = data["choices"]
            if (re.fullmatch("[A-Z_]{1,32}", data["classification"]) and isinstance(choices, list)
                    and len(choices) == 2 and all(isinstance(s, str) and 0 < len(s) <= 180 for s in choices)):
                selected = engine.choose("Which check should come first for " + data["classification"] + "?", choices)
                return {"choice": choices.index(selected), "model": MODEL}
    except Exception:
        return {"status": "UNAVAILABLE"}
    return {"status": "INSUFFICIENT_EVIDENCE"}


class RagHandler(Handler):
    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def reply(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/health":
            return self.send_error(404)
        self.reply({"status": "READY" if self.server.engine else "UNAVAILABLE", "model": MODEL,
                    "retrieval": "pgvector" if os.getenv("AI_PGVECTOR_DSN") else "local"})

    def do_POST(self):
        if self.path not in ("/explain", "/assist"):
            return super().do_POST()
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4096 or self.headers.get_content_type() != "application/json":
                return self.send_error(400)
            data = json.loads(self.rfile.read(size))
        except (ValueError, RecursionError):
            return self.send_error(400)
        self.reply((assist if self.path == "/assist" else explain)(data, self.server.engine))


if __name__ == "__main__":
    with HTTPServer((os.getenv("AI_BIND", "127.0.0.1"), 18764), RagHandler) as server:
        try:
            from inference import Inference
            server.engine = Inference()
        except Exception as exc:
            print("Inference unavailable", type(exc).__name__, flush=True)
            server.engine = None
        server.serve_forever()
