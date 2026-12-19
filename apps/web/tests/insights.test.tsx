// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type Keycloak from "keycloak-js";
import { createApi, type Analytics, type Groups, type ReportSchedule, type Review } from "../app/api";
import { RunInsights, CaseQuestions } from "../app/insights";
import { ScanPreview, validateDraft } from "../app/scan-preview";

const header = "order_id,amount_idr,date";
const line = "O-2,999999999999,2024-02-29";
const item: Review = {
  caseId: "case2", orderId: "O-2", state: "OPEN", version: 3, classification: "AMOUNT_MISMATCH",
  expectedIdr: "2000000", receivedIdr: "1970000", differenceIdr: "30000", sources: [], decisions: [],
  investigations: ["prior", "latest"].map(investigationId => ({
    investigationId, summary: "Check fees", status: "POSSIBLE_FEE", evidenceRefs: ["orders:3"],
  })),
};
const report: Analytics = {
  runId: "r1", total: 54, matched: 50, open: 3, resolved: 1, chargebacks: 2, highPriority: 2,
  highPriorityCaseIds: ["case2", "case3"], thresholdIdr: "30000", ruleVersion: 7,
  expectedIdr: "9999999999999999", receivedIdr: "9999999999969999", differenceIdr: "30000",
  byClassification: { MATCHED: 50, AMOUNT_MISMATCH: 2, CHARGEBACK_REVIEW: 2 },
};
const revision: Groups = { ...report, items: [item], nextCursor: "next" };
const schedule: ReportSchedule = {
  id: "s1", runId: "r1", intervalHours: 6, nextDue: "2026-12-01T12:00:00Z",
  state: "ACTIVE", reportCount: 0, lastReport: null,
};
const request = vi.fn();
function reply(value: unknown) {
  request.mockResolvedValueOnce(new Response(JSON.stringify(value)));
}
function context() {
  vi.stubGlobal("fetch", request);
  const client = { updateToken: vi.fn(), token: "synthetic" } as unknown as Keycloak;
  return { api: createApi(client).reconciliation("org1"), perform: async (work: () => Promise<void>) => work() };
}
function click(name: string) { fireEvent.click(screen.getByRole("button", {name})); }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); request.mockReset(); });

test("draft validation preserves exact IDR and settlement identifiers, normalizing CRLF", () => {
  expect(validateDraft("orders", header+"\r\n"+line)).toBe(header+"\n"+line+"\n");
  const split = "settlement_id,order_id,amount_idr,date\nS1,"+line+"\nS2,"+line;
  expect(validateDraft("settlements", split)).toBe(split+"\n");
  expect(() => validateDraft("settlements", split.replace("S2,", "S1,"))).toThrow(/line 3/);
  expect(() => validateDraft("orders", split)).toThrow(/header/);
  expect(() => validateDraft("orders", header+"\n"+(line+"\n").repeat(10001))).toThrow(/10,000/);
});

test.each(["X,1,2025-02-29","X,0,2026-01-01","X,1.2,2026-01-01","X,1000000000000,2026-01-01",
  "=cmd,1,2026-01-01",line])("rejects invalid or duplicate OCR record %s at the correct line", row => {
  expect(() => validateDraft("orders", [header,line,row].join("\n"))).toThrow(/line 3/);
});

test("scan preview requires renewed confirmation after editing and stages only the reviewed file", async () => {
  const changed = vi.fn();
  // jsdom lacks DataTransfer and File.text. Simulate only the browser file handoff.
  const staged: File[] = [];
  vi.stubGlobal("DataTransfer", class {
    files = staged;
    items = { add: (file: File) => staged.push(file) };
  });
  render(<><ScanPreview/><form id="pair" onChange={changed}><input name="orders" type="file" aria-label="Target"/></form></>);
  const target = screen.getByLabelText("Target");
  Object.defineProperty(target, "files", {value: [], writable: true});
  fireEvent.click(screen.getByText("Review a scanned page"));
  const input = screen.getByLabelText("OCR preview file");
  const upload = (lines:string[]) => fireEvent.change(input, {target:{files:[
    {size: 100, text: async () => JSON.stringify({format:"reconcile-scan-v1",page:4,lines})},
  ]}});
  upload([header,line+"\n"+line]);
  await screen.findByRole("alert");
  upload([header,line,line]);
  const text = await screen.findByLabelText(/Page 4/);
  const checkbox = screen.getByRole("checkbox");
  click("Use verified rows");
  expect(staged).toHaveLength(0);
  fireEvent.click(checkbox);
  click("Use verified rows");
  expect(screen.getByRole("alert").textContent).toContain("line 3");
  fireEvent.change(text,{target:{value:header+"\n"+line}});
  expect((checkbox as HTMLInputElement).checked).toBe(false);
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(checkbox);
  click("Use verified rows");
  expect(changed).toHaveBeenCalledTimes(1);
  expect(staged[0].name).toBe("orders-page-4.csv");
  expect(staged[0].size).toBe((header+"\n"+line+"\n").length);
  expect(screen.getByRole("status").textContent).toContain("Verify the pair");
});

