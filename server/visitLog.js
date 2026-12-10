// Dedicated visit activity, intentionally outside the commercial Pipeline lifecycle.
export const VISIT_HEADERS = ["visit_id","visit_date","customer_name","business_id","product_category_id","owner_user_id","region_id","result","reason","follow_up_date","note","opportunity_id","created_by_user_id","created_at"];
export const VISIT_RESULTS = ["interested","not_interested","follow_up","unable_to_contact"];
const DB = "B2B_GEO_Pipeline_DB.xlsx";
const TAB = "Visit_Logs";
const str = v => String(v ?? "").trim();
const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10) === v;
const deleted = p => !!str(p?.deleted_at);
export function createVisitService({store,rows,findUser,scopeFn,now,HttpError}) {
  const fail = (status,message) => {throw new HttpError(status,message);};
  const table = () => {
    const t=store.table(DB,TAB);
    if(!t || !VISIT_HEADERS.every(h=>t.headers.includes(h))) fail(503,"Visit_Logs schema unavailable; contact Admin");
    return t;
  };
  const roleOk = a => ["ae","sm","management","admin"].includes(a.role);
  const canSee = (a,v) => roleOk(a) && (a.role==="ae" ? v.owner_user_id===a.id : scopeFn(a)(v));
  const canWrite = a => roleOk(a) && a.real?.id===a.id;
  const pipelineVisible = (a,p) => p && !deleted(p) && scopeFn(a)(p);
  const matches = (v,p) => p && p.owner_user_id===v.owner_user_id && p.region_id===v.region_id;
  const text = (v,n,label,required=false) => {const x=str(v);if((required&&!x)||x.length>n)fail(400,label+" is invalid");return x;};
  const conversionId = v => "VISIT-"+v.visit_id;
  const originating = (v,ps) => ps.find(p=>p.client_request_id===conversionId(v));
  function project(a,v,ps) {
    const origin=originating(v,ps);
    const linked=v.opportunity_id?ps.find(p=>p.opportunity_id===v.opportunity_id):origin;
    const visible=pipelineVisible(a,linked);
    return {...v,opportunity_id:visible?linked.opportunity_id:"",converted:!!origin&&!!visible,converted_won:!!origin&&!!visible&&String(origin.status).toLowerCase()==="won",has_pipeline:!!linked,can_convert:canWrite(a)&&canSee(a,v)&&v.result==="interested"&&!v.opportunity_id&&!origin};
  }
  function list(a,query={}) {
    if(!roleOk(a))fail(403,"Visit access denied");
    const month=str(query.month), region=str(query.region);
    if(month&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail(400,"Invalid visit month");
    const ps=rows("opportunities");
    return {items:table().rows.filter(v=>canSee(a,v)&&(!month||str(v.visit_date).slice(0,7)===month)&&(!region||v.region_id===region)).map(v=>project(a,v,ps)).sort((a,b)=>str(b.visit_date).localeCompare(str(a.visit_date))||str(b.created_at).localeCompare(str(a.created_at)))};
  }
  function create(a,input={}) {
    if(!canWrite(a))fail(403,"Exit Demo As or use an authorized account");
    const id=text(input.visit_id,80,"Visit ID",true);
    if(!/^VST-[a-f0-9-]{36}$/i.test(id))fail(400,"Invalid Visit ID");
    const date=text(input.visit_date,10,"Visit date",true);
    const today=new Date(Date.parse(now())+7*3600000).toISOString().slice(0,10);
    if(!validDate(date)||date>today)fail(400,"Visit date must be a valid past or current date");
    const result=str(input.result);
    if(!VISIT_RESULTS.includes(result))fail(400,"Select a valid Visit Result");
    const follow=text(input.follow_up_date,10,"Follow-up date");
    if(follow&&(!validDate(follow)||follow<date))fail(400,"Follow-up cannot precede visit");
    const owner=str(input.owner_user_id),region=str(input.region_id);
    const member=findUser(owner);
    if(!member||member.role!=="ae"||!member.region_ids.includes(region)||!rows("regions").some(r=>r.region_id===region&&(!str(r.active)||/^(yes|true|1)$/i.test(str(r.active)))))fail(400,"Select an active AE and authorized Region");
    const v={visit_id:id,visit_date:date,customer_name:text(input.customer_name,200,"Customer name",true),business_id:text(input.business_id,40,"Business ID"),product_category_id:text(input.product_category_id,80,"Product"),owner_user_id:owner,region_id:region,result,reason:text(input.reason,500,"Reason",result==="not_interested"),follow_up_date:follow,note:text(input.note,1000,"Note"),opportunity_id:text(input.opportunity_id,80,"Pipeline ID"),created_by_user_id:a.real.id,created_at:now()};
    if(v.business_id&&!/^\d+$/.test(v.business_id))fail(400,"Business ID must contain digits only");
    if(!canSee(a,v))fail(403,"Visit outside authorized scope");
    if(v.product_category_id&&!rows("product_categories").some(p=>p.category_id===v.product_category_id&&(!str(p.active)||/^(yes|true|1)$/i.test(str(p.active)))))fail(400,"Select an active product");
    const ps=rows("opportunities");
    if(v.opportunity_id){
      const p=ps.find(p=>p.opportunity_id===v.opportunity_id);
      if(!pipelineVisible(a,p)||!matches(v,p)||str(p.customer_name)!==v.customer_name)fail(403,"Linked Pipeline must match customer, AE and region and be visible");
    }
    const t=table(),prior=t.rows.find(r=>r.visit_id===id);
    if(prior){
      if(!canSee(a,prior)||prior.created_by_user_id!==a.real.id||VISIT_HEADERS.some(h=>h!=="created_at"&&str(prior[h])!==str(v[h])))fail(409,"Visit request ID already used");
      return project(a,prior,ps);
    }
    t.rows.push(v);store.touch(DB,TAB);return project(a,v,ps);
  }
  // Deterministic client request ID connects exactly one new Pipeline to its
  // originating Visit; the existing Pipeline create transaction stays atomic.
  function validateConversion(a,input){
    const request=str(input.client_request_id);
    if(!request.startsWith("VISIT-"))return;
    if(!canWrite(a))fail(403,"Visit conversion requires an authorized account");
    const v=table().rows.find(v=>conversionId(v)===request);
    if(!v||!canSee(a,v)||v.result!=="interested"||v.opportunity_id)fail(403,"Visit cannot be converted");
    if(str(input.owner_id)!==v.owner_user_id||str(input.region_id)!==v.region_id||str(input.customer_name)!==str(v.customer_name))fail(400,"Converted Pipeline must retain Visit customer, AE and region");
    if(v.product_category_id&&str(input.product_category_id)!==str(v.product_category_id))fail(400,"Converted Pipeline must retain the offered product");
    const prior=originating(v,rows("opportunities"));
    if(prior&&deleted(prior))fail(409,"Converted Pipeline is in Recycle Bin; restore it instead");
  }
  return {list,create,validateConversion};
}
