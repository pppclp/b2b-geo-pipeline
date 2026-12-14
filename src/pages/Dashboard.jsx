import React, { useMemo, useState } from "react";
import { actionableErrorMessage } from "@/lib/actionFeedback";
import { useNavigate } from "react-router-dom";
import { useData } from "@/lib/dataContext";
import { formatNetRc as formatTHB } from "@/lib/netRc";
import { currentMonthKey } from "@/lib/pipeline";
import { dashboardCohort, dashboardMetrics } from "@/lib/dashboardMetrics";
import { overdueReasons, overdueContext } from "@/lib/overdueSummary.js";
import MonthPicker from "@/components/MonthPicker";
import RegionQuickFilter from "@/components/dashboard/RegionQuickFilter";
import { isVisibleWorkspaceRegion } from "@/lib/pipelineVisibility";
import PageHeader from "@/components/PageHeader";
import {useLeads} from "@/components/LeadWorkspace";
import {leadMetrics,bangkokMonth} from "@/lib/salesDashboard";
import SalesChannelChart from "@/components/dashboard/SalesChannelChart";
import {useMonthlyTargets,TargetEditor,TargetProgress} from "@/components/dashboard/MonthlyTarget";
import { regionDisplayContext } from "@/lib/pipelineListPresentation";
import { withMePipelines } from "@/lib/dashboardQueue";
import { pipelineStageDisplay } from "@/lib/pipelineStatusTabs";

import { legacyOpenStageRecords } from "@/lib/openStagePolicy";
import { Button } from "@/components/ui/button";
import { AlertCircle, RotateCcw, Settings2, Upload } from "lucide-react";

const sumValue = (items) => items.reduce((total, item) => total + (Number(item.pipeline_value) || 0), 0);
const isOpen = (item) => item.status === "open";
// Dashboard-only copy. Shared Pipeline quick-view labels are intentionally unchanged.
const DASHBOARD_VIEW_SUBTITLES = {
  with: "Pipeline ที่ส่งให้ฉัน",
  overdue: "Pipeline เกินกำหนด",
  due: "Pipeline ที่คาดว่าจะปิดเดือนนี้",
};
const DASHBOARD_SELECTED_CLOSE_MONTH_SUBTITLE = "Pipeline ที่คาดว่าจะปิดเดือนที่เลือก";
const DASHBOARD_STAGE_BADGE_TONES = {
  stage1: "border-[#B7E4C7] bg-[#ECFDF3] text-[#2F855A]",
  stage2: "border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]",
  stage3: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
  stage4: "border-[#FBCFE8] bg-[#FDF2F8] text-[#BE185D]",
  review: "border-border bg-secondary text-foreground",
  won: "border-transparent bg-[#AFE0C2] text-[#166534]",
  lost: "border-transparent bg-[#F3C4C4] text-[#9A3340]",
  neutral: "border-border bg-secondary text-foreground",
};

