
import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { actionableErrorMessage } from "@/lib/actionFeedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Maximize2, Minimize2, RotateCcw, Check } from "lucide-react";
import { useData } from "@/lib/dataContext";
import { useAuth } from "@/lib/AuthContext";
import { db } from "@/api/client";
import LeadProductEditor,{blankOffer,validOffers} from "@/components/LeadProductEditor";
import { CUSTOMER_TYPES } from "@/lib/pipeline";
import { businessIdError } from "@/lib/pipelineValidation";
import { calculateNetRc, formatNetRc } from "@/lib/netRc";
import MonthPicker from "@/components/MonthPicker";
import { OVERLAPPING_NE_REGIONS, selectAuthorizedRegions, provinceCoverageOptions, provinceCoverageMatch } from "@/lib/aeProvinceCoverage";

const EMPTY = {
  customer_name: "", business_id: "", customer_type: "", sales_channel: "",
  contact_name: "", contact_phone: "", remark: "", partner_name: "",
  product_category_id: "", product_details: "", quantity: "", price_per_sub: "",
  oc: "", contract_period: "", expected_close_month: "", owner_id: "",
  region_id: "", customer_location_text: "",
  scenario_id: "", ccp_check_result: "",
};

function SectionHeading({ number, children, trailing }) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 text-sm font-semibold">{number}</span>
      <h3 id={`section-${number}`} className="font-semibold text-[15px] text-foreground">{children}</h3>
      {trailing && <span className="ml-auto text-xs font-medium text-muted-foreground">{trailing}</span>}
    </div>
  );
}

