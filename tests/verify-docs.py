"""Check internal links, traceability, contract references and the agreed fixture."""
import csv
import json
import re
from pathlib import Path

docs = Path("docs")
for file in [*docs.rglob("*.md"), Path("README.md"), Path("TASKS.md")]:
    for link in re.findall(r"\]\(([^)]+)\)",file.read_text(encoding="utf8")):
        target = link.split("#")[0]
        if target and "://" not in target:
            assert (file.parent / target).exists(), (file, target)

for prefix, filename in [("PRD","PRD"), ("US","user-stories"), ("BR","business-rules"), ("AC","acceptance-criteria"), ("TC","../07-qa/test-cases/mvp")]:
    content=(docs/"01-product"/(filename+".md")).read_text(encoding="utf8")
    assert all(f"{prefix}-{i:03}" in content for i in range(1,7)), prefix

for name, n, amount in [("orders",4,2205000),("settlements",5,2220000)]:
    data=(Path("packages/test-data")/(name+".csv")).read_text(encoding="utf8")
    assert data.strip() in (docs/"01-product/business-rules.md").read_text(encoding="utf8")
    rows=list(csv.DictReader(data.splitlines()))
    assert len(rows)==n and sum(int(row['amount_idr']) for row in rows)==amount

contract=json.loads((docs/"04-engineering/api-contracts/openapi.json").read_text())
assert sum(map(len,contract["paths"].values()))==7
for ref in re.findall('"\\$ref": "(.*?)"',json.dumps(contract)):
    assert ref.split("/")[-1] in contract["components"]["schemas"]
json.loads((docs/"04-engineering/event-contracts/run-completed.v1.json").read_text())
print("PASS document paths, six requirement chains, fixture totals and contract references")
