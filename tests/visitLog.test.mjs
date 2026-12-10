import test from "node:test";
import assert from "node:assert/strict";
import {createVisitService,VISIT_HEADERS} from "../server/visitLog.js";
import {visitMetrics,visitByOwner} from "../src/lib/visitMetrics.js";
class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
function fixture(){
 const table={headers:[...VISIT_HEADERS],rows:[]};
 const actors={ae:{id:"A",role:"ae",region_ids:["R"]},other:{id:"B",role:"ae",region_ids:["Q"]},sm:{id:"S",role:"sm",region_ids:["R"]},admin:{id:"Z",role:"admin",region_ids:[]}};
 Object.values(actors).forEach(a=>a.real={id:a.id});
 const data={regions:[{region_id:"R",active:"Yes"},{region_id:"Q",active:"Yes"}],product_categories:[{category_id:"P",active:"Yes"}],opportunities:[]};
 const svc=createVisitService({store:{table:()=>table,touch:()=>{}},rows:k=>data[k]||[],findUser:id=>Object.values(actors).find(a=>a.id===id),scopeFn:a=>r=>a.role==="ae"?r.owner_user_id===a.id||r.current_handler_user_id===a.id:a.role==="sm"?a.region_ids.includes(r.region_id):true,now:()=>"2026-12-10T03:00:00Z",HttpError});
 const input={visit_id:"VST-12345678-1234-1234-1234-123456789abc",visit_date:"2026-12-10",customer_name:"Example",owner_user_id:"A",region_id:"R",product_category_id:"P",result:"not_interested",reason:"No demand"};
 return {table,actors,data,svc,input};
}
test("not interested is logged without creating or changing a Pipeline; retry is idempotent",()=>{
 const {svc,actors,input,table,data}=fixture();
 const v=svc.create(actors.ae,input);assert.equal(v.can_convert,false);assert.equal(v.created_by_user_id,"A");assert.equal(data.opportunities.length,0);
 svc.create(actors.ae,input);assert.equal(table.rows.length,1);
 assert.throws(()=>svc.create(actors.ae,{...input,note:"changed"}),e=>e.status===409);
 assert.equal(svc.list(actors.other).items.length,0);
 assert.equal(svc.list(actors.sm).items.length,1);
 assert.equal(svc.list(actors.admin,{month:"2026-11"}).items.length,0);
});
test("reject unauthorized AE/region, invalid dates, missing reason and Demo-As writes",()=>{
 const {svc,actors,input}=fixture();
 assert.throws(()=>svc.create(actors.other,input),e=>e.status===403);
 assert.throws(()=>svc.create({...actors.ae,real:{id:"Z"}},input),e=>e.status===403);
 assert.throws(()=>svc.create(actors.ae,{...input,visit_date:"2026-02-30"}),e=>e.status===400);
 assert.throws(()=>svc.create(actors.ae,{...input,reason:""}),e=>e.status===400);
});
test("conversion ties to existing Pipeline create identity; soft-deleted origin is not counted",()=>{
 const {svc,actors,input,data}=fixture();
 const v=svc.create(actors.ae,{...input,result:"interested",reason:""});
 const p={client_request_id:"VISIT-"+v.visit_id,owner_id:"A",region_id:"R",customer_name:"Example",product_category_id:"P"};
 svc.validateConversion(actors.ae,p);
 assert.throws(()=>svc.validateConversion(actors.other,p),e=>e.status===403);
 assert.throws(()=>svc.validateConversion(actors.ae,{...p,customer_name:"Other"}),e=>e.status===400);
 data.opportunities.push({...p,opportunity_id:"OPP1",owner_user_id:"A",status:"Won"});
 let items=svc.list(actors.ae).items;assert.equal(items[0].opportunity_id,"OPP1");assert.equal(items[0].can_convert,false);assert.equal(visitMetrics(items).conversion,100);assert.equal(visitMetrics(items).won,1);
 data.opportunities[0].deleted_at="2026-12-10";items=svc.list(actors.ae).items;assert.equal(visitMetrics(items).converted,0);assert.throws(()=>svc.validateConversion(actors.ae,p),e=>e.status===409);
});
test("linked existing Pipeline does not inflate new Pipeline conversion",()=>{
 const {svc,actors,input,data}=fixture();
 data.opportunities.push({opportunity_id:"OPP2",owner_user_id:"A",region_id:"R",customer_name:"Example",status:"Open"});
 const v=svc.create(actors.ae,{...input,opportunity_id:"OPP2",result:"interested",reason:""});
 assert.equal(v.can_convert,false);assert.equal(v.opportunity_id,"OPP2");assert.equal(visitMetrics([v,v]).total,1);assert.equal(visitMetrics([v]).conversion,0);assert.equal(visitByOwner([v])[0].total,1);
 assert.throws(()=>svc.create(actors.other,{...input,owner_user_id:"B",region_id:"Q",opportunity_id:"OPP2"}),e=>e.status===403);
});
