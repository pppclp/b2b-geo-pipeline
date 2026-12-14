// Unwrap the batch response without disguising critical API failures as an
// empty Pipeline. Permission failures on optional masters may be expected.
const REQUIRED = new Set(["Opportunity", "TeamMember", "Stage"]);

export function unpackEntityBatch(entities, replies) {
  if (!Array.isArray(replies) || replies.length !== entities.length) {
    throw new Error("Data synchronization failed: incomplete backend batch response");
  }
  return entities.map((entity, index) => {
    const reply = replies[index];
    if (reply?.status === 200 && Array.isArray(reply.body)) return reply.body;
    const status = reply?.status ?? "invalid";
    if (REQUIRED.has(entity)) {
      const hint = status === 401 ? "Session expired; please sign in again"
        : status === 403 ? "Access to this data was denied"
        : "Check the Apps Script deployment and Sheet bindings";
      const serverMessage = typeof reply?.body?.message === "string"
        ? reply.body.message.replace(/[\r\n\t]+/g, " ").trim().slice(0, 240)
        : "";
      // A response like Opportunity (503) alone hides the actual backend
      // explanation (wrong workbook, missing sheet or UAT mismatch).
      // Preserve the server error so UAT can diagnose failures without
      // mistaking them for zero Pipelines. Do not log request tokens.
      throw new Error(`Cannot load ${entity} (${status}). ${serverMessage ? serverMessage + ". " : ""}${hint}`);
    }
    // A genuine permission denial may hide an optional master. Any other
    // failure is NOT an empty dataset: block misleading dashboard figures.
    if (status === 403) return [];
    const reason = typeof reply?.body?.code === "string" ? reply.body.code : "DATA_SOURCE_ERROR";
    throw new Error(`Cannot load ${entity} (${status}, ${reason}). Check Apps Script deployment and sheet schema.`);
  });
}


/**
 * Initial screen data shares one authenticated read-only Core batch.
 * This avoids a second Apps Script lock acquisition for Tasks while retaining
 * the existing per-entity permission checks and the fail-closed loading UI.
 */
export async function fetchStartupData(entities, fetchBatch, {includeLeads=false}={}) {
  const requests = entities.map((entity) => ({
    path: `entities/${entity}`, query: { sort: "-created_date" },
  }));
  requests.push({ path: "tasks" });
  requests.push({ path: "config/sales-channels" });
  requests.push({ path: "config/field-options/ccp_check_result" });
  if(includeLeads) requests.push({path:"leads"});
  const replies = await fetchBatch(requests);
  if (!Array.isArray(replies) || replies.length !== requests.length) {
    throw new Error("Data synchronization failed: incomplete backend batch response");
  }
  const records = unpackEntityBatch(entities, replies.slice(0, entities.length));
  const taskReply = replies[entities.length];
  if (taskReply?.status !== 200 || !Array.isArray(taskReply.body?.items)) {
    const status = taskReply?.status ?? "invalid";
    const code = typeof taskReply?.body?.code === "string" ? taskReply.body.code : "DATA_SOURCE_ERROR";
    throw new Error(`Cannot load Tasks (${status}, ${code}). Check Apps Script deployment and task configuration.`);
  }
  const channelReply = replies[entities.length + 1];
  if (channelReply?.status !== 200 || !Array.isArray(channelReply.body?.options) ||
      !channelReply.body.options.length ||
      channelReply.body.options.some(option => !option || typeof option.value !== "string" || !option.value.trim() ||
        typeof option.label !== "string" || !option.label.trim())) {
    const status = channelReply?.status ?? "invalid";
    throw new Error(`Cannot load Sales Channel Config (${status}). Deploy compatible Apps Script and verify Field_Options.`);
  }
  const ccpReply = replies[entities.length + 2];
  if (ccpReply?.status !== 200 || !Array.isArray(ccpReply.body?.options) ||
      !ccpReply.body.options.length ||
      ccpReply.body.options.some(option => !option || typeof option.value !== "string" || !option.value.trim() ||
        typeof option.label !== "string" || !option.label.trim())) {
    const status = ccpReply?.status ?? "invalid";
    throw new Error(`Cannot load CCP+ Config (${status}). Deploy compatible Apps Script and verify Field_Options.`);
  }
  const leadReply=includeLeads?replies[entities.length+3]:null;
  const leadSeed=leadReply?.status===200&&Array.isArray(leadReply.body?.items)?leadReply.body.items:null;
  return { records, leadSeed, taskEntries: taskReply.body.items,
    salesChannelOptions: channelReply.body.options, ccpCheckOptions: ccpReply.body.options };
}
