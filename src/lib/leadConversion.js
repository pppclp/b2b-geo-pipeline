// Prepare a single offer for direct conversion using the existing V2 backend.
export const payloadOffers=items=>items.map(({offer_id,product_category_id,product_details,interest})=>({offer_id,product_category_id,product_details,interest}));
export function prepareLeadConversion(detail,draft,remark,offerId){
 const chosen=draft.find(o=>o.offer_id===offerId);
 if(!chosen||chosen.linked||detail.offers.some(o=>o.offer_id===offerId&&o.linked))throw new Error("This Product already has a Pipeline or is unavailable.");
 if(!chosen.product_category_id)throw new Error("กรุณาเลือก Product Category");
 const offers=payloadOffers(draft.map(o=>o.offer_id===offerId?{...o,interest:"interested"}:o));
 if(!offers.length||offers.length>20||offers.some(o=>!o.product_category_id||!["interested","follow_up","not_interested"].includes(o.interest)))throw new Error("กรุณากรอกประเภทและสถานะของ Product อื่นให้ครบ หรือลบ Product ที่ยังไม่ต้องการบันทึก");
 const needsSave=JSON.stringify(offers)!==JSON.stringify(payloadOffers(detail.offers))||remark!==(detail.remark||"");
 return {offers,needsSave,offerId};
}
