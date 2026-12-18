"""Local CPU inference. No model hub dependencies or remote code loading."""
import json
import os
from itertools import product

from download_models import DIRECTORY, MODELS, digest

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
import numpy as np
from onnxruntime import InferenceSession, SessionOptions
from tokenizers import Tokenizer


def explanation_trie(chat):
    """Compile the finite grammar once, using the actual tokenizer's boundaries."""
    parts = [
        ("A", "The"), (" 1.5% processing fee ",), ("could", "may"),
        (" explain", " account for"), (" the ",), ("difference", "shortfall"),
        (". ",), ("Check", "Verify"), (" the settlement before ",),
        ("deciding.", "approval."),
    ]
    root = {}
    for phrases in product(*parts):
        node = root
        for token in chat.encode("".join(phrases), add_special_tokens=False).ids:
            node = node.setdefault(token, {})
    return root


def load(name):
    weights, tokenizer = DIRECTORY / (name + ".onnx"), DIRECTORY / (name + ".json")
    if (digest(weights), digest(tokenizer)) != MODELS[name][2:]:
        raise ValueError("Invalid local model checksum")
    options = SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    session = InferenceSession(str(weights), options, providers=["CPUExecutionProvider"])
    return session, Tokenizer.from_file(str(tokenizer))


def rank_pg(dsn, vectors):
    """Exact, ephemeral ranking. No tables, writes or reusable cross-tenant state."""
    import psycopg
    with psycopg.connect(dsn, connect_timeout=2, options="-c statement_timeout=1500") as conn:
        conn.read_only = True
        row = conn.execute("""
            SELECT n - 1, 1 - (doc::vector <=> %s::vector) AS similarity
            FROM unnest(%s::text[]) WITH ORDINALITY AS candidates(doc, n)
            ORDER BY similarity DESC, n LIMIT 1
        """, (json.dumps(vectors[0].tolist()), [json.dumps(v.tolist()) for v in vectors[1:]])).fetchone()
        return row


class Inference:
    def __init__(self):
        self.encoder, self.bert = load("mini")
        self.bert.enable_padding(pad_id=0, pad_token="[PAD]")
        self.decoder, self.chat = load("smol")
        self.grammar = explanation_trie(self.chat)
        self.dsn = os.getenv("AI_PGVECTOR_DSN")

    def rank(self, query, passages):
        items = self.bert.encode_batch([query, *passages])
        ids = np.array([item.ids for item in items], dtype=np.int64)
        mask = np.array([item.attention_mask for item in items], dtype=np.int64)
        hidden = self.encoder.run(None, {"input_ids": ids, "attention_mask": mask,
                                         "token_type_ids": np.zeros_like(ids)})[0]
        vectors = (hidden * mask[:, :, None]).sum(1) / mask.sum(1, keepdims=True)
        vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
        if not np.isfinite(vectors).all():
            raise ValueError("Invalid embeddings")
        if self.dsn:
            return rank_pg(self.dsn, vectors)
        scores = vectors[1:] @ vectors[0]
        return int(scores.argmax()), float(scores.max())

    def _decode(self, instruction, prompt, node):
        """Greedy autoregressive sampling, masking illegal continuations at every step."""
        text = (f"<|im_start|>system\n{instruction}<|im_end|>\n"
                f"<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n")
        tokens = self.chat.encode(text, add_special_tokens=False).ids
        cache = {p.name: np.zeros((1, 3, 0, 64), dtype=np.float32)
                 for p in self.decoder.get_inputs() if p.name.startswith("past_key_values.")}
        outputs = ["logits", *(k.replace("past_key_values.", "present.") for k in cache)]
        position = 0
        response = []
        while node:
            end = position + len(tokens)
            inputs = {"input_ids": np.array([tokens], dtype=np.int64),
                      "attention_mask": np.ones((1, end), dtype=np.int64),
                      "position_ids": np.arange(position, end, dtype=np.int64)[None, :]}
            logits, *values = self.decoder.run(outputs, inputs | cache)
            candidates = list(node)
            scores = logits[0, -1, candidates]
            if not np.isfinite(scores).all():
                raise ValueError("Invalid token scores")
            token = candidates[int(scores.argmax())]
            response.append(token)
            node = node[token]
            tokens = [token]
            position = end
            cache = dict(zip(cache, values, strict=True))
        return self.chat.decode(response)

    def choose(self, prompt, options):
        labels = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[:len(options)]
        choices = "\n".join(f"{k}. {v}" for k, v in zip(labels, options))
        label = self._decode("Answer with only the letter of the best choice.",
                             f"{prompt}\n{choices}", {self.chat.token_to_id(k): {} for k in labels})
        return options[labels.index(label)]

    def generate(self, prompt):
        return self._decode("Explain the possible fee and ask the analyst to verify the settlement.",
                            prompt, self.grammar)
