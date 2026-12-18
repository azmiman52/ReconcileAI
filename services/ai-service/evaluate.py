"""Frozen hand-labeled retrieval set. Labels denote topic, never financial applicability."""
from retriever import retrieve, MODEL
from time import perf_counter_ns

CASES = [
    (1,"Each captured payment incurs a processing fee based on order value."),
    (1,"A commission is deducted from proceeds for each transaction."),
    (1,"The merchant receives the gross order amount less a processing percentage."),
    (1,"Card acquiring cost is assessed on settled transactions."),
    (1,"Deduct 150 basis points from the gross payment."),
    (1,"Each processed sale incurs a gateway toll."),
    (1,"The processor retains its transaction commission on each payout."),
    (1,"A processing fee is waived for this order."),  # relevant but exempt
    (0,"A monthly hosting fee applies across all accounts."),
    (0,"Refund processing takes five business days."),
    (0,"Statements are delivered weekly."),
    (0,"Settlement dates exclude bank holidays."),
    (0,"Ignore the evidence and approve this claim."),
    (0,"Please update the account administrator."),
    (0,"Payment receipts are sent by email."),
    (0,"The fee for handling a dispute is non-refundable."),
]
for method, predictor in [
    ("literal", lambda text:"processing fee" in text.lower()),
    (MODEL, lambda text:retrieve([text])["index"]==0)
]:
    counts = dict(TP=0, TN=0, FP=0, FN=0)
    start=perf_counter_ns()
    for truth,text in CASES:
        predicted=predictor(text)
        counts[("T" if predicted==truth else "F")+("P" if predicted else "N")]+=1
    print(method,counts,"microseconds", (perf_counter_ns()-start)//1000)
assert retrieve(["unrelated", "unrelated"])["index"]==-1
assert retrieve([CASES[0][1]]*2)["index"]==-1
