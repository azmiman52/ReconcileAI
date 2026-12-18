"""Loopback only. Train a binary multinomial Naive Bayes classifier on startup."""
from collections import Counter
from http.server import HTTPServer, BaseHTTPRequestHandler
from math import log, exp
import json
import re

MODEL = "clause-nb-v1"
POSITIVE = [
    "payment processing commission deducted at settlement",
    "acquiring charges per completed order",
    "merchant fee on each processed transaction",
    "processing rate applied to captured order value",
    "we deduct a percentage from settlement proceeds",
    "processing cost per card payment",
    "a transaction commission reduces the merchant payout",
    "settled order fees based on gross value",
    "percentage deduction for transaction processing",
    "per payment processing fee",
]
NEGATIVE = [
    "settlement reports received every week",
    "merchant access is subject to review",
    "refund request processing deadlines",
    "monthly subscription fee for account maintenance",
    "dispute handling charges per claim",
    "tax invoices and payment receipts are archived",
    "account access may be revoked",
    "delivery schedule for reports",
    "late payment interest and overdue invoices",
    "bank holidays delay the settlement schedule",
]

def words(text):
    return re.findall(r"[a-z]+", text.lower())

COUNTS = [Counter(w for sentence in group for w in words(sentence))
          for group in (POSITIVE, NEGATIVE)]
VOCAB = set(COUNTS[0]) | set(COUNTS[1])
WEIGHTS = {w: log((COUNTS[0][w]+1)/(COUNTS[0].total()+len(VOCAB))) -
              log((COUNTS[1][w]+1)/(COUNTS[1].total()+len(VOCAB))) for w in VOCAB}

def score(text):
    odds = sum(WEIGHTS.get(w, 0) for w in words(text))
    return 1 / (1 + exp(-max(-50, min(50, odds))))

def retrieve(texts):
    scores = sorted(((score(t), i) for i,t in enumerate(texts)), reverse=True)
    prob, index = scores[0]
    if prob < .8 or (len(scores)>1 and scores[1][0] >= .8):
        index = -1
    return {"index":index, "confidence":prob, "model":MODEL}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if self.path != "/rank" or not 0 < size <= 16384:
                raise ValueError()
            data = json.loads(self.rfile.read(size))
            if not isinstance(data,list) or not 1<=len(data)<=16 or not all(isinstance(t,str) for t in data):
                raise ValueError()
            result = json.dumps(retrieve(data)).encode()
        except (ValueError, RecursionError):
            self.send_error(400)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        self.wfile.write(result)

if __name__ == "__main__":
    with HTTPServer(("127.0.0.1",18764),Handler) as server:
        server.serve_forever()