function Field({ label, required, error, children, className = "" }) {
  return (
    <div className={`min-w-0 space-y-1.5 ${className}`}>
      <Label className="block text-xs font-medium text-foreground">
        {label}{required && <span className="text-red-600"> *</span>}
      </Label>
      {children}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default function CreatePipelineModal({ open, onClose, onSaved, initialLead, initialOffer, startLead=false }) {
  const { master, activeStages, profile, createOpportunity, salesChannelOptions, ccpCheckOptions } = useData();
  const {user}=useAuth();
  const leadReady=!!user?.capabilities?.includes("customer_lead_v2")&&!profile?.isDemo;
  const [mode,setMode]=useState("pipeline");
  const [offers,setOffers]=useState([]);
  const isLead=mode==="lead"&&!initialLead;
  const leadFields=initialLead?Object.fromEntries(["customer_name","business_id","customer_type","sales_channel","partner_name","contact_name","contact_phone","customer_location_text","remark","region_id"].map(k=>[k,initialLead[k]||""])):{};
  const [form, setForm] = useState(EMPTY);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [clientRequestId, setClientRequestId] = useState("");

  useEffect(() => {
    if (open) {
      setMode(startLead&&!initialLead?"lead":"pipeline");
      setOffers([blankOffer()]);
      setClientRequestId(crypto.randomUUID());
      setForm({ ...EMPTY, owner_id: profile?.app_role === "ae" ? profile.id : "", ...leadFields, ...(initialLead?{owner_id:initialLead.owner_user_id,product_category_id:initialOffer?.product_category_id||"",product_details:initialOffer?.product_details||""}:{}), ...(!initialLead&&profile?.app_role==="ae"&&profile?.region_ids?.length===1?{region_id:profile.region_ids[0]}:{}) });
      setSubmitted(false);
      setExpanded(false);
      setSaving(false);
      setSaveError("");
    }
  }, [open, profile?.id, profile?.app_role, initialLead?.lead_id, initialOffer?.offer_id, startLead]);

  const set = (key, value) => {
    if(initialLead&&["customer_name","business_id","region_id","owner_id","product_category_id","product_details"].includes(key))return;
    setForm((current) => {
      if (key !== "region_id") return { ...current, [key]: value };
      // Changing Region does not assign another AE or infer any geographic
      // province. Clear a mismatched SM-selected owner explicitly.
      const owner = (master?.TeamMember || []).find(m => m.id === current.owner_id);
      const keepOwner = profile?.app_role === "ae" || (owner?.region_ids || []).includes(value);
      return { ...current, region_id: value,
        owner_id: keepOwner ? current.owner_id : "", };
    });
    setSaveError("");
  };
  const ownerIsAE = profile?.app_role === "ae";
  const smCanReview = ["sm","admin"].includes(profile?.app_role);
  const selectedOwner = ownerIsAE
    ? profile
    : (master?.TeamMember || []).find((m) => m.id === form.owner_id);
  const nationwideRole = ["admin", "management"].includes(profile?.app_role);
  const regionOptions = useMemo(
    () => selectAuthorizedRegions(master?.Region || [], profile),
    [master, profile]
  );
  const regionId = form.region_id; // Explicit choice, never inferred from AE Owner
  const ownerHasRegion = !!selectedOwner && (selectedOwner.region_ids || []).includes(regionId);
  const territoryIds = selectedOwner?.territory_ids || [];
  const territoryId = ownerHasRegion &&
    (!selectedOwner?.default_territory_id || territoryIds.includes(selectedOwner.default_territory_id))
    ? (selectedOwner?.default_territory_id || (territoryIds.length === 1 ? territoryIds[0] : ""))
    : "";
  const northeastSelected = OVERLAPPING_NE_REGIONS.includes(regionId);
  const provinceOptions = useMemo(
    () => provinceCoverageOptions(master?.TeamMember || []), [master]
  );
  const provinceMatch = northeastSelected
    ? provinceCoverageMatch(provinceOptions, form.customer_location_text) : null;

  const categories = useMemo(
    () => (master?.ProductCategory || []).filter((c) => c.active).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [master]
  );
  const aeMembers = useMemo(
    () => (master?.TeamMember || []).filter((m) => m.active && m.app_role === "ae" &&
      (nationwideRole ||
        (m.region_ids || []).some((id) => (profile?.region_ids || []).includes(id))) &&
      (!regionId || (m.region_ids || []).includes(regionId)))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [master, profile, nationwideRole, regionId]
  );

  const netRc = useMemo(() => {
    try {
      return calculateNetRc({ quantity: form.quantity, pricePerSub: form.price_per_sub, oc: form.oc });
    } catch { return null; }
  }, [form.quantity, form.price_per_sub, form.oc]);

  const errors = {};
  if (!form.customer_name.trim()) errors.customer_name = "Required";
  if (businessIdError(form.business_id)) errors.business_id = "กรอกตัวเลขไม่เกิน 40 หลัก หรือเว้นว่างไว้ได้";
  if (!form.customer_type) errors.customer_type = "Required";
  if (!salesChannelOptions.some(option => option.value === form.sales_channel)) errors.sales_channel = "Select an active Sales Channel";
  if (!form.product_category_id) errors.product_category_id = "Required";
  if (form.quantity === "" || !Number.isSafeInteger(Number(form.quantity)) || Number(form.quantity) <= 0) errors.quantity = "Enter a positive whole number";
  if (form.price_per_sub === "" || !Number.isFinite(Number(form.price_per_sub)) || Number(form.price_per_sub) < 0) errors.price_per_sub = "Enter a valid price";
  if (form.oc !== "" && (!Number.isFinite(Number(form.oc)) || Number(form.oc) < 0)) errors.oc = "Enter a valid OC";
  if (!form.expected_close_month) errors.expected_close_month = "Required";
  if (!regionId || !regionOptions.some(r => r.id === regionId)) errors.region_id = "Select an authorized Region";
  if (!selectedOwner) errors.owner_id = "Select an AE";
  if (selectedOwner && regionId && !ownerHasRegion) errors.owner_id = "Selected AE is not authorized for this Region";
  if(isLead)for(const key of ["product_category_id","quantity","price_per_sub","oc","expected_close_month"])delete errors[key];
  const hasErrors = Object.keys(errors).length > 0 || (isLead?!validOffers(offers):netRc === null) || (!!initialLead&&!initialOffer);

  const dirty = Object.keys(EMPTY).some((key) =>
    key !== "owner_id" && form[key] !== EMPTY[key]
  ) || (isLead&&offers.some(o=>o.product_category_id||o.product_details||o.interest));
  const requestClose = () => {
    if (saving) return;
    if (!dirty || window.confirm("Discard changes to this Pipeline?")) onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (hasErrors || saving || (isLead&&!leadReady)) return;
    setSaving(true);
    setSaveError("");
    try {
      if(isLead){
        const saved=await db.leads.create({...Object.fromEntries(["customer_name","business_id","customer_type","sales_channel","partner_name","contact_name","contact_phone","customer_location_text","remark","region_id"].map(k=>[k,form[k]])),lead_id:"LD-"+clientRequestId,owner_user_id:selectedOwner.id,partner_name:["Premium Partner","Retail Partner"].includes(form.sales_channel)?form.partner_name.trim():"",offers});
        onSaved?.(saved);onClose();return;
      }
      const payload = {
        client_request_id: initialLead ? "LEAD-"+initialLead.lead_id+"-"+initialOffer.offer_id : clientRequestId,
        customer_name: form.customer_name.trim(),
        business_id: form.business_id,
        customer_type: form.customer_type,
        sales_channel: form.sales_channel,
        contact_name: form.contact_name.trim(),
        contact_phone: form.contact_phone.trim(),
        remark: form.remark.trim(),
        partner_name: ["Premium Partner", "Retail Partner"].includes(form.sales_channel) ? form.partner_name.trim() : "",
        customer_location_text: form.customer_location_text.trim(),
        product_category_id: form.product_category_id,
        product_details: form.product_details.trim(),
        quantity: Number(form.quantity),
        price_per_sub: Number(form.price_per_sub),
        oc: form.oc === "" ? null : Number(form.oc),
        contract_period: form.contract_period === "" ? null : Number(form.contract_period),
        expected_close_month: form.expected_close_month,
        pipeline_value: netRc,
        owner_id: selectedOwner.id,
        current_handler_id: selectedOwner.id,
        region_id: regionId,
        territory_id: territoryId || "",
        stage_id: initialLead ? (activeStages.find(s=>s.id==="STG001")?.id||"") : (activeStages[0]?.id || ""),
        scenario_id: smCanReview ? form.scenario_id : "",
        ccp_check_result: smCanReview ? form.ccp_check_result : "",
      };
      if (!payload.stage_id) throw new Error("No active Stage is configured");
      const saved=await createOpportunity(payload);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      setSaveError(actionableErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) requestClose(); }}>
      <DialogContent
        className={`p-0 gap-0 w-[calc(100vw-2rem)] max-h-[92vh] flex flex-col overflow-hidden rounded-2xl sm:rounded-2xl
          ${expanded ? "sm:max-w-[1280px]" : "sm:max-w-[1000px]"}`}
        onEscapeKeyDown={(event) => { event.preventDefault(); requestClose(); }}
        onPointerDownOutside={(event) => { event.preventDefault(); requestClose(); }}
      >
        <DialogHeader className="flex-none border-b px-6 md:px-7 py-5 pr-24 text-left relative">
          <DialogTitle className="text-xl font-semibold tracking-tight">{initialLead?"สร้าง Pipeline · Stage 1":"สร้างรายการใหม่"}</DialogTitle>
          <DialogDescription className="sr-only">Enter customer and product information to create a Pipeline.</DialogDescription>
          <Button
            type="button" variant="ghost" size="icon" aria-label={expanded ? "Collapse" : "Expand"}
            title={expanded ? "Collapse" : "Expand"}
            onClick={() => setExpanded((value) => !value)}
            className="absolute right-12 top-3.5 h-9 w-9"
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        </DialogHeader>

        <form id="new-pipeline-form" onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto px-6 md:px-7 py-5 space-y-5">
            {!initialLead&&<div className="space-y-2"><Label className="text-sm font-medium">ประเภทการบันทึก</Label><div role="group" aria-label="ประเภทการบันทึก" className="grid grid-cols-1 gap-2 sm:grid-cols-2">{[{id:"lead",label:"Lead",description:"บันทึกลูกค้าและผลิตภัณฑ์ที่นำเสนอ"},{id:"pipeline",label:"Pipeline",description:"มีโอกาสขาย พร้อมระบุมูลค่างาน"}].map(({id,label,description})=><button key={id} type="button" aria-pressed={mode===id} disabled={saving} onClick={()=>{setMode(id);setSubmitted(false);setSaveError("");}} className={"min-h-[76px] w-full rounded-xl border p-3 text-left leading-normal transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring "+(mode===id?"border-[#D71935] bg-[#D71935] text-white":"border-border bg-card text-foreground hover:border-[#D71935]")}><span className="flex items-center justify-between text-sm font-semibold">{label}{mode===id&&<Check className="h-4 w-4" aria-hidden="true"/>}</span><span className={"mt-1 block text-xs "+(mode===id?"text-white":"text-muted-foreground")}>{description}</span></button>)}</div></div>}
            {isLead&&!leadReady&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">{profile?.isDemo?"Demo mode: ไม่สามารถบันทึก Lead ได้":"ยังไม่สามารถบันทึก Lead ได้ เนื่องจาก Apps Script ไม่รองรับ Lead V2 กรุณาอัปเดต Backend แล้วเข้าเว็บไซต์ใหม่"}</p>}
            {initialLead&&<div className="rounded-lg border bg-muted/30 p-3 text-sm"><strong>{initialLead.customer_name}</strong><p className="text-xs text-muted-foreground">ข้อมูลลูกค้าและผลิตภัณฑ์เดิม · กรอกข้อมูลขาย</p></div>}
            <section aria-labelledby="section-1">
              <SectionHeading number="1">ข้อมูลลูกค้า</SectionHeading>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <Field label="Region · ภาค" required error={submitted && errors.region_id}>
                  <Select disabled={!!initialLead} value={form.region_id} onValueChange={v => set("region_id", v)}>
                    <SelectTrigger aria-label="Region"><SelectValue placeholder="Select Region" /></SelectTrigger>
                    <SelectContent>{regionOptions.map(r =>
                      <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                {northeastSelected && (
                  <Field label="Province · จังหวัด">
                    <Select value={form.customer_location_text} onValueChange={v => set("customer_location_text", v)}>
                      <SelectTrigger aria-label="Province"><SelectValue placeholder="Select Province" /></SelectTrigger>
                      <SelectContent>{provinceOptions.map(x =>
                        <SelectItem key={x.province} value={x.province}>{x.province}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                )}
              </div>
              {northeastSelected && (
                <p className="mb-3 text-xs text-muted-foreground">
                  NE1 and NE2 overlap. Select the Region independently of AE.
                  {provinceMatch && <> Province coverage: {provinceMatch.members.map(m => m.name).join(", ")}. AE Owner is not auto-assigned.</>}
                </p>
              )}
              {!ownerIsAE && (
                <div className="mb-4 max-w-sm">
                  <Field label="AE Owner · เจ้าของงานขาย" required error={submitted && errors.owner_id}>
                    <Select disabled={!!initialLead} value={form.owner_id} onValueChange={(v) => set("owner_id", v)}>
                      <SelectTrigger aria-label="AE Owner · เจ้าของงานขาย"><SelectValue placeholder="Select AE" /></SelectTrigger>
                      <SelectContent>{aeMembers.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-4">
                <Field label="ชื่อลูกค้า" required error={submitted && errors.customer_name}>
                  <Input readOnly={!!initialLead} maxLength={200} value={form.customer_name} onChange={(e) => set("customer_name", e.target.value)} placeholder="Enter customer name" aria-invalid={submitted && !!errors.customer_name} />
                </Field>
                <Field label="รหัสธุรกิจ (Business ID)" error={submitted && errors.business_id}>
                  <Input readOnly={!!initialLead} type="text" inputMode="numeric" maxLength={40} value={form.business_id} onChange={(e) => set("business_id", e.target.value.replace(/\D/g, ""))} placeholder="ไม่บังคับกรอก (ไม่เกิน 40 หลัก)" aria-invalid={submitted && !!errors.business_id} />
                </Field>
                <Field label="ประเภทลูกค้า" required error={submitted && errors.customer_type}>
                  <Select value={form.customer_type} onValueChange={(v) => set("customer_type", v)}>
                    <SelectTrigger aria-label="ประเภทลูกค้า"><SelectValue placeholder="Select customer type" /></SelectTrigger>
                    <SelectContent>{CUSTOMER_TYPES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="ช่องทางการขาย" required error={submitted && errors.sales_channel}>
                  <Select value={form.sales_channel || ""} onValueChange={(v) => set("sales_channel", v)}>
                    <SelectTrigger aria-label="ช่องทางการขาย"><SelectValue placeholder="เลือกช่องทางการขาย" /></SelectTrigger>
                    <SelectContent>{salesChannelOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="ชื่อผู้ติดต่อ">
                  <Input maxLength={120} value={form.contact_name} onChange={(e) => set("contact_name", e.target.value)} placeholder="Enter contact name"/>
                </Field>
                <Field label="เบอร์โทรผู้ติดต่อ">
                  <Input type="tel" maxLength={40} value={form.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} placeholder="e.g. 08x-xxx-xxxx"/>
                </Field>
                <Field label="หมายเหตุ" className="sm:col-span-2">
                  <Textarea rows={2} maxLength={500} value={form.remark} onChange={(e) => set("remark", e.target.value)} placeholder="Customer needs, next steps, details" className="resize-none" />
                  <div className="text-right text-[11px] text-muted-foreground">{form.remark.length}/500</div>
                </Field>
                {["Premium Partner", "Retail Partner"].includes(form.sales_channel) && (
                  <Field label="ชื่อพาร์ทเนอร์ (ถ้ามี)" className="sm:col-span-2">
                    <Input maxLength={200} value={form.partner_name} onChange={(e) => set("partner_name", e.target.value)} placeholder="Enter partner name"/>
                  </Field>
                )}
              </div>
            </section>

            {isLead?<section className="border-t pt-5"><SectionHeading number="2">ผลิตภัณฑ์ที่นำเสนอ</SectionHeading><LeadProductEditor items={offers} onChange={setOffers} categories={categories} disabled={saving} submitted={submitted}/></section>:<>
            <section aria-labelledby="section-2" className="border-t pt-5">
              <SectionHeading number="2">ผลิตภัณฑ์และมูลค่างาน</SectionHeading>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <Field label="ประเภทผลิตภัณฑ์" required error={submitted && errors.product_category_id}>
                  <Select disabled={!!initialOffer} value={form.product_category_id} onValueChange={(v) => set("product_category_id", v)}>
                    <SelectTrigger aria-label="ประเภทผลิตภัณฑ์"><SelectValue placeholder="Select product category" /></SelectTrigger>
                    <SelectContent>{categories.map((cat) => <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="รายละเอียดผลิตภัณฑ์">
                  <Input readOnly={!!initialOffer} maxLength={2000} value={form.product_details} onChange={(e) => set("product_details", e.target.value)} placeholder="Enter package / solution / equipment description" />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <Field label="จำนวน Subs" required error={submitted && errors.quantity}>
                  <Input type="number" min="1" step="1" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} placeholder="0" aria-invalid={submitted && !!errors.quantity}/>
                </Field>
                <Field label="ราคาต่อ Sub (บาท)" required error={submitted && errors.price_per_sub}>
                  <Input type="number" min="0" step="0.01" value={form.price_per_sub} onChange={(e) => set("price_per_sub", e.target.value)} placeholder="0.00" aria-invalid={submitted && !!errors.price_per_sub}/>
                </Field>
                <Field label="OC (บาท)" error={submitted && errors.oc}>
                  <Input type="number" min="0" step="0.01" value={form.oc} onChange={(e) => set("oc", e.target.value)} placeholder="0.00" aria-invalid={submitted && !!errors.oc}/>
                </Field>
                <Field label="ระยะเวลาสัญญา (เดือน)">
                  <Input type="number" min="1" step="1" value={form.contract_period} onChange={(e) => set("contract_period", e.target.value)} placeholder="Months" />
                </Field>
                <Field label="เดือนที่คาดว่าจะปิดงาน" required error={submitted && errors.expected_close_month}>
                  <MonthPicker value={form.expected_close_month} onChange={(v) => set("expected_close_month", v)} placeholder="MM / YYYY" />
                </Field>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 border border-slate-100 px-4 py-3">
                <span className="text-sm font-medium text-slate-600">Net RC <span className="font-normal text-xs">(THB/month)</span></span>
                <output aria-live="polite" className="text-lg font-semibold tabular-nums text-foreground">
                  {netRc === null ? "—" : formatNetRc(netRc)}
                </output>
              </div>
            </section>

            <section aria-labelledby="section-3" className="border-t pt-5">
              <SectionHeading number="3" trailing={smCanReview ? "SM Input · Optional at Create" : "Completed by SM"}>ข้อมูลเพิ่มเติม</SectionHeading>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Scenario">
                  {smCanReview ? (
                    <Select value={form.scenario_id || ""} onValueChange={(v) => set("scenario_id", v)}>
                      <SelectTrigger aria-label="Scenario"><SelectValue placeholder="Not set" /></SelectTrigger>
                      <SelectContent>{(master?.Scenario || []).filter((item) => item.active).map((item) =>
                        <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : <Input value="To be completed by SM" readOnly aria-readonly="true"
                      className="bg-slate-50/70 text-slate-500 border-slate-200 cursor-default"/>}
                </Field>
                <Field label="CCP+ Check">
                  {smCanReview ? (
                    <Select value={form.ccp_check_result || ""} onValueChange={(v) => set("ccp_check_result", v)}>
                      <SelectTrigger aria-label="CCP+ Check"><SelectValue placeholder="รอ SM ตรวจสอบ" /></SelectTrigger>
                      <SelectContent>
                        {ccpCheckOptions.map(option => (
                          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : <Input value="To be completed by SM" readOnly aria-readonly="true"
                      className="bg-slate-50/70 text-slate-500 border-slate-200 cursor-default"/>}
                </Field>
              </div>
            </section></>}
          </div>

          <footer className="flex-none border-t bg-white px-6 md:px-7 py-4">
            {submitted&&isLead&&!validOffers(offers)&&<p role="alert" className="text-xs text-red-600 mb-2">กรุณาเลือกประเภทผลิตภัณฑ์และสถานะให้ครบทุก Product</p>}
            {saveError && <p role="alert" className="text-sm text-red-600 mb-3">{saveError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="button" variant="outline" className="gap-2" disabled={saving||!!initialLead} onClick={() => { setForm({ ...EMPTY, owner_id: ownerIsAE ? profile?.id : "",region_id:ownerIsAE&&profile?.region_ids?.length===1?profile.region_ids[0]:"" }); setOffers([blankOffer()]); setSubmitted(false); setSaveError(""); }}>
                <RotateCcw className="h-4 w-4"/> ล้างข้อมูลที่กรอก
              </Button>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="outline" disabled={saving} onClick={requestClose}>ยกเลิก</Button>
                <Button type="submit" disabled={saving||(isLead&&!leadReady)} className="min-h-10 min-w-[142px] rounded-xl bg-[#D71935] px-4 py-2 leading-5 text-white shadow-none hover:bg-[#BE1230] focus-visible:ring-inset">
                  {saving ? "กำลังสร้าง..." : isLead?"บันทึก Lead":"สร้าง Pipeline"}
                </Button>
              </div>
            </div>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
