"use client";

import dynamic from "next/dynamic";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import {
  Banner,
  Button,
  Card,
  Dialog,
  ErrorState,
  Spinner,
  Stamp,
  Tabs,
  useToast,
} from "@/components/ui";
import {
  approveAccessRequest,
  createAdminConfig,
  createAdminInvite,
  denyAccessRequest,
  fetchAdminAccessRequests,
  fetchAdminAudit,
  fetchAdminConfigs,
  fetchAdminDataHealth,
  fetchAdminInvites,
  fetchAdminJobs,
  fetchAdminOpHealth,
  fetchAdminUsers,
  getDataMode,
  triggerRunDetectNow,
  type AdminAccessRequestItem,
  type AdminAuditListResponse,
  type AdminConfigItem,
  type AdminDataHealthResponse,
  type AdminInviteItem,
  type AdminJobItem,
  type AdminOperationalHealthResponse,
  type AdminUserItem,
} from "@/lib/data";
import { ADMIN_ROLES } from "@/lib/roles";

const DatasetsPanelDynamic = dynamic(
  () => import("@/components/admin/DatasetsPanel").then((m) => m.DatasetsPanel),
  { ssr: false, loading: () => <Spinner label="Loading datasets console…" /> },
);

type AdminTab =
  | "overview"
  | "invites"
  | "requests"
  | "users"
  | "datasets"
  | "configs"
  | "audit"
  | "jobs";