export default function Dashboard() {
  const { scopedOpportunities, maps, master, activeStages, profile, config, taskEntries, loading, error, refresh, salesChannelOptions } = useData();
  const alertCtx = overdueContext(maps, master, config);
  const navigate = useNavigate();
  const [createdMonth, setCreatedMonth] = useState("");
  const [closeMonth, setCloseMonth] = useState(() => currentMonthKey());
  const [regionFilter, setRegionFilter] = useState("");
  const [queueTab, setQueueTab] = useState("due");

  const role = profile?.app_role || "ae";
  const isAdmin = role === "admin";
  const isManagement = role === "management";
  const isSM = role === "sm";
  const isAE = role === "ae";

  // UI filters are not access controls: all charts begin with server-scoped opportunities.
  const regions = useMemo(
    () => Object.values(maps.region || {}).filter(isVisibleWorkspaceRegion)
      .filter((r) => isAdmin || isManagement || (profile?.region_ids || []).includes(r.id))
      .sort((a, b) => (a.order || 0) - (b.order || 0)),
    [maps.region, profile?.region_ids, isAdmin, isManagement]
  );
  const region = regions.some((r) => r.id === regionFilter) ? regionFilter : "";
  // The same context rule applies to AE, SM, Management, and Admin.
  const showRegions = regions.length > 1;
  // Admin has no visible month picker; never apply an invisible default month filter.
  const effectiveCloseMonth = isAdmin ? "" : closeMonth;
  const cohort = dashboardCohort(scopedOpportunities, { createdMonth, closeMonth: effectiveCloseMonth, region });
  const regionContext = regionDisplayContext(cohort, maps.region, region, regions.map(r => r.id));
  // Assigned work may belong to a different AE; never credit it to this AE's sales.
  const sales = isAE ? cohort.filter((o) => o.owner_id === profile?.id) : cohort;
  const { open, won, lost } = dashboardMetrics(sales, {
    stages: maps.stage, internalTaskSlaDays: config?.internal_task_sla_days,
  });
  const overdue = open.filter(o => overdueReasons(o, maps.stage, config?.stage_watch_days, taskEntries, alertCtx).any);
  const legacyStageOpen = legacyOpenStageRecords(open, activeStages);
  const assigned = withMePipelines(cohort, profile?.id, {
    role, teams: master?.WorkingWithOption,
  });
  const assignedOverdue = assigned.filter(o => overdueReasons(o, maps.stage, config?.stage_watch_days, taskEntries, alertCtx).any);
  const withMeQuery = isManagement ? { with_me: "1" } : { handler: profile?.id };

  const reset = () => { setCreatedMonth(""); setCloseMonth(""); setRegionFilter(""); setQueueTab("with"); };
  const hasFilters = Boolean(createdMonth || closeMonth || region);
  const params = (extra = {}) => ({
    ...(createdMonth ? { created_month: createdMonth } : {}),
    ...(effectiveCloseMonth ? { close_month: effectiveCloseMonth } : {}),
    ...(region ? { region } : {}),
    ...extra,
  });
  const toPipeline = (extra = {}) => navigate("/pipeline?" + new URLSearchParams(params(extra)).toString());

  const categories = Object.values(maps.category || {})
    .filter((c) => c.active).sort((a, b) => (a.order || 0) - (b.order || 0));
  const stageRows = activeStages.map((s) => {
    const items = open.filter((o) => o.stage_id === s.id);
    return { id: s.id, name: s.name, count: items.length, value: sumValue(items) };
  });
  const categoryRows = categories.map((c) => {
    const items = open.filter((o) => o.product_category_id === c.id);
    return { id: c.id, name: c.name, count: items.length, value: sumValue(items) };
  });
  const regionRows = regions.map((r) => {
    const items = open.filter((o) => o.region_id === r.id);
    return { id: r.id, name: r.name, count: items.length, value: sumValue(items) };
  }).filter((r) => r.count > 0).sort((a, b) => b.value - a.value);
  const ownerRows = Object.values(maps.member || {})
    .filter((m) => m.active && m.app_role === "ae")
    .map((m) => {
      const items = open.filter((o) => o.owner_id === m.id);
      return { id: m.id, name: m.name, count: items.length, value: sumValue(items) };
    }).filter((r) => r.count > 0).sort((a, b) => b.value - a.value);

  const dueLabel = closeMonth && closeMonth !== currentMonthKey() ? "Due in Selected Month" : "Due This Month";
  const tabs = isManagement
    ? [["with", "With Me"], ["overdue", "Overdue"], ["due", dueLabel]]
    : isSM
      ? [["with", "With Me"], ["overdue", "Overdue With Me"], ["due", dueLabel]]
      : [["with", "With Me"], ["overdue", "Overdue With Me"], ["due", dueLabel]];
  const selectedTab = tabs.some(([id]) => id === queueTab) ? queueTab : "due";
  const queue = selectedTab === "with" ? assigned
    : selectedTab === "overdue" ? (isManagement ? overdue : assignedOverdue)
    : open.filter((o) => o.expected_close_month === (closeMonth || currentMonthKey()));
  const queueEmptyMessage = selectedTab === "with" ? "ไม่มี Pipeline ที่ส่งให้ฉัน"
    : selectedTab === "overdue" ? "ไม่มี Pipeline เกินกำหนด"
    : dueLabel === "Due This Month" ? "ไม่มี Pipeline ที่คาดว่าจะปิดเดือนนี้" : "ไม่มี Pipeline ที่คาดว่าจะปิดเดือนที่เลือก";
  const queueItems = queue.slice().sort((a, b) => {
    const agingKey = selectedTab === "with" ? "handler_since" : "stage_entered_at";
    // Never rank an unknown timestamp as 1970 (oldest); handler aging
    // must not quietly fall back to the unrelated stage clock.
    const timeOf = (row) => {
      const ts = row[agingKey] ? Date.parse(row[agingKey]) : NaN;
      return Number.isFinite(ts) ? ts : Infinity;
    };
    const aTime = timeOf(a), bTime = timeOf(b);
    return aTime === bTime ? String(a.id || "").localeCompare(String(b.id || "")) : aTime - bTime;
  }).slice(0, 5);
  const leadData=useLeads("","",0);
  const leadMonth=createdMonth||currentMonthKey();
  const leads=leadData.items.filter(l=>(bangkokMonth(l.created_at)===leadMonth)&&(!region||l.region_id===region)&&(!isAE||l.owner_user_id===profile?.id));
  const lm=leadMetrics(leads);
  const leadReady=leadData.enabled&&!leadData.loading&&!leadData.error;
  const actualWonScope=scopedOpportunities.filter(o=>(!region||o.region_id===region)&&(!isAE||o.owner_id===profile?.id));
  const targetData=useMonthlyTargets(leadMonth);
  const wonMonth=closeMonth||currentMonthKey();
  const wonTargets=useMonthlyTargets(wonMonth===leadMonth?"":wonMonth);
  const salesTargets=wonMonth===leadMonth?targetData:wonTargets;
  const targetScope=isAE?"ae":region?"region":isSM&&regions.length===1?"region":"all";
  const targetId=isAE?profile?.id:region||(isSM&&regions.length===1?regions[0].id:"");
  const leadTargetVisible=(!isAE||!region)&&targetData.enabled;
  const leadTargets=leadTargetVisible?targetData.items.filter(t=>t.target_month===leadMonth&&t.target_type==="lead"&&t.target_scope===targetScope&&t.scope_id===targetId&&Number(t.target_value)>0):[];
  const actualWon=sumValue(actualWonScope.filter(o=>o.status==="won"&&bangkokMonth(o.won_at)===wonMonth));
  const refreshTargets=()=>{targetData.reload();wonTargets.reload();};
  const leadLink=(interest="all")=>navigate("/pipeline?"+new URLSearchParams({stage:"lead",lead_month:leadMonth,lead_interest:interest,...(region?{region}:{})}));

  if (loading || error) {
    return (
      <div className="geo-page">
        <PageHeader title="Dashboard" className="mb-5" />
        <div role={error ? "alert" : "status"} className="rounded-xl border border-border bg-card p-4 flex gap-3 items-center">
          <AlertCircle className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <div className="flex-1 text-sm">
            {error ? actionableErrorMessage(error, "load") : "กำลังโหลดข้อมูล Pipeline…"}
          </div>
          {error && <Button type="button" variant="outline" onClick={refresh}>Retry</Button>}
        </div>
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="geo-page geo-dashboard space-y-3">
        <PageHeader title="Dashboard" description="ภาพรวมระบบและข้อมูล" />
        {showRegions && <RegionQuickFilter regions={regions} value={region} onChange={setRegionFilter} />}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Panel title="ผู้ใช้งานและสิทธิ์"><p className="text-xs text-muted-foreground mb-3">จัดการผู้ใช้งานและสิทธิ์รายภาค</p>
            <Button type="button" variant="outline" onClick={() => navigate("/admin")}><Settings2 className="h-4 w-4 mr-2" />เปิด Admin</Button></Panel>
          <Panel title="นำเข้า Pipeline"><p className="text-xs text-muted-foreground mb-3">ตรวจสอบและนำเข้าข้อมูล Pipeline</p>
            <Button type="button" variant="outline" onClick={() => navigate("/import")}><Upload className="h-4 w-4 mr-2" />เปิด Import</Button></Panel>
        </div>
        <Panel title="ภาพรวม Pipeline">
          <p className="text-sm text-muted-foreground">ดู Pipeline ได้ {cohort.length} รายการใน {regionContext.label} โดยด้านล่างแสดง Net RC ของ Pipeline ที่ยังเปิดอยู่แยกตามภาค</p>
          <Button type="button" variant="outline" className="mt-3" onClick={() => navigate("/pipeline")}>ดู Pipeline</Button>
        </Panel>
        <Panel title="มูลค่า Pipeline ตามภาค" meta="Open · Net RC">
          <BreakdownTable rows={regionRows} label="Region"
            onSelect={(id) => toPipeline({ status: "open", region: id })} />
        </Panel>
      </div>
    );
  }

  return (
    <div className="geo-page geo-dashboard space-y-3">
      <PageHeader
        title="Dashboard"
        description={isAE ? "ภาพรวมของฉัน" : isSM ? "ภาพรวมภาค" : "ภาพรวมทุกภาค"}
        actions={
          <div className="flex min-w-0 flex-wrap items-end gap-3">
          <div className="w-[150px]">
            <label className="geo-filter-label block mb-1.5">เดือนที่สร้าง</label>
            <MonthPicker value={createdMonth} onChange={setCreatedMonth} placeholder="All Months" allowAll />
          </div>
          <div className="w-[150px]">
            <label className="geo-filter-label block mb-1.5">เดือนที่คาดว่าจะปิด</label>
            <MonthPicker value={closeMonth} onChange={(month) => { setCloseMonth(month); if (!month) setQueueTab("with"); }} placeholder="All Months" allowAll />
          </div>
            {hasFilters && <Button size="sm" variant="ghost" onClick={reset}><RotateCcw className="h-4 w-4 mr-1" />Reset</Button>}
          </div>
        }
      />
      {showRegions && <RegionQuickFilter regions={regions} value={region} onChange={setRegionFilter} />}
      <Panel compact title="ภาพรวม Lead" meta={leadMonth} action={<TargetEditor compact initialMonth={leadMonth} initialScope={targetScope} initialId={targetId} onSaved={refreshTargets}/>}>
        {!leadData.enabled?<p className="text-sm text-muted-foreground">Lead ยังไม่พร้อมใช้งาน</p>:leadData.loading?<p role="status" className="text-sm text-muted-foreground">กำลังโหลด Lead…</p>:leadData.error?<p role="alert" className="text-sm text-destructive">{leadData.error}</p>:<div className="dashboard-overview-metrics grid grid-cols-1 sm:grid-cols-3">
          <Metric title="Lead Achievement" value={<LeadAchievement actual={lm.count} targets={leadTargets}/>} note={leadTargetVisible&&!targetData.loading&&!targetData.error&&!leadTargets.length?"ยังไม่ได้กำหนดเป้าหมาย":""} onClick={()=>leadLink()}/>
          <Metric title="Converted Leads" value={lm.converted.toLocaleString()} note=""/>
          <Metric title="Conversion Rate" value={lm.count?(lm.converted/lm.count*100).toFixed(1)+"%":"—"} note=""/>
        </div>}
        {targetData.error&&<p role="alert" className="text-xs text-muted-foreground">โหลดเป้าหมายไม่ได้ · <button type="button" className="underline" onClick={targetData.reload}>ลองใหม่</button></p>}
      </Panel>
      <Panel compact title="ภาพรวม Pipeline" action={<TargetEditor compact initialMonth={wonMonth} initialScope={targetScope} initialId={targetId} type="pipeline_net_rc" onSaved={refreshTargets}/>} >
        <div className="dashboard-overview-metrics grid grid-cols-1 sm:grid-cols-3">
          <Metric tone="bg-slate-500" title="Open" value={String(open.length)} note={formatTHB(sumValue(open))+" · Net RC"} onClick={()=>toPipeline({status:"open",...(isAE?{owner:profile.id}:{})})}/>
          <Metric tone="bg-emerald-600" title="Won" value={String(won.length)} note={formatTHB(sumValue(won))+" · Net RC"} onClick={()=>toPipeline({status:"won",...(isAE?{owner:profile.id}:{})})}/>
          <Metric tone="bg-red-600" title="Lost" value={String(lost.length)} note="รายการ" onClick={()=>toPipeline({status:"lost",...(isAE?{owner:profile.id}:{})})}/>
        </div><p className="mt-2 text-xs text-muted-foreground">ตามตัวกรองเดือนที่สร้างและเดือนที่คาดว่าจะปิด</p>
        {(!isAE||!region)&&salesTargets.items.some(t=>t.target_type==="pipeline_net_rc"&&t.target_month===wonMonth&&t.target_scope===targetScope&&t.scope_id===targetId&&Number(t.target_value)>0)&&<div className="rounded-lg border p-3"><p className="text-sm">Won จริงเดือน {wonMonth} · {formatTHB(actualWon)}</p><TargetProgress items={salesTargets.items} month={wonMonth} type="pipeline_net_rc" scope={targetScope} id={targetId} actual={actualWon}/></div>}
      </Panel>
      <Panel title="มูลค่า Pipeline ตาม Stage" meta="Open · Net RC"><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{stageRows.map((s,i)=><button key={s.id} type="button" className="text-left min-w-0 space-y-1" onClick={()=>toPipeline({status:"open",stage:s.id,...(isAE?{owner:profile.id}:{})})}><div className="flex justify-between gap-2 text-sm"><span>{s.name}</span><span className="tabular-nums">{s.count}</span></div><div className="font-medium tabular-nums">{formatTHB(s.value)}</div><div className="h-1.5 rounded-full bg-secondary"><div className={i===0?"h-full rounded-full bg-emerald-600/75":"h-full rounded-full bg-blue-500/75"} style={{width:(sumValue(open)>0?s.value/sumValue(open)*100:0)+"%"}}/></div></button>)}</div>
      {legacyStageOpen.length>0&&<Button variant="outline" size="sm" className="mt-2" onClick={()=>navigate("/review-queue?tab=stage")}>{legacyStageOpen.length} Pipeline รอตรวจสอบ Stage</Button>}</Panel>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
        <SalesChannelChart opportunities={actualWonScope} anchor={closeMonth||currentMonthKey()} channels={salesChannelOptions||[]}/>
        <Panel title="มูลค่า Pipeline ตามผลิตภัณฑ์" meta="Open · Net RC"><BarList rows={[...categoryRows].sort((a,b)=>b.value-a.value)} onSelect={id=>toPipeline({status:"open",product_category:id,...(isAE?{owner:profile.id}:{})})}/></Panel>
      </div>
      {(isSM||isManagement)&&<Panel title={!region&&regions.length>1?"ผลการดำเนินงานรายภาค":"ผลการดำเนินงานราย AE"}>
        <PerformanceRows regions={regions} members={Object.values(maps.member||{})} region={region} leads={leads} sales={sales} activeStages={activeStages} leadReady={leadReady} targets={targetData.items} month={leadMonth} onRegion={setRegionFilter} onOwner={id=>toPipeline({owner:id,status:"open"})}/>
      </Panel>}
      {(isSM||isManagement)&&<Panel title="ประมาณการยอดขาย" meta="Expected Close · Net RC"><ForecastRows rows={sales.filter(o=>["open","won"].includes(o.status))} maps={maps} activeStages={activeStages} onOpen={id=>navigate("/opportunity/"+encodeURIComponent(id))}/></Panel>}
      <Panel title="งานที่ต้องติดตาม"><div className="grid grid-cols-2 lg:grid-cols-4 gap-2">{[{label:"With Me",v:assigned.length,action:()=>toPipeline({status:"open",...withMeQuery})},{label:"Overdue",v:isManagement?overdue.length:assignedOverdue.length,action:()=>toPipeline({status:"open",stuck:"1",...(!isManagement?{handler:profile.id}:{})})},{label:dueLabel,v:open.filter(o=>o.expected_close_month===(closeMonth||currentMonthKey())).length,action:()=>toPipeline({status:"open",...(!closeMonth?{due_this_month:"1"}:{}),...(isAE?{owner:profile.id}:{})})},{label:"Lead Follow-up",v:leadReady?lm.followUp:"—",action:()=>leadLink("follow_up")}].map(q=><button key={q.label} type="button" onClick={q.action} className="text-left rounded-md px-2 py-1 hover:bg-secondary"><div className="text-xs text-muted-foreground">{q.label}</div><div className={"text-xl font-bold tabular-nums "+(q.label==="Overdue"?"text-brand":"")}>{q.v}</div></button>)}</div></Panel>
      <div className="grid grid-cols-1 gap-3">
        <Panel title="Pipeline ที่ต้องดำเนินการ" meta={queue.length + " Pipelines"}>
          <div className="flex flex-wrap gap-1.5 mb-3" aria-label="Work queue filters">
            {tabs.map(([id, label]) =>
              <button key={id} type="button" onClick={() => setQueueTab(id)}
                aria-pressed={selectedTab === id}
                className={selectedTab === id
                  ? "px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-primary bg-brand-tint text-brand"
                  : "px-2.5 py-1.5 text-[11px] rounded-lg border border-border hover:bg-secondary"}>
                <span className="block">{label}</span>
                <span className="block text-[10px] font-normal opacity-75">{id === "due" && dueLabel !== "Due This Month" ? DASHBOARD_SELECTED_CLOSE_MONTH_SUBTITLE : DASHBOARD_VIEW_SUBTITLES[id]}</span>
              </button>
            )}
          </div>
          {isManagement && selectedTab === "with" && (
            <p className="mb-2 text-[11px] text-muted-foreground">
              รายการที่ส่งให้คุณหรือทีม Management
            </p>
          )}
          <OpportunityTable rows={queueItems} maps={maps} activeStages={activeStages} emptyMessage={queueEmptyMessage}
            showRegion={isManagement || regionContext.showColumn}
            regionColumn={isManagement}
            onOpen={(id) => navigate("/opportunity/" + encodeURIComponent(id))} />
          <div className="pt-3 flex justify-end">
            <Button size="sm" variant="outline" onClick={() =>
              toPipeline({
                status: "open",
                ...(selectedTab === "with" ? withMeQuery : {}),
                ...(selectedTab === "overdue" ? { stuck: "1", ...(!isManagement ? { handler: profile.id } : {}) } : {}),
                ...(selectedTab === "due" && !closeMonth ? { due_this_month: "1" } : {}),
              })
            }>View All</Button>
          </div>
        </Panel>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Lead ใช้เดือนที่สร้าง · Pipeline ใช้เดือนที่สร้างและเดือนที่คาดว่าจะปิด · กราฟช่องทางใช้วันที่ Won จริง
      </p>
    </div>
  );
}

