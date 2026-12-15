// Customer-only Lead with product offerings; no commercial amounts until Pipeline creation.
import {normalizeCustomerType} from "../src/lib/pipelineValidation.js";
const BASE_LEAD_HEADERS=["lead_id","customer_name","business_id","customer_type","sales_channel","partner_name","contact_name","contact_phone","customer_location_text","remark","owner_user_id","region_id","interest","created_by_user_id","created_at","updated_at","offers_json"];
export const LEAD_TRASH_HEADERS=["deleted_at","deleted_by_user_id","delete_reason"];
export const LEAD_HEADERS=[...BASE_LEAD_HEADERS,...LEAD_TRASH_HEADERS];
const DB="B2B_GEO_Pipeline_DB.xlsx", TAB="Customer_Leads";
const str=v=>String(v??"").trim();
const uuidPattern="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const leadIdPattern=new RegExp("^LD-"+uuidPattern+"$","i");
const linkPattern=new RegExp("^LEAD-(LD-"+uuidPattern+")-("+uuidPattern+")$","i");
export const leadFromRequest=id=>str(id).match(linkPattern)?.[1]||"";
const norm=v=>str(v).normalize("NFKC").toLowerCase().replace(/[\s.,()\-]/g,"");
const interests=["follow_up","interested","not_interested"];
const matchesCustomer=(a,b)=>{const x=str(a.business_id),y=str(b.business_id);return x&&y?x===y:!!norm(a.customer_name)&&norm(a.customer_name)===norm(b.customer_name);};
const active=r=>!str(r.active)||/^(yes|true|1)$/i.test(str(r.active));
const monthOf=v=>{const ms=Date.parse(v);return Number.isFinite(ms)?new Date(ms+25200000).toISOString().slice(0,7):"";};
export function createLeadService({store,rows,findUser,scopeFn,now,HttpError,activeSalesChannelOptions,auditRecycle}){
 const fail=(status,message)=>{throw new HttpError(status,message);};
 const table=()=>{const t=store.table(DB,TAB);if(!t||!BASE_LEAD_HEADERS.every(h=>t.headers.includes(h)))fail(503,"Customer_Leads schema unavailable; contact Admin");return t;};
 const deleted=l=>!!str(l.deleted_at);
 const trashReady=t=>LEAD_TRASH_HEADERS.every(h=>t.headers.includes(h));
 const requireTrash=()=>{const t=table();if(!trashReady(t))fail(503,"Lead trash schema unavailable; run prepareGeoCustomerLeads in Apps Script");return t;};
 const allowed=a=>["ae","sm","management","admin"].includes(a.role);
 const writable=a=>allowed(a)&&a.real?.id===a.id;
 const canSee=(a,l)=>allowed(a)&&(a.role==="ae"?a.id===l.owner_user_id:scopeFn(a)(l));
 const text=(v,n,label,required=false)=>{const x=str(v);if((required&&!x)||x.length>n)fail(400,label+" is invalid");return x;};
 const offerIdPattern=new RegExp("^"+uuidPattern+"$","i");
 function storedOffers(l){
   if(!str(l.offers_json))return [];
   try{const x=JSON.parse(l.offers_json);if(!Array.isArray(x))throw Error("invalid");return x;}catch{fail(503,"Invalid stored Lead offerings; contact Admin");}
 }
 const requestFor=(l,o)=>"LEAD-"+l.lead_id+"-"+o.offer_id;
 function cleanOffers(input,previous=[],l=null,ps=[]){
   if(!Array.isArray(input)||input.length<1||input.length>20)fail(400,"Add 1–20 products");
   const seen=new Set();
   const cleaned=input.map(o=>{
     const id=str(o?.offer_id),category=text(o?.product_category_id,80,"Product category",true),description=text(o?.product_details,2000,"Product description"),interest=str(o?.interest);
     if(!offerIdPattern.test(id)||seen.has(id.toLowerCase())||!interests.includes(interest))fail(400,"Select one of the three product statuses");
     seen.add(id.toLowerCase());
     const old=previous.find(p=>p.offer_id===id);
     if((!old||old.product_category_id!==category)&&!rows("product_categories").some(c=>c.category_id===category&&active(c)))fail(400,"Select an active Product Category");
     return {offer_id:id,product_category_id:category,product_details:description,interest};
   });
   for(const old of previous){
     if(l&&ps.some(p=>p.client_request_id===requestFor(l,old))){
       const next=cleaned.find(o=>o.offer_id===old.offer_id);
       if(!next||JSON.stringify(next)!==JSON.stringify(old))fail(409,"A product with a linked Pipeline cannot be changed or removed");
     }
   }
   const serialized=JSON.stringify(cleaned);
   if(serialized.length>45000)fail(400,"Product descriptions exceed the Lead storage limit");
   return serialized;
 }
 function indexLinks(a,ps){
   const byRequest=new Map(),byLead=new Map(),visibleRequests=new Set(),scope=scopeFn(a);
   for(const p of ps){const id=leadFromRequest(p.client_request_id);if(!id)continue;const key=p.client_request_id;if(!byRequest.has(key))byRequest.set(key,p);if(!str(p.deleted_at)&&scope(p)){const group=byLead.get(id)||[];group.push({id:p.opportunity_id,product_category_id:p.product_category_id,stage_id:p.stage_id,status:str(p.status).toLowerCase()});byLead.set(id,group);if(byRequest.get(key)===p)visibleRequests.add(key);}}
   return {byRequest,byLead,visibleRequests};
 }
 function project(a,l,ps,index=indexLinks(a,ps)){
   const visible=index.byLead.get(l.lead_id)||[];
   const {offers_json,interest:legacyInterest,...customer}=l;
   const offers=storedOffers(l).map(o=>{
     const key=requestFor(l,o),p=index.byRequest.get(key);
     const visiblePipeline=p&&index.visibleRequests.has(key);
     return {...o,linked:!!p,pipeline_id:visiblePipeline?p.opportunity_id:"",pipeline_stage_id:visiblePipeline?p.stage_id:"",pipeline_status:visiblePipeline?str(p.status).toLowerCase():""};
   });
   return {...customer,offers,pipelines:visible,converted:visible.length>0,can_create:!deleted(l)&&writable(a)&&canSee(a,l),can_delete:!deleted(l)&&writable(a)&&canSee(a,l)&&trashReady(table())&&!offers.some(o=>o.linked)&&!ps.some(p=>leadFromRequest(p.client_request_id)===l.lead_id)};
 }
 function list(a,q={}){
   if(!allowed(a))fail(403,"Lead access denied");
   const month=str(q.month),region=str(q.region);
   if(month&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail(400,"Invalid month");
   const visible=table().rows.filter(l=>!deleted(l)&&canSee(a,l)&&(!month||monthOf(l.created_at)===month)&&(!region||l.region_id===region));
   if(!visible.length)return {items:[]};
   const ps=rows("opportunities"),index=indexLinks(a,ps);
   return {items:visible.map(l=>project(a,l,ps,index)).sort((a,b)=>str(b.created_at).localeCompare(str(a.created_at)))};
 }
 function create(a,input={}){
   if(!writable(a))fail(403,"Lead write access denied");
   const id=str(input.lead_id);if(!leadIdPattern.test(id))fail(400,"Invalid Lead ID");
   const owner=str(input.owner_user_id),region=str(input.region_id),member=findUser(owner);
   if(!member||member.role!=="ae"||!member.region_ids.includes(region)||!rows("regions").some(r=>r.region_id===region&&active(r)))fail(400,"Select an authorized Region and AE");
   const stamp=now();
   const l={lead_id:id,customer_name:text(input.customer_name,200,"Customer name",true),business_id:text(input.business_id,40,"Business ID"),customer_type:normalizeCustomerType(text(input.customer_type,50,"Customer type",true)),sales_channel:text(input.sales_channel,80,"Sales channel",true),partner_name:["Premium Partner","Retail Partner"].includes(str(input.sales_channel))?text(input.partner_name,200,"Partner"):"",contact_name:text(input.contact_name,120,"Contact"),contact_phone:text(input.contact_phone,40,"Phone"),customer_location_text:text(input.customer_location_text,200,"Province"),remark:text(input.remark,500,"Remark"),owner_user_id:owner,region_id:region,interest:"",created_by_user_id:a.real.id,created_at:stamp,updated_at:stamp,offers_json:cleanOffers(input.offers)};
   if(l.business_id&&!/^\d+$/.test(l.business_id))fail(400,"Business ID must contain digits only");
   if(!l.customer_type)fail(400,"Select a valid Customer Type");
   if(!activeSalesChannelOptions().some(x=>x.value===l.sales_channel))fail(400,"Select an active Sales Channel");
   if(!canSee(a,l))fail(403,"Lead outside scope");
   const t=table(),ps=rows("opportunities"),prior=t.rows.find(r=>r.lead_id===id);
   if(prior){if(deleted(prior))fail(409,"Lead is in Recycle Bin; restore it instead");if(!canSee(a,prior)||prior.created_by_user_id!==a.real.id||LEAD_HEADERS.filter(h=>!["created_at","updated_at"].includes(h)).some(h=>str(prior[h])!==str(l[h])))fail(409,"Lead request ID already used");return project(a,prior,ps);}
   if(t.rows.some(r=>!deleted(r)&&matchesCustomer(r,l))||ps.some(r=>!str(r.deleted_at)&&matchesCustomer(r,l)))fail(409,"Customer already exists or matches an existing record. Search your Pipeline / Lead or contact your SM.");
   t.rows.push(l);store.touch(DB,TAB);return project(a,l,ps);
 }
 function update(a,id,input={}){
   if(!writable(a))fail(403,"Lead write access denied");
   const t=table(),l=t.rows.find(r=>r.lead_id===id);
   if(!l||!canSee(a,l))fail(404,"Lead not found");
   if(deleted(l))fail(409,"Lead is in Recycle Bin; restore before editing");
   if(str(input.expected_updated_at)!==str(l.updated_at))fail(409,"Lead changed. Refresh before editing.");
   const ps=rows("opportunities");
   const offers=cleanOffers(input.offers,storedOffers(l),l,ps);
   const remark=text(input.remark,500,"Remark");
   l.offers_json=offers;l.remark=remark;l.updated_at=now();store.touch(DB,TAB);return project(a,l,ps);
 }
 function validateConversion(a,input){
   const request=str(input.client_request_id);if(!request.startsWith("LEAD-"))return;
   const id=leadFromRequest(request);if(!id||!writable(a))fail(403,"Invalid Lead conversion");
   const l=table().rows.find(r=>r.lead_id===id);
   if(!l||!canSee(a,l)||deleted(l))fail(403,"Lead not available");
   if(str(input.owner_id)!==l.owner_user_id||str(input.region_id)!==l.region_id||str(input.customer_name)!==str(l.customer_name)||str(input.business_id)!==str(l.business_id))fail(400,"Pipeline must retain Lead customer, owner and region");
   if(str(input.stage_id)!=="STG001")fail(400,"New Lead Pipeline must start at Stage 1");
   const offer=storedOffers(l).find(o=>requestFor(l,o)===request);
   if(!offer||offer.interest!=="interested")fail(400,"Select an Interested product to create a Pipeline");
   if(str(input.product_category_id)!==offer.product_category_id||str(input.product_details)!==offer.product_details)fail(400,"Pipeline must retain the selected product");
   const prior=rows("opportunities").find(p=>p.client_request_id===request);
   if(prior&&str(prior.deleted_at))fail(409,"Pipeline is in Recycle Bin; restore it instead");
 }
 function listTrash(a){
   if(!allowed(a))fail(403,"Lead access denied");
   return {items:requireTrash().rows.filter(l=>deleted(l)&&canSee(a,l)).map(l=>({lead_id:l.lead_id,customer_name:l.customer_name,owner_user_id:l.owner_user_id,region_id:l.region_id,updated_at:l.updated_at,deleted_at:l.deleted_at,deleted_by_user_id:l.deleted_by_user_id,delete_reason:l.delete_reason,can_restore:writable(a)})).sort((a,b)=>str(b.deleted_at).localeCompare(str(a.deleted_at)))};
 }
 function recycle(a,id,input={},restore=false){
   if(!writable(a))fail(403,"Lead write access denied");
   const t=requireTrash(),l=t.rows.find(r=>r.lead_id===id);
   if(!l||!canSee(a,l))fail(404,"Lead not found");
   if(deleted(l)!==restore)fail(409,restore?"Lead is not in Recycle Bin":"Lead already deleted");
   const reason=text(input.reason,500,"Reason",true);
   if(reason.length<3)fail(400,"Reason must be 3–500 characters");
   if(typeof input.expected_updated_at!=="string")fail(428,"Lead revision required");
   if(input.expected_updated_at!==str(l.updated_at))fail(409,"Lead changed. Refresh before retrying.");
   const ps=rows("opportunities");
   if(!restore&&ps.some(p=>leadFromRequest(p.client_request_id)===id))fail(409,"Lead has a linked Pipeline (including Recycle Bin); cannot delete");
   if(restore&&(t.rows.some(r=>r.lead_id!==id&&!deleted(r)&&matchesCustomer(r,l))||ps.some(p=>!str(p.deleted_at)&&matchesCustomer(p,l))))fail(409,"Customer already exists in active Lead or Pipeline; resolve the duplicate before restoring");
   if(typeof auditRecycle!=="function")fail(503,"Lead audit unavailable");
   const stamp=now(),old=Date.parse(l.updated_at),next=Date.parse(stamp);
   const revision=Number.isFinite(old)&&Number.isFinite(next)&&next<=old?new Date(old+1).toISOString():stamp;
   const fields=restore?{deleted_at:"",deleted_by_user_id:"",delete_reason:""}:{deleted_at:stamp,deleted_by_user_id:a.real.id,delete_reason:reason};
   // Audit contains only action/ reason, not customer contact information.
   auditRecycle(a,id,restore,reason);
   Object.assign(l,fields,{updated_at:revision});store.touch(DB,TAB);
   return {ok:true,lead_id:id,restored:restore};
 }
 return {list,create,update,validateConversion,listTrash,recycle};
}
