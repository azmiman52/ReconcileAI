import { idr } from "./case-review";

const icons={
 grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
 box:"M3 13l4-9h10l4 9v7H3zM3 13h6l1 3h4l1-3h6",
 clock:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
 code:"M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16",external:"M5 19 19 5M6 5h13v13",
 reset:"M3 4v6h6M3 10a9 9 0 1 1 2 8", store:"M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M5 13v7h14v-7",
 sun:"M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
 moon:"M21 14A10 10 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z",
 layers:"M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",down:"M6 9l6 6 6-6",
 download:"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",swap:"M3 8h18l-4-4M21 16H3l4 4",
 in:"M19 5 5 19M5 7v12h12",out:"M5 19 19 5M7 5h12v12",
 spark:"M10 3Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 3ZM19 2v6m-3-3h6",
 right:"M9 6l6 6-6 6",search:"M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6",
 filter:"M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
 check:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7",close:"M6 6l12 12M6 18 18 6"
};
export function Icon({name}:{name:keyof typeof icons}){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}

export function Brand(){
  return <div className="brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <path fill="currentColor" d="M2 11 16 3l14 8-7 4-7-4-7 4zm0 10 7-4 7 4 7-4 7 4-14 8z"/>
        <path fill="currentColor" d="m11 16 5-3 5 3-5 3z"/></svg>Reconcile<span>AI</span></div>;
}

export function Overview({total,open,matches,expected,received,difference}:{
  total:number;open:number;matches:number;expected:string|bigint;received:string|bigint;difference:bigint;
}){
  return <div className="summary">
          <section className="card balances">
            <div className="net"><span><Icon name="swap"/>Net difference</span>
              <strong>Rp{idr(difference)}</strong>
              <small>{difference===0n?"Totals balance":difference<0n?"Received more than expected":"Received less than expected"}</small>
              <svg className="wave" aria-hidden="true" viewBox="0 0 360 130" preserveAspectRatio="none">
                {Array.from({length:26},(_,i)=><path key={i} d={`M0 ${128+i*3} C120 ${105+i*4} 135 ${22+i*6} 225 ${65+i*2} S325 ${80-i*3} 370 ${-4+i*4}`}/>)}
              </svg>
            </div>
            <div className="amounts">{["Expected","Received"].map((n,i)=><div key={n}><span><Icon name={i?"in":"out"}/>{n}</span>
              <strong>Rp{idr(i ? received : expected)}</strong></div>)}</div>
          </section>
          <section className="card progress">
            <h2>Reconciliation status · {total} groups</h2>
            <div className="breakdown">
              <div className="ring"><svg viewBox="0 0 120 120" aria-hidden="true">
                {[matches,total-open-matches,open].map((count,i)=>{
                  if(!count || !total) return null;
                  const length=count*100/total;
                  const gap=count===total ? 0 : Math.min(1,length/5);
                  return <circle key={i} className={"seg"+i} cx="60" cy="60" r="51" pathLength="100"
                    strokeDasharray={`${length-gap} ${100-length+gap}`} strokeDashoffset={-[0,matches,total-open][i]*100/total}/>;
                })}</svg><strong>{total ? (matches/total).toLocaleString("en-US",{style:"percent",maximumFractionDigits:1}) : "—"}</strong><small>Matched</small></div>
              <div className="legend">{["Auto-matched","Resolved","Open cases"].map((name,i)=>
                <div key={name}><i className={"seg"+i}/>{name}<b>{[matches,total-open-matches,open][i]}</b></div>)}</div>
            </div>
          </section>
        </div>;
}