function Panel({ title, meta, action, children, compact = false }) {
  return (
    <section className={"dashboard-panel rounded-xl border border-border bg-card min-w-0"+(compact?" dashboard-overview-panel":"")}>
      <div className="dashboard-panel-header flex flex-wrap justify-between items-center gap-2">
        <h2 className="geo-panel-title">{title}</h2>
        <div className="flex flex-wrap items-center justify-end gap-2">{meta && <span className="text-xs text-muted-foreground shrink-0">{meta}</span>}{action}</div>
      </div>
      {children}
    </section>
  );
}

function Metric({ title, value, note, onClick, tone }) {
  const children = <>
    <div className="geo-metric-label flex items-center gap-1.5" title={title}>{tone&&<span aria-hidden="true" className={"inline-block h-1.5 w-1.5 rounded-full shrink-0 "+tone}/>}<span>{title}</span></div>
    <div className="geo-metric-value">{value}</div>
    {note&&<div className="geo-metric-note">{note}</div>}
  </>;
  return onClick
    ? <button type="button" onClick={onClick}
        className="dashboard-metric rounded-lg border border-border bg-card text-left hover:border-brand/40 hover:bg-secondary/20 min-w-0">{children}</button>
    : <div className="dashboard-metric rounded-lg border border-border bg-card min-w-0">{children}</div>;
}

