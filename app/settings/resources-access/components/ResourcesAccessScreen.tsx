"use client";
// Administrators decide who may open Resources: students' requests first, oldest at the top, then everyone approved or removed,
// and a search across every account to approve someone who never asked. The API (app/api/admin/resources/access) checks the
// account is an administrator on every call; hiding this page from others is only a courtesy.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Check, Inbox, Search, UserX, Users, X } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import { HubPage, HubCard, HubEmpty, HubState, HubSkeleton } from "../../components/hub";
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

const TABS: Access[] = ["REQUESTED", "APPROVED", "REVOKED", "PENDING"];
const TAB_LABEL: Record<Access, string> = { REQUESTED: "New", APPROVED: "Approved", REVOKED: "Removed", PENDING: "None" };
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

/** now, 5h, 2d, 3w, 4mo: the full date goes in the title. */
function compactAge(iso: string | null, now: number): string {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return "now";
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.round(days / 7)}w`;
  return `${Math.round(days / 30)}mo`;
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

  if (isLoading && !user) return <Frame><HubSkeleton variant="list" /></Frame>;
  if (!isAdmin) return <Frame><HubState title="Not available">This page is for administrators.</HubState></Frame>;

  const searching = search.length >= 2;
  const asRows = searching || tab === "REQUESTED";
  const selectTab = (next: Access) => {
    setQuery("");
    setSearch("");
    setTab(next);
  };

  const renderActions = (account: Account) => {
    if (account.isAdmin) return null;
    const disabled = busy === account.id;
    if (account.resourcesAccess === "APPROVED") {
      return (
        <button type="button" className={styles.iconBtn} disabled={disabled} onClick={() => setAccess(account, "REVOKED")} aria-label={`Remove ${account.username}`} title="Remove">
          <UserX size={18} aria-hidden="true" />
          <span className={styles.word}>Remove</span>
        </button>
      );
    }
    return (
      <>
        {account.resourcesAccess === "REQUESTED" && (
          <button type="button" className={styles.iconBtn} disabled={disabled} onClick={() => setAccess(account, "PENDING")} aria-label={`Decline ${account.username}`} title="Deny">
            <X size={18} aria-hidden="true" />
            <span className={styles.word}>Deny</span>
          </button>
        )}
        <button type="button" className={`${styles.iconBtn} ${styles.approve}`} disabled={disabled} onClick={() => setAccess(account, "APPROVED")} aria-label={`Approve ${account.username}`} title="Approve">
          <Check size={18} aria-hidden="true" />
          <span className={styles.word}>Approve</span>
        </button>
      </>
    );
  };

  let content: ReactNode;
  if (failed) content = <HubState title="Couldn’t load accounts" onRetry={() => setReload((n) => n + 1)} />;
  else if (!accounts) content = <HubSkeleton variant="list" />;
  else if (!accounts.length) {
    content = <HubEmpty icon={searching ? <Search size={28} /> : tab === "REQUESTED" ? <Inbox size={28} /> : <Users size={28} />} title={searching ? "No accounts found" : tab === "REQUESTED" ? "No requests" : "Nobody here"} />;
  } else if (asRows) {
    const rows = (
      <ul className={styles.list}>
        {accounts.map((account) => (
          <li key={account.id} className={styles.row}>
            <span className={styles.avatar} aria-hidden="true">{account.username.slice(0, 1).toUpperCase()}</span>
            <span className={styles.who}>
              <span className={styles.nameLine}>
                <span className={styles.name}>{account.username}</span>
                <span className={styles.time} title={!searching && account.resourcesRequestedAt ? ago(account.resourcesRequestedAt, now) : undefined} aria-label={!searching && account.resourcesRequestedAt ? `Asked ${ago(account.resourcesRequestedAt, now)}` : undefined}>
                  {searching ? (account.isAdmin ? "Admin" : STATUS_LABEL[account.resourcesAccess]) : compactAge(account.resourcesRequestedAt, now)}
                </span>
              </span>
              {account.email && <span className={styles.meta} title={account.email}>{account.email}</span>}
            </span>
            <span className={styles.actions}>{renderActions(account)}</span>
          </li>
        ))}
      </ul>
    );
    content = searching ? rows : (
      <HubCard tone="accent" title={`Waiting · ${accounts.length}`} label="Waiting requests">
        {rows}
      </HubCard>
    );
  } else {
    content = (
      <ul className={styles.tiles}>
        {accounts.map((account) => (
          <li key={account.id} className={styles.tile}>
            <span className={styles.avatar} aria-hidden="true">{account.username.slice(0, 1).toUpperCase()}</span>
            <span className={styles.name}>{account.username}</span>
            {account.email && <span className={styles.meta} title={account.email}>{account.email}</span>}
            <span className={styles.actions}>{renderActions(account)}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Frame tabs={
        <div className={styles.tabs} role="radiogroup" aria-label="Accounts by access">
          {TABS.map((access) => (
            <button key={access} type="button" role="radio" aria-checked={!searching && tab === access} aria-label={counts ? `${TAB_LABEL[access]}, ${counts[access]}` : TAB_LABEL[access]} className={styles.tab} onClick={() => selectTab(access)}>
              <span>{TAB_LABEL[access]}</span>
              <small>{counts ? counts[access] : "–"}</small>
            </button>
          ))}
        </div>
      }>
      <label className={styles.search}>
        <Search size={18} aria-hidden="true" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find any account" aria-label="Find an account by name or email" maxLength={80} />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </label>
      {actionError && <p className={styles.error} role="alert">{actionError}</p>}
      {content}
    </Frame>
  );
}

function Frame({ children, tabs }: { children: ReactNode; tabs?: ReactNode }) {
  return <HubPage title="Resources access" tabs={tabs}>{children}</HubPage>;
}
