# Local explanation service

The optional v2 process serves both the existing `POST /rank` classifier and `POST /explain`. Stop any standalone v1 classifier first because they share port 18764. Java owns authorization, tenant isolation, agreement selection, matching, display validation and all decisions. The Python process never reads the ledger.

## Start from the repository root

Use Python 3.11 or 3.12. Package installation and the explicit model download require internet access. No keys or accounts are needed. The service itself performs inference offline.

```powershell
python -m venv .local/ai-v2/venv
$py = ".local/ai-v2/venv/Scripts/python.exe"
& $py -m pip install -r services/ai-service/requirements-v2.txt
& $py services/ai-service/download_models.py
$env:TEST_AI_MODELS = "1"
& $py services/ai-service/test_rag.py -v
& $py services/ai-service/rag.py
```

On Linux use `.local/ai-v2/venv/bin/python`. The downloader pins [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac) and [all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9). It verifies ONNX SHA-256 and tokenizer Git blob identities, again checked on startup. Four files total about 163 MB. Keep them in the ignored `.local/ai-v2/models` directory or set `AI_MODEL_DIR`. No automatic downloads occur on startup.

The default bind address is 127.0.0.1. Only override `AI_BIND` on an isolated container network. This internal endpoint has no authentication. Never expose it publicly. `GET /health` reports model readiness and configured retrieval mode. It does not probe the database.

## What the model can do

1. Java supplies exactly one scoped agreement passage and one verified order/settlement pair. The [HTTP test](../../services/ai-service/test_rag.py) shows the JSON contract. Python checks whole IDR amounts, dates, the canonical 1.5% passage, clause format and ordered references. It cannot independently verify source ownership.
2. SmolLM2 runs on CPU and decodes a choice of two read-only searches for the processing fee or settlement deduction. The host maps that choice to a fixed query. Identifiers, role strings and arbitrary policy text cannot enter the prompt.
3. MiniLM embeds the query and a three-passage set consisting of the scoped clause and two synthetic unrelated distractors. Cosine ranking must select that exact clause with similarity at least 0.25. This heuristic is a demo gate, not a calibrated confidence estimate.
4. SmolLM2 receives the retrieved passage and numerical facts. It generates both sentences token by token. Each step reuses the attention cache and the last token. A prefix tree limits the next token to continuations allowed by the grammar below. The model determines six wording choices across 64 combinations. The rate, uncertainty and human verification step remain mandatory. The host checks the whole answer and attaches immutable row and policy references. The model cannot change the numbers, add citations or issue a decision.
5. Unsupported facts, bad citations or unrelated retrieval produce `INSUFFICIENT_EVIDENCE`. Missing weights or inference errors produce `UNAVAILABLE`. Both responses have empty text and references. Neither outcome blocks manual review. Run `python services/ai-service/test_rag.py` without model dependencies for the guardrail tests.

### Explanation grammar

Both services validate the entire string. The two earlier approved outputs remain valid for backward compatibility. The current decoder uses only this grammar.

```regex
(?:A|The) 1\.5% processing fee (?:could|may) (?:explain|account for) the (?:difference|shortfall)\. (?:Check|Verify) the settlement before (?:deciding|approval)\.
```

## Optional pgvector

By default NumPy computes exact cosine scores in memory. To exercise PostgreSQL, provision the vector extension in a dedicated local database, then set `AI_PGVECTOR_DSN` to a local read-only connection before running the same HTTP test or service. Each request ranks transient parameters in a single read-only query. No vectors are stored or shared. A configured database failure returns `UNAVAILABLE`. Unset the variable and restart to return to in-memory ranking. Never put connection credentials in source control.

### Verify without a PostgreSQL installation

From the repository root use the same Python environment as above. This test uses an in-memory PostgreSQL WASM build and its own loopback socket on port 19876. The harness starts and stops the database, overriding any inherited connection string for its test process only.

```powershell
npm install --prefix .local/ai-v2/pglite --cache .local/ai-v2/npm-cache --ignore-scripts --no-fund --no-audit @electric-sql/pglite@0.6.3 @electric-sql/pglite-socket@0.3.4 @electric-sql/pglite-pgvector@0.1.3
$env:TEST_AI_MODELS = "1"
node services/ai-service/test_pgvector.mjs $py
```

For a separately provisioned local PostgreSQL with the extension, set `TEST_AI_VECTOR=1`, `TEST_AI_MODELS=1` and the dedicated `AI_PGVECTOR_DSN`, then run the Python tests directly. The integration test requires no DDL privileges.

### Local verification

Windows, Python 3.12, ONNX Runtime 1.22.1 and Node 22.15.1. The local vector HTTP run returned the supported explanation and three exact references in 4.88 seconds. Six tests passed and the database-only test was skipped. With psycopg 3.2.9 and pgvector 0.8.7 on PGlite, seven tests passed in 8.329 seconds. That HTTP call took 3.56 seconds.

Both runs made one decoder pass for the tool and 20 passes for the explanation. Tests verify that the generated tokens were fed back as the next inputs. Both returned “The 1.5% processing fee may explain the shortfall. Check the settlement before approval.” A separate regression rejects changed rates, certainty claims, appended citations and instructions to approve.

The vector test moved the winning candidate among all three positions and verified cosine similarity using the service SQL. The HTTP test also exercised v1 ranking, an inconsistent difference and unavailable inference. These single synthetic runs establish integration behavior only. Native PostgreSQL with pgvector, container execution, deployment and independent model accuracy remain unverified here.
