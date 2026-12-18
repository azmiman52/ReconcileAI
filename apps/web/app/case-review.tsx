import { useState } from "react";
import type { Decision, Review, Role } from "./api";

export function idr(value: string) {
  return BigInt(value).toLocaleString("en-US").replace("-", "−");
}

export function CaseReview({ item, role, refresh, investigate, decide }: {
  item: Review; role: Role; refresh: () => void;
  investigate: () => void; decide: (decision: Decision) => void;
}) {
  const [reason, setReason] = useState("");
  const refs = new Set(item.sources.map(s => s.ref));
  const latest = item.investigations.at(-1);
  const current = item.activeClause && latest?.evidenceRefs.includes(item.activeClause);
  if (current && item.activeClause) refs.add(item.activeClause);
  return <section className="casePanel">
    <div className="head">
      <div>
        <span className="eyebrow">{item.state} · Version {item.version}</span>
        <h2>Case {item.orderId}</h2>
      </div>
      <button onClick={refresh}>Refresh case</button>
    </div>
    <p>{item.classification.replaceAll("_", " ")} · Expected Rp{idr(item.expectedIdr)} − received Rp{idr(item.receivedIdr)} = <strong>Rp{idr(item.differenceIdr)}</strong></p>
    {!!item.suggestions?.length && <p>Similar references with equal amounts for manual review · {item.suggestions.join(", ")}</p>}
    <h3>Source records</h3>
    <div className="scroll" tabIndex={0} role="region" aria-label="Source records">
      <table>
        <thead><tr><th>Reference</th><th>File</th><th>Record</th><th>Order</th><th>Settlement</th><th>Date</th><th className="num">Amount (IDR)</th></tr></thead>
        <tbody>{item.sources.map(s => <tr key={s.ref}>
          <td>{s.ref}</td><td>{s.file}</td><td>{s.record}</td><td>{s.orderId}</td>
          <td>{s.settlementId || "—"} {s.kind}</td><td>{s.date}</td><td className="num">{idr(s.amountIdr)}
            {s.currency && s.currency!=="IDR" && <small>{s.originalAmount} {s.currency} × {s.rate}</small>}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="columns">
      <div>
        <h3>Investigation history</h3>
        {!item.investigations.length && <p>No investigation recorded. Manual review is available.</p>}
        {item.investigations.slice().reverse().map(i => <article key={i.investigationId}>
          <span className="eyebrow">{i === latest ? "Latest investigation" : "Previous investigation"}</span>
          <strong>{i.status.replaceAll("_", " ")}</strong>
          <p>{i.summary}</p>
          <p>{i.engine?.startsWith("rag/") ? "Local model · "+i.engine.slice(4) : i.engine === "clause-nb-v1" ? "Local clause classifier · Arithmetic checked by rules" : "Local rules"}</p>
          <small>{i.evidenceRefs.join(" · ") || "No supporting references"}</small>
        </article>)}
        {role === "ANALYST" && item.state === "OPEN" && <button className="primary" onClick={investigate}>Investigate</button>}
      </div>
      <div>
        <h3>Reviewer decisions</h3>
        {!item.decisions.length && <p>No decisions recorded.</p>}
        {item.decisions.map(d => <article key={d.version}>
          <strong>{d.action} · Version {d.version}</strong>
          <p>{d.reason}</p>
          <small>{d.evidenceRefs.join(" · ") || "No evidence attached"}</small>
        </article>)}
        {role === "REVIEWER" && item.state === "OPEN" &&
          <form className="reviewForm" onSubmit={event => {
            event.preventDefault();
            const button = (event.nativeEvent as SubmitEvent).submitter;
            const action = button?.getAttribute("value");
            if (!reason.trim() || (action !== "APPROVE" && action !== "REJECT")) return;
            const evidenceRefs = new FormData(event.currentTarget).getAll("reference").map(String);
            decide({ version: item.version, action, reason: reason.trim(), evidenceRefs });
          }}>
            <label>Reason<textarea maxLength={1000} required rows={3} value={reason} onChange={event => setReason(event.target.value)} /></label>
            <fieldset className="refs">
              <legend>Evidence · Leave unchecked for source rows only.</legend>
              {current ? <p>Select the current clause to cite it.</p> : latest &&
                <p>The latest investigation has no citation for the active agreement. Review the source rows or ask an analyst to investigate again.</p>}
              {[...refs].map(ref => <label className="check" key={ref}><input type="checkbox" name="reference" value={ref} />{ref}</label>)}
            </fieldset>
            <small>Approval resolves the case. Rejection keeps it open.</small>
            <div className="actions">
              <button disabled={!reason.trim()} value="REJECT">Reject</button>
              <button disabled={!reason.trim()} value="APPROVE" className="primary">Approve</button>
            </div>
          </form>}
      </div>
    </div>
  </section>;
}
