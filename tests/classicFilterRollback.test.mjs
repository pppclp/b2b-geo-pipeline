import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const filter = readFileSync(new URL("../src/components/FilterBar.jsx",import.meta.url),"utf8");
const pipeline = readFileSync(new URL("../src/pages/Pipeline.jsx",import.meta.url),"utf8");
const listFilters = readFileSync(new URL("../src/lib/pipelineListFilters.js",import.meta.url),"utf8");

test("FilterBar keeps stable dropdown component identity and accessible labels",()=>{
  const selectorAt=filter.indexOf("const SelectWrap =");
  const pageAt=filter.indexOf("export default function FilterBar");
  assert.ok(selectorAt>=0 && selectorAt<pageAt,"SelectWrap must be declared outside render");
  assert.match(filter,/value=\{value \|\| "all"\}/);
  assert.match(filter,/aria-label=\{label\}/);
});

test("Compact English quick filters retain access to all existing advanced fields",()=>{
  for(const key of ["close_month","region","owner","stage","status",
    "created_month","handler","product_category","sales_channel",
    "ccp_check_result","scenario","working_with"]){
    assert.ok(filter.includes(`filters.${key}`),`${key} dropdown is missing`);
  }
  for(const component of ["Popover","SearchableSelect","MonthPicker"]){
    assert.ok(filter.includes(component),`${component} is missing`);
  }
  for(const label of ["Active Filters","More Filters","Reset to Default","Show Results"]){
    assert.ok(filter.includes(label),`${label} is missing`);
  }
  assert.ok(!filter.includes("shouldShowDropdown"));
  assert.match(filter,/master\?\.Stage/);
  assert.match(filter,/master\?\.TeamMember/);
});

test("Pipeline board and list share one scoped filtered data set",()=>{
  assert.match(pipeline,/scopedOpportunities\.filter\(\(o\) =>/);
  assert.ok(!pipeline.includes("applyPipelineFilters"));
  assert.match(pipeline,/const sorted = useMemo\(\(\) => sortPipelineRows\(filtered, sort\)/);
  assert.match(pipeline,/const filteredWithoutStage = useMemo/);
  assert.match(pipeline,/const filtered = useMemo\(\(\) => filters\.stage/);
  assert.match(pipeline,/sorted\.filter\(\(o\) => o\.status === "open" && o\.stage_id/);
  assert.match(pipeline,/requiresStageReview\(op, activeStages\)/);
  assert.ok(pipeline.includes('navigate("/review-queue?tab=stage")'));
  assert.match(pipeline,/sorted\.map\(\(o\) =>/);
  assert.match(pipeline,/if \(loading \|\| error\) return \(/);
  assert.match(pipeline,/error&&<Button[^>]*onClick=\{refresh\}/);
  assert.match(pipeline,/User_Region/);
  assert.match(pipeline,/matchesPipelineFilters\(o, filters, filterContext/);
  assert.match(listFilters,/f\.status/);
  assert.match(listFilters,/f\.region/);
  assert.match(listFilters,/f\.product_category/);
});


test("List is default while Sort and Stage quick filters share the canonical Pipeline filters",()=>{
  assert.match(pipeline,/const \[view, setView\] = useState\("list"\)/);
  assert.match(pipeline,/const \[sort, setSort\] = useState\("close_month"\)/);
  assert.match(pipeline,/Quick filter by Stage/);
  assert.match(pipeline,/onClick=\{\(\)=>chooseStage\(stage\.id\)\}/);
  assert.match(pipeline,/onFilter\("stage",id\)/);
  assert.match(pipeline,/aria-pressed=\{!leadView&&filters\.stage===stage\.id&&filters\.status==="open"\}/);
  assert.match(pipeline,/min-w-\[1365px\]/);
  assert.match(pipeline,/min-w-\[1250px\]/);
  assert.match(pipeline,/stageCounts\.get\(stage\.id\)/);
});


test("Pipeline list separates owner and Current Handler, prioritizes assigned Working With and retains contextual Region",()=>{
  assert.match(pipeline,/AE Owner<\/th>/);
  assert.match(pipeline,/Current Handler<\/th>/);
  assert.match(pipeline,/const ownerName = maps\.member\[o\.owner_id\]/);
  assert.match(pipeline,/currentHandlerSummary\(o, maps\.member, master\?\.WorkingWithOption/);
  assert.match(pipeline,/handlerSummary\.isWorkingWith/);
  assert.match(pipeline,/title=\{handlerSummary\.title\}/);
  assert.match(pipeline,/regionContext\.showColumn/);
  assert.match(pipeline,/maps\.region\[o\.region_id\]/);
  assert.match(pipeline,/o\.status !== "open"/);
  assert.doesNotMatch(pipeline,/o\.support_needed/);
  assert.match(pipeline,/OverdueTags op=\{o\}/);
  assert.match(pipeline,/onClick=\{\(\) => openQuickView\(o\.id\)\}/);
  assert.match(pipeline,/Product details:/);
  assert.ok(!pipeline.includes('>Status</th>'),"Do not repeat default Open in a status column");
});


test("Unified Lead workspace uses a single ordered selector without mixing opportunity counts",()=>{
  const bar=pipeline.slice(pipeline.indexOf("const stageBar="),pipeline.indexOf("const onCreated="));
  assert.ok(bar.indexOf('chooseStage("lead")')<bar.indexOf("All Pipelines"));
  assert.ok(bar.indexOf("All Pipelines")<bar.indexOf("activeStages.map"));
  assert.match(bar,/filteredWithoutStage\.length/);
  assert.doesNotMatch(pipeline,/aria-label="Pipeline stage"/);
  assert.match(pipeline,/params\.get\("stage"\)!=="lead"/);
  assert.match(pipeline,/startLead onClose/);
});


test("Unified controls remain visible even when an older backend is connected; Lead writes fail closed",()=>{
  const modal=readFileSync(new URL("../src/components/CreatePipelineModal.jsx",import.meta.url),"utf8");
  assert.match(pipeline,/const leadView=params\.get\("stage"\)==="lead"/);
  assert.doesNotMatch(pipeline,/leadEnabled&&/);
  assert.match(pipeline,/overflow-visible py-1/);
  assert.match(pipeline,/shadow-\[inset_0_0_0_1px_currentColor\]/);
  assert.match(modal,/\{!initialLead&&<div className="space-y-2">/);
  assert.match(modal,/if \(hasErrors \|\| saving \|\| \(isLead&&!leadReady\)\) return/);
  assert.match(modal,/disabled=\{saving\|\|\(isLead&&!leadReady\)\}/);
});

 test("Lead and Pipeline share identical header, chip size, and view-sensitive Excel action",()=>{assert.equal((pipeline.match(/const header=<PageHeader/g)||[]).length,1);assert.equal((pipeline.match(/\{header\}/g)||[]).length,2);assert.match(pipeline,/downloadLeadExcel\(filterLeadRows\(fresh.items,leadFilters\),maps\)/);assert.match(pipeline,/leadCount===null\?"—":leadCount/);assert.equal((pipeline.match(/inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-solid/g)||[]).length,3);});
