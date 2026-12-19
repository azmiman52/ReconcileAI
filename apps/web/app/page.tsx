"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {Brand,Icon} from "./dashboard";
import type Keycloak from "keycloak-js";
import { destination, session } from "./session";
import Reconciliation from "./reconciliation";
import { ApiError, createApi, type Member, type Organization } from "./api";

function Welcome({ auth }: { auth: Keycloak }) {
  const [problem, setProblem] = useState(false);
  async function enter(register: boolean) {
    try {
      if (register) await auth.register(destination);
      else await auth.login(destination);
    } catch {
      setProblem(true);
    }
  }
  return <section className="intro">
    <div className="introText">
      <span className="eyebrow">Workspace access</span>
      <h1>Review every settlement.</h1>
      <p>Create a private organization or join a team. Your administrator manages who can investigate settlement differences and who can review them.</p>
      <div className="actions">
        <button className="primary" onClick={() => enter(false)}>Sign in <span aria-hidden>→</span></button>
        <button onClick={() => enter(true)}>Create account</button>
      </div>
      {problem && <p role="alert">Could not open local sign-in. Check Keycloak and try again.</p>}
    </div>
    <div className="introSide card">
      <h2>Three roles, separate duties</h2>
      {[
        ["Admin", "Manage the team and its permissions."],
        ["Analyst", "Compare orders with settlement records."],
        ["Reviewer", "Check evidence and record decisions."],
      ].map(([label, text], i) => <div className="step" key={label}>
        <span aria-hidden>0{i+1}</span><div><strong>{label}</strong><p>{text}</p></div>
      </div>)}
      <small>Local preview · Synthetic records only</small>
    </div>
  </section>;
}

