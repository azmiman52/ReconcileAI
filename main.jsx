import React, {useState, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {CaseReview, idr} from '../../app/case-review';
const labels={OPEN:"Open",NO_CASE:"Matched",RESOLVED:"Resolved"};
import { Brand, Icon, Overview } from '../../app/dashboard';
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
  const [epoch,reset]=useState(0);
  const panel=useRef(null);
  const groups=data[which];
  const item=groups.find(g=>g.orderId===selected);
  const sum=key=>groups.reduce((v,r)=>v+BigInt(r[key]),0n);
  const open=groups.filter(g=>g.state==='OPEN').length;
  const matches=groups.filter(g=>g.classification==='MATCHED').length;
  const visible=groups.filter(g=>g.orderId.toLowerCase().includes(query.trim().toLowerCase()));
  const focus=()=>requestAnimationFrame(()=>panel.current?.scrollTo(0,0));
  function view(id){
    select(id);panel.current.showModal();setRole("ANALYST");say("");focus();
  }
  function record(next,action){
    setData(data.map((rows,n)=>n===which?rows.map(g=>g===item?next:g):rows));
    log([{id:item.orderId,action,role,run:which,version:next.version,at:new Date().toLocaleTimeString()},...events]);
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
    setWhich(n);select(null);filter("");say("");
  }
  const [page,setPage]=useState("Settlements");
  const [status,setStatus]=useState("All");
  const [light,setLight]=useState(false);
  const queue=page==="Review queue";
  const history=page==="Activity";
  const rows=visible.filter(g=>queue?g.state==="OPEN":status==="All"||labels[g.state]===status);
  const difference=sum("differenceIdr");
  const featured=groups.find(g=>g.state==="OPEN"&&g.classification==="AMOUNT_MISMATCH");
  function navigate(name){
    setPage(name);filter("");setStatus("All");
  }
  return <div className={light?"shell light":"shell"}>
    <a className="skip" href="#main">Skip to workspace</a>
    <aside>
      <Brand/>
      <small className="caption">Workspace</small>
      <nav>{["Settlements","Review queue","Activity"].map((n,i)=>
        <button key={n} onClick={()=>navigate(n)} aria-current={page===n?"page":undefined}>
          <Icon name={["grid","box","clock"][i]}/>{n}{i===1&&<b>{open}</b>}</button>)}</nav>
      <div className="links">
        <a href={source}><Icon name="code"/>Source code <Icon name="external"/></a>
        <button onClick={()=>{setData(prepare());change(0);navigate("Settlements");setRole("ANALYST");log([]);reset(epoch+1)}}><Icon name="reset"/>Reset demo</button>
      </div>
    </aside>
    <div className="workspace">
      <header><div><Icon name="store"/>Demo Store <span>/</span> {page}</div>
        <div><small className="live">Interactive demo</small>
        <button className="icon" aria-label={light?"Use dark mode":"Use light mode"} onClick={()=>setLight(!light)}><Icon name={light?"moon":"sun"}/></button></div>
      </header>
      <main id="main">
        <div className="toolbar">
          <h1>{queue?page:history?"Session activity":"Settlement review"}</h1>
          {!history&&<div className="controls">
            <label className="picker"><Icon name="layers"/><select aria-label="Sample run" value={which} onChange={e=>{change(Number(e.target.value));setStatus("All")}}>
              {names.map((n,i)=><option key={n} value={i}>{n}</option>)}</select><Icon name="down"/></label>
            <button className="primary" onClick={download}><Icon name="download"/>Export CSV</button>
          </div>}
        </div>
        {history?<section className="card activity">
          {!events.length?<p>Investigate a case to see your activity here.</p>:events.map((e,i)=>
            <div key={i} className="event"><Icon name={e.action==="APPROVE"?"check":e.action==="REJECT"?"reset":"spark"}/>
            <div><strong>{e.action==="APPROVE"?"Approved":e.action==="REJECT"?"Returned for review":"Investigated"} · {e.id}</strong>
              <small>{names[e.run]} · {e.role.toLowerCase()} · Version {e.version} · {e.at}</small></div>
            <button onClick={()=>{change(e.run);view(e.id)}}>View case <Icon name="right"/></button></div>)}
        </section>:<>
        {!queue&&<Overview open={open} total={groups.length} matches={matches} difference={difference}
          expected={sum("expectedIdr")} received={sum("receivedIdr")}/>}
        {featured&&<div className="hint"><Icon name="spark"/><div><strong>Order {featured.orderId} is short by Rp{idr(featured.differenceIdr)}.</strong> Check the fee agreement with AI.</div>
          <button onClick={()=>view(featured.orderId)}>Review case <Icon name="right"/></button></div>}
        <section className="card ledger">
          <div className="toolbar"><h2>{queue?"Open cases":"Orders"} <b>{rows.length}</b></h2>
            <div className="controls">
              <label className="search"><Icon name="search"/><input type="search" aria-label="Find order" placeholder="Search order ID" value={query} onChange={e=>filter(e.target.value)}/></label>
              {!queue&&<label className="picker"><Icon name="filter"/><select aria-label="Filter status" value={status} onChange={e=>setStatus(e.target.value)}>
                <option value="All">All statuses</option>{Object.values(labels).map(n=><option key={n}>{n}</option>)}</select><Icon name="down"/></label>}
            </div>
          </div>
          <table><thead><tr>{["Order ID","Classification","Expected","Received","Difference","Status",""].map(n=><th key={n}>{n}</th>)}</tr></thead>
          <tbody>{rows.map(g=><tr key={g.orderId}>
            <th scope="row">{g.orderId}</th><td>{g.classification[0]+g.classification.slice(1).toLowerCase().replaceAll("_"," ")}</td>
            <td data-label="Expected">{idr(g.expectedIdr)}</td><td data-label="Received">{idr(g.receivedIdr)}</td>
            <td data-label="Difference" className={g.differenceIdr==="0"?"zero":g.differenceIdr[0]==="-"?"extra":"short"}>{idr(g.differenceIdr)}</td>
            <td><span className={"badge "+g.state}><Icon name={g.state==="OPEN"?"clock":"check"}/>{labels[g.state]}</span></td>
            <td>{g.state!=="NO_CASE"&&<button className="icon" aria-label={"View "+g.orderId} onClick={()=>view(g.orderId)}><Icon name="right"/></button>}</td>
          </tr>)}</tbody></table>
          {!rows.length&&<p className="empty" role="status">No matching orders.</p>}
          <small className="note">Amounts in IDR · Difference = expected − received · CSV includes the entire run</small>
        </section></>}
        <footer>Synthetic data only. Changes clear on reload. <a href={source+"/blob/main/docs/09-portfolio/v2-demo.md"}>Run the full stack <Icon name="external"/></a></footer>
      </main>
    </div>
    <dialog ref={panel} aria-label="Case review" closedby="any" onClose={()=>select(null)}>
      {item&&<>
        <div className="head roles"><div className="actions">
          {["ANALYST","REVIEWER"].map(r=><button key={r} aria-pressed={role===r} onClick={()=>{setRole(r);say("")}}>{r==="ANALYST"?"Analyst":"Reviewer"}</button>)}</div>
          <button aria-label="Close case" className="icon" onClick={()=>panel.current.close()}><Icon name="close"/></button></div>
        <p role="status">{message}</p>
        <p className="disclosure">Synthetic demo · AI answers were generated in advance. Keep private data out of your notes.</p>
        <CaseReview key={selected+"-"+item.version+"-"+epoch} item={item} role={role} investigate={investigate} decide={decide}
          refresh={()=>{reset(epoch+1);say("Case reloaded from this session.")}}/>

      </>}
    </dialog>
  </div>;
}
createRoot(document.getElementById("root")).render(<App/>);
