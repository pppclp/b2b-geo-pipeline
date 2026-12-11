import React,{useState,useEffect} from "react";
import {useAuth} from "@/lib/AuthContext";
import {useData} from "@/lib/dataContext";
import {db} from "@/api/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import CreatePipelineModal from "@/components/CreatePipelineModal";
import {useNavigate} from "react-router-dom";
import {actionableErrorMessage} from "@/lib/actionFeedback";
import {selectAuthorizedRegions} from "@/lib/aeProvinceCoverage";
const label={new:"New Lead",follow_up:"Follow-up",interested:"Interested",not_interested:"Not Interested"};
const todayMonth=()=>new Date(Date.now()+25200000).toISOString().slice(0,7);
const selectClass="h-9 rounded-md border border-input bg-background px-2 text-sm";
export function useLeadEnabled(){const {user}=useAuth();return !!user?.capabilities?.includes("customer_lead_v1");}
function useLeads(month,region,revision=0){
 const enabled=useLeadEnabled(),{profile}=useData(),{user}=useAuth();
 const key=JSON.stringify([user?.id,profile?.id,profile?.isDemo,month,region,revision]);
 const [state,setState]=useState({key:"",items:[],loading:true,error:""});
 useEffect(()=>{let alive=true;if(!enabled)return;setState({key,items:[],loading:true,error:""});db.leads.list({month,region}).then(r=>{if(alive)setState({key,items:r.items||[],loading:false,error:""});}).catch(e=>{if(alive)setState({key,items:[],loading:false,error:actionableErrorMessage(e,"load")});});return()=>{alive=false;};},[key,enabled]);
 return {enabled,...(state.key===key?state:{items:[],loading:true,error:""})};
}
export default function LeadWorkspace(){
 const {maps,master,profile}=useData(),navigate=useNavigate();
 const [month,setMonth]=useState(""),[region,setRegion]=useState(""),[revision,setRevision]=useState(0),[search,setSearch]=useState(""),[status,setStatus]=useState("all"),[newOpen,setNewOpen]=useState(false),[convert,setConvert]=useState(null),[detail,setDetail]=useState(null),[editStatus,setEditStatus]=useState("new"),[remark,setRemark]=useState(""),[busy,setBusy]=useState(false),[saveError,setSaveError]=useState("");
 const {enabled,items,loading,error}=useLeads(month,region,revision);
 const writable=!profile?.isDemo&&["ae","sm","management","admin"].includes(profile?.app_role);
 const refresh=()=>setRevision(n=>n+1);
 const regions=selectAuthorizedRegions(master?.Region||[],profile);
 const filtered=items.filter(l=>(status==="all"||(status==="converted"?l.converted:status==="unconverted"?!l.converted:!l.converted&&l.interest===status))&&[l.customer_name,l.business_id].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase())));
 const openDetail=l=>{setDetail(l.lead_id);setEditStatus(l.interest);setRemark(l.remark||"");setSaveError("");};
 const current=items.find(l=>l.lead_id===detail);
 const save=async()=>{if(busy||!current)return;setBusy(true);setSaveError("");try{await db.leads.update(current.lead_id,{interest:editStatus,remark,expected_updated_at:current.updated_at});refresh();setDetail(null);}catch(e){setSaveError(actionableErrorMessage(e));}finally{setBusy(false);}};
 if(!enabled)return <p className="text-sm text-muted-foreground">Lead requires the updated backend.</p>;
 return <section className="space-y-3">
  <div className="flex flex-wrap items-end gap-2"><Input className="w-56" placeholder="Search customer" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Lead status" className={selectClass} value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All Leads</option><option value="unconverted">No Pipeline</option><option value="converted">Converted</option>{Object.entries(label).map(([id,l])=><option key={id} value={id}>{l}</option>)}</select><Input aria-label="Lead created month" className="w-40" type="month" value={month} onChange={e=>setMonth(e.target.value)}/><select aria-label="Region" className={selectClass} value={region} onChange={e=>setRegion(e.target.value)}><option value="">All Regions</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><Button variant="outline" size="sm" onClick={refresh}>Refresh</Button>{writable&&<Button size="sm" onClick={()=>setNewOpen(true)}>+ Create Lead</Button>}</div>
  {loading?<p className="text-sm text-muted-foreground">Loading Leads…</p>:error?<p role="alert" className="text-sm text-destructive">{error}</p>:<div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[660px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr>{["Customer","AE / Region","Status","Pipelines","Action"].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{filtered.map(l=><tr key={l.lead_id} className="border-t"><td className="p-3"><button className="font-medium text-left hover:underline" onClick={()=>openDetail(l)}>{l.customer_name}</button><div className="text-xs text-muted-foreground">{l.customer_type||"—"}</div></td><td className="p-3">{maps.member?.[l.owner_user_id]?.name||l.owner_user_id}<div className="text-xs text-muted-foreground">{maps.region?.[l.region_id]?.name||l.region_id}</div></td><td className="p-3">{l.converted?"Converted":label[l.interest]}</td><td className="p-3">{l.pipelines.length}</td><td className="p-3">{l.can_create&&writable?<Button size="sm" variant="outline" onClick={()=>setConvert(l)}>+ Pipeline</Button>:<Button size="sm" variant="ghost" onClick={()=>openDetail(l)}>View</Button>}</td></tr>)}{!filtered.length&&<tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No Leads in this view</td></tr>}</tbody></table></div>}
  <CreatePipelineModal open={newOpen} startLead onClose={()=>setNewOpen(false)} onSaved={refresh}/>
  {convert&&<CreatePipelineModal open initialLead={convert} onClose={()=>setConvert(null)} onSaved={()=>{setDetail(null);refresh();}}/>}
  <Dialog open={!!current&&!convert} onOpenChange={v=>{if(!v&&!busy)setDetail(null);}}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{current?.customer_name}</DialogTitle><DialogDescription>Lead · ข้อมูลลูกค้าและ Pipeline ที่เชื่อมโยง</DialogDescription></DialogHeader>{current&&<div className="space-y-3"><p className="text-sm text-muted-foreground">{current.customer_type||"—"} · {current.contact_name||"—"} · {current.contact_phone||"—"}</p><div className="flex items-center justify-between"><strong>Product Pipelines ({current.pipelines.length})</strong>{current.can_create&&writable&&<Button size="sm" onClick={()=>setConvert(current)}>+ Create Pipeline</Button>}</div>{current.pipelines.map(p=><button key={p.id} className="flex w-full justify-between rounded-lg border p-3 text-sm hover:bg-muted" onClick={()=>navigate("/opportunity/"+encodeURIComponent(p.id))}><span>{maps.category?.[p.product_category_id]?.name||p.product_category_id} · {p.id}</span><span>{p.status==="open"?maps.stage?.[p.stage_id]?.name||p.stage_id:p.status}</span></button>)}{!current.pipelines.length&&<p className="text-sm text-muted-foreground">ยังไม่มี Pipeline</p>}<label className="block text-xs font-medium">Customer Interest</label><select className={selectClass+" w-full"} disabled={!current.can_create||busy} value={editStatus} onChange={e=>setEditStatus(e.target.value)}>{Object.entries(label).map(([id,l])=><option key={id} value={id}>{l}</option>)}</select><label className="block text-xs font-medium">Remark</label><textarea className="w-full rounded-md border bg-background p-2 text-sm" rows={3} maxLength={500} disabled={!current.can_create||busy} value={remark} onChange={e=>setRemark(e.target.value)}/>{saveError&&<p role="alert" className="text-sm text-destructive">{saveError}</p>}{current.can_create&&writable&&<Button disabled={busy} onClick={save}>Save Changes</Button>}</div>}</DialogContent></Dialog>
 </section>;
}
export function LeadDashboard({region=""}){
 const {profile,maps}=useData(),navigate=useNavigate(),[month,setMonth]=useState(todayMonth());
 const {enabled,items,loading,error}=useLeads(month,region);
 if(!enabled)return null;
 const groups=new Map();for(const l of items){const g=groups.get(l.owner_user_id)||{total:0,converted:0};g.total++;g.converted+=Number(l.converted);groups.set(l.owner_user_id,g);}
 const converted=items.filter(l=>l.converted).length;
 return <section className="rounded-xl border bg-card p-4 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">New Customer Leads</h2><p className="text-xs text-muted-foreground">60 new customers / AE / month · distinct customer records</p></div><div className="flex gap-2"><Input aria-label="Lead KPI month" type="month" className="w-40" value={month} onChange={e=>setMonth(e.target.value)}/><Button variant="outline" size="sm" onClick={()=>navigate("/pipeline?stage=lead")}>View Leads</Button></div></div>{loading?<p>Loading Leads…</p>:error?<p role="alert" className="text-sm text-destructive">{error}</p>:<><div className="grid grid-cols-3 gap-2">{[["New Leads",profile?.app_role==="ae"?items.length+" / 60":items.length],["Converted",converted],["Conversion",items.length?Math.round(converted/items.length*100)+"%":"—"]].map(([k,v])=><div key={k} className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">{k}</div><div className="text-xl font-semibold">{v}</div></div>)}</div>{profile?.app_role!=="ae"&&<div className="space-y-1">{[...groups].map(([id,g])=><div key={id} className="flex items-center justify-between border-b py-1 text-sm"><span>{maps.member?.[id]?.name||id}</span><span>{g.total}/60 · {Math.round(g.total/60*100)}%</span></div>)}</div>}</>}</section>;
}