export default function AdminConsolePage() {
  const isSnapshot = getDataMode() === "snapshot";
  const { push } = useToast();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dataHealth, setDataHealth] = useState<AdminDataHealthResponse | null>(
    null,
  );
  const [opHealth, setOpHealth] =
    useState<AdminOperationalHealthResponse | null>(null);
  const [invites, setInvites] = useState<AdminInviteItem[]>([]);
  const [requests, setRequests] = useState<AdminAccessRequestItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [configs, setConfigs] = useState<AdminConfigItem[]>([]);
  const [audit, setAudit] = useState<AdminAuditListResponse | null>(null);
  const [jobs, setJobs] = useState<AdminJobItem[]>([]);

  // Invite creation
  const [inviteRole, setInviteRole] = useState("store_manager");
  const [inviteStores, setInviteStores] = useState("S001");
  const [inviteTtl, setInviteTtl] = useState(24);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);

  // Confirm dialog state for destructive/sensitive actions
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    run: () => Promise<void>;
  } | null>(null);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dh, oh, inv, req, usr, cfg, aud, jbs] = await Promise.all([
        fetchAdminDataHealth(),
        fetchAdminOpHealth(),
        fetchAdminInvites(),
        fetchAdminAccessRequests(),
        fetchAdminUsers(),
        fetchAdminConfigs(),
        fetchAdminAudit(),
        fetchAdminJobs(),
      ]);
      setDataHealth(dh);
      setOpHealth(oh);
      setInvites(inv.items);
      setRequests(req.items);
      setUsers(usr.items);
      setConfigs(cfg.items);
      setAudit(aud);
      setJobs(jbs.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load admin overview.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      void refreshAll();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [refreshAll]);

  async function handleCreateInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const res = await createAdminInvite({
        role: inviteRole,
        store_ids: inviteStores
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        ttl_hours: inviteTtl,
      });
      setIssuedCode(res.invite_code);
      push("Single-use invite created. Copy it now.", "success");
      await refreshAll();
    } catch (err) {
      push(
        err instanceof Error ? err.message : "Failed to create invite.",
        "error",
      );
    }
  }

  return (
    <RoleGuard allowedRoles={ADMIN_ROLES} title="Admin console restricted">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
              Admin Console
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Access governance, dataset uploads &amp; runs, config rollback,
              jobs, and tamper-evident audit verification.
            </p>
          </div>
          {isSnapshot ? <Stamp tone="sunflower">DEMO, NOT SAVED</Stamp> : null}
        </div>

        <Tabs
          ariaLabel="Admin console sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "invites", label: "Invites" },
            { id: "requests", label: "Requests" },
            { id: "users", label: "Users" },
            { id: "datasets", label: "Datasets" },
            { id: "configs", label: "Configs" },
            { id: "audit", label: "Audit" },
            { id: "jobs", label: "Jobs" },
          ]}
        />

        {loading && tab !== "datasets" ? (
          <Spinner label="Loading admin console…" />
        ) : null}
        {error && tab !== "datasets" ? <ErrorState message={error} /> : null}

        {!loading && !error && tab === "overview" ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Audit hash chain
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold">
                  {dataHealth?.audit_chain_valid ? "Valid" : "Check needed"}
                </p>
              </Card>
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  API requests
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold">
                  {opHealth?.requests ?? 0}
                </p>
              </Card>
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Failures / Auth fails
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold">
                  {opHealth?.failures ?? 0} / {opHealth?.auth_failures ?? 0}
                </p>
              </Card>
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Quarantine rate
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold">
                  {(
                    (opHealth?.quarantine_rate.overall_rate ?? 0) * 100
                  ).toFixed(2)}
                  %
                </p>
              </Card>
            </div>

            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold">
                  Run detection now
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Triggers <code>POST /v1/admin/run-detect-now</code> on the
                  server.
                </p>
              </div>
              <Button
                type="button"
                onClick={() =>
                  setConfirmAction({
                    title: "Trigger detection run?",
                    message:
                      "This starts a server-side detection job using the current active config.",
                    run: async () => {
                      const res = await triggerRunDetectNow({
                        use_sample: true,
                      });
                      push(`Detection status: ${res.status}`, "info");
                      await refreshAll();
                    },
                  })
                }
              >
                Run detect now
              </Button>
            </Card>
          </div>
        ) : null}

        {!loading && !error && tab === "invites" ? (
          <div className="space-y-4">
            <Card className="space-y-3">
              <h2 className="font-display text-lg font-bold">
                Create single-use invite
              </h2>
              <form
                onSubmit={(e) => void handleCreateInvite(e)}
                className="grid gap-3 sm:grid-cols-4 sm:items-end"
              >
                <label className="text-xs font-semibold">
                  Role
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    <option value="store_manager">store_manager</option>
                    <option value="regional_analyst">regional_analyst</option>
                    <option value="hq_planner">hq_planner</option>
                    <option value="admin">admin</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  Store IDs (comma-sep)
                  <input
                    type="text"
                    value={inviteStores}
                    onChange={(e) => setInviteStores(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 font-mono text-sm"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Expires (hours)
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={inviteTtl}
                    onChange={(e) => setInviteTtl(Number(e.target.value))}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 font-mono text-sm"
                  />
                </label>
                <Button type="submit">Create invite</Button>
              </form>

              {issuedCode ? (
                <Banner tone="warning">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Shown once — code:{" "}
                      <code
                        data-testid="issued-invite-code"
                        className="font-bold"
                      >
                        {issuedCode}
                      </code>
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-[34px] px-2.5 text-xs"
                      onClick={() => {
                        void navigator.clipboard?.writeText(issuedCode);
                        push("Invite code copied.", "info");
                      }}
                    >
                      Copy
                    </Button>
                  </div>
                </Banner>
              ) : null}

              <p className="text-xs text-[var(--ink-muted)]">
                Note: invite revocation is not available from the API (
                <code>docs/openapi.json</code> exposes list + create only).
              </p>
            </Card>

            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-bold uppercase">
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Stores</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((inv) => (
                    <tr
                      key={inv.invite_id}
                      className="border-b border-[var(--border-subtle)]"
                    >
                      <td className="px-4 py-3 font-mono">{inv.invite_id}</td>
                      <td className="px-4 py-3 font-mono">{inv.role}</td>
                      <td className="px-4 py-3 font-mono">
                        {inv.store_ids.join(", ") || "all"}
                      </td>
                      <td className="px-4 py-3">
                        <Stamp tone={inv.is_used ? "delisted" : "teal"}>
                          {inv.is_used ? "used" : "active"}
                        </Stamp>
                      </td>
                    </tr>
                  ))}
                  {invites.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-6 text-center text-[var(--ink-muted)]"
                      >
                        No invites issued yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </Card>
          </div>
        ) : null}

        {!loading && !error && tab === "requests" ? (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-bold uppercase">
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr
                    key={r.request_id}
                    className="border-b border-[var(--border-subtle)]"
                  >
                    <td className="px-4 py-3 font-semibold">{r.username}</td>
                    <td className="px-4 py-3">{r.note || "—"}</td>
                    <td className="px-4 py-3 font-mono">{r.status}</td>
                    <td className="px-4 py-3">
                      {r.status === "pending" && !isSnapshot ? (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            className="min-h-[34px] px-2.5 text-xs"
                            onClick={() =>
                              setConfirmAction({
                                title: `Approve ${r.username}?`,
                                message:
                                  "Grants store_manager scope on S001 and issues a one-time reset token.",
                                run: async () => {
                                  await approveAccessRequest(
                                    r.request_id,
                                    "store_manager",
                                    ["S001"],
                                  );
                                  push(`Approved ${r.username}.`, "success");
                                  await refreshAll();
                                },
                              })
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-[34px] px-2.5 text-xs"
                            onClick={() =>
                              setConfirmAction({
                                title: `Deny ${r.username}?`,
                                message: "Marks this access request as denied.",
                                run: async () => {
                                  await denyAccessRequest(r.request_id);
                                  push(`Denied ${r.username}.`, "info");
                                  await refreshAll();
                                },
                              })
                            }
                          >
                            Deny
                          </Button>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
                {requests.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-center text-[var(--ink-muted)]"
                    >
                      No pending access requests.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </Card>
        ) : null}

        {!loading && !error && tab === "users" ? (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[520px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-bold uppercase">
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Store scope</th>
                  <th className="px-4 py-3">Active</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    key={u.user_id}
                    className="border-b border-[var(--border-subtle)]"
                  >
                    <td className="px-4 py-3 font-semibold">{u.username}</td>
                    <td className="px-4 py-3 font-mono">{u.role}</td>
                    <td className="px-4 py-3 font-mono">
                      {u.store_ids.join(", ") || "all"}
                    </td>
                    <td className="px-4 py-3">{u.is_active ? "yes" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : null}

        {tab === "datasets" ? <DatasetsPanelDynamic /> : null}

        {!loading && !error && tab === "configs" ? (
          <div className="space-y-3">
            {configs.map((c) => (
              <Card key={c.config_id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold">
                    Version v{c.version} · {c.created_by}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-[36px] px-3 text-xs"
                    onClick={() =>
                      setConfirmAction({
                        title: `Rollback to config v${c.version}?`,
                        message:
                          "Creates a new config version cloning this payload.",
                        run: async () => {
                          await createAdminConfig(c.payload);
                          push(`Rolled back using v${c.version}.`, "success");
                          await refreshAll();
                        },
                      })
                    }
                  >
                    Rollback to v{c.version}
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3 font-mono text-[11px]">
                  {JSON.stringify(c.payload, null, 2)}
                </pre>
              </Card>
            ))}
          </div>
        ) : null}

        {!loading && !error && tab === "audit" && audit ? (
          <div className="space-y-3">
            <Banner tone={audit.chain_valid ? "info" : "error"}>
              Tamper-evident hash chain:{" "}
              <strong>{audit.chain_valid ? "VALID" : "INVALID"}</strong> (
              {audit.entries_checked} entries verified).
            </Banner>
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-bold uppercase">
                    <th className="px-4 py-3">Seq</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Entry hash</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.items.map((a) => (
                    <tr
                      key={a.audit_id}
                      className="border-b border-[var(--border-subtle)]"
                    >
                      <td className="px-4 py-3 font-mono">{a.seq}</td>
                      <td className="px-4 py-3 font-mono font-semibold">
                        {a.action}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {a.target_type}:{a.target_id}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {a.entry_hash.slice(0, 14)}…
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        ) : null}

        {!loading && !error && tab === "jobs" ? (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-bold uppercase">
                  <th className="px-4 py-3">Job</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Error</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr
                    key={j.job_id}
                    className="border-b border-[var(--border-subtle)]"
                  >
                    <td className="px-4 py-3 font-mono">{j.job_id}</td>
                    <td className="px-4 py-3 font-mono">{j.job_type}</td>
                    <td className="px-4 py-3 font-mono">{j.status}</td>
                    <td className="px-4 py-3">{j.error_message || "—"}</td>
                  </tr>
                ))}
                {jobs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-center text-[var(--ink-muted)]"
                    >
                      No jobs recorded yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </Card>
        ) : null}

        <Dialog
          open={Boolean(confirmAction)}
          onClose={() => setConfirmAction(null)}
          title={confirmAction?.title ?? "Confirm action"}
          testId="admin-confirm-dialog"
        >
          <p className="text-sm text-[var(--ink)]">{confirmAction?.message}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmAction(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                const act = confirmAction;
                setConfirmAction(null);
                if (act) void act.run();
              }}
            >
              Confirm
            </Button>
          </div>
        </Dialog>
      </div>
    </RoleGuard>
  );
}
