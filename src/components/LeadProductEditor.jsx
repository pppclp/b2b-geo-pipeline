import React from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select";
import {Plus,Trash2} from "lucide-react";
export const interestLabels={interested:"Interested",not_interested:"Not Interested",follow_up:"Follow-up"};
export const blankOffer=()=>({offer_id:crypto.randomUUID(),product_category_id:"",product_details:"",interest:""});
export const validOffers=items=>items.length>0&&items.length<=20&&items.every(p=>p.product_category_id&&Object.hasOwn(interestLabels,p.interest));
export default function LeadProductEditor({items,onChange,categories,disabled=false,submitted=false,onConvert,onOpenPipeline}){
 const set=(id,key,value)=>onChange(items.map(p=>p.offer_id===id?{...p,[key]:value}:p));
 return <div className="space-y-3">{items.map((p,i)=><div key={p.offer_id} className="rounded-lg border p-3 sm:p-4 space-y-3">
 {items.length>1&&<div className="flex items-center justify-between"><span className="text-sm font-medium">Product {i+1}</span>{!p.linked&&i>0&&<Button type="button" variant="ghost" size="icon" disabled={disabled} aria-label={"Remove product "+(i+1)} onClick={()=>onChange(items.filter(x=>x.offer_id!==p.offer_id))}><Trash2 className="h-4 w-4"/></Button>}</div>}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-1.5"><Label className="text-xs">ประเภทผลิตภัณฑ์ <span className="text-red-600">*</span></Label><Select disabled={disabled||p.linked} value={p.product_category_id} onValueChange={v=>set(p.offer_id,"product_category_id",v)}><SelectTrigger aria-label={"Product Category "+(i+1)}><SelectValue placeholder="Select product category"/></SelectTrigger><SelectContent>{categories.filter(c=>c.active||c.id===p.product_category_id).map(c=><SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>{submitted&&!p.product_category_id&&<p className="text-xs text-red-600">Required</p>}</div>
 <div className="space-y-1.5"><Label className="text-xs">รายละเอียดผลิตภัณฑ์</Label><Input disabled={disabled||p.linked} maxLength={2000} value={p.product_details} onChange={e=>set(p.offer_id,"product_details",e.target.value)} placeholder="Enter package / solution / equipment description"/></div></div>
 <div className="space-y-1.5"><Label className="text-xs">Customer Interest <span className="text-red-600">*</span></Label><div role="group" aria-label={"Customer interest "+(i+1)} className="flex flex-wrap gap-2">{Object.entries(interestLabels).map(([id,label])=><Button key={id} type="button" size="sm" disabled={disabled||p.linked} aria-pressed={p.interest===id} variant={p.interest===id?"default":"outline"} onClick={()=>set(p.offer_id,"interest",id)}>{label}</Button>)}</div>{submitted&&!p.interest&&<p className="text-xs text-red-600">Required</p>}</div>
 {p.linked?<div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Pipeline created · Product locked</p>{p.pipeline_id&&onOpenPipeline&&<Button type="button" variant="outline" size="sm" onClick={()=>onOpenPipeline(p.pipeline_id)}>View Pipeline</Button>}</div>:onConvert&&<div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3"><p className="mr-auto flex-1 text-xs leading-5 text-muted-foreground">{p.interest==="interested"?"บันทึกข้อมูลที่แก้ไขให้อัตโนมัติ":"ระบบจะบันทึกสถานะเป็น Interested ก่อนเปิดฟอร์ม"}</p><Button type="button" className="h-9 shrink-0 bg-[#D71935] px-3 text-white hover:bg-[#BE1230]" disabled={disabled||!p.product_category_id} onClick={()=>onConvert(p.offer_id)}>Create Pipeline</Button></div>}
 </div>)}<Button type="button" variant="outline" className="w-full" disabled={disabled||items.length>=20} onClick={()=>onChange([...items,blankOffer()])}><Plus className="mr-1 h-4 w-4"/> เพิ่มผลิตภัณฑ์</Button></div>;
}
