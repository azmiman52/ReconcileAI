import type Keycloak from "keycloak-js";

export type Role = "ADMIN" | "ANALYST" | "REVIEWER";
export type Member = { subject: string; role: Role };
export type Organization = { id: string; name: string; role: Role };
export type Run = { runId: string; importId: string; status: string; ruleVersion: string };
export type Group = {
  orderId: string; caseId: string | null; expectedIdr: string; receivedIdr: string;
  differenceIdr: string; classification: string; state: string; version: number;
};
type Page<T> = { items: T[]; nextCursor: string | null };
export type Groups = Page<Group> & Pick<Group, "expectedIdr" | "receivedIdr" | "differenceIdr"> &
  { matched: number; total: number; open: number };
export type Terms = { label:string; basisPoints:number; starts:string; ends:string; revision:number };
export type Job = {id:string; state:string; due:string; runId:string|null; detail:string|null};
export type Notice = {id:string; action:string; target:string; occurredAt:string; mailState:string};
export type Review = Group & {
  activeClause?: string;
  suggestions?: string[];
  sources: { file: string; record: number; orderId: string; settlementId: string | null; amountIdr: string; date: string; ref: string;
    currency?:string; originalAmount?:string; rate?:string; kind?:string }[];
  decisions: { action: string; reason: string; version: number; evidenceRefs: string[] }[];
  investigations: { investigationId: string; summary: string; status: string; evidenceRefs: string[]; engine?: string; confidence?: string }[];
};
export type Decision = { version: number; action: "APPROVE" | "REJECT"; reason: string; evidenceRefs: string[] };
export type Audit = Page<{ actor: string; action: string; target: string; at: string; detail: string }>;
export type ImportResult = { importId: string; orderCount: number; settlementCount: number };

export type Analytics = {
  runId:string; total:number; matched:number; open:number; resolved:number;
  highPriority:number; highPriorityCaseIds:string[]; chargebacks:number; ruleVersion:number;
  expectedIdr:string; receivedIdr:string; differenceIdr:string; thresholdIdr:string;
  byClassification:Record<string,number>;
};
export type ReviewRule = {thresholdIdr:string; version:number};
export type ReportSchedule = {
  id:string; runId:string; intervalHours:number; nextDue:string; state:"ACTIVE"|"CANCELLED";
  reportCount:number; lastReport:Analytics|null;
};
export type Answer = {
  status:"SUPPORTED"|"INSUFFICIENT_EVIDENCE"|"UNAVAILABLE";
  answer:string; evidenceRefs:string[]; engine:string; topic:string;
};
export type WorkspaceApi = ReturnType<ReturnType<typeof createApi>["reconciliation"]>;

export class ApiError extends Error {
  constructor(public status: number, validation?: string) {
    const messages: Record<number, string> = {
      400: "Check your input and try again.",
      401: "Your session is no longer valid. Sign in again.",
      403: "You no longer have permission for this action. Refresh your organizations.",
      404: "Check that the member has signed in and you still have access to this organization.",
      409: "This change conflicts with an existing record. Refresh your organizations.",
    };
    super(validation ?? messages[status] ?? "Unable to confirm the request. Check the local API and retry.");
  }
}

export function createApi(client: Keycloak) {
  async function send(path: string, method = "GET", body?: object, key?: string) {
    try {
      await client.updateToken(30);
    } catch {
      throw new ApiError(401);
    }
    if (!client.token) throw new ApiError(401);
    const result = await fetch("http://localhost:18760/api/v1" + path, {
      method, cache: "no-store", redirect: "error", credentials: "omit",
      signal: AbortSignal.timeout(method === "POST" ? 90000 : 20000),
      headers: {
        Authorization: "Bearer " + client.token,
        ...(body && !(body instanceof FormData) && { "Content-Type": "application/json" }),
        ...(key && { "Idempotency-Key": key }),
      },
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
    if (result.status === 422) {
      const { file, record, field, reason } = await result.json();
      throw new ApiError(422, [file, record != null && "record " + record, field, reason].filter(Boolean).join(" · "));
    }
    if (!result.ok) throw new ApiError(result.status);
    return result;
  }
  async function request<T>(path: string, method = "GET", body?: object, key?: string): Promise<T> {
    const result = await send(path, method, body, key);
    return result.status === 204 ? undefined as T : result.json();
  }
  const org = (id: string) => "/organizations/" + encodeURIComponent(id);
  const query = (cursor?: string) => "?limit=25" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
  return {
    reconciliation(id: string) {
      const base = org(id);
      const runs = base + "/runs";
      const run = (runId: string) => runs + "/" + encodeURIComponent(runId);
      const review = (caseId: string) => base + "/cases/" + encodeURIComponent(caseId);
      return {
        upload: (pair: FormData, key: string) => request<ImportResult>(base + "/imports", "POST", pair, key),
        start: (importId: string, key: string) => request<Run>(runs, "POST", { importId }, key),
        runs: () => request<Run[]>(runs),
        groups: (runId: string, cursor?: string, q="", open=false) =>
          request<Groups>(run(runId) + "/groups" + query(cursor) + "&" + new URLSearchParams({q,openOnly:String(open)})),
        analytics: (runId:string) => request<Analytics>(run(runId)+"/analytics"),
        rule: () => request<ReviewRule>(base+"/review-rule"),
        saveRule: (rule:ReviewRule) => request<ReviewRule>(base+"/review-rule","PUT",rule),
        schedules: () => request<ReportSchedule[]>(base+"/report-schedules"),
        scheduleReport: (body:{runId:string;intervalHours:number;due:string},key:string) =>
          request<ReportSchedule>(base+"/report-schedules","POST",body,key),
        cancelReport: (id:string) => request<ReportSchedule>(base+"/report-schedules/"+encodeURIComponent(id)+"/cancel","POST"),
        ask: (id:string,question:string,version:number,investigationId:string) =>
          request<Answer>(review(id)+"/questions","POST",{question,version,investigationId}),
        terms: () => request<Terms[]>(base+"/agreements"),
        publish: (value:Terms,key:string) => request<Terms>(base+"/agreements","POST",value,key),
        jobs: () => request<Job[]>(base+"/jobs"),
        schedule: (pair:FormData,key:string) => request<Job>(base+"/jobs","POST",pair,key),
        notices: () => request<Notice[]>(base+"/notifications"),
        review: (caseId: string) => request<Review>(review(caseId)),
        investigate: (caseId: string, version: number, key: string) =>
          request(review(caseId) + "/investigations", "POST", { version }, key),
        decide: (caseId: string, decision: Decision, key: string) =>
          request(review(caseId) + "/decisions", "POST", decision, key),
        export: async (runId: string) => (await send(run(runId) + "/export")).blob(),
        audit: (cursor?: string,actor="",target="") => request<Audit>(base + "/audit" + query(cursor)+"&"+new URLSearchParams({actor,target})),
      };
    },
    account: () => request<{ subject: string }>("/me", "POST"),
    list: () => request<Organization[]>("/organizations"),
    create: (name: string, key: string) => request<Organization>("/organizations", "POST", { name }, key),
    detail: (id: string) => request<Organization>(org(id)),
    members: (id: string) => request<Member[]>(org(id) + "/members"),
    grant: (id: string, subject: string, role: Exclude<Role, "ADMIN">) =>
      request<Member>(org(id) + "/members", "PUT", { subject, role }),
    revoke: (id: string, subject: string) =>
      request<void>(org(id) + "/members/" + encodeURIComponent(subject), "DELETE"),
  };
}