test("reviewer sees full-run totals, current-page priorities and only this run's schedules", async () => {
  reply(report); reply([schedule, {...schedule,id:"s2",runId:"r2",intervalHours:12}]);
  const props = {...context(),role:"REVIEWER" as const,runId:"r1",revision};
  const view = render(<RunInsights {...props}/>);
  click("Run insights");
  await screen.findByText("2 of 3 open");
  expect(request.mock.calls[0][0]).toMatch(/organizations\/org1\/runs\/r1\/analytics$/);
  expect(screen.getByText(/All groups/).textContent).toContain("Rp9,999,999,999,999,999");
  expect(screen.getByLabelText("CHARGEBACK_REVIEW").getAttribute("max")).toBe("54");
  fireEvent.click(screen.getByText("Priority cases"));
  screen.getByText("O-2");
  screen.getByText(/Every 6h/);
  expect(screen.queryByText(/Every 12h/)).toBeNull();
  for (const name of ["Save rule","Schedule report","Cancel schedule"]) expect(screen.queryByText(name)).toBeNull();
  view.rerender(<RunInsights {...props} revision={{...revision, items:[]}}/>);
  expect(screen.queryByText("2 of 3 open")).toBeNull();
});

test("admin edits a versioned threshold and reloads the aggregate", async () => {
  reply(report); reply([]);
  render(<RunInsights {...context()} role="ADMIN" runId="r1" revision={revision}/>);
  click("Run insights");
  const input = await screen.findByLabelText("Workspace threshold in IDR");
  expect(screen.queryByText("Schedule report")).toBeNull();
  fireEvent.change(input,{target:{value:"0"}});
  click("Save rule");
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.change(input,{target:{value:"50000"}});
  reply({version:8,thresholdIdr:"50000"}); reply({...report,ruleVersion:8,thresholdIdr:"50000"}); reply([]);
  click("Save rule");
  await screen.findByText(/Priority threshold · v8/);
  const [url,options] = request.mock.calls[2];
  expect(url).toMatch(/org1\/review-rule$/);
  expect(options.method).toBe("PUT");
  expect(JSON.parse(options.body)).toEqual({thresholdIdr:"50000",version:7});
});

test("analyst schedules and cancels reports without reimporting", async () => {
  reply(report); reply([]);
  render(<RunInsights {...context()} role="ANALYST" runId="r1" revision={revision}/>);
  click("Run insights");
  const hours = await screen.findByLabelText("Repeat every (hours)");
  expect(screen.queryByText("Save rule")).toBeNull();
  fireEvent.change(hours,{target:{value:"6"}});
  reply(schedule); reply(report); reply([schedule]);
  click("Schedule report");
  await screen.findByText("Cancel schedule");
  const [url,options] = request.mock.calls[2];
  expect(url).toMatch(/org1\/report-schedules$/);
  expect(options.headers["Idempotency-Key"]).toBeTruthy();
  expect(JSON.parse(options.body)).toEqual({runId:"r1",intervalHours:6,due:expect.any(String)});
  const cancelled = {...schedule,state:"CANCELLED"};
  reply(cancelled); reply(report); reply([cancelled]);
  click("Cancel schedule");
  await screen.findByText(/CANCELLED/);
  expect(request.mock.calls[5][0]).toMatch(/report-schedules\/s1\/cancel$/);
  expect(screen.queryByText("Cancel schedule")).toBeNull();
  expect(request.mock.calls.some(([url])=>url.includes("/imports"))).toBe(false);
});

test("case questions bind to latest investigation, show cited evidence and handle abstention", async () => {
  render(<CaseQuestions {...context()} item={item}/>);
  fireEvent.click(screen.getByText("Ask about this case"));
  const question = screen.getByLabelText("Follow-up question");
  fireEvent.change(question,{target:{value:"  "}});
  click("Ask");
  expect(request).not.toHaveBeenCalled();
  reply({answer:"Check the fee.",status:"SUPPORTED",engine:"local-rules-v1",evidenceRefs:["orders:3","BANK v1"]});
  fireEvent.change(question,{target:{value:"  Why this fee?  "}});
  click("Ask");
  await screen.findByText("orders:3 · BANK v1");
  const [url,options]=request.mock.calls[0];
  expect(url).toMatch(/org1\/cases\/case2\/questions$/);
  expect(JSON.parse(options.body)).toEqual({question:"Why this fee?",version:3,investigationId:"latest"});
  reply({answer:"",status:"INSUFFICIENT_EVIDENCE",engine:"local-rules-v1",evidenceRefs:[]});
  click("What should I check next?");
  await screen.findByText("Manual verification needed");
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(request).toHaveBeenCalledTimes(2);
});
