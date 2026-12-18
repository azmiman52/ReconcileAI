import React, {useState, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {CaseReview, idr} from '../../app/case-review';
import '../../app/globals.css';
import './public.css';
import runs from './groups.json';
import evidence from './evidence.json';

const source="https://github.com/azmiman52/ReconcileAI";
const names=["December settlements","FX, refunds & installments"];
const prepare=()=>runs.map(groups=>groups.map(g=>({...g,caseId:g.orderId,activeClause:"DEMO-1 §4.2",
  state:g.classification==="MATCHED"?"NO_CASE":"OPEN",version:1,investigations:[],decisions:[]})));
function App(){
  const [data,setData]=useState(prepare);
  const [which,setWhich]=useState(0);
  const [selected,select]=useState(null);
  const [role,setRole]=useState("ANALYST");
  const [query,filter]=useState("");
  const [events,log]=useState([]);
  const [message,say]=useState("");
  const [only,toggle]=useState(false);
  const [epoch,reset]=useState(0);
  const panel=useRef(null);
  const groups=data[which];
  const item=groups.find(g=>g.orderId===selected);
  const sum=key=>groups.reduce((v,r)=>v+BigInt(r[key]),0n);
  const open=groups.filter(g=>g.state==='OPEN').length;
  const matches=groups.filter(g=>g.classification==='MATCHED').length;
  const visible=groups.filter(g=>g.orderId.toLowerCase().includes(query.trim().toLowerCase())&&(!only||g.state==='OPEN'));
  const focus=()=>requestAnimationFrame(()=>panel.current?.scrollIntoView({block:"start"}));
  function view(id){
    select(id);setRole("ANALYST");say("");focus();
  }
  function record(next,action){
    setData(data.map((rows,n)=>n===which?rows.map(g=>g===item?next:g):rows));
    log([{id:item.orderId,action,role,at:new Date().toLocaleTimeString()},...events]);
  }
  function investigate(){
    if(role!=='ANALYST'||item.state!=='OPEN')return;
    const result=evidence[selected];
    const finding={investigationId:String(events.length),status:result?.status||"INSUFFICIENT_EVIDENCE",
      summary:result?.explanation||"The recorded evidence does not support a fee explanation. Check the source records manually.",
      evidenceRefs:result?.refs||[],engine:result?"rag/"+result.model:"rules"};
    record({...item,investigations:[...item.investigations,finding]},"Investigation viewed");
    say("Evidence ready. Switch to Reviewer to record a decision.");focus();
  }
  function decide(d){
    if(role!=='REVIEWER'||item.state!=='OPEN'||d.version!==item.version||!d.reason.trim())return;
    const state=d.action==="APPROVE"?"RESOLVED":"OPEN";
    const version=item.version+1;
    const evidenceRefs=d.evidenceRefs.length?d.evidenceRefs:item.sources.map(s=>s.ref);
    record({...item,state,version,decisions:[...item.decisions,{...d,evidenceRefs,version}]},d.action);
    say(state==="RESOLVED"?"Case resolved. The original match classification is unchanged.":"Case remains open for investigation.");focus();
  }
  function download(){
    const csv=["order_id,settlement_ids,source_refs,expected_idr,received_idr,difference_idr,classification,state,version",...groups.map(g=>
      [g.orderId,g.sources.map(s=>s.settlementId).filter(Boolean).join("|"),g.sources.map(s=>s.ref).join("|"),
      g.expectedIdr,g.receivedIdr,g.differenceIdr,g.classification,g.state,g.version].join(","))].join("\r\n");
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));link.download="reconcileai-sample-"+(which+1)+".csv";
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  }
  function change(n){
    setWhich(n);select(null);filter("");say("");toggle(false);
  }
  return <>
    <header><div className="wrap"><strong className="logo"><span>≋</span> Reconcile<span>AI</span></strong>
      <small>v2 · Interactive demo</small><a href={source}>GitHub ↗</a></div></header>
    <main className="wrap dashboard board">
      <div className="head">
        <div><span className="eyebrow">Finance workspace / Demo Store</span><h1>Settlement review</h1></div>
        <button onClick={()=>{setData(prepare());change(0);log([]);reset(epoch+1)}}>Reset demo</button>
      </div>
      <div className="guide">
        <div><strong>Where did the Rp30,000 go?</strong>
          <p>Compare the order with the payout, inspect the fee clause and make a review decision.</p></div>
        <button className="primary" onClick={()=>view(which?"FEE1":"O2")}>Open {which?"FEE1":"O2"} →</button>
      </div>
      <section>
        <div className="head"><label>Sample run<select value={which} onChange={e=>change(Number(e.target.value))}>
          {names.map((n,i)=><option key={i} value={i}>{n}</option>)}</select></label>
          <button onClick={download}>Export CSV</button></div>
        <div className="totals">
          <div>Expected<strong>Rp{idr(sum('expectedIdr'))}</strong></div>
          <div>Received<strong>Rp{idr(sum('receivedIdr'))}</strong></div>
          <div>Difference<strong>Rp{idr(sum('differenceIdr'))}</strong></div>
          <div>Auto-matched<strong>{matches} of {groups.length}</strong></div>
          <div>Open cases<strong>{open}</strong></div>
        </div>
        <div className="actions"><input type="search" aria-label="Find order" placeholder="Find order" value={query} onChange={e=>filter(e.target.value)}/>
          <label className="check"><input type="checkbox" checked={only} onChange={e=>toggle(e.target.checked)}/>Open cases only</label></div>
        <div className="scroll"><table><thead><tr><th>Order</th><th>Review</th><th>Classification</th><th>Expected</th><th>Received</th><th>Difference</th><th>Status</th></tr></thead>
          <tbody>{visible.map(g=><tr key={g.orderId} className={g===item?"current":""}>
            <th>{g.orderId}</th><td>{g.state==="NO_CASE"?"—":<button onClick={()=>view(g.orderId)}>View {g.orderId}</button>}</td>
            <td>{g.classification.replaceAll("_"," ")}</td><td>{idr(g.expectedIdr)}</td><td>{idr(g.receivedIdr)}</td>
            <td>{idr(g.differenceIdr)}</td><td className={g.state==="OPEN"?"amber":""}>{g.state.replaceAll("_"," ")}</td></tr>)}</tbody>
        </table></div>
        {!visible.length&&<p>No matching orders.</p>}
        <small>All totals in IDR · Expected minus received · Filters affect the table only</small>
      </section>
      {item&&<div ref={panel} className="detail">
        <div className="head"><strong>Demo role</strong><div className="actions">
          {["ANALYST","REVIEWER"].map(r=><button key={r} aria-pressed={role===r} onClick={()=>{setRole(r);say("")}}>{r==="ANALYST"?"Analyst":"Reviewer"}</button>)}
          <button onClick={()=>select(null)}>Close case</button></div></div>
        <p role="status">{message}</p>
        <p>DEMO-1 §4.2 · A 1.5% processing fee applies to December 2026 settlements. Model responses were generated before publication using synthetic records.</p>
        <CaseReview key={selected+"-"+item.version+"-"+epoch} item={item} role={role} investigate={investigate} decide={decide}
          refresh={()=>{reset(epoch+1);say("Case reloaded from this session.")}}/>
      </div>}
      <details><summary>Session history ({events.length})</summary>
        {events.length===0?<p>Open a case to begin.</p>:events.map((e,i)=><p key={i}>{e.at} · {e.role} · {e.id} · {e.action}</p>)}</details>
      <footer>Sample data only. Decisions stay in this tab and clear on reload. Never enter private details. <a href={source+"/blob/main/docs/09-portfolio/v2-demo.md"}>Run the full stack ↗</a></footer>
    </main></>;
}
createRoot(document.getElementById("root")).render(<App/>);