function Workspace({ auth, expire }: { auth: Keycloak; expire: () => void }) {
  const api = useMemo(() => createApi(auth), [auth]);
  const [subject, setSubject] = useState("");
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [selected, setSelected] = useState<Organization>();
  const [dashboard, setDashboard] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const attempt = useRef<{ name: string; key: string } | undefined>(undefined);

  async function run(action: () => Promise<void>, success = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return expire();
      if (err instanceof ApiError && err.status === 403) {
        setOrgs([]); setSelected(undefined); setMembers([]);
      }
      setError(err instanceof ApiError ? err.message : "Check the local API connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  async function select(id: string) {
    setSelected(undefined); setMembers([]); setTarget("");
    const org = await api.detail(id);
    if (org.role === "ADMIN") setMembers(await api.members(id));
    setSelected(org);
  }

  async function refresh(preferred?: string) {
    setSelected(undefined); setMembers([]); setOrgs([]);
    setSubject((await api.account()).subject);
    const list = await api.list();
    setOrgs(list);
    const next = list.find(item => item.id === preferred) ?? list[0];
    if (next) await select(next.id);
  }
  const initialized = useRef(false);
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      void run(() => refresh());
    }
  }, []);

  async function create() {
    const value = name.trim();
    if (!value) { setError("Enter an organization name."); return; }
    await run(async () => {
      if (attempt.current?.name !== value) {
        attempt.current = { name: value, key: crypto.randomUUID() };
      }
      const org = await api.create(value, attempt.current.key);
      attempt.current = undefined;
      setName("");
      await refresh(org.id);
    }, "Organization created.");
  }

  async function change(id: string, user: string, role?: "ANALYST" | "REVIEWER") {
    if (!role && !window.confirm("Revoke access for " + user + "?")) return;
    await run(async () => {
      if (role) await api.grant(id, user, role);
      else await api.revoke(id, user);
      await select(id);
    }, role ? "Member access saved." : "Member access revoked.");
  }

  if (dashboard && selected) {
    return <Reconciliation key={selected.id} org={selected} api={api.reconciliation(selected.id)}
      expire={expire} close={() => {
        setDashboard(false);
        void run(() => refresh(selected.id));
      }} />;
  }

  return <>
    <div className="head">
      <div><span className="eyebrow">Workspace settings</span><h1>Organizations</h1></div>
      <button disabled={busy} onClick={() => run(() => refresh(selected?.id))}>Refresh</button>
    </div>
    <div className="identity"><strong>Your subject ID</strong> <code>{subject || "Unavailable"}</code>
      <small>Share this ID with your admin to join an organization.</small></div>
    <div className="feedback" role="status">{busy ? "Connecting to the local API…" : notice}</div>
    {error && <p role="alert">{error}</p>}
    <fieldset disabled={busy} className="workspace" aria-label="Organizations and access">
      <section>
        <h2>Your organizations</h2>
        {orgs.map(org => <button className="org" key={org.id} aria-pressed={selected?.id === org.id}
          onClick={() => run(() => select(org.id))}><strong>{org.name}</strong><small>{org.role}</small></button>)}
        {!orgs.length && <p>No organizations loaded.</p>}
        <form onSubmit={e => { e.preventDefault(); void create(); }}>
          <label>Organization name
            <input required value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="Demo Store" />
          </label>
          <button className="primary" disabled={!subject}>Create organization</button>
        </form>
      </section>
      <section>
        {!selected ? <><h2>Team access</h2><p>Choose an organization or create one to become its administrator.</p></> :
          <>
            <div className="head"><h2>{selected.name}</h2><small className="role">{selected.role}</small></div>
            <p>Organization ID · <code>{selected.id}</code></p>
            <button className="primary" onClick={() => setDashboard(true)}>Open reconciliation</button>
            {selected.role !== "ADMIN" ? <p>Your admin manages team membership. Refresh to check for role changes.</p> :
              <>
                <h3>Team members</h3>
                {members.map(m => <div className="member" key={m.subject}>
                  <div><code>{m.subject}</code><small>{m.role}{m.subject === subject ? " · You" : ""}</small></div>
                  {m.role !== "ADMIN" && <div className="actions">
                    <button onClick={() => change(selected.id, m.subject, m.role === "ANALYST" ? "REVIEWER" : "ANALYST")}>
                      Make {m.role === "ANALYST" ? "reviewer" : "analyst"}
                    </button>
                    <button className="danger" onClick={() => change(selected.id, m.subject)}>Revoke</button>
                  </div>}
                </div>)}
                <form onSubmit={e => {
                  e.preventDefault();
                  const role = new FormData(e.currentTarget).get("role");
                  if (role === "ANALYST" || role === "REVIEWER") void change(selected.id, target.trim(), role);
                }}>
                  <label>Member subject ID
                    <input value={target} onChange={e => setTarget(e.target.value)} placeholder="ID from the member’s first sign-in" pattern="[A-Za-z0-9_\-]+" maxLength={255} required />
                  </label>
                  <label>Role<select name="role"><option value="ANALYST">Analyst</option><option value="REVIEWER">Reviewer</option></select></label>
                  <button className="primary">Save access</button>
                </form>
              </>}
          </>}
      </section>
    </fieldset>
  </>;
}

export default function Page() {
  const [light,setLight] = useState(false);
  const [client, setClient] = useState<Keycloak>();
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => { session().then(setClient).catch(() => setFailed(true)); }, []);
  const signedIn = client?.authenticated && !expired;
  return <div className={light?"shell app light":"shell app"}>
    <a href="#main" className="skip">Skip to workspace</a>
    <header>
      <Brand/>
      <div><small className="live">Local preview · Synthetic data</small>
      <button className="icon" aria-label={light?"Use dark mode":"Use light mode"} onClick={()=>setLight(!light)}><Icon name={light?"moon":"sun"}/></button>
      {signedIn && <button onClick={() => {
        setExpired(true);
        void client.logout(destination).catch(() => setFailed(true));
      }}>Sign out</button>}
    </div></header>
    <main id="main">
      {failed ? <section role="alert">Local sign-in is unavailable. Check the identity service. <a href="/">Try again</a></section>
        : !client ? <p role="status">Starting secure sign-in…</p>
        : signedIn ? <Workspace auth={client} expire={() => setExpired(true)} />
        : <>{expired && <p role="status">Session ended. Sign in to continue.</p>}<Welcome auth={client} /></>}
    </main>
  </div>;
}
