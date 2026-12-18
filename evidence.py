import json,sys
from pathlib import Path
sys.path.insert(0,"services/ai-service")
from inference import Inference
from rag import explain
from test_rag import DEMO

base=Path(__file__).parent
runs=json.loads((base/'groups.json').read_text())
engine=Inference()
output={}
for groups in runs:
    for row in groups:
        if row["classification"]!="AMOUNT_MISMATCH": continue
        a,b=row["sources"]
        payload=DEMO|{name:row[name] for name in ('orderId','expectedIdr','receivedIdr','differenceIdr')}
        payload.update(settlementId=b["settlementId"],date=b["date"],refs=[a["ref"],b["ref"],DEMO["clause"]])
        response=explain(payload,engine)
        assert response["status"]=="SUPPORTED" and response["refs"]==payload["refs"]
        output[row["orderId"]]=response
assert set(output)=={'O2','FEE1'}
(base/'evidence.json').write_text(json.dumps(output),encoding="utf8")
