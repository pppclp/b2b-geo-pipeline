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
import {payloadOffers,prepareLeadConversion} from "@/lib/leadConversion";
const todayMonth=()=>new Date(Date.now()+25200000).toISOString().slice(0,7);
const localMonth=v=>{const ms=Date.parse(v);return Number.isFinite(ms)?new Date(ms+25200000).toISOString().slice(0,7):"";};
const selectClass="h-9 rounded-md border border-input bg-background px-2 text-sm";
export function useLeadEnabled(){const {user}=useAuth();return !!user?.capabilities?.includes("customer_lead_v2");}
export function useLeads(month,region,revision=0){
 const enabled=useLeadEnabled(),{profile,startupLeads,invalidateStartupLeads}=useData(),{user}=useAuth();
 const key=JSON.stringify([user?.id,profile?.id,profile?.isDemo,month,region,revision]);
 const [state,setState]=useState({key:"",items:[],loading:true,error:""});
 const seed=enabled&&revision===0&&startupLeads?.scope===JSON.stringify([user?.id,profile?.isDemo?profile.id:""])?startupLeads:null;
 const seedItems=seed?.items.filter(l=>(!month||localMonth(l.created_at)===month)&&(!region||l.region_id===region));
 useEffect(()=>{let alive=true;if(!enabled||seed)return;setState({key,items:[],loading:true,error:""});db.leads.list({month,region}).then(r=>{if(!Array.isArray(r?.items))throw new Error("Invalid Lead response");if(alive)setState({key,items:r.items,loading:false,error:""});}).catch(e=>{if(alive)setState({key,items:[],loading:false,error:["REQUIRED_SHEET_MISSING","SCHEMA_MISMATCH"].includes(e?.code)?"Customer_Leads ยังไม่พร้อม กรุณาตรวจสอบชีตและหัวคอลัมน์ในฐานข้อมูล หรือ Run prepareGeoCustomerLeads ใน Apps Script":actionableErrorMessage(e,"load")+(e?.errorId?" · Ref: "+e.errorId:"")});});return()=>{alive=false;};},[key,enabled,seed]);
 useEffect(()=>{if(revision!==0&&startupLeads)invalidateStartupLeads();},[revision,startupLeads]);
 return {enabled,...(seed?{items:seedItems,loading:false,error:""}:state.key===key?state:{items:[],loading:true,error:""})};
}
export default function LeadWorkspace({search="",onSearch,region="",onRegion,month="",onMonth,status="all",onStatus,leadData,filtered,refresh}){
 const {maps,master,profile,invalidateStartupLeads}=useData(),navigate=useNavigate();
 const {user}=useAuth(),trashEnabled=!!user?.capabilities?.includes("customer_lead_trash_v1");
 const [deleting,setDeleting]=useState(false),[deleteReason,setDeleteReason]=useState("");
 const [detail,setDetail]=useState(null),[draft,setDraft]=useState([]),[remark,setRemark]=useState(""),[busy,setBusy]=useState(false),[saveError,setSaveError]=useState(""),[conversion,setConversion]=useState(null);
 const savedRef=useRef(false);
 const {enabled,items,loading,error}=leadData;
 const writable=!profile?.isDemo&&["ae","sm","management","admin"].includes(profile?.app_role);
 const regions=selectAuthorizedRegions(master?.Region||[],profile);
 const categories=(master?.ProductCategory||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));

 const openDetail=l=>{setDeleting(false);setDeleteReason("");setDetail(l);setDraft(l.offers.length?l.offers:[blankOffer()]);setRemark(l.remark||"");setSaveError("");};
 const dirty=detail&&(JSON.stringify(payloadOffers(draft))!==JSON.stringify(payloadOffers(detail.offers))||remark!==(detail.remark||""));
 const canEdit=!!detail?.can_create&&writable;
 const change=items=>{setDraft(items);setSaveError("");};
 const save=async()=>{if(busy||!canEdit||!validOffers(draft))return;setBusy(true);setSaveError("");try{const saved=await db.leads.update(detail.lead_id,{offers:payloadOffers(draft),remark,expected_updated_at:detail.updated_at});setDetail(saved);setDraft(saved.offers);setRemark(saved.remark||"");refresh();}catch(e){setSaveError(actionableErrorMessage(e));}finally{setBusy(false);}};
 const startConversion=async offerId=>{
   if(busy||!canEdit)return;
   setBusy(true);setSaveError("");
   try{
     const plan=prepareLeadConversion(detail,draft,remark,offerId);
     const saved=plan.needsSave?await db.leads.update(detail.lead_id,{offers:plan.offers,remark,expected_updated_at:detail.updated_at}):detail;
     const offer=saved.offers.find(o=>o.offer_id===offerId);
     if(!offer||offer.linked||offer.interest!=="interested")throw new Error("Product is no longer available. Refresh Lead data.");
     setDetail(saved);setDraft(saved.offers);setRemark(saved.remark||"");
     savedRef.current=false;setConversion(offer);
     if(plan.needsSave)refresh();
   }catch(e){setSaveError(actionableErrorMessage(e));}finally{setBusy(false);}
 };
 const closeConversion=()=>{setConversion(null);if(savedRef.current){savedRef.current=false;setDetail(null);refresh();}};
 const removeLead=async()=>{if(busy||!detail?.can_delete||!writable||deleteReason.trim().length<3||deleteReason.trim().length>500)return;setBusy(true);setSaveError("");try{await db.leadTrash.delete(detail.lead_id,deleteReason.trim(),detail.updated_at);setDetail(null);setDeleting(false);invalidateStartupLeads();refresh();}catch(e){setSaveError(actionableErrorMessage(e));}finally{setBusy(false);}};
 const closeDetail=()=>{if(!busy&&(!dirty||window.confirm("Discard unsaved Lead changes?")))setDetail(null);};
 if(!enabled)return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"><strong>Lead ยังไม่พร้อมใช้งาน</strong><p>Apps Script ที่เว็บไซต์เชื่อมต่ออยู่ยังไม่แจ้งว่ารองรับ Lead V2 กรุณาตรวจ Deployment ของ Backend แล้วเข้าเว็บไซต์ใหม่ ข้อมูล Pipeline เดิมยังใช้งานได้</p><Button type="button" size="sm" variant="outline" className="mt-2" onClick={()=>window.location.reload()}>ตรวจสอบอีกครั้ง</Button></div>;
 return <section className="space-y-3">
 <div className="flex flex-wrap items-end gap-2"><Input className="w-56" placeholder="Search customer" value={search} onChange={e=>onSearch?.(e.target.value)}/><select aria-label="Product interest" className={selectClass} value={status} onChange={e=>onStatus(e.target.value)}><option value="all">All Interest</option>{Object.entries(interestLabels).map(([id,l])=><option key={id} value={id}>{l}</option>)}</select><Input aria-label="Lead created month" className="w-40" type="month" value={month} onChange={e=>onMonth(e.target.value)}/>{regions.length>1&&<select aria-label="Region" className={selectClass} value={region} onChange={e=>onRegion?.(e.target.value)}><option value="">All Regions</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>}</div>
 {loading?<p className="text-sm text-muted-foreground">Loading Leads…</p>:error?<div role="alert" className="flex items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={refresh}>Retry</Button></div>:<div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[660px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr>{["Customer","AE / Region","Offered Products","Pipelines","Action"].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{filtered.map(l=><tr key={l.lead_id} className="border-t"><td className="p-3"><button className="font-medium text-left hover:underline" onClick={()=>openDetail(l)}>{l.customer_name}</button><div className="text-xs text-muted-foreground">{l.customer_type||"—"}</div></td><td className="p-3">{maps.member?.[l.owner_user_id]?.name||l.owner_user_id}<div className="text-xs text-muted-foreground">{maps.region?.[l.region_id]?.name||l.region_id}</div></td><td className="p-3"><div className="space-y-1">{l.offers.length?l.offers.map(o=><div key={o.offer_id} className="flex flex-wrap items-center gap-x-2 text-xs"><span className="font-medium">{maps.category?.[o.product_category_id]?.name||o.product_category_id}</span><span className={o.linked?"text-muted-foreground":o.interest==="interested"?"text-emerald-700":o.interest==="follow_up"?"text-amber-700":"text-muted-foreground"}>{o.linked?"Pipeline created":interestLabels[o.interest]}</span></div>):<span className="text-xs text-muted-foreground">ยังไม่มี Product</span>}</div></td><td className="p-3">{l.pipelines.length}</td><td className="p-3"><Button size="sm" variant="outline" onClick={()=>openDetail(l)}>View / Edit</Button></td></tr>)}{!filtered.length&&<tr><td colSpan={5} className="p-6 text-center text-muted-foreground">{items.length===0?"ยังไม่มี Lead · กด + Create เพื่อบันทึกลูกค้ารายแรก":"ไม่พบ Lead ที่ตรงกับตัวกรอง"}</td></tr>}</tbody></table></div>}
 {conversion&&detail&&<CreatePipelineModal key={conversion.offer_id} open initialLead={detail} initialOffer={conversion} onClose={closeConversion} onSaved={()=>{savedRef.current=true;}}/>}
 <Dialog open={!!detail&&!conversion} onOpenChange={v=>{if(!v)closeDetail();}}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{detail?.customer_name}</DialogTitle><DialogDescription>Lead · กด Create Pipeline จากผลิตภัณฑ์ที่ต้องการ</DialogDescription></DialogHeader>
 {detail&&<div className="space-y-3"><p className="text-sm text-muted-foreground">{detail.customer_type||"—"} · {detail.contact_name||"—"} · {detail.contact_phone||"—"}</p>
 {!detail.offers.length&&<p className="text-xs text-muted-foreground">Lead จากเวอร์ชันเดิม · เพิ่มผลิตภัณฑ์ที่เสนอจริงก่อนสร้าง Pipeline ใหม่</p>}
 <LeadProductEditor items={draft} onChange={change} categories={categories} disabled={!canEdit||busy} onConvert={canEdit?startConversion:undefined} onOpenPipeline={id=>navigate("/opportunity/"+encodeURIComponent(id))}/>
 <label className="block text-xs font-medium">Remark</label><textarea className="w-full rounded-md border bg-background p-2 text-sm" rows={2} maxLength={500} disabled={!canEdit||busy} value={remark} onChange={e=>setRemark(e.target.value)}/>
 {saveError&&<p role="alert" className="text-sm text-destructive">{saveError}</p>}
 <div className="flex flex-wrap justify-between gap-2 border-t pt-3">
 {trashEnabled&&canEdit&&detail.can_delete&&<Button type="button" variant="outline" className="text-destructive" disabled={busy} onClick={()=>{setDeleting(true);setSaveError("");}}>ลบ Lead</Button>}
 {trashEnabled&&canEdit&&!detail.can_delete&&detail.offers.some(o=>o.linked)&&<p className="text-xs text-muted-foreground">Lead ที่มี Pipeline เชื่อมโยงแล้วไม่สามารถลบได้</p>}
 {canEdit&&dirty&&!deleting&&<Button disabled={busy||!validOffers(draft)} onClick={save}>Save Changes</Button>}
 </div>
 {deleting&&<div className="rounded-lg border border-destructive/40 p-3 space-y-2"><p className="text-sm font-medium">ยืนยันการลบ Lead</p><p className="text-xs text-muted-foreground">ย้ายเข้าถังขยะและไม่นับใน KPI การแก้ไขที่ยังไม่บันทึกจะไม่ถูกบันทึก</p><label htmlFor="lead-delete-reason" className="text-sm">เหตุผลในการลบ *</label><textarea id="lead-delete-reason" rows={3} maxLength={500} className="block w-full rounded-md border p-2 text-sm leading-normal" value={deleteReason} onChange={e=>setDeleteReason(e.target.value)} disabled={busy} placeholder="เช่น สร้าง Lead ซ้ำ"/><div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setDeleting(false)}>ยกเลิก</Button><Button variant="destructive" disabled={busy||deleteReason.trim().length<3} onClick={removeLead}>{busy?"กำลังลบ…":"ยืนยันการลบ"}</Button></div></div>}
</div>}</DialogContent></Dialog>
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
