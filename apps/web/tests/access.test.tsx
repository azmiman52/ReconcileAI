// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Page from "../app/page";
import { createApi } from "../app/api";
import type Keycloak from "keycloak-js";

const auth = vi.hoisted(() => ({
  token: "synthetic", authenticated: true, updateToken: vi.fn(),
  login: vi.fn(), register: vi.fn(), logout: vi.fn(),
}));
vi.mock("../app/session", () => ({
  destination: { redirectUri: "http://localhost:18761/" },
  session: async () => auth,
}));

const fetchMock = vi.fn();
const org = { id: "org1", name: "Demo Store", role: "ADMIN" };
const admin = { subject: "admin1", role: "ADMIN" };
const user = { subject: "user2", role: "ANALYST" };
function reply(value?: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(value), { status }));
}
function enter(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
beforeEach(() => {
  auth.authenticated = true;
  auth.logout.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("signed-out users can start registration or login without contacting the core API", async () => {
  auth.authenticated = false;
  render(<Page />);
  await screen.findByText("Create account");
  click("Create account");
  click("Sign in");
  expect(auth.register).toHaveBeenCalledOnce();
  expect(auth.login).toHaveBeenCalledOnce();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("creator retries the same key, then grants, changes and revokes access", async () => {
  reply({ subject: admin.subject }); reply([]);
  render(<Page />);
  await screen.findByText(admin.subject);
  enter("Organization name", "Demo Store");
  fetchMock.mockRejectedValueOnce(new TypeError("offline"));
  click("Create organization");
  await screen.findByRole("alert");
  reply(org); reply({ subject: admin.subject }); reply([org]); reply(org); reply([admin]);
  click("Create organization");
  await screen.findByText("Organization created.");
  const headers = fetchMock.mock.calls[2][1].headers;
  expect(headers["Idempotency-Key"]).toBeTruthy();
  expect(fetchMock.mock.calls[3][1].headers).toEqual(headers);
  expect(headers.Authorization).toBe("Bearer synthetic");
  expect(screen.queryByText("Revoke")).toBeNull();
  enter("Member subject ID", "user2");
  reply(user); reply(org); reply([admin,user]);
  click("Save access");
  await screen.findByText("Make reviewer");
  expect(fetchMock.mock.calls[8][1].body).toBe(JSON.stringify(user));
  const reviewer = { ...user, role: "REVIEWER" };
  reply(reviewer); reply(org); reply([admin, reviewer]);
  click("Make reviewer");
  await screen.findByText("Make analyst");
  expect(fetchMock.mock.calls[11][1].body).toBe(JSON.stringify(reviewer));
  const confirm = vi.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  click("Revoke");
  expect(fetchMock).toHaveBeenCalledTimes(14);
  reply(undefined,204); reply(org); reply([admin]);
  click("Revoke");
  await screen.findByText("Member access revoked.");
  expect(fetchMock.mock.calls[14][0]).toMatch(/org1\/members\/user2$/);
  expect(fetchMock.mock.calls[14][1].method).toBe("DELETE");
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("Revoke")).toBeNull();
  click("Sign out");
  await waitFor(() => expect(auth.logout).toHaveBeenCalled());
});

test("non-admin never requests the member list and refresh drops revoked workspaces", async () => {
  const viewed = { ...org, role: "ANALYST" };
  reply(user); reply([viewed]); reply(viewed);
  render(<Page />);
  await screen.findByText(/Your admin manages/);
  expect(screen.queryByText("Save access")).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  reply(user); reply([]);
  click("Refresh");
  await screen.findByText("No organizations loaded.");
  expect(screen.queryByText("Demo Store")).toBeNull();
});

test("failed token refresh prevents the request", async () => {
  auth.updateToken.mockRejectedValueOnce(new Error("expired"));
  await expect(createApi(auth as unknown as Keycloak).list()).rejects.toMatchObject({ status: 401 });
  expect(fetchMock).not.toHaveBeenCalled();
});