function LeadAchievement({ actual, targets }) {
  if (!targets.length) return actual.toLocaleString();
  const ordered=[...targets].sort((a,b)=>Number(a.ownership==="personal")-Number(b.ownership==="personal"));
  return <div className="space-y-1">{ordered.map((t,i)=>{
    const target=Number(t.target_value),pct=actual/target*100;
    return <div key={t.target_id}>
      {ordered.length>1&&<div className="text-[11px] font-normal tracking-normal text-muted-foreground">{t.ownership==="personal"?"เป้าหมายส่วนตัว":"เป้าหมายที่กำหนด"}</div>}
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className={i?"text-sm":""}>{actual.toLocaleString()}</span><span className="text-xs font-normal text-muted-foreground">/ {target.toLocaleString()}</span>
        <span className="ml-auto text-xs font-medium tracking-normal">{pct.toFixed(1)}%</span>
      </div>
      <div role="progressbar" aria-label="Lead Achievement" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.max(0,pct))} aria-valuetext={pct.toFixed(1)+"%"} className="h-1 rounded-full bg-secondary"><div className="h-full rounded-full bg-brand" style={{width:Math.min(100,Math.max(0,pct))+"%"}}/></div>
    </div>;
  })}</div>;
}

function BarList({ rows, onSelect }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.count)) return <EmptyRow />;
  return <div className="space-y-2">
    {rows.map((row) =>
      <button type="button" key={row.id} onClick={() => onSelect(row.id)} className="w-full text-left group rounded-md hover:bg-secondary/50 py-0.5">
        <div className="flex justify-between items-center gap-2 text-[12px] mb-1">
          <span className="font-medium group-hover:text-brand">{row.name}</span>
          <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">{row.count} · {formatTHB(row.value)}</span>
        </div>
        <div className="h-2 bg-secondary rounded-full overflow-hidden">
          <div className="h-full bg-brand/75 rounded-full" style={{ width: (row.value / max * 100) + "%" }} />
        </div>
      </button>
    )}
  </div>;
}

