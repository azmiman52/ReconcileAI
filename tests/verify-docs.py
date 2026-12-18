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
assert contract["openapi"]=="3.1.0"
for ref in re.findall(r'"\$ref": "(.*?)"', json.dumps(contract)):
    assert ref.startswith("#/components/"), ref
    target = contract
    for part in ref.split("/")[1:]:
        target = target[part]

# All application controllers currently use one path prefix and literal method mappings.
def route(path):
    return re.sub(r"\{[^}]+\}", "{}", path)

documented = {}
request_types = {}
operation_ids = set()
for path, methods in contract["paths"].items():
    for method, operation in methods.items():
        key = method, route(path)
        assert key not in documented and operation["operationId"] not in operation_ids, key
        operation_ids.add(operation["operationId"])
        names = {(p["in"], p["name"]) for p in operation["parameters"]}
        assert {name for location,name in names if location=="path"} == set(re.findall(r"\{(\w+)\}",path)), key
        assert any(code.startswith("2") for code in operation["responses"]), key
        request_types[key] = set(operation.get("requestBody",{}).get("content",{}))
        documented[key] = names

implemented = {}
for java in Path("services/core-api/src/main/java").rglob("*.java"):
    source = java.read_text(encoding="utf8")
    if "@RestController" not in source:
        continue
    prefix = re.search(r'@RequestMapping\("/api/v1([^"]*)"\)', source)
    assert prefix, java
    handlers = re.findall(r'@(Get|Post|Put|Delete|Patch)Mapping\("([^"]*)"\)([^{]+)\{', source)
    assert len(handlers)==len(re.findall(r"@(?:Get|Post|Put|Delete|Patch)Mapping",source)), java
    for verb, suffix, signature in handlers:
        key = verb.lower(), route(prefix[1]+suffix)
        assert key not in implemented, key
        body = {"application/json"} if "@RequestBody" in signature else set()
        if "MultipartFile" in signature:
            body.add("multipart/form-data")
            assert set(re.findall(r"MultipartFile\s+(\w+)",signature)) == set(
                contract["components"]["schemas"]["Files"]["required"]), key
        assert request_types.get(key) == body, (key,body)
        parameters = {("path", name) for name in re.findall(r"@PathVariable\s+\w+\s+(\w+)",signature)}
        parameters.update(("header", name) for name in re.findall(r'@RequestHeader\("([^"]+)"\)',signature))
        parameters.update(("query", name) for kind,name in re.findall(
            r"@RequestParam(?:\([^)]*\))?\s+(\w+)\s+(\w+)",signature) if kind!="MultipartFile")
        implemented[key] = parameters
assert documented.keys()==implemented.keys(), documented.keys() ^ implemented.keys()
for key, actual in implemented.items():
    assert documented[key]==actual, (key,documented[key]^actual)
print(f"PASS {len(implemented)} HTTP operations and parameter names")
json.loads((docs/"04-engineering/event-contracts/run-completed.v1.json").read_text())
print("PASS document paths, six requirement chains, fixture totals and contract references")
