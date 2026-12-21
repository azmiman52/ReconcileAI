import { useState, type ReactNode } from "react";
import type { Decision, Review, Role } from "./api";

export function idr(value: string | bigint) {
  return BigInt(value).toLocaleString("en-US").replace("-", "−");
}

type Finding = Review["investigations"][number];

function FindingCard({finding, item, latest}: {finding:Finding;item:Review;latest:boolean}) {
  const {engine,confidence,evidenceRefs,summary,status}=finding;
  const cited = item.activeClause && evidenceRefs.includes(item.activeClause);
  const sources = item.sources.filter(s=>evidenceRefs.includes(s.ref));
  const historical = evidenceRefs.some(ref=>ref!==item.activeClause && !sources.some(s=>s.ref===ref));
  const supported = ["POSSIBLE_FEE","SUPPORTED"].includes(status) && cited && !historical &&
    sources.some(s=>s.file==="orders") && sources.some(s=>s.file==="settlements");
  const relevance = engine==="clause-nb-v1" && confidence?.trim() ? Number(confidence) : NaN;
  const label = historical ? "Historical evidence" : status==="UNAVAILABLE" ? "Unavailable" :
    supported ? "Fee supported by records" : "Manual check needed";
  return <article className="finding">
    <div className="head"><span className="eyebrow">{latest?"Latest investigation":"Previous investigation"}</span>
      <span className={"badge"+(supported?"":" OPEN")}>{label}</span></div>
    <p>{summary.replace(/^Possible fee of Rp(\d+)\./,(_,amount)=>"Possible fee of Rp"+idr(amount)+".")}</p>
    <div className="origin">
      <span>{engine?.startsWith("rag/") ? "Local model · "+engine.slice(4) :
        engine?.startsWith("assistant/") ? "Local assistant · "+engine.slice(10) :
        engine==="clause-nb-v1" ? "Local clause classifier · Arithmetic checked by rules" : "Local rules"}</span>
      {Number.isFinite(relevance) && relevance>=0 && relevance<=1 ?
        <span>Clause relevance · {Math.round(relevance*100)}% (retrieval only)</span> :
        (engine?.startsWith("rag/") || engine?.startsWith("assistant/")) && <span>Confidence not scored</span>}
    </div>
    <div className="citations">
      <strong>{evidenceRefs.join(" · ") || "No supporting references"}</strong>
      <small>{historical ? "This finding cites a previous agreement. Recheck the current terms." :
        supported ? "Both source records and the active agreement are cited. Verify the fee before deciding." :
        "Compare the original rows before making a decision."}</small>
    </div>
  </article>;
}

export function CaseReview({ item, role, refresh, investigate, decide, questions }: {
  questions?: ReactNode;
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
    <p>{item.classification[0]+item.classification.slice(1).toLowerCase().replaceAll("_", " ")} · IDR</p>
    <div className="money">{[["Expected",item.expectedIdr],["Received",item.receivedIdr],["Difference",item.differenceIdr]].map(([label,value])=>
      <div key={label}><small>{label}</small><strong>Rp{idr(value)}</strong></div>)}</div>
    {!!item.suggestions?.length && <p>Similar references with equal amounts for manual review · {item.suggestions.join(", ")}</p>}
    <h3>Source records</h3>
    <ul className="sources" aria-label="Source records">{item.sources.map(s =>
      <li key={s.ref}>
        <div><strong>{s.ref}</strong><small>{s.file} · Row {s.record} · {s.date}</small></div>
        <div><strong>Rp{idr(s.amountIdr)}</strong><small>{s.orderId} {s.settlementId} · {s.kind || s.file}</small>
          {s.currency && s.currency!=="IDR" && <small>{s.originalAmount} {s.currency} × {s.rate}</small>}</div>
      </li>)}</ul>
    {item.activeClause && <p className="clause">Active agreement · <strong>{item.activeClause}</strong>
      {item.activeClause==="DEMO-1 §4.2" && " · 1.5% processing fee for December 2026 settlements"}</p>}
    <div className="columns">
      <div>
        <h3>Investigation history</h3>
        {!item.investigations.length && <p>{role==="ANALYST" ? "Check whether the active agreement explains this difference." : "No findings yet. Compare the source rows or ask an analyst to investigate."}</p>}
        {item.investigations.slice().reverse().map(i =>
          <FindingCard key={i.investigationId} finding={i} item={item} latest={i===latest} />)}
        {questions}
        {role === "ANALYST" && item.state === "OPEN" && <button className="primary" onClick={investigate}>Investigate</button>}
      </div>
      <div>
        <h3>Reviewer decisions</h3>
        {!item.decisions.length && <p>No decisions recorded.</p>}
        {item.decisions.slice().reverse().map(d => <article key={d.version}>
          <strong>{d.action==="APPROVE"?"Approved":"Returned for review"} · Version {d.version}</strong>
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
            <label>Reason<textarea placeholder="What did you verify, or what still needs checking?" maxLength={1000} required rows={3} value={reason} onChange={event => setReason(event.target.value)} /></label>
            <fieldset key={item.activeClause} className="refs">
              <legend>Citations · Defaults to all source rows</legend>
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
