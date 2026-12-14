export function bangkokMonth(v){if(!v)return "";const ms=Date.parse(v);return Number.isFinite(ms)?new Date(ms+25200000).toISOString().slice(0,7):"";}
export function leadMetrics(items){return {count:items.length,converted:items.filter(l=>l.converted).length,followUp:items.filter(l=>l.offers?.some(o=>!o.linked&&o.interest==="follow_up")).length};}
export function salesChannelSeries(ops,anchor,configured=[]){
 const [y,m]=anchor.split("-").map(Number),months=Array.from({length:6},(_,i)=>new Date(Date.UTC(y,m-6+i,1)).toISOString().slice(0,7));
 const channels=[...new Set(configured.map(o=>o.value).filter(Boolean))],groups=new Map(months.map(m=>[m,new Map()]));
 let undated=0,missing=0;
 for(const o of ops){if(o.status!=="won")continue;const month=bangkokMonth(o.won_at);if(!month){undated++;continue;}if(!groups.has(month))continue;
 const c=o.sales_channel||"ไม่ระบุ",v=o.pipeline_value;if(v===""||v==null||!Number.isFinite(Number(v))||Number(v)<0){missing++;continue;}if(!channels.includes(c))channels.push(c);const g=groups.get(month);g.set(c,(g.get(c)||0)+Number(v));}
 const series=channels.map((name,i)=>({name,key:"ch"+i}));
 return {series,undated,missing,rows:months.map(month=>{const g=groups.get(month),total=[...g.values()].reduce((a,b)=>a+b,0);return {month,total,...Object.fromEntries(series.map(s=>[s.key,g.get(s.name)||0]))};})};
}