function BreakdownTable({ rows, label, onSelect }) {
  if (!rows.length) return <EmptyRow />;
  return <div className="overflow-x-auto">
    <table className="w-full text-[12px]">
      <thead><tr className="text-muted-foreground border-b border-border">
        <th className="text-left font-medium py-2">{label}</th>
        <th className="text-right font-medium py-2">Pipelines</th>
        <th className="text-right font-medium py-1.5">Net RC</th>
      </tr></thead>
      <tbody>{rows.map((row) =>
        <tr key={row.id} className="border-b last:border-0 border-border">
          <td className="py-2"><button type="button" className="font-medium text-left hover:text-brand hover:underline"
            onClick={() => onSelect(row.id)}>{row.name}</button></td>
          <td className="py-2 text-right tabular-nums">{row.count}</td>
          <td className="py-2 text-right tabular-nums font-medium">{formatTHB(row.value)}</td>
        </tr>
      )}</tbody>
    </table>
  </div>;
}

function OpportunityTable({ rows, maps, activeStages = [], showRegion = false, regionColumn = false, emptyMessage = "ไม่มี Pipeline ในรายการนี้", onOpen }) {
  if (!rows.length) return <EmptyRow message={emptyMessage} />;
  return <div className="overflow-x-auto">
    <table className={`w-full table-fixed text-[12px] ${regionColumn ? "min-w-[620px]" : "min-w-[460px]"}`}>
      <colgroup>
        {/* Give customer names the remaining space without stretching Stage/Net RC. */}
        <col />
        {regionColumn && <col className="w-[118px]" />}
        <col className="w-[106px]" />
        <col className="w-[156px]" />
      </colgroup>
      <thead><tr className="border-b border-border text-muted-foreground">
        <th className="py-1.5 text-left font-medium">Customer</th>
        {regionColumn && <th className="py-1.5 pr-2 text-left font-medium">Region</th>}
        <th className="py-1.5 text-left font-medium">Stage</th>
        <th className="py-1.5 text-right font-medium">Net RC</th>
      </tr></thead>
      <tbody>{rows.map((o) => {
        const stageDisplay = pipelineStageDisplay(o, activeStages, maps.stage);
        return (
          <tr className="border-b border-border last:border-0" key={o.id}>
            <td className="py-2 pr-2 align-middle">
              <div className="flex min-w-0 flex-col justify-center gap-0.5">
                <button type="button" className="block w-full min-w-0 truncate text-left font-medium leading-5 hover:text-brand hover:underline"
                  title={o.customer_name} onClick={() => onOpen(o.id)}>{o.customer_name}</button>
                {showRegion && !regionColumn && (
                  <span className="block min-w-0 truncate text-[10px] leading-4 text-muted-foreground">
                    {maps.region[o.region_id]?.name || o.region_id || "Unassigned Region"}
                  </span>
                )}
              </div>
            </td>
            {regionColumn && (
              <td className="py-2 pr-2 align-middle text-[11px] text-muted-foreground">
                <span className="block truncate" title={maps.region[o.region_id]?.name || o.region_id || "Unassigned Region"}>
                  {maps.region[o.region_id]?.name || o.region_id || "Unassigned Region"}
                </span>
              </td>
            )}
            <td className="py-2 align-middle">
              <span title={stageDisplay.label}
                className={`inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-[18px] ${DASHBOARD_STAGE_BADGE_TONES[stageDisplay.tone] || DASHBOARD_STAGE_BADGE_TONES.neutral}`}>
                <span className="min-w-0 truncate">{stageDisplay.label}</span>
              </span>
            </td>
            <td className="py-2 text-right align-middle font-medium tabular-nums whitespace-nowrap">{formatTHB(o.pipeline_value || 0)}</td>
          </tr>
        );
      })}</tbody>
    </table>
  </div>;
}

