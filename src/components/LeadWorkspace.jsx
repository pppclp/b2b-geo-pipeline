import React,{useState,useEffect,useRef} from "react";
import {useAuth} from "@/lib/AuthContext";
import {useData} from "@/lib/dataContext";
import {db} from "@/api/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import CreatePipelineModal from "@/components/CreatePipelineModal";
import LeadProductEditor,{interestLabels,blankOffer,validOffers} from "@/components/LeadProductEditor";
import {useNavigate} from "react-router-dom";
import {actionableErrorMessage} from "@/lib/actionFeedback";
import {selectAuthorizedRegions} from "@/lib/aeProvinceCoverage";
const todayMonth=()=>new Date(Date.now()+25200000).toISOString().slice(0,7);
const localMonth=v=>{const ms=Date.parse(v);return Number.isFinite(ms)?new Date(ms+25200000).toISOString().slice(0,7):"";};
const selectClass="h-9 rounded-md border border-input bg-background px-2 text-sm";
export function useLeadEnabled(){const {user}=useAuth();return !!user?.capabilities?.includes("customer_lead_v2");}
function useLeads(month,region,revision=0){
 const enabled=useLeadEnabled(),{profile}=useData(),{user}=useAuth();
 const key=JSON.stringify([user?.id,profile?.id,profile?.isDemo,month,region,revision]);
 const [state,setState]=useState({key:"",items:[],loading:true,error:""});
 useEffect(()=>{let alive=true;if(!enabled)return;setState({key,items:[],loading:true,error:""});db.leads.list({month,region}).then(r=>{if(alive)setState({key,items:r.items||[],loading:false,error:""});}).catch(e=>{if(alive)setState({key,items:[],loading:false,error:actionableErrorMessage(e,"load")});});return()=>{alive=false;};},[key,enabled]);
 return {enabled,...(state.key===key?state:{items:[],loading:true,error:""})};
}
const payloadOffers=items=>items.map(({offer_id,product_category_id,product_details,interest})=>({offer_id,product_category_id,product_details,interest}));
const eligible=o=>o.interest==="interested"&&!o.linked;
export default function LeadWorkspace({search="",onSearch,region="",onRegion,externalRevision=0}){
 const {maps,master,profile}=useData(),navigate=useNavigate();
 const [month,setMonth]=useState(""),[revision,setRevision]=useState(0),[status,setStatus]=useState("all"),[detail,setDetail]=useState(null),[draft,setDraft]=useState([]),[remark,setRemark]=useState(""),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[saveError,setSaveError]=useState(""),[queue,setQueue]=useState([]);
 const savedRef=useRef(false);
 // Fetch only when this workspace is mounted; filter the authorized result locally.
 const {enabled,items,loading,error}=useLeads("","",JSON.stringify([externalRevision,revision]));
 const writable=!profile?.isDemo&&["ae","sm","management","admin"].includes(profile?.app_role);
 const regions=selectAuthorizedRegions(master?.Region||[],profile);
 const categories=(master?.ProductCategory||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));
 const refresh=()=>setRevision(n=>n+1);
 const filtered=items.filter(l=>(!region||l.region_id===region)&&(!month||String(l.created_at||"")&&localMonth(l.created_at)===month)&&(status==="all"||(status==="converted"?l.converted:status==="unconverted"?!l.converted:l.offers.some(o=>o.interest===status&&!o.linked)))&&[l.customer_name,l.business_id].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase())));
 const openDetail=l=>{setDetail(l);setDraft(l.offers.length?l.offers:[blankOffer()]);setRemark(l.remark||"");setSelected([]);setSaveError("");};
 const dirty=detail&&(JSON.stringify(payloadOffers(draft))!==JSON.stringify(payloadOffers(detail.offers))||remark!==(detail.remark||""));
 const canEdit=!!detail?.can_create&&writable;
 const change=items=>{setDraft(items);setSelected([]);};
 const save=async()=>{if(busy||!canEdit||!validOffers(draft))return;setBusy(true);setSaveError("");try{const saved=await db.leads.update(detail.lead_id,{offers:payloadOffers(draft),remark,expected_updated_at:detail.updated_at});setDetail(saved);setDraft(saved.offers);setRemark(saved.remark||"");setSelected([]);refresh();}catch(e){setSaveError(actionableErrorMessage(e));}finally{setBusy(false);}};
 const closeConversion=()=>{if(savedRef.current){savedRef.current=false;setQueue(q=>q.slice(1));if(queue.length===1){setDetail(null);setSelected([]);refresh();}}else{setQueue([]);setDetail(null);setSelected([]);refresh();}};
 const closeDetail=()=>{if(!busy&&(!dirty||window.confirm("Discard unsaved Lead changes?")))setDetail(null);};
 if(!enabled)return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"><strong>Lead ยังไม่พร้อมใช้งาน</strong><p>Apps Script ที่เว็บไซต์เชื่อมต่ออยู่ยังไม่แจ้งว่ารองรับ Lead V2 กรุณาตรวจ Deployment ของ Backend แล้วเข้าเว็บไซต์ใหม่ ข้อมูล Pipeline เดิมยังใช้งานได้</p><Button type="button" size="sm" variant="outline" className="mt-2" onClick={()=>window.location.reload()}>ตรวจสอบอีกครั้ง</Button></div>;
 return <section className="space-y-3">
 <div className="flex flex-wrap items-end gap-2"><Input className="w-56" placeholder="Search customer" value={search} onChange={e=>onSearch?.(e.target.value)}/><select aria-label="Product interest" className={selectClass} value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All Interest</option>{Object.entries(interestLabels).map(([id,l])=><option key={id} value={id}>{l}</option>)}</select><Input aria-label="Lead created month" className="w-40" type="month" value={month} onChange={e=>setMonth(e.target.value)}/>{regions.length>1&&<select aria-label="Region" className={selectClass} value={region} onChange={e=>onRegion?.(e.target.value)}><option value="">All Regions</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>}</div>
 {loading?<p className="text-sm text-muted-foreground">Loading Leads…</p>:error?<div role="alert" className="flex items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={refresh}>Retry</Button></div>:<div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[660px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr>{["Customer","AE / Region","Offered Products","Pipelines","Action"].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{filtered.map(l=><tr key={l.lead_id} className="border-t"><td className="p-3"><button className="font-medium text-left hover:underline" onClick={()=>openDetail(l)}>{l.customer_name}</button><div className="text-xs text-muted-foreground">{l.customer_type||"—"}</div></td><td className="p-3">{maps.member?.[l.owner_user_id]?.name||l.owner_user_id}<div className="text-xs text-muted-foreground">{maps.region?.[l.region_id]?.name||l.region_id}</div></td><td className="p-3"><div className="space-y-1">{l.offers.length?l.offers.map(o=><div key={o.offer_id} className="flex flex-wrap items-center gap-x-2 text-xs"><span className="font-medium">{maps.category?.[o.product_category_id]?.name||o.product_category_id}</span><span className={o.linked?"text-muted-foreground":o.interest==="interested"?"text-emerald-700":o.interest==="follow_up"?"text-amber-700":"text-muted-foreground"}>{o.linked?"Pipeline created":interestLabels[o.interest]}</span></div>):<span className="text-xs text-muted-foreground">ยังไม่มี Product</span>}</div></td><td className="p-3">{l.pipelines.length}</td><td className="p-3"><Button size="sm" variant="outline" onClick={()=>openDetail(l)}>View / Select Product</Button></td></tr>)}{!filtered.length&&<tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No Leads in this view</td></tr>}</tbody></table></div>}
 {queue.length>0&&detail&&<CreatePipelineModal key={queue[0].offer_id} open initialLead={detail} initialOffer={queue[0]} onClose={closeConversion} onSaved={()=>{savedRef.current=true;}}/>}
 <Dialog open={!!detail&&!queue.length} onOpenChange={v=>{if(!v)closeDetail();}}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{detail?.customer_name}</DialogTitle><DialogDescription>Lead · เลือก Product ที่สนใจเพื่อสร้าง Stage 1 Pipeline</DialogDescription></DialogHeader>
 {detail&&<div className="space-y-3"><p className="text-sm text-muted-foreground">{detail.customer_type||"—"} · {detail.contact_name||"—"} · {detail.contact_phone||"—"}</p>
 {!detail.offers.length&&<p className="text-xs text-muted-foreground">Lead จากเวอร์ชันเดิม · เพิ่มผลิตภัณฑ์ที่เสนอจริงก่อนสร้าง Pipeline ใหม่</p>}
 <LeadProductEditor items={draft} onChange={change} categories={categories} disabled={!canEdit||busy}/>
 <label className="block text-xs font-medium">Remark</label><textarea className="w-full rounded-md border bg-background p-2 text-sm" rows={2} maxLength={500} disabled={!canEdit||busy} value={remark} onChange={e=>setRemark(e.target.value)}/>
 {saveError&&<p role="alert" className="text-sm text-destructive">{saveError}</p>}
 {canEdit&&dirty&&<Button disabled={busy||!validOffers(draft)} onClick={save}>Save Changes</Button>}
 <div className="border-t pt-3 space-y-2"><strong>เลือกผลิตภัณฑ์เพื่อสร้าง Pipeline</strong>
 {detail.offers.map(o=><div key={o.offer_id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"><input type="checkbox" aria-label={"Select "+(maps.category?.[o.product_category_id]?.name||o.product_category_id)} disabled={!canEdit||dirty||busy||!eligible(o)} checked={selected.includes(o.offer_id)} onChange={e=>setSelected(old=>e.target.checked?[...old,o.offer_id]:old.filter(x=>x!==o.offer_id))}/><span className="flex-1">{maps.category?.[o.product_category_id]?.name||o.product_category_id} · {interestLabels[o.interest]}</span>{o.linked&&<span className="text-xs text-muted-foreground">Pipeline created</span>}</div>)}
 {canEdit&&<Button disabled={dirty||busy||!selected.length} onClick={()=>{savedRef.current=false;setQueue(detail.offers.filter(o=>selected.includes(o.offer_id)&&eligible(o)));}}>Create Pipeline ({selected.length})</Button>}
 {dirty&&<p className="text-xs text-muted-foreground">บันทึกการแก้ไข Product ก่อนเลือกสร้าง Pipeline</p>}</div>
 <div className="border-t pt-3 space-y-2"><strong>Product Pipelines ({detail.pipelines.length})</strong>{detail.pipelines.map(p=><button key={p.id} className="flex w-full justify-between rounded-lg border p-2 text-sm hover:bg-muted" onClick={()=>navigate("/opportunity/"+encodeURIComponent(p.id))}><span>{maps.category?.[p.product_category_id]?.name||p.product_category_id} · {p.id}</span><span>{p.status==="open"?maps.stage?.[p.stage_id]?.name||p.stage_id:p.status}</span></button>)}</div></div>}</DialogContent></Dialog>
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
