import { useEffect, useRef, useState } from "react";
import { ApiError, type Audit, type createApi, type Groups, type ImportResult, type Organization, type Review, type Run } from "./api";
import { CaseReview, idr } from "./case-review";

type Api = ReturnType<ReturnType<typeof createApi>["reconciliation"]>;

export default function Reconciliation({ org, api, close, expire }: {
  org: Organization; api: Api; close: () => void; expire: () => void;
}) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Run>();
  const [pair, setPair] = useState<ImportResult>();
  const [groups, setGroups] = useState<Groups>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [item, setItem] = useState<Review>();
  const [openOnly, setOpenOnly] = useState(false);
  const [audit, setAudit] = useState<Audit>();
  const [actor, setActor] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [blocked, setBlocked] = useState(false);
  const casePanel = useRef<HTMLDivElement>(null);
  const attempts = useRef(new Map<string,string>());
  const started = useRef(false);

  async function perform(work: () => Promise<void>, success = "") {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await work();
      setMessage(success);
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 401) return expire();
        if (e.status === 403 || e.status === 404) setBlocked(true);
        setError(e.status === 409 ? "This request conflicts with a previous change. Refresh before trying again." : e.message);
      } else {
        setError("Could not confirm the result. Check the local connection and retry.");
      }
    } finally {
      setBusy(false);
    }
  }

  // A lost response must not create a second investigation or review decision.
  async function keyed<T>(operation: string, submit: (key: string) => Promise<T>) {
    const key = attempts.current.get(operation) ?? crypto.randomUUID();
    attempts.current.set(operation, key);
    const response = await submit(key);
    attempts.current.delete(operation);
    return response;
  }

  async function load(run?: Run, pages: string[] = []) {
    setSelected(run);
    setGroups(undefined);
    setItem(undefined);
    setCursors(pages);
    if (run?.status === "COMPLETED") setGroups(await api.groups(run.runId, pages.at(-1)));
  }

  async function refresh(prefer?: string) {
    const list = await api.runs();
    setRuns(list);
    await load(list.find(r => r.runId === prefer) ?? list[0]);
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void perform(() => refresh());
    }
  }, []);

  useEffect(() => {
    if (item && !busy) casePanel.current?.focus({ preventScroll: false });
  }, [item, busy]);

  async function reloadCase(id: string) {
    const updated = await api.review(id);
    setItem(updated);
    if (selected) setGroups(await api.groups(selected.runId, cursors.at(-1)));
  }

  async function download(runId: string) {
    const blob = await api.export(runId);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "reconciliation-" + runId + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  const events = audit?.items.filter(event => event.actor.includes(actor.trim()) && event.target.includes(target.trim()));
  const caseId = item?.caseId;
  const rows = groups?.items.filter(g => !openOnly || g.state === "OPEN");
  return <div className="dashboard">
    <div className="head">
      <div><span className="eyebrow">{org.name} · {org.role}</span><h1>Reconciliation</h1></div>
      <div className="actions">
        <button disabled={busy} onClick={close}>Organizations</button>
        {!blocked && <button disabled={busy} aria-pressed={!!audit} onClick={() => perform(async () => {
          if (audit) { setAudit(undefined); await refresh(selected?.runId); }
          else setAudit(await api.audit());
        })}>{audit ? "Back to runs" : "Audit history"}</button>}
      </div>
    </div>
    <div role="status" className="feedback">{busy ? "Working…" : message}</div>
    {error && <p role="alert">{error}</p>}
    {!blocked && <fieldset disabled={busy} className="board" aria-label="Reconciliation workspace">
      {audit ? <section>
        <div className="head">
          <h2>Audit history</h2>
          <button onClick={() => perform(async () => setAudit(await api.audit()))}>Refresh history</button>
        </div>
        <p>Filter loaded events by actor or target, including a run ID.</p>
        <div className="actions">
          <label>Actor<input value={actor} onChange={e => setActor(e.target.value)} /></label>
          <label>Target<input value={target} onChange={e => setTarget(e.target.value)} /></label>
        </div>
        <div className="scroll" tabIndex={0} role="region" aria-label="Audit events">
          <table>
            <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
            <tbody>{events?.map((event,i) => <tr key={i}>
              <td>{event.at}</td><td>{event.actor}</td><td>{event.action}</td><td>{event.target}</td><td>{event.detail}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!events?.length && <p>No matching events loaded.</p>}
        {audit.nextCursor && <button onClick={() => perform(async () => {
          const next = await api.audit(audit.nextCursor!);
          setAudit({ ...next, items: audit.items.concat(next.items) });
        })}>Load more events</button>}
      </section> : <>
        {org.role === "ANALYST" && <section>
          <h2>Import a pair</h2>
          <p>Use synthetic UTF-8 CSV files only. Each file can have up to 10,000 rows and 5 MiB.</p>
          <form onChange={() => { setPair(undefined); attempts.current.delete("import"); }} onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void perform(async () => {
              setPair(undefined);
              setPair(await keyed("import", key => api.upload(data, key)));
            }, "Pair validated.");
          }}>
            <label>Orders CSV<input type="file" accept=".csv" name="orders" required /></label>
            <label>Settlements CSV<input type="file" accept=".csv" name="settlements" required /></label>
            <button className="primary">Import pair</button>
          </form>
          {pair && <div className="head receipt">
            <strong>{pair.orderCount} orders · {pair.settlementCount} settlements</strong>
            <button className="primary" onClick={() => perform(async () => {
              const run = await keyed("start:" + pair.importId, key => api.start(pair.importId, key));
              setOpenOnly(false);
              await refresh(run.runId);
            }, "Run loaded.")}>Start run</button>
          </div>}
        </section>}
        <section>
          <div className="head">
            <h2>Run overview</h2>
            <button onClick={() => perform(() => refresh(selected?.runId))}>Refresh runs</button>
          </div>
          {!runs.length && !busy && !error && <p>No runs yet. An analyst can import a pair and start reconciliation.</p>}
          {runs.length > 0 && <label className="chooseRun">Run · newest first
            <select value={selected?.runId} onChange={event => {
              const next = runs.find(r => r.runId === event.target.value);
              setOpenOnly(false);
              void perform(() => load(next));
            }}>
              {runs.map(run => <option key={run.runId} value={run.runId}>{run.runId} · {run.status} · {run.ruleVersion}</option>)}
            </select>
          </label>}
          {groups && selected && <>
            <div className="totals">
              <div>Expected<strong>Rp{idr(groups.expectedIdr)}</strong></div>
              <div>Received<strong>Rp{idr(groups.receivedIdr)}</strong></div>
              <div>Difference<strong>Rp{idr(groups.differenceIdr)}</strong></div>
              <div>Auto-matched<strong>{groups.total ? (groups.matched / groups.total).toLocaleString("en-US", {style:"percent",maximumFractionDigits:2}) : "—"}</strong><small>{groups.matched} of {groups.total} groups</small></div>
              <div>Open cases<strong>{groups.open}</strong></div>
            </div>
            <div className="head">
              <label className="check"><input type="checkbox" checked={openOnly} onChange={event => {
                setOpenOnly(event.target.checked);
                setItem(undefined);
              }} />Open only on this page</label>
              <button onClick={() => perform(() => download(selected.runId))}>Export CSV</button>
            </div>
            <div className="scroll" tabIndex={0} role="region" aria-label="Run groups">
              <table>
                <caption>Amounts in IDR · Difference = expected − received</caption>
                <thead><tr><th>Order</th><th className="num">Expected</th><th className="num">Received</th><th className="num">Difference</th><th>Classification</th><th>State</th><th>Case</th></tr></thead>
                <tbody>{rows?.map(g => <tr key={g.orderId} className={caseId && caseId === g.caseId ? "current" : ""}>
                  <th>{g.orderId}</th><td className="num">{idr(g.expectedIdr)}</td><td className="num">{idr(g.receivedIdr)}</td>
                  <td className="num">{idr(g.differenceIdr)}</td><td>{g.classification.replaceAll("_"," ")}</td>
                  <td className={g.state === "OPEN" ? "amber" : ""}>{g.state || "—"}</td>
                  <td>{g.caseId ? <button onClick={() => perform(async () => {
                    setItem(undefined);
                    setItem(await api.review(g.caseId!));
                  })}>View {g.orderId}</button> : "No case"}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {!rows?.length && <p>No matching groups on this page.</p>}
            <div className="actions">
              {cursors.length > 0 && <button onClick={() => perform(() => load(selected, cursors.slice(0,-1)))}>Previous page</button>}
              <small>Page {cursors.length+1}</small>
              {groups.nextCursor && <button onClick={() => perform(() => load(selected, [...cursors, groups.nextCursor!]))}>Next page</button>}
            </div>
          </>}
        </section>
        {item && caseId && <div tabIndex={-1} ref={casePanel}>
          <CaseReview key={caseId + "-" + item.version} item={item} role={org.role}
            refresh={() => perform(() => reloadCase(caseId))}
            investigate={() => perform(async () => {
              await keyed("investigate:" + caseId + ":" + item.version, key => api.investigate(caseId, item.version, key));
              await reloadCase(caseId);
            }, "Investigation recorded. Review the evidence.")}
            decide={decision => perform(async () => {
              await keyed(caseId + JSON.stringify(decision), key => api.decide(caseId, decision, key));
              await reloadCase(caseId);
            }, "Decision recorded.")} />
          {error && <p className="amber">{error}</p>}
        </div>}
      </>}
    </fieldset>}
  </div>;
}