function EmptyRow({ message = "ไม่มี Pipeline ในรายการนี้" }) {
  return <div className="text-[12px] text-muted-foreground py-7 text-center">{message}</div>;
}

function PerformanceRows({regions,members,region,leads,sales,activeStages,leadReady,targets,month,onRegion,onOwner}){
 const byRegion=!region&&regions.length>1;
 const groups=byRegion?regions:members.filter(m=>m.active&&m.app_role==="ae"&&(region?m.region_ids?.includes(region):regions.some(r=>m.region_ids?.includes(r.id))));
 const rows=groups.map(g=>{const p=sales.filter(o=>byRegion?o.region_id===g.id:o.owner_id===g.id),l=leads.filter(o=>byRegion?o.region_id===g.id:o.owner_user_id===g.id),open=p.filter(o=>o.status==="open");const target=(!byRegion&&region&&g.region_ids?.some(id=>id!==region))?undefined:targets.find(t=>t.target_month===month&&t.target_type==="lead"&&t.ownership==="assigned"&&t.target_scope===(byRegion?"region":"ae")&&t.scope_id===g.id&&Number(t.target_value)>0)?.target_value;return {g,l:l.length,target,open:open.length,won:p.filter(o=>o.status==="won").length,lost:p.filter(o=>o.status==="lost").length,stage:activeStages.map(s=>open.filter(o=>o.stage_id===s.id).length),v:sumValue(open)};}).sort((a,b)=>b.v-a.v);
 const countClass=n=>n===0?"text-muted-foreground/70":"";
 return <div className="overflow-x-auto rounded-lg border border-border">
  <table className="dashboard-performance-table w-full min-w-[660px] text-[13px]">
   <thead className="text-xs text-muted-foreground">
    <tr className="dashboard-performance-group border-b">
     <th rowSpan={2} scope="col" className="text-left font-semibold whitespace-nowrap">{byRegion?"Region":"AE Owner"}</th>
     <th className="dashboard-performance-lead text-center font-semibold border-l" scope="colgroup">Lead</th>
     <th colSpan={activeStages.length+4} className="dashboard-performance-pipeline text-center font-semibold border-l" scope="colgroup">Pipeline</th>
    </tr>
    <tr className="dashboard-performance-labels border-b">
     <th scope="col" className="dashboard-performance-lead text-center border-l font-medium whitespace-nowrap">New Leads</th>
     <th scope="col" className="text-center border-l font-semibold">Open</th>
     {activeStages.map(s=><th key={s.id} scope="col" className="text-center font-medium whitespace-nowrap">{s.name}</th>)}
     <th scope="col" className="text-center font-medium text-emerald-700 dark:text-emerald-400">Won</th>
     <th scope="col" className="text-center font-medium text-red-700 dark:text-red-400">Lost</th>
     <th scope="col" className="text-right font-semibold whitespace-nowrap">Open Net RC</th>
    </tr>
   </thead>
   <tbody>{rows.map(r=><tr key={r.g.id} className="border-b last:border-0">
    <td className="pr-3 whitespace-nowrap"><button type="button" className="text-left font-medium hover:underline" onClick={()=>byRegion?onRegion(r.g.id):onOwner(r.g.id)}>{r.g.name}</button></td>
    <td className={"text-center tabular-nums border-l "+(leadReady?countClass(r.l):"text-muted-foreground")}>
     <span className={leadReady&&r.l>0?"font-semibold":""}>{leadReady?r.l:"—"}</span>
     {leadReady&&r.target&&<span className="block text-[11px] text-muted-foreground whitespace-nowrap">{"/ "+r.target+" · "+(r.l/r.target*100).toFixed(0)+"%"}</span>}
    </td>
    <td className={"text-center tabular-nums border-l font-semibold "+countClass(r.open)}>{r.open}</td>
    {r.stage.map((n,i)=><td key={i} className={"text-center tabular-nums "+countClass(n)}>{n}</td>)}
    <td className={"text-center tabular-nums "+(r.won>0?"text-emerald-700 dark:text-emerald-400 font-medium":countClass(r.won))}>{r.won}</td>
    <td className={"text-center tabular-nums "+(r.lost>0?"text-red-700 dark:text-red-400 font-medium":countClass(r.lost))}>{r.lost}</td>
    <td className={"text-right tabular-nums whitespace-nowrap font-medium "+countClass(r.v)}>{formatTHB(r.v)}</td>
   </tr>)}</tbody>
  </table>
 </div>;
}
function ForecastRows({rows,maps,activeStages,onOpen}){
 const [expanded,setExpanded]=useState({}),[show,setShow]=useState(false);
 const group=(items,fn)=>{const out=new Map();for(const o of items){const id=fn(o)||"—";if(!out.has(id))out.set(id,[]);out.get(id).push(o);}return [...out.entries()];};
 const cols=[{id:"won",name:"Won"},...activeStages.map(s=>({id:s.id,name:s.name}))];
 const value=(items,k)=>sumValue(items.filter(o=>k==="won"?o.status==="won":o.status==="open"&&o.stage_id===k));
 function render(items,depth,path){const keyFn=[o=>o.region_id,o=>o.owner_id,o=>o.business_id||o.customer_name,o=>o.id][depth];return group(items,keyFn).map(([id,subset])=>{const k=JSON.stringify([...path,id]),name=depth===0?maps.region?.[id]?.name||id:depth===1?maps.member?.[id]?.name||id:depth===2?subset[0].customer_name||id:(maps.category?.[subset[0].product_category_id]?.name||id)+" · "+id;return <React.Fragment key={k}><tr className="border-b"><td className="py-2 pr-3" style={{paddingLeft:depth*16}}><button type="button" className="text-left hover:underline" aria-expanded={depth<3?!!expanded[k]:undefined} onClick={()=>depth===3?onOpen(id):setExpanded(old=>({...old,[k]:!old[k]}))}>{depth<3?(expanded[k]?"− ":"+ "):""}{name}</button></td>{cols.map(c=><td key={c.id} className="text-right whitespace-nowrap tabular-nums">{formatTHB(value(subset,c.id))}</td>)}</tr>{depth<3&&expanded[k]&&render(subset,depth+1,[...path,id])}</React.Fragment>;});}
 return <details onToggle={e=>setShow(e.currentTarget.open)}><summary className="cursor-pointer text-sm text-muted-foreground">ดูรายละเอียดรายภาค / AE / ลูกค้า</summary>{show&&<div className="mt-2 overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead><tr className="border-b"><th className="text-left py-2">Region / AE / Customer</th>{cols.map(c=><th key={c.id} className="text-right">{c.name}</th>)}</tr></thead><tbody>{render(rows,0,[])}</tbody></table></div>}</details>;
}
