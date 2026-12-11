"use client";
// Administrators decide who may open Resources: students' requests first, oldest at the top, then everyone approved or removed,
// and a search across every account to approve someone who never asked. The API (app/api/admin/resources/access) checks the
// account is an administrator on every call; hiding this page from others is only a courtesy.
import { useCallback, useEffect, useState } from "react";
import { Check, Search, UserX, X } from "lucide-react";
import BackToSettings from "@/app/components/BackToSettings";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import { HubState } from "../../components/MainHubLayout";
import hub from "../../components/MainHub.module.css";
import styles from "./ResourcesAccessScreen.module.css";

type Access = "PENDING" | "REQUESTED" | "APPROVED" | "REVOKED";

interface Account {
  id: number;
  username: string;
  email: string | null;
  isAdmin: boolean;
  resourcesAccess: Access;
  resourcesRequestedAt: string | null;
  createdAt: string;
}

const TABS: { access: Access; label: string }[] = [
  { access: "REQUESTED", label: "Requests" },
  { access: "APPROVED", label: "Approved" },
  { access: "REVOKED", label: "Removed" },
  { access: "PENDING", label: "Not asked" },
];
const STATUS_LABEL: Record<Access, string> = { REQUESTED: "Requested", APPROVED: "Approved", REVOKED: "Removed", PENDING: "Not asked" };

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function ago(iso: string | null, now: number): string {
  if (!iso) return "";
  const days = Math.round((new Date(iso).getTime() - now) / 86_400_000);
  if (days > -1) {
    const hours = Math.round((new Date(iso).getTime() - now) / 3_600_000);
    return hours > -1 ? "just now" : relative.format(hours, "hour");
  }
  return Math.abs(days) < 30 ? relative.format(days, "day") : new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function ResourcesAccessScreen() {
  const { user, isLoading, refreshStats } = useAuth();
  const [tab, setTab] = useState<Access>("REQUESTED");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [counts, setCounts] = useState<Record<Access, number> | null>(null);
  const [now, setNow] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const isAdmin = Boolean(user?.isAdmin);

  // The search waits for typing to settle.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    const params = search.length >= 2 ? `q=${encodeURIComponent(search)}` : `access=${tab}`;
    apiFetch(`/api/admin/resources/access?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { users: Account[]; counts: Record<Access, number> };
        setAccounts(body.users);
        setCounts(body.counts);
        setNow(Date.now());
        setFailed(false);
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name !== "AbortError") setFailed(true);
      });
    return () => controller.abort();
  }, [isAdmin, tab, search, reload]);

  const setAccess = useCallback(
    async (account: Account, access: Access) => {
      setBusy(account.id);
      setActionError(null);
      try {
        const response = await apiFetch("/api/admin/resources/access", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: account.id, access }),
        });
        if (!response.ok) throw new Error(String(response.status));
        setCounts((c) => (c ? { ...c, [account.resourcesAccess]: Math.max(0, c[account.resourcesAccess] - 1), [access]: c[access] + 1 } : c));
        // In a tab the account moves out of the list; in a search it stays, with its new status.
        setAccounts((list) =>
          list && (search.length >= 2
            ? list.map((a) => (a.id === account.id ? { ...a, resourcesAccess: access } : a))
            : list.filter((a) => a.id !== account.id)),
        );
        void refreshStats();
      } catch {
        setActionError(`Couldn’t update ${account.username}. Try again.`);
      } finally {
        setBusy(null);
      }
    },
    [refreshStats, search],
  );

  if (isLoading && !user) return <Frame><HubState loading title="Loading" /></Frame>;
  if (!isAdmin) return <Frame><HubState title="Not available">This page is for administrators.</HubState></Frame>;

  const searching = search.length >= 2;
  return (
    <Frame>
      <div className={styles.toolbar}>
        <div className={hub.segmented} role="group" aria-label="Accounts by access">
          {TABS.map(({ access, label }) => (
            <button key={access} type="button" aria-pressed={!searching && tab === access} onClick={() => { setQuery(""); setSearch(""); setTab(access); }}>
              {label}
              {counts && <span className={styles.count} data-alert={access === "REQUESTED" && counts.REQUESTED > 0 ? "true" : undefined}>{counts[access]}</span>}
            </button>
          ))}
        </div>
        <label className={styles.search}>
          <Search size={15} aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find any account" aria-label="Find an account by name or email" maxLength={80} />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </label>
      </div>

      {actionError && <p className={styles.error} role="alert">{actionError}</p>}

      {failed ? (
        <HubState title="Couldn’t load accounts" onRetry={() => setReload((n) => n + 1)} />
      ) : !accounts ? (
        <HubState loading title="Loading" />
      ) : !accounts.length ? (
        <HubState title={searching ? "No accounts found" : tab === "REQUESTED" ? "No requests" : "Nobody here"}>
          {searching ? "Try a name or an email address." : tab === "REQUESTED" ? "Students who ask for Resources appear here." : undefined}
        </HubState>
      ) : (
        <ul className={styles.list}>
          {accounts.map((account) => (
            <li key={account.id} className={styles.row}>
              <span className={styles.avatar} aria-hidden="true">{account.username.slice(0, 1).toUpperCase()}</span>
              <span className={styles.who}>
                <span className={styles.name}>{account.username}</span>
                <span className={styles.meta}>
                  {account.email}
                  {account.resourcesAccess === "REQUESTED" && account.resourcesRequestedAt ? ` · asked ${ago(account.resourcesRequestedAt, now)}` : ""}
                </span>
              </span>
              {searching && <span className={`${hub.pill} ${account.resourcesAccess === "APPROVED" ? hub.accentPill : ""}`}>{account.isAdmin ? "Admin" : STATUS_LABEL[account.resourcesAccess]}</span>}
              <span className={styles.actions}>
                {account.isAdmin ? null : account.resourcesAccess === "APPROVED" ? (
                  <button type="button" className={hub.secondaryButton} disabled={busy === account.id} onClick={() => setAccess(account, "REVOKED")}>
                    <UserX size={14} aria-hidden="true" />
                    Remove
                  </button>
                ) : (
                  <>
                    {account.resourcesAccess === "REQUESTED" && (
                      <button type="button" className={hub.secondaryButton} disabled={busy === account.id} onClick={() => setAccess(account, "PENDING")}>
                        Decline
                      </button>
                    )}
                    <button type="button" className={hub.primaryButton} disabled={busy === account.id} onClick={() => setAccess(account, "APPROVED")}>
                      <Check size={14} aria-hidden="true" />
                      Approve
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className={hub.page}>
      <div className={hub.workspace}>
        <div className={hub.back}>
          <BackToSettings />
        </div>
        <header className={hub.header}>
          <h1>Resources access</h1>
        </header>
        {children}
      </div>
    </div>
  );
}
