import {useRef, useState} from "react";
import type { Analytics, Answer, Groups, ReportSchedule, Review, Role, WorkspaceApi } from "./api";
import {idr} from "./case-review";
import {Icon} from "./dashboard";

type Context = {api:WorkspaceApi; perform:(work:()=>Promise<void>,success?:string)=>Promise<void>};

export function CaseQuestions({api,item,perform}:Context & {item:Review}) {
  const [question,setQuestion]=useState("");
  const [thread,setThread]=useState<Array<Answer & {question:string}>>([]);
  const latest=item.investigations.at(-1)!;
  function ask(text:string){
    if (!text.trim() || !item.caseId) return;
    const id=item.caseId;
    void perform(async()=>{
      const answer=await api.ask(id,text.trim(),item.version,latest.investigationId);
      setThread(old=>[...old.slice(-9),{...answer,question:text.trim()}]);
      setQuestion("");
    });
  }
  return <details className="questions">
    <summary>Ask about this case</summary>
    <small>Answers use the latest investigation. This conversation clears when you close the case.</small>
    <div aria-live="polite">{thread.map((entry,i)=>
      <article key={i}>
        <strong>{entry.question}</strong>
        <p>{entry.answer?.replace(/Rp(-?\d+)(?![\d,])/g,(_,amount)=>"Rp"+idr(amount)) || "No supported answer. Check the source records."}</p>
        <small>{entry.status==="SUPPORTED" ? entry.evidenceRefs.join(" · ") : "Manual verification needed"}</small>
        <small>{entry.engine==="local-rules-v1"?"Local rules":entry.engine}</small>
      </article>)}</div>
    <div className="actions">{["Why was this flagged?","What should I check next?","Which agreement applies?"].map(q=>
      <button type="button" key={q} onClick={()=>ask(q)}>{q}</button>)}</div>
    <form onSubmit={e=>{e.preventDefault();ask(question)}}>
      <label>Follow-up question<input maxLength={300} value={question} placeholder="How much is the difference?" onChange={e=>setQuestion(e.target.value)}/></label>
      <button className="primary" disabled={!question.trim()}>Ask</button>
    </form>
  </details>;
}

function Trends({report}:{report:Analytics}){
  return <div className="trends">
    <div className="statBlock">
      <small>High priority</small><strong>{report.highPriority} of {report.open} open</strong>
      <small>Chargebacks</small><strong>{report.chargebacks} {report.chargebacks===1?"group":"groups"}</strong>
      <small>Priority threshold · v{report.ruleVersion}</small><strong>Rp{idr(report.thresholdIdr)}</strong>
    </div>
    <div>
      <h3>Classification breakdown</h3>
      {Object.entries(report.byClassification).sort((a,b)=>b[1]-a[1]).map(([name,count])=>
        <div className="barRow" key={name}><span>{name[0]+name.slice(1).toLowerCase().replaceAll("_"," ")}</span>
          <progress aria-label={name} value={count} max={report.total||1}/><strong>{count}</strong></div>)}
      <small>All groups · Expected Rp{idr(report.expectedIdr)} · Received Rp{idr(report.receivedIdr)}</small>
    </div>
  </div>;
}

export function RunInsights({api,role,runId,perform,revision}:Context & {role:Role;runId:string;revision:Groups}){
  const [snapshot,setSnapshot]=useState<{revision:Groups;report:Analytics;schedules:ReportSchedule[]}>();
  const [hours,setHours]=useState("24");
  const attempt=useRef<{key:string;due:string;hours:string}|null>(null);
  const loaded=snapshot?.revision===revision?snapshot:null;
  async function load(){
    const [report,all]=await Promise.all([api.analytics(runId),api.schedules()]);
    setSnapshot({report,revision,schedules:all.filter(s=>s.runId===runId)});
  }
  function schedule(){
    if(attempt.current?.hours!==hours) attempt.current={key:crypto.randomUUID(),due:new Date().toISOString(),hours};
    const request=attempt.current;
    void perform(async()=>{
      await api.scheduleReport({runId,intervalHours:Number(hours),due:request.due},request.key);
      attempt.current=null;
      await load();
    },"Report scheduled.");
  }
  return <div className="insights">
    <div className="actions">
      <button onClick={()=>void perform(load)} aria-expanded={!!loaded}><Icon name="grid"/>{loaded?"Refresh insights":"Run insights"}</button>
      {loaded && <button onClick={()=>setSnapshot(undefined)}>Hide insights</button>}
    </div>
    {loaded && <div className="report">
      <Trends report={loaded.report}/>
      <p>Open chargebacks and differences at or above the threshold receive priority. This does not change any decisions.</p>
      {loaded.report.highPriority>0 && <details><summary>Priority cases</summary>
        <p>{revision.items.filter(g=>g.caseId && loaded.report.highPriorityCaseIds.includes(g.caseId)).map(g=>g.orderId).join(", ") || "No priority cases on this page."}</p>
        <small>Order references on the current page only</small>
      </details>}
      {role==="ADMIN" && <form key={loaded.report.ruleVersion} onSubmit={e=>{
        e.preventDefault();
        const thresholdIdr=String(new FormData(e.currentTarget).get("threshold"));
        void perform(async()=>{
          await api.saveRule({thresholdIdr,version:loaded.report.ruleVersion});
          await load();
        },"Priority rule saved.");
      }}>
        <label>Workspace threshold in IDR<input name="threshold" inputMode="numeric" required pattern="[1-9][0-9]{0,11}" defaultValue={loaded.report.thresholdIdr}/></label>
        <button>Save rule</button>
      </form>}
      <h3>Recurring reports</h3>
      <small>Each report captures this run's current results without importing the files again. All times are local.</small>
      {role==="ANALYST" && <form onSubmit={e=>{e.preventDefault();schedule()}}>
        <label>Repeat every (hours)<input required type="number" min={1} max={8760} value={hours} onChange={e=>setHours(e.target.value)}/></label>
        <button className="primary">Schedule report</button>
      </form>}
      {!loaded.schedules.length && <p>No reports scheduled for this run.</p>}
      {loaded.schedules.map(s=><article key={s.id}>
        <div className="head">
          <strong>{s.state} · Every {s.intervalHours}h · {s.reportCount} {s.reportCount===1?"report":"reports"}</strong>
          {role==="ANALYST" && s.state==="ACTIVE" && <button onClick={()=>void perform(async()=>{
            await api.cancelReport(s.id); await load();
          },"Report cancelled.")}>Cancel schedule</button>}
        </div>
        {s.state==="ACTIVE" && <small>Next report · {new Date(s.nextDue).toLocaleString()}</small>}
        {s.lastReport && <details><summary>Latest report</summary><Trends report={s.lastReport}/></details>}
      </article>)}
    </div>}
  </div>;
}
