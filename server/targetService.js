export const TARGET_HEADERS=["target_id","target_month","target_type","target_scope","scope_id","ownership","target_value","assigned_by_role","created_by","created_at","previous_target_id"];
const DB="B2B_GEO_Pipeline_DB.xlsx",TAB="Monthly_Targets";
const clean=v=>String(v??"").trim(),allowed=["ae","sm","management","admin"],rank={ae:1,sm:2,management:3,admin:4};
const monthOk=v=>/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const key=t=>JSON.stringify([t.target_month,t.target_type,t.target_scope,t.scope_id,t.ownership]);
export function createTargetService({store,rows,findUser,now,uuid,HttpError}){
 const fail=(status,message)=>{throw new HttpError(status,message);};
 function table(){const t=store.table(DB,TAB);if(!t||!TARGET_HEADERS.every(h=>t.headers.includes(h)))fail(503,"Monthly_Targets schema unavailable");return t;}
 const inRegion=(a,id)=>a.region_ids?.includes(id);
 function view(a,t){
  if(!allowed.includes(a.role))return false;
  if(a.role==="admin"||a.role==="management")return true;
  if(t.target_scope==="all")return false;
  if(t.target_scope==="region")return a.role==="sm"&&inRegion(a,t.scope_id);
  if(a.role==="ae")return t.scope_id===a.id;
  const u=findUser(t.scope_id);return !!u&&u.role==="ae"&&u.region_ids?.some(r=>inRegion(a,r));
 }
 function canWrite(a,t){
  if(a.real?.id!==a.id||!view(a,t))return false;
  if(t.ownership==="personal")return t.target_scope==="ae"&&((a.role==="ae"&&t.scope_id===a.id)||a.role==="admin");
  if(a.role==="ae")return false;
  if(a.role==="sm"&&t.target_scope==="ae"){const u=findUser(t.scope_id);return !!u?.region_ids?.length&&u.region_ids.every(r=>inRegion(a,r));}
  return true;
 }
 const current=t=>{const latest=new Map();for(const r of t.rows)latest.set(key(r),r);return [...latest.values()];};
 const project=(a,r)=>({...r,can_edit:canWrite(a,r)&&(r.ownership==="personal"||rank[a.role]>=rank[r.assigned_by_role])});
 function list(a,q={}){
  if(!allowed.includes(a.role))fail(403,"Target access denied");const m=clean(q.month);if(m&&!monthOk(m))fail(400,"Invalid month");
  return {items:current(table()).filter(t=>(!m||t.target_month===m)&&view(a,t)).map(t=>project(a,t))};
 }
 function save(a,input){
  const t={target_month:clean(input.target_month),target_type:clean(input.target_type),target_scope:clean(input.target_scope),scope_id:clean(input.scope_id),ownership:clean(input.ownership)};
  if(!monthOk(t.target_month)||!["lead","pipeline_net_rc"].includes(t.target_type)||!["ae","region","all"].includes(t.target_scope)||!["personal","assigned"].includes(t.ownership))fail(400,"Invalid target definition");
  if(t.target_scope==="ae"&&findUser(t.scope_id)?.role!=="ae")fail(400,"Invalid AE");
  if(t.target_scope==="region"&&!rows("regions").some(r=>r.region_id===t.scope_id))fail(400,"Invalid region");
  if(t.target_scope==="all"&&t.scope_id!=="")fail(400,"Invalid overall scope");
  if(t.ownership==="personal"&&t.target_scope!=="ae")fail(400,"Personal target must belong to an AE");
  if(!canWrite(a,t))fail(403,"Target outside write scope");
  const raw=clean(input.target_value),value=raw===""?"":Number(raw);
  if(value!==""&&(!Number.isFinite(value)||value<=0||value>1e12||(t.target_type==="lead"&&!Number.isInteger(value))))fail(400,"Invalid target value");
  const tab=table(),prior=current(tab).find(r=>key(r)===key(t));
  if(prior&&t.ownership==="assigned"&&rank[a.role]<rank[prior.assigned_by_role])fail(403,"Target assigned by a higher role");
  if(clean(input.expected_target_id)!==clean(prior?.target_id))fail(409,"Target changed; reload before saving");
  const saved={...t,target_id:"TG-"+uuid(),target_value:value,assigned_by_role:a.role,created_by:a.id,created_at:now(),previous_target_id:prior?.target_id||""};
  tab.rows.push(saved);store.touch(DB,TAB);return project(a,saved);
 }
 return {list,save};
}