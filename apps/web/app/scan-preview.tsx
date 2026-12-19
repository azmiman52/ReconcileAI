import {useRef,useState} from "react";

const headers={orders:"order_id,amount_idr,date",settlements:"settlement_id,order_id,amount_idr,date"};
type Side=keyof typeof headers;

export function validateDraft(side:Side,text:string){
  const [header,...rows]=text.trim().split(/\r?\n/);
  if(header!==headers[side] || !rows.length || rows.length>10000) throw Error("Check the header and include 1–10,000 rows.");
  const identifiers=new Set<string>();
  for(const [index,row] of rows.entries()){
    const cells=row.split(",");
    const date=cells.at(-1)!, amount=cells.at(-2)!;
    if(cells.length!==headers[side].split(",").length ||
      cells.slice(0,-2).some(id=>!(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id))) ||
      !/^[1-9][0-9]{0,11}$/.test(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date.startsWith("0000-") || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date ||
      identifiers.has(cells[0])) throw Error("Check ID, duplicate, amount and date on line "+(index+2)+".");
    identifiers.add(cells[0]);
  }
  return [header,...rows].join("\n")+"\n";
}

export function ScanPreview(){
  const [side,setSide]=useState<Side>("orders");
  const [text,setText]=useState("");
  const [page,setPage]=useState(0);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const sequence=useRef(0);
  async function preview(file?:File){
    const token=++sequence.current;
    setConfirmed(false);setError("");setText("");setPage(0);setNotice("");
    if(!file)return;
    try{
      if(file.size>5242880)throw Error();
      const data=JSON.parse(await file.text());
      if(sequence.current!==token)return;
      if(data?.format!=="reconcile-scan-v1" || !Number.isInteger(data.page) || data.page<1 || data.page>9999 ||
        !Array.isArray(data.lines) || !data.lines.length || data.lines.length>10001 ||
        !data.lines.every((line:unknown)=>typeof line==="string" && !/[\r\n]/.test(line)))throw Error();
      setText(data.lines.join("\n"));setPage(data.page);
    }catch{
      if(sequence.current===token)setError("Choose a valid offline scan JSON file up to 5 MiB.");
    }
  }
  function useRows(){
    if(!confirmed || !page)return;
    try{
      const csv=validateDraft(side,text);
      const input=document.querySelector<HTMLInputElement>('#pair input[name="'+side+'"]');
      if(!input)throw Error("Import form unavailable.");
      const transfer=new DataTransfer();
      transfer.items.add(new File([csv],side+"-page-"+page+".csv",{type:"text/csv"}));
      input.files=transfer.files;
      input.dispatchEvent(new Event("change",{bubbles:true}));
      setNotice("Page "+page+" is ready in the "+side+" field. Verify the pair below before importing.");
      setConfirmed(false);setError("");setPage(0);setText("");
    }catch(e){setError((e as Error).message)}
  }
  return <details className="scan"><summary>Review a scanned page</summary>
    <p>Use Windows PowerShell with a synthetic PNG or JPEG. OCR runs on your device. Review one IDR page per file.</p>
    <code>powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File tools/scan.ps1 -Image .local/orders.png -Output .local/orders.json</code>
    <div className="filters">
      <label>Record type<select value={side} onChange={e=>{setSide(e.target.value as Side);setConfirmed(false);setNotice("");setError("")}}>
        <option value="orders">Orders</option><option value="settlements">Settlements</option></select></label>
      <label>OCR preview file<input key={notice} type="file" accept=".json" onChange={e=>void preview(e.target.files?.[0])}/></label>
    </div>
    {page>0 && <>
      <small>Required header · {headers[side]}</small>
      <label>Page {page} · Verify every row<textarea rows={6} value={text} spellCheck={false} onChange={e=>{
        setText(e.target.value);setConfirmed(false);setNotice("");setError("");
      }}/></label>
      <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I checked the rows against the original page</label>
      <button type="button" disabled={!confirmed} onClick={useRows}>Use verified rows</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </details>
}
