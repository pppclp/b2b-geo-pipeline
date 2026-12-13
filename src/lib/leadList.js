export function filterLeadRows(items,{search="",region="",month="",status="all"}={}) {
 const term=String(search).trim().toLowerCase();
 return items.filter(l=>{
   const ms=Date.parse(l.created_at),m=Number.isFinite(ms)?new Date(ms+25200000).toISOString().slice(0,7):"";
   return (!region||l.region_id===region)&&(!month||m===month)&&
    (status==="all"||l.offers.some(o=>o.interest===status&&!o.linked))&&
    (!term||[l.customer_name,l.business_id,l.lead_id].some(v=>String(v||"").toLowerCase().includes(term)));
 });
}
