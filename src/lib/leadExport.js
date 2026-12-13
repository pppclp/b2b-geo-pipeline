import {toBangkokExcelDate} from "./pipelineExport.js";
export const LEAD_EXPORT_HEADERS=["Lead ID","Customer Name","Business ID","Customer Type","Sales Channel","Partner Name","Contact Name","Contact Phone","Province","Remark","AE Owner","Region","Created At","Updated At","Offer ID","Product Category","Product Description","Customer Interest","Pipeline ID","Pipeline Stage","Pipeline Status"];
const labels={interested:"Interested",not_interested:"Not Interested",follow_up:"Follow-up"};
export function leadExportRows(leads,maps){
 const name=(k,id)=>maps?.[k]?.[id]?.name||id||"";
 return leads.flatMap(l=>(l.offers.length?l.offers:[{}]).map(o=>[
 String(l.lead_id||""),String(l.customer_name||""),String(l.business_id||""),l.customer_type||"",l.sales_channel||"",l.partner_name||"",l.contact_name||"",String(l.contact_phone||""),l.customer_location_text||"",l.remark||"",name("member",l.owner_user_id),name("region",l.region_id),toBangkokExcelDate(l.created_at),toBangkokExcelDate(l.updated_at),o.offer_id||"",name("category",o.product_category_id),o.product_details||"",labels[o.interest]||"",o.pipeline_id||"",name("stage",o.pipeline_stage_id),o.pipeline_status||""
 ]));
}
export function buildLeadWorkbook(leads,maps,ExcelJS){
 const wb=new ExcelJS.Workbook();wb.creator="B2B GEO Pipeline";
 const summary=wb.addWorksheet("Summary");summary.addRow(["Unique customers",leads.length]);summary.addRow(["Product offerings",leads.reduce((n,l)=>n+l.offers.length,0)]);summary.getColumn(1).width=28;
 const ws=wb.addWorksheet("Lead Products",{views:[{state:"frozen",ySplit:1}]});
 ws.columns=LEAD_EXPORT_HEADERS.map((header,i)=>({header,key:"f"+i,width:[1,9,16].includes(i)?32:20}));
 leadExportRows(leads,maps).forEach(r=>ws.addRow(r));
 ws.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};ws.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFD71935"}};
 ws.getRow(1).alignment={vertical:"middle",wrapText:true};ws.getRow(1).height=32;
 ws.autoFilter={from:"A1",to:ws.getRow(1).getCell(LEAD_EXPORT_HEADERS.length).address};
 [1,3,8,15,19].forEach(n=>ws.getColumn(n).numFmt="@");[13,14].forEach(n=>ws.getColumn(n).numFmt="dd mmm yyyy");
 return wb;
}
export async function downloadLeadExcel(leads,maps){
 const m=await import("exceljs");const wb=buildLeadWorkbook(leads,maps,m.default||m);
 const buffer=await wb.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
 try{const a=document.createElement("a");a.href=url;a.download="B2B_GEO_Leads_"+new Date().toISOString().slice(0,10)+".xlsx";document.body.appendChild(a);a.click();a.remove();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
