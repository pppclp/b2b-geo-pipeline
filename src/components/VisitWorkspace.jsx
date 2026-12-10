import React, { useEffect, useState } from "react";
import { useData } from "@/lib/dataContext";
import { useAuth } from "@/lib/AuthContext";
import { db } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useNavigate } from "react-router-dom";
import { selectAuthorizedRegions } from "@/lib/aeProvinceCoverage";
import CreatePipelineModal from "@/components/CreatePipelineModal";
import { actionableErrorMessage } from "@/lib/actionFeedback";
import { visitMetrics, visitByOwner } from "@/lib/visitMetrics";

const results={interested:"Interested",not_interested:"Not Interested",follow_up:"Follow-up",unable_to_contact:"Unable to Contact Decision Maker"};
const reasons=["มีผู้ให้บริการเดิมอยู่แล้ว","ยังไม่มีความต้องการ","ราคาไม่ตอบโจทย์","ติดสัญญาเดิม","อื่น ๆ"];
const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const selectClass="h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const cell="px-3 py-2 text-left";
function useVisits(month,region,revision=0){
  const {user}=useAuth();
  const {profile}=useData();
  const enabled=!!user?.capabilities?.includes("visit_log_v1");
  const key=JSON.stringify([user?.id,profile?.id,profile?.isDemo,month,region,revision]);
  const [state,setState]=useState({key:"",items:[],error:"",loading:true});
  useEffect(()=>{
    let alive=true;
    if(!enabled){setState({key,items:[],error:"",loading:false});return;}
    setState({key,items:[],error:"",loading:true});
    db.visits.list({month,region}).then(r=>{if(alive)setState({key,items:r.items||[],error:"",loading:false});})
      .catch(e=>{if(alive)setState({key,items:[],error:actionableErrorMessage(e,"load"),loading:false});});
    return()=>{alive=false;};
  },[key,enabled]);
  return {enabled,...(state.key===key?state:{items:[],loading:true,error:""})};
}
function Field({label,children}){return <label className="block space-y-1"><span className="text-xs font-medium">{label}</span>{children}</label>;}
function VisitForm({open,onClose,onSaved,initialPipeline}){
  const {profile,master,scopedOpportunities}=useData();
  const regions=selectAuthorizedRegions(master?.Region||[],profile);
  const [form,setForm]=useState({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{if(open){setForm({visit_id:"VST-"+crypto.randomUUID(),visit_date:today(),customer_name:"",business_id:"",product_category_id:"",owner_user_id:profile?.app_role==="ae"?profile.id:"",region_id:regions.length===1?regions[0].id:"",result:"",reason:"",follow_up_date:"",note:"",opportunity_id:"",...(initialPipeline?{customer_name:initialPipeline.customer_name,owner_user_id:initialPipeline.owner_id,region_id:initialPipeline.region_id,opportunity_id:initialPipeline.id,business_id:/^\d+$/.test(String(initialPipeline.business_id||""))?String(initialPipeline.business_id):"",product_category_id:(master?.ProductCategory||[]).some(c=>c.id===initialPipeline.product_category_id&&c.active!==false)?initialPipeline.product_category_id:""}:{})});setError("");}},[open,profile?.id,initialPipeline?.id]);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const owners=(master?.TeamMember||[]).filter(m=>m.active!==false&&m.app_role==="ae"&&(m.region_ids||[]).includes(form.region_id));
  const categories=(master?.ProductCategory||[]).filter(c=>c.active!==false);
  const links=(scopedOpportunities||[]).filter(p=>!p.deleted_at&&p.status!=="archived"&&p.owner_id===form.owner_user_id&&p.region_id===form.region_id);
  const selectLink=id=>{const p=links.find(p=>p.id===id);setForm(f=>({...f,opportunity_id:id,...(p?{customer_name:p.customer_name,business_id:/^\d+$/.test(String(p.business_id||""))?String(p.business_id):"",product_category_id:categories.some(c=>c.id===p.product_category_id)?p.product_category_id:""}:{})}));};
  const submit=async e=>{e.preventDefault();if(busy)return;setBusy(true);setError("");try{const saved=await db.visits.create(form);onSaved(saved);onClose();}catch(e){setError(actionableErrorMessage(e));}finally{setBusy(false);}};
  return <Dialog open={open} onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Log Customer Visit</DialogTitle><DialogDescription>บันทึกผลการพบลูกค้า ไม่ว่าจะเกิด Pipeline หรือไม่</DialogDescription></DialogHeader>
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Visit Date *"><Input type="date" required max={today()} value={form.visit_date||""} onChange={e=>set("visit_date",e.target.value)}/></Field>
        <Field label="Region *"><select required className={selectClass} value={form.region_id||""} onChange={e=>setForm(f=>({...f,region_id:e.target.value,owner_user_id:profile?.app_role==="ae"?profile.id:"",opportunity_id:""}))}><option value="">Select Region</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        <Field label="AE Owner *">{profile?.app_role==="ae"?<Input readOnly value={profile?.name||""}/>:<select required className={selectClass} value={form.owner_user_id||""} onChange={e=>setForm(f=>({...f,owner_user_id:e.target.value,opportunity_id:""}))}><option value="">Select AE</option>{owners.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Field>
        <Field label="Existing Pipeline (optional)"><select className={selectClass} value={form.opportunity_id||""} onChange={e=>selectLink(e.target.value)}><option value="">New customer / no Pipeline</option>{links.map(p=><option key={p.id} value={p.id}>{p.customer_name} · {p.id}</option>)}</select></Field>
        <Field label="Customer Name *"><Input required maxLength={200} readOnly={!!form.opportunity_id} value={form.customer_name||""} onChange={e=>set("customer_name",e.target.value)}/></Field>
        <Field label="Business ID (optional)"><Input inputMode="numeric" pattern="[0-9]*" maxLength={40} value={form.business_id||""} onChange={e=>set("business_id",e.target.value)}/></Field>
      </div>
      <Field label="Product Offered"><select className={selectClass} value={form.product_category_id||""} onChange={e=>set("product_category_id",e.target.value)}><option value="">Not specified</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Visit Result *"><select required className={selectClass} value={form.result||""} onChange={e=>setForm(f=>({...f,result:e.target.value,reason:""}))}><option value="">Select result</option>{Object.entries(results).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Field>
      {form.result==="not_interested"&&<Field label="Reason *"><select required className={selectClass} value={form.reason||""} onChange={e=>set("reason",e.target.value)}><option value="">Select reason</option>{reasons.map(r=><option key={r}>{r}</option>)}</select></Field>}
      <Field label="Next Follow-up Date"><Input type="date" min={form.visit_date} value={form.follow_up_date||""} onChange={e=>set("follow_up_date",e.target.value)}/></Field>
      <Field label="Visit Note"><textarea className="w-full rounded-md border border-input bg-background p-2 text-sm" rows={3} maxLength={1000} value={form.note||""} onChange={e=>set("note",e.target.value)}/></Field>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2 border-t pt-3"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy?"Saving…":form.result==="interested"&&!form.opportunity_id?"Save Visit & Continue to Pipeline":"Save Visit"}</Button></div>
    </form>
  </DialogContent></Dialog>;
}
function Stats({items}){
  const m=visitMetrics(items);
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Total Visits",m.total],["Interested",m.interested],["Not Interested",m.notInterested],["Visit to Pipeline",m.conversion+"%"]].map(([label,value])=><div key={label} className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}</div>;
}
export default function VisitWorkspace({startNew=false,linkedPipelineId=""}){
  const {profile,master,maps,scopedOpportunities}=useData(),navigate=useNavigate();
  const linkedPipeline=(scopedOpportunities||[]).find(p=>p.id===linkedPipelineId&&!p.deleted_at);
  const [month,setMonth]=useState(linkedPipelineId?"":today().slice(0,7)),[region,setRegion]=useState(""),[filter,setFilter]=useState(""),[search,setSearch]=useState(""),[revision,setRevision]=useState(0),[formOpen,setFormOpen]=useState(startNew),[convert,setConvert]=useState(null);
  const {enabled,items,loading,error}=useVisits(month,region,revision);
  const selectedItems=linkedPipelineId?items.filter(v=>v.opportunity_id===linkedPipelineId):items;
  const visible=selectedItems.filter(v=>(!filter||v.result===filter)&&(!search||v.customer_name.toLowerCase().includes(search.toLowerCase())||String(v.note||"").toLowerCase().includes(search.toLowerCase())));
  const regions=selectAuthorizedRegions(master?.Region||[],profile);
  const writable=!profile?.isDemo&&["ae","sm","admin","management"].includes(profile?.app_role)&&(!linkedPipelineId||!!linkedPipeline&& (profile.app_role!=="ae"||linkedPipeline.owner_id===profile.id));
  if(!enabled)return <div className="rounded-xl border p-4 text-sm">Visit Log requires the updated Apps Script backend. Sign in again after deployment.</div>;
  return <section className="space-y-4">
    {linkedPipelineId&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3"><div><div className="text-xs text-muted-foreground">Pipeline Visit History</div><div className="font-medium">{linkedPipeline?.customer_name||linkedPipelineId}</div></div><Button variant="outline" size="sm" onClick={()=>navigate("/pipeline?tab=visits")}>All Visits</Button></div>}
    <div className="flex flex-wrap items-end gap-3"><Field label="Visit Month"><Input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></Field><Field label="Region"><select className={selectClass} value={region} onChange={e=>setRegion(e.target.value)}><option value="">All Regions</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field><Field label="Result"><select className={selectClass} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All Results</option>{Object.entries(results).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Field><Input className="w-48" placeholder="Search customer" value={search} onChange={e=>setSearch(e.target.value)}/>{writable&&<Button onClick={()=>setFormOpen(true)}>+ Log Visit</Button>}<Button variant="outline" onClick={()=>setRevision(n=>n+1)}>Refresh</Button></div>
    {loading?<p className="text-sm text-muted-foreground">Loading visits…</p>:error?<p role="alert" className="text-sm text-destructive">{error}</p>:<>
      <Stats items={selectedItems}/><p className="text-xs text-muted-foreground">Counts are visit records in the selected period; conversion counts only new Pipelines created from those visits.</p>
      <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[900px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr>{["Visit Date","Customer / Product","AE","Region","Result","Follow-up","Pipeline"].map(h=><th className={cell} key={h}>{h}</th>)}</tr></thead><tbody>
      {visible.map(v=><tr key={v.visit_id} className="border-t align-top"><td className={cell}>{v.visit_date}</td><td className={cell}><div className="font-medium">{v.customer_name}</div><div className="text-xs text-muted-foreground">{maps.category?.[v.product_category_id]?.name||""}</div>{v.note&&<div className="max-w-xs whitespace-pre-wrap break-words text-xs text-muted-foreground">{v.note}</div>}</td><td className={cell}>{maps.member?.[v.owner_user_id]?.name||v.owner_user_id}</td><td className={cell}>{maps.region?.[v.region_id]?.name||v.region_id}</td><td className={cell}><span className={v.result==="interested"?"font-medium text-emerald-700":v.result==="follow_up"?"font-medium text-amber-700":""}>{results[v.result]||v.result}</span>{v.reason&&<div className="text-xs text-muted-foreground">{v.reason}</div>}</td><td className={cell}>{v.follow_up_date||"—"}</td><td className={cell}>{v.opportunity_id?<Button variant="link" className="h-auto p-0" onClick={()=>navigate("/opportunity/"+encodeURIComponent(v.opportunity_id))}>{v.opportunity_id}</Button>:v.can_convert&&writable?<Button size="sm" variant="outline" onClick={()=>setConvert(v)}>Create Pipeline</Button>:v.has_pipeline?"Linked / unavailable":"—"}</td></tr>)}
      {!visible.length&&<tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No visits in this view</td></tr>}</tbody></table></div>
    </>}
    <VisitForm open={formOpen&&writable} initialPipeline={linkedPipeline} onClose={()=>setFormOpen(false)} onSaved={v=>{setRevision(n=>n+1);if(v.can_convert)setConvert(v);}}/>
    {convert&&<CreatePipelineModal open={true} initialVisit={convert} onClose={()=>setConvert(null)} onSaved={()=>setRevision(n=>n+1)}/>}
  </section>;
}
export function VisitDashboard({region=""}){
  const {maps,profile}=useData(),navigate=useNavigate();
  const [month,setMonth]=useState(today().slice(0,7)),[revision,setRevision]=useState(0);
  const {enabled,items,loading,error}=useVisits(month,region,revision);
  if(!enabled)return null;
  const m=visitMetrics(items),groups=visitByOwner(items);
  return <section className="space-y-3 rounded-xl border bg-card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Sales Activity & Conversion</h2><p className="text-xs text-muted-foreground">Visit month · separate from Pipeline close month</p></div><div className="flex items-center gap-2"><Input aria-label="Visit month" type="month" className="w-40" value={month} onChange={e=>setMonth(e.target.value)}/><Button variant="outline" size="sm" onClick={()=>navigate("/pipeline?tab=visits")}>Visit Log</Button><Button variant="ghost" size="sm" onClick={()=>setRevision(n=>n+1)}>Refresh</Button></div></div>
    {loading?<p className="text-sm">Loading visits…</p>:error?<p role="alert" className="text-sm text-destructive">{error}</p>:<><Stats items={items}/><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Interest Rate",m.interestRate+"%"],["New Pipelines",m.converted],["Visit to Won",m.wonRate+"%"],["Follow-up Dates Reached",m.followDue]].map(([k,v])=><div className="rounded-lg bg-muted/40 p-3" key={k}><div className="text-xs text-muted-foreground">{k}</div><div className="text-lg font-semibold">{v}</div></div>)}</div><p className="text-xs text-muted-foreground">Conversion and Won use the originating visit cohort, excluding soft-deleted Pipelines. Follow-ups due count dated visit records, not unique customers.</p>
    {profile?.app_role!=="ae"&&<div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr>{["AE Owner","Visits","Interested","New Pipeline","Conv."].map(h=><th className={cell} key={h}>{h}</th>)}</tr></thead><tbody>{groups.map(g=><tr key={g.owner} className="border-t"><td className={cell}>{maps.member?.[g.owner]?.name||g.owner}</td><td className={cell}>{g.total}</td><td className={cell}>{g.interested}</td><td className={cell}>{g.converted}</td><td className={cell}>{g.conversion}%</td></tr>)}</tbody></table></div>}</>}
  </section>;
}
