// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type Keycloak from "keycloak-js";
import { createApi, type Role } from "../app/api";
import Reconciliation from "../app/reconciliation";

const run = { runId: "run1", importId: "imp1", status: "COMPLETED", ruleVersion: "v1" };
const group = {
  caseId: "case1", orderId: "O2", classification: "AMOUNT_MISMATCH", version: 1,
  state: "OPEN", expectedIdr: "2000000", receivedIdr: "1970000", differenceIdr: "30000",
};
const groups = {
  items: [group], total: 5, open: 4, matched: 1, expectedIdr: "9999999999989999",
  receivedIdr: "10000000000004999", differenceIdr: "-15000", nextCursor: null,
};
const review = {
  ...group, investigations: [], decisions: [], sources: [
    { file: "orders", record: 3, ref: "orders:3", orderId: "O2", amountIdr: "2000000", date: "2026-12-01" },
  ],
};
const request = vi.fn();
function reply(body: unknown, status = 200) {
  request.mockResolvedValueOnce(new Response(JSON.stringify(body), {status}));
}
function open(role: Role) {
  vi.stubGlobal("fetch", request);
  const auth = { updateToken: vi.fn(), token: "synthetic" } as unknown as Keycloak;
  render(<Reconciliation api={createApi(auth).reconciliation("org1")} org={{ role, id:"org1", name:"Test" }}
    close={vi.fn()} expire={vi.fn()} />);
}
async function click(name: string) {
  const button = await screen.findByRole("button", {name});
  await waitFor(() => expect(button.matches(":disabled")).toBe(false));
  fireEvent.click(button);
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); request.mockReset(); });

test("analyst validates multipart input, runs matching and investigates without making a decision", async () => {
  reply([]);
  open("ANALYST");
  await screen.findByText(/No runs yet/);
  expect(screen.queryByText("Auto-matched")).toBeNull();
  for (const label of ["Orders CSV", "Settlements CSV"]) {
    fireEvent.change(screen.getByLabelText(label), {target: {files:[new File(["a"], "demo.csv")]}});
  }
  reply({file:"orders",record:3,field:"amount_idr",reason:"Invalid integer"},422);
  const form = screen.getByLabelText("Orders CSV").closest("form")!;
  fireEvent.submit(form);
  await screen.findByText("orders · record 3 · amount_idr · Invalid integer");
  const upload = request.mock.calls[1][1];
  expect(upload.body.get("orders")).toBeInstanceOf(File);
  expect(upload.body.get("settlements")).toBeInstanceOf(File);
  expect(upload.headers["Content-Type"]).toBeUndefined();
  expect(upload.headers["Idempotency-Key"]).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Orders CSV"), {target:{files:[new File(["b"],"fixed.csv")]}});
  reply({ importId:"imp1", orderCount:4, settlementCount:5 });
  fireEvent.submit(form);
  await screen.findByText("4 orders · 5 settlements");
  expect(request.mock.calls[2][1].headers["Idempotency-Key"]).not.toBe(upload.headers["Idempotency-Key"]);
  reply(run); reply([run]); reply(groups);
  await click("Start run");
  await screen.findByText("Rp9,999,999,999,989,999");
  expect(screen.getByText("Rp−15,000")).toBeTruthy();
  expect(screen.getByText("20%")).toBeTruthy();
  reply(review);
  await click("View O2");
  reply({}); reply({...review, investigations:[{ investigationId:"i", status:"POSSIBLE_FEE",
    summary:"Possible fee of Rp30000", evidenceRefs:["orders:3","DEMO-1 §4.2"] }]}); reply(groups);
  await click("Investigate");
  await screen.findByText("Possible fee of Rp30000");
  expect(request.mock.calls[7][0]).toMatch(/org1\/cases\/case1\/investigations$/);
  expect(request.mock.calls[7][1].body).toBe('{"version":1}');
  expect(screen.queryByText("Approve")).toBeNull();
});

test("review requires a reason and a fresh version, preserves a retry key and removes actions on resolution", async () => {
  reply([run]); reply(groups); reply(review);
  open("REVIEWER");
  await click("View O2");
  const reason = await screen.findByLabelText("Reason");
  expect(screen.queryByText("Investigate")).toBeNull();
  fireEvent.change(reason, {target:{value:"  "}});
  expect(screen.getByText("Approve").matches(":disabled")).toBe(true);
  fireEvent.change(reason, {target:{value:"Check amount"}});
  fireEvent.click(screen.getByLabelText("orders:3"));
  request.mockRejectedValueOnce(new Error("offline"));
  await click("Reject");
  await screen.findByRole("alert");
  reply({},409);
  await click("Reject");
  await screen.findByRole("alert");
  expect(request.mock.calls[3][1].headers["Idempotency-Key"]).toBe(request.mock.calls[4][1].headers["Idempotency-Key"]);
  expect(JSON.parse(request.mock.calls[3][1].body)).toEqual({ version:1, action:"REJECT", reason:"Check amount", evidenceRefs:["orders:3"] });
  reply({...review, version:2}); reply(groups);
  await click("Refresh case");
  await screen.findByText(/OPEN · Version 2/);
  fireEvent.change(screen.getByLabelText("Reason"), {target:{value:"Verified"}});
  reply({}); reply({...review,version:3,state:"RESOLVED"}); reply({...groups, open:3});
  await click("Approve");
  await screen.findByText(/RESOLVED · Version 3/);
  expect(JSON.parse(request.mock.calls[7][1].body).version).toBe(2);
  expect(screen.queryByText("Approve")).toBeNull();
});

test("admin reads pages, exports scoped CSV and sees audit history without mutation controls", async () => {
  reply([run]); reply({...groups, nextCursor:"abc+/="}); reply(groups);
  open("ADMIN");
  await click("Next page");
  await screen.findByText("Page 2");
  expect(request.mock.calls[2][0]).toContain("cursor=abc%2B%2F%3D");
  expect(screen.queryByText("Import pair")).toBeNull();
  reply(review);
  await click("View O2");
  await screen.findByText("Case O2");
  expect(screen.queryByText("Investigate")).toBeNull();
  expect(screen.queryByText("Approve")).toBeNull();
  vi.stubGlobal("URL", {createObjectURL: vi.fn(() => "blob:test"), revokeObjectURL: vi.fn()});
  const download = vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(() => {});
  reply("csv");
  await click("Export CSV");
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  download.mockRestore();
  expect(request.mock.calls[4][0]).toMatch(/org1\/runs\/run1\/export$/);
  reply({items:[{actor:"admin",at:"2026",action:"EXPORTED",target:"run1",detail:"5 groups"}]});
  await click("Audit history");
  await screen.findByText("EXPORTED");
});
