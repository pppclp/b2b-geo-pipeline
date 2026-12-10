// Counts use one visit_id per recorded visit; repeat visits are distinct activities.
// Only a newly created Pipeline linked to its originating visit contributes conversion.
export function visitMetrics(items=[],today=new Date(Date.now()+7*3600000).toISOString().slice(0,10)){
  const rows=[...new Map(items.filter(v=>v.visit_id).map(v=>[v.visit_id,v])).values()];
  const total=rows.length,interested=rows.filter(v=>v.result==="interested").length,converted=rows.filter(v=>v.converted===true).length,won=rows.filter(v=>v.converted_won===true).length;
  const pct=n=>total?Math.round(n/total*1000)/10:0;
  return {total,interested,notInterested:rows.filter(v=>v.result==="not_interested").length,converted,won,interestRate:pct(interested),conversion:pct(converted),wonRate:pct(won),followDue:rows.filter(v=>v.follow_up_date&&v.follow_up_date<=today).length};
}
export function visitByOwner(items=[]){
  const groups=new Map();
  for(const v of items){const key=v.owner_user_id||"Unassigned";if(!groups.has(key))groups.set(key,[]);groups.get(key).push(v);}
  return [...groups].map(([owner,rows])=>({owner,...visitMetrics(rows)})).sort((a,b)=>b.total-a.total||a.owner.localeCompare(b.owner));
}
