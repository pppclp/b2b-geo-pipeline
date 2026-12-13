import test from "node:test";
import assert from "node:assert/strict";
import {prepareLeadConversion} from "../src/lib/leadConversion.js";
const a={offer_id:"A",product_category_id:"TVS",product_details:"",interest:"interested"},b={offer_id:"B",product_category_id:"TMH",product_details:"",interest:"not_interested"},c={offer_id:"C",product_category_id:"SOL",product_details:"",interest:"follow_up"};
const detail={offers:[a,b,c],remark:""};
test("Interested conversion does not write unnecessarily",()=>{assert.equal(prepareLeadConversion(detail,detail.offers,"","A").needsSave,false);});
test("Direct conversion from any status auto-saves selected status and valid draft edits only",()=>{for(const id of ["B","C"]){const plan=prepareLeadConversion(detail,[a,b,c],"new note",id);assert.equal(plan.needsSave,true);assert.equal(plan.offers.find(o=>o.offer_id===id).interest,"interested");assert.equal(plan.offers.find(o=>o.offer_id===(id==="B"?"C":"B")).interest,id==="B"?"follow_up":"not_interested");}assert.equal(b.interest,"not_interested");});
test("Linked products, incomplete drafts and unknown IDs cannot be converted",()=>{assert.throws(()=>prepareLeadConversion({...detail,offers:[{...a,linked:true},b,c]},[a,b,c],"","A"));assert.throws(()=>prepareLeadConversion(detail,[a,b,{...c,product_category_id:""}],"","B"));assert.throws(()=>prepareLeadConversion(detail,[a,b,c],"","missing"));});
