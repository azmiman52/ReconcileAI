import { useEffect, useRef, useState } from "react";
import { ApiError, type Audit, type createApi, type Groups, type ImportResult, type Organization, type Review, type Run } from "./api";
import {CaseQuestions, RunInsights} from "./insights";
import {ScanPreview} from "./scan-preview";
import {Icon,Overview} from "./dashboard";
import { CaseReview, idr } from "./case-review";
import type { Job, Terms, Notice } from "./api";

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
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("");
  const [terms,setTerms]=useState<Terms[]>();
  const [jobs,setJobs]=useState<Job[]>();
  const [notices,setNotices]=useState<Notice[]>();
  const [auditFilter,setAuditFilter]=useState(["",""]);
  const [audit, setAudit] = useState<Audit>();
  const [actor, setActor] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [blocked, setBlocked] = useState(false);
  const casePanel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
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

  async function load(run?: Run, pages: string[] = [], query=filter, open=openOnly) {
    setSelected(run);
    setGroups(undefined);
    setItem(undefined);
    setCursors(pages);
    if (run?.status === "COMPLETED") setGroups(await api.groups(run.runId, pages.at(-1),query,open));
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
    const panel = casePanel.current;
    if (!item || !panel) return;
    if (!panel.open) {
      if (panel.showModal) panel.showModal();
      else panel.setAttribute("open", "");
    }
    panel.scrollTop = 0;
  }, [item]);

  async function reloadCase(id: string) {
    const updated = await api.review(id);
    setItem(updated);
    if (selected) setGroups(await api.groups(selected.runId, cursors.at(-1),filter,openOnly));
  }

  async function download(runId: string) {
    const blob = await api.export(runId);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "reconciliation-" + runId + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  const events = audit?.items;
  async function findEvents(){
    const next = await api.audit(undefined, actor.trim(), target.trim());
    setAuditFilter([actor.trim(), target.trim()]);
    setAudit(next);
  }
  const caseId = item?.caseId;
  const rows = groups?.items;
  return <div className="dashboard">
    <aside>
      <small className="caption">Workspace</small>
      <nav>
        {!blocked && <>
          <button disabled={busy} aria-current={!audit?"page":undefined} onClick={()=>{
            if(audit) void perform(async()=>{setAudit(undefined);await refresh(selected?.runId)});
            else document.getElementById("runs")?.scrollIntoView();
          }}><Icon name="grid"/>{audit?"Back to runs":"Settlements"}</button>
          {!audit && org.role==="ANALYST" && <a href="#import"><Icon name="in"/>Import files</a>}
          {!audit && <a href="#operations"><Icon name="box"/>Workspace activity</a>}
          <button disabled={busy} aria-current={audit?"page":undefined} onClick={()=>perform(findEvents)}><Icon name="clock"/>Audit history</button>
        </>}
        <button disabled={busy} onClick={close}><Icon name="store"/>Organizations</button>
      </nav>
    </aside>
    <div className="content">
    <div className="head">
      <div><span className="eyebrow">{org.name} · {org.role}</span><h1>{audit?"Activity log":"Settlement review"}</h1></div>
      {!audit && !blocked && groups && selected && <button className="primary" disabled={busy} onClick={() => perform(() => download(selected.runId))}><Icon name="download"/>Export CSV</button>}
    </div>
    {!item && <div role="status" className="feedback">{busy ? "Working…" : message}</div>}
    {error && (!item || blocked) && <p role="alert">{error}</p>}
    {!blocked && <fieldset disabled={busy} className="board" aria-label="Reconciliation workspace">
      {audit ? <section>
        <div className="head">
          <h2>Audit history</h2>
          <button onClick={() => perform(findEvents)}>Refresh history</button>
        </div>
        <p>Search across all pages. Both fields use case-sensitive partial matches.</p>
        <form className="filters" onSubmit={e => { e.preventDefault(); void perform(findEvents); }}>
          <label>Actor<input value={actor} maxLength={255} placeholder="Subject ID" onChange={e => setActor(e.target.value)} /></label>
          <label>Target<input value={target} maxLength={255} placeholder="Run ID or other target" onChange={e => setTarget(e.target.value)} /></label>
          <button className="primary">Search history</button>
        </form>
        <p>Showing {events?.length} loaded events · Actor {auditFilter[0] || "all"} · Target {auditFilter[1] || "all"}</p>
        <div className="scroll audit" tabIndex={0} role="region" aria-label="Audit events">
          <table>
            <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
            <tbody>{events?.map((event,i) => <tr key={i}>
              <td data-label="Timestamp"><time dateTime={event.at}>{Number.isNaN(Date.parse(event.at)) ? event.at : new Date(event.at).toLocaleString()}</time></td>
              <td data-label="Actor">{event.actor}</td><td data-label="Action">{event.action}</td>
              <td data-label="Target">{event.target}</td><td data-label="Detail">{event.detail}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!events?.length && <p>No matching events loaded.</p>}
        {audit.nextCursor && <button onClick={() => perform(async () => {
          const next = await api.audit(audit.nextCursor!,auditFilter[0],auditFilter[1]);
          setAudit({ ...next, items: audit.items.concat(next.items) });
        })}>Load more events</button>}
      </section> : <>
        <section id="runs">
          <div className="head">
            <h2>Run overview</h2>
            <button onClick={() => perform(() => refresh(selected?.runId))}>Refresh runs</button>
          </div>
          {!runs.length && !busy && !error && <p>No runs yet. An analyst can import a pair and start reconciliation.</p>}
          {runs.length > 0 && <label className="chooseRun">Run · newest first
            <select title={selected?.runId} value={selected?.runId} onChange={event => {
              const next = runs.find(r => r.runId === event.target.value);
              void perform(() => load(next));
            }}>
              {runs.map(run => <option key={run.runId} value={run.runId}>{run.status} · {run.ruleVersion} · {run.runId}</option>)}
            </select>
          </label>}
          {groups && selected && <>
            <Overview expected={groups.expectedIdr} received={groups.receivedIdr} difference={BigInt(groups.differenceIdr)}
              open={groups.open} matches={groups.matched} total={groups.total}/>
            <RunInsights key={selected.runId} api={api} role={org.role} runId={selected.runId}
              perform={perform} revision={groups} />
            <small>Totals and CSV exports include every order in this run.</small>
            <div className="head filters">
              <form className="filters" onSubmit={event=>{
                event.preventDefault();
                setFilter(search.trim());
                void perform(()=>load(selected,[],search.trim()));
              }}>
                <label>Order reference<input value={search} placeholder="Case-sensitive ID" maxLength={64} onChange={event=>setSearch(event.target.value)}/></label>
                <button className="primary">Search all pages</button>
              </form>
              <label className="check"><input type="checkbox" checked={openOnly} onChange={event => {
                const checked=event.target.checked;
                setOpenOnly(checked);
                void perform(()=>load(selected,[],filter,checked));
              }} />Open cases only</label>
              {(filter || openOnly) && <button onClick={() => {
                setSearch(""); setFilter(""); setOpenOnly(false);
                void perform(() => load(selected, [], "", false));
              }}>Clear filters</button>}

            </div>
            <div className="scroll resultRows" tabIndex={0} role="region" aria-label="Run groups">
              <table>
                <caption>{filter && <>Order contains “{filter}” · </>}{openOnly && "Open only · "}Amounts in IDR · Difference = expected − received</caption>
                <thead><tr><th>Order</th><th className="num">Expected</th><th className="num">Received</th><th className="num">Difference</th><th>Classification</th><th>State</th><th>Case</th></tr></thead>
                <tbody>{rows?.map(g => <tr key={g.orderId} className={caseId && caseId === g.caseId ? "current" : ""}>
                  <th>{g.orderId}</th><td data-label="Expected" className="num">{idr(g.expectedIdr)}</td><td data-label="Received" className="num">{idr(g.receivedIdr)}</td>
                  <td data-label="Difference" className={"num "+(BigInt(g.differenceIdr)>0n?"short":BigInt(g.differenceIdr)<0n?"extra":"zero")}>{idr(g.differenceIdr)}</td><td>{g.classification[0]+g.classification.slice(1).toLowerCase().replaceAll("_"," ")}</td>
                  <td><span className={"badge "+g.state}>{g.state==="OPEN"?"Open":g.state==="RESOLVED"?"Resolved":"Matched"}</span></td>
                  <td>{g.caseId ? <button onClick={e => {
                    trigger.current=e.currentTarget;
                    void perform(async () => {
                    setItem(undefined);
                    setItem(await api.review(g.caseId!));
                  });}}>View {g.orderId}</button> : "No case"}</td>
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
        <section id="operations">
          <div className="head">
            <h2>Workspace activity</h2>
            <div className="actions">
              <button aria-expanded={!!terms} onClick={()=>perform(async()=>setTerms(terms?undefined:await api.terms()))}>Agreements</button>
              <button onClick={()=>perform(async()=>setJobs(await api.jobs()))}>Refresh jobs</button>
              <button aria-expanded={!!notices} onClick={()=>perform(async()=>setNotices(notices?undefined:await api.notices()))}>Notifications</button>
            </div>
          </div>
          <div className="columns">
          {jobs && <div className="activity"><div className="head"><h3>Recent imports</h3>
            <button onClick={() => setJobs(undefined)}>Hide jobs</button></div>{!jobs.length && <p>No scheduled imports.</p>}
            {jobs.map(j=><p key={j.id}>{j.state} · {new Date(j.due).toLocaleString()} · {j.detail || j.runId || j.id}</p>)}</div>}
          {notices && <div className="activity"><h3>Recent activity</h3>{!notices.length && <p>No notifications.</p>}
            {notices.map(n=><p key={n.id}>{n.action} · {new Date(n.occurredAt).toLocaleString()} · {n.target}</p>)}</div>}
          </div>
          {terms && <><h3>Settlement terms</h3>
            {!terms.length && <p>DEMO-1 §4.2 · 1.5% · December 2026</p>}
            {terms.map((t,i)=><p key={t.revision}>{i===0?"Active":"Archived"} · {t.label} v{t.revision} · {t.basisPoints/100}% · {t.starts} – {t.ends}</p>)}
            {org.role==="ADMIN" && <form className="agreement" onSubmit={e=>{
              e.preventDefault();
              const d=new FormData(e.currentTarget);
              const value={label:String(d.get("label")),basisPoints:Number(d.get("bps")),starts:String(d.get("starts")),ends:String(d.get("ends")),revision:terms[0]?.revision??0};
              void perform(async()=>{
                await keyed("agreement:"+JSON.stringify(value),k=>api.publish(value,k));
                setTerms(await api.terms());
              },"Agreement activated for future investigations.");
            }}>
              <label>Agreement ID<input required name="label" pattern="[A-Za-z0-9_\\-]+" maxLength={64}/></label>
              <label>Basis points<input required type="number" min={1} max={9999} defaultValue={150} name="bps"/></label>
              <label>Start<input required name="starts" type="date"/></label>
              <label>End<input required name="ends" type="date"/></label>
              <button className="primary">Activate new terms</button>
              <small>100 basis points = 1%. New terms apply to future investigations. Previous findings stay in the case history.</small>
            </form>}
          </>}
        </section>
        {org.role === "ANALYST" && <section id="import">
          <h2>Import a pair</h2>
          <p id="fileTypes">Use synthetic CSV, single-sheet XLSX or text PDF containing CSV lines. Up to 10,000 rows and 5 MiB per file.</p>
          <ScanPreview />
          <form id="pair" className="pair" onChange={() => { setPair(undefined); attempts.current.delete("import"); attempts.current.delete("schedule"); }} onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const schedule=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="schedule";
            void perform(async () => {
              setPair(undefined);
              if(schedule){
                await keyed("schedule",key=>api.schedule(data,key));
                setJobs(await api.jobs());
                return;
              }
              data.delete("delayMinutes");
              setPair(await keyed("import", key => api.upload(data, key)));
            }, schedule?"Queued. Refresh jobs to see progress.":"Pair validated.");
          }}>
            <label>Orders CSV, XLSX or PDF<input aria-label="Orders CSV" aria-describedby="fileTypes" type="file" accept=".csv,.xlsx,.pdf" name="orders" required /></label>
            <label>Settlements CSV, XLSX or PDF<input aria-label="Settlements CSV" aria-describedby="fileTypes" type="file" accept=".csv,.xlsx,.pdf" name="settlements" required /></label>
            <div className="actions"><button className="primary">Import pair</button><small>Validate first, then start the run manually.</small></div>
            <div className="filters">
              <label>Delay (minutes)<input type="number" name="delayMinutes" min={0} max={10080} defaultValue={0}/></label>
              <button value="schedule">Schedule import and run</button>
            </div>
          </form>
          {pair && <div className="head receipt">
            <strong>{pair.orderCount} orders · {pair.settlementCount} settlements</strong>
            <button className="primary" onClick={() => perform(async () => {
              const run = await keyed("start:" + pair.importId, key => api.start(pair.importId, key));
              await refresh(run.runId);
            }, "Run loaded.")}>Start run</button>
          </div>}
        </section>}
        {item && caseId && <dialog ref={casePanel} aria-label="Case review" {...{closedby:busy?"none":"any"}}
          onClose={()=>{
            setItem(undefined);setMessage("");setError("");
            (trigger.current?.isConnected ? trigger.current : document.querySelector<HTMLElement>(".resultRows"))?.focus();
          }}>
          <div className="head roles"><strong>{org.name} · {org.role}</strong>
            <button className="icon" aria-label="Close case" onClick={()=>casePanel.current?.close()}><Icon name="close"/></button></div>
          <div role="status">{busy?"Working…":message}</div>
          {error && <p role="alert">{error}</p>}
          <CaseReview key={caseId + "-" + item.version} item={item} role={org.role}
            questions={item.investigations.length>0 && <CaseQuestions key={item.investigations.at(-1)!.investigationId}
              item={item} api={api} perform={perform}/>}
            refresh={() => perform(() => reloadCase(caseId))}
            investigate={() => perform(async () => {
              await keyed("investigate:" + caseId + ":" + item.version, key => api.investigate(caseId, item.version, key));
              await reloadCase(caseId);
            }, "Investigation recorded. Review the evidence.")}
            decide={decision => perform(async () => {
              await keyed(caseId + JSON.stringify(decision), key => api.decide(caseId, decision, key));
              await reloadCase(caseId);
            }, "Decision recorded.")} />
        </dialog>}
      </>}
    </fieldset>}
    </div>
  </div>;
}
