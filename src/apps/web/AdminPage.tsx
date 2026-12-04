import { AlertTriangle, BarChart3, CalendarDays, Gem, Layers, Megaphone, Repeat, Search, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "../../components/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/shared/ui/tabs";
import { CardPlaceholder } from "../../components/web/CardPlaceholder";
import { AdminStatsPanel, UpgradeRow } from "../../components/web/AdminStats";
import { AdminDiamondFlowPanel, DiamondGrantControl, DiamondHistory } from "../../components/web/AdminDiamondFlow";
import { AdminMaintenance } from "../../components/web/AdminMaintenance";
import { AdminEvents } from "../../components/web/AdminEvents";
import { AdminJulkalender } from "../../components/web/AdminJulkalender";
import { AdminDuells } from "../../components/web/AdminDuells";
import { AdminBanners, PoolSkewView } from "../../components/web/AdminTopUps";
import { cardById, rarityOrder } from "../../data/cards";
import {
  adminLogin,
  adminLogout,
  adminMe,
  banAdminUser,
  unbanAdminUser,
  createAdminAnnouncement,
  setAdminAnnouncementBanner,
  deleteAdminAnnouncement,
  deleteAdminUser,
  fetchAdminAnnouncements,
  fetchAdminOverview,
  fetchAdminPool,
  fetchAdminPoolSkew,
  type AdminPoolSkew,
  fetchAdminSpecialCards,
  fetchAdminTradePairs,
  fetchAdminTrades,
  reverseAdminTrade,
  fetchAdminUserDetail,
  fetchAdminUsers,
  type AdminAnnouncement,
  type AdminOverview,
  type AdminPoolEntry,
  type AdminSpecialCard,
  type AdminTrade,
  type AdminTradeFlag,
  type AdminTradePair,
  type AdminUser,
  type AdminUserDetail,
} from "../../utils/adminApi";

const RARITY_ORDER = ["special", "legendary", "epic", "rare", "common"];

function cardName(cardId: string): string {
  return cardById(cardId)?.name ?? cardId;
}

const FLAG_LABELS: Record<AdminTradeFlag, string> = {
  gift: "Gåva",
  lopsided: "Ojämnt",
  very_lopsided: "Mycket ojämnt",
  exclusive_pair: "Slutet par",
};

const FLAG_STYLES: Record<AdminTradeFlag, string> = {
  gift: "bg-danger/15 text-danger",
  lopsided: "bg-rarity-legendary/15 text-rarity-legendary",
  very_lopsided: "bg-danger/15 text-danger",
  exclusive_pair: "bg-raised text-text",
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("sv-SE");
}

/** "Kort A, Kort B +2 till · 50 ◆" — a whole trade side in one cell. */
function formatSide(cardIds: string[], diamonds: number): string {
  const names = cardIds.map(cardName);
  const shown = names.slice(0, 2).join(", ");
  const rest = names.length > 2 ? " +" + String(names.length - 2) + " till" : "";
  const cards = names.length > 0 ? shown + rest : "";
  const gems = diamonds > 0 ? String(diamonds) + " ◆" : "";
  return [cards, gems].filter(Boolean).join(" · ") || "—";
}

/** Signup gap in whatever unit reads most naturally at that distance. */
function formatSignupGap(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 60) return String(minutes) + " min";
  if (minutes < 60 * 48) return String(Math.round(minutes / 60)) + " h";
  return String(Math.round(minutes / (60 * 24))) + " dagar";
}

function FlagBadges({ flags }: { flags: AdminTradeFlag[] }) {
  if (flags.length === 0) return <span className="text-tertiary">{"—"}</span>;
  return (
    <span className="flex flex-wrap gap-1 justify-end">
      {flags.map((f) => (
        <span key={f} className={"rounded px-1.5 py-0.5 text-[11px] font-medium " + FLAG_STYLES[f]}>
          {FLAG_LABELS[f]}
        </span>
      ))}
    </span>
  );
}

/** Small labeled search box, reused across the tabs that list many rows. */
function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:max-w-sm">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tertiary" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-md border border-hairline bg-surface pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
      />
    </div>
  );
}

export function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    adminMe()
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false))
      .finally(() => setChecking(false));
  }, []);

  if (checking) {
    return <main className="min-h-[calc(100vh-72px)] bg-raised" />;
  }

  if (!authed) {
    return <AdminLogin onSuccess={() => setAuthed(true)} />;
  }

  return <AdminDashboard onLogout={() => setAuthed(false)} />;
}

function AdminLogin({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await adminLogin(password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kunde inte logga in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="py-16 bg-raised min-h-[calc(100vh-72px)]">
      <div className="container mx-auto px-6">
        <form onSubmit={handleSubmit} className="max-w-sm mx-auto bg-surface border rounded-xl p-8 space-y-4">
          <h1 className="text-2xl font-bold">Admin</h1>
          <p className="text-sm text-secondary">Ange admin-lösenordet för att fortsätta.</p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Lösenord"
            autoFocus
            className="w-full h-10 rounded-md border border-hairline px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button type="submit" disabled={submitting || !password} className="w-full bg-accent hover:bg-accent text-accent-on">
            {submitting ? "Loggar in..." : "Logga in"}
          </Button>
        </form>
      </div>
    </main>
  );
}

function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [pool, setPool] = useState<AdminPoolEntry[]>([]);
  const [poolSkew, setPoolSkew] = useState<AdminPoolSkew | null>(null);
  const [specialCards, setSpecialCards] = useState<AdminSpecialCard[]>([]);
  const [trades, setTrades] = useState<AdminTrade[]>([]);
  const [tradePairs, setTradePairs] = useState<AdminTradePair[]>([]);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [onlyFlaggedTrades, setOnlyFlaggedTrades] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUserDetail | null>(null);
  const [loadingUser, setLoadingUser] = useState(false);
  const [userToDelete, setUserToDelete] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newAnnouncementTitle, setNewAnnouncementTitle] = useState("");
  const [newAnnouncementBody, setNewAnnouncementBody] = useState("");
  const [publishingAnnouncement, setPublishingAnnouncement] = useState(false);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);
  const [playerQuery, setPlayerQuery] = useState("");
  const [tradeQuery, setTradeQuery] = useState("");
  const [pairQuery, setPairQuery] = useState("");
  const [poolQuery, setPoolQuery] = useState("");

  // A Top-up changes the pool, banners and skew view, so re-read all three.
  function reloadPool() {
    Promise.all([fetchAdminOverview(), fetchAdminPool(), fetchAdminPoolSkew()])
      .then(([o, p, sk]) => { setOverview(o); setPool(p); setPoolSkew(sk); })
      .catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda admin-data."));
  }

  useEffect(() => {
    fetchAdminPoolSkew().then(setPoolSkew).catch(() => { /* shown via the main load's error */ });
    Promise.all([
      fetchAdminOverview(), fetchAdminUsers(), fetchAdminPool(),
      fetchAdminTrades(), fetchAdminTradePairs(), fetchAdminAnnouncements(), fetchAdminSpecialCards(),
    ])
      .then(([o, u, p, t, tp, a, sc]) => {
        setOverview(o); setUsers(u); setPool(p); setTrades(t); setTradePairs(tp); setAnnouncements(a);
        setSpecialCards([...sc].sort((x, y) => cardName(x.cardId).localeCompare(cardName(y.cardId), "sv")));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda admin-data."));
  }, []);

  async function handlePublishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const title = newAnnouncementTitle.trim();
    const body = newAnnouncementBody.trim();
    if (!title || !body) return;

    setPublishingAnnouncement(true);
    setAnnouncementError(null);
    try {
      const created = await createAdminAnnouncement(title, body);
      setAnnouncements((prev) => [created, ...prev]);
      setNewAnnouncementTitle("");
      setNewAnnouncementBody("");
    } catch (err) {
      setAnnouncementError(err instanceof Error ? err.message : "Kunde inte publicera meddelandet.");
    } finally {
      setPublishingAnnouncement(false);
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    setDeletingAnnouncementId(id);
    try {
      await deleteAdminAnnouncement(id);
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setAnnouncementError(err instanceof Error ? err.message : "Kunde inte radera meddelandet.");
    } finally {
      setDeletingAnnouncementId(null);
    }
  }

  async function handleLogout() {
    try { await adminLogout(); } catch { /* ignore */ }
    onLogout();
  }

  async function openUser(userId: string) {
    setLoadingUser(true);
    try {
      setSelectedUser(await fetchAdminUserDetail(userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte ladda användaren.");
    } finally {
      setLoadingUser(false);
    }
  }

  async function confirmDeleteUser() {
    if (!userToDelete) return;
    setDeleting(true);
    try {
      await deleteAdminUser(userToDelete.id);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      setOverview((prev) => (prev ? { ...prev, userCount: prev.userCount - 1 } : prev));
      if (selectedUser?.user.id === userToDelete.id) setSelectedUser(null);
      setUserToDelete(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte radera användaren.");
    } finally {
      setDeleting(false);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.firstName ?? "").toLowerCase().includes(q) ||
      (u.lastName ?? "").toLowerCase().includes(q),
    );
  }, [users, playerQuery]);

  const flaggedTradeCount = useMemo(() => trades.filter((t) => t.flags.length > 0).length, [trades]);

  const visibleTrades = useMemo(() => {
    let list = onlyFlaggedTrades ? trades.filter((t) => t.flags.length > 0) : trades;
    const q = tradeQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) => t.sender.username.toLowerCase().includes(q) || t.receiver.username.toLowerCase().includes(q),
      );
    }
    return list;
  }, [trades, onlyFlaggedTrades, tradeQuery]);

  const visibleTradePairs = useMemo(() => {
    const q = pairQuery.trim().toLowerCase();
    if (!q) return tradePairs;
    return tradePairs.filter(
      (p) => p.userA.username.toLowerCase().includes(q) || p.userB.username.toLowerCase().includes(q),
    );
  }, [tradePairs, pairQuery]);

  const poolSorted = useMemo(
    () => [...pool].sort((a, b) => b.bought - a.bought || cardName(a.cardId).localeCompare(cardName(b.cardId), "sv")),
    [pool],
  );

  const visiblePool = useMemo(() => {
    const q = poolQuery.trim().toLowerCase();
    if (!q) return poolSorted;
    return poolSorted.filter((p) => cardName(p.cardId).toLowerCase().includes(q));
  }, [poolSorted, poolQuery]);

  return (
    <main className="py-8 bg-raised min-h-[calc(100vh-72px)]">
      <div className="container mx-auto px-6">
        <div className="max-w-6xl mx-auto space-y-6">

          <div className="flex items-center justify-between">
            <h1 className="text-2xl md:text-3xl font-bold">Admin</h1>
            <Button variant="outline" onClick={handleLogout}>Logga ut</Button>
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}

          {overview && poolSkew && (
            <AdminBanners
              banners={overview.banners}
              labels={Object.fromEntries(poolSkew.collections.map((c) => [c.collectionId, c.label]))}
            />
          )}

          <AdminMaintenance />

          {/* Overview — always visible, one glance at the state of things */}
          {overview && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Spelare" value={overview.userCount} />
              <StatCard label="Kort sålda totalt" value={overview.pool.totalBought} />
              <StatCard label="Kort kvar i poolen" value={overview.pool.totalRemaining} />
              <StatCard label="Kort ägda (alla kopior)" value={overview.totalOwnedCards} />
            </div>
          )}

          <Tabs defaultValue="players">
            <div className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0">
              <TabsList className="h-auto w-max flex-nowrap gap-1 sm:w-fit">
                <TabsTrigger value="players" className="gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Spelare
                  <span className="text-tertiary">({users.length})</span>
                </TabsTrigger>
                <TabsTrigger value="trades" className="gap-1.5">
                  <Repeat className="w-3.5 h-3.5" /> Byten
                  <span className="text-tertiary">({trades.length})</span>
                  {flaggedTradeCount > 0 && (
                    <span className="rounded-full bg-rarity-legendary/15 px-1.5 py-0.5 text-[10px] font-semibold text-rarity-legendary">
                      {flaggedTradeCount}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="pairs" className="gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Byteskonton
                  <span className="text-tertiary">({tradePairs.length})</span>
                </TabsTrigger>
                <TabsTrigger value="announcements" className="gap-1.5">
                  <Megaphone className="w-3.5 h-3.5" /> Meddelanden
                  <span className="text-tertiary">({announcements.length})</span>
                </TabsTrigger>
                <TabsTrigger value="pool" className="gap-1.5">
                  <Layers className="w-3.5 h-3.5" /> Kortpool
                </TabsTrigger>
                <TabsTrigger value="events" className="gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5" /> Event
                </TabsTrigger>
                <TabsTrigger value="duells" className="gap-1.5">
                  <span aria-hidden>⚔️</span> Duell
                </TabsTrigger>
                <TabsTrigger value="julkalender" className="gap-1.5">
                  <span aria-hidden>🎄</span> Julkalender
                </TabsTrigger>
                <TabsTrigger value="stats" className="gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5" /> Statistik
                </TabsTrigger>
                <TabsTrigger value="diamonds" className="gap-1.5">
                  <Gem className="w-3.5 h-3.5" /> Diamanter
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Players */}
            <TabsContent value="players" className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <SearchBox value={playerQuery} onChange={setPlayerQuery} placeholder="Sök på användarnamn, namn eller e-post..." />
                {playerQuery && (
                  <p className="text-xs text-secondary">Visar {filteredUsers.length} av {users.length}</p>
                )}
              </div>
              <div className="rounded-xl border bg-surface overflow-x-auto max-h-[600px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-raised text-secondary sticky top-0">
                    <tr>
                      <th className="text-left px-4 py-2">Användarnamn</th>
                      <th className="text-left px-4 py-2">Namn</th>
                      <th className="text-left px-4 py-2">E-post</th>
                      <th className="text-right px-4 py-2">◆</th>
                      <th className="text-right px-4 py-2">Unika</th>
                      <th className="text-right px-4 py-2">Totalt</th>
                      <th className="px-4 py-2"></th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-secondary">
                          Inga spelare matchar sökningen.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr
                          key={u.id}
                          onClick={() => void openUser(u.id)}
                          className="cursor-pointer hover:bg-raised transition-colors"
                        >
                          <td className="px-4 py-2 font-medium">
                            {u.username}
                            {u.bannedUntil && (
                              <span
                                className="ml-2 rounded-full bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger"
                                title={`Avstängd till ${formatDate(u.bannedUntil)}`}
                              >
                                Avstängd
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2">
                            {u.firstName && u.lastName
                              ? u.firstName + " " + u.lastName
                              : <span className="text-rarity-legendary text-xs">Saknas</span>}
                          </td>
                          <td className="px-4 py-2 text-secondary">{u.email}</td>
                          <td className="px-4 py-2 text-right">{u.diamonds}</td>
                          <td className="px-4 py-2 text-right">{u.uniqueCards}</td>
                          <td className="px-4 py-2 text-right text-secondary">{u.totalCards}</td>
                          <td className="px-4 py-2 text-right">
                            <button
                              onClick={(e) => { e.stopPropagation(); void openUser(u.id); }}
                              className="text-accent hover:text-accent text-xs font-medium underline"
                            >
                              Visa
                            </button>
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              onClick={(e) => { e.stopPropagation(); setUserToDelete(u); }}
                              className="text-danger hover:text-danger text-xs font-medium underline"
                            >
                              Radera
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </TabsContent>

            {/* Trades */}
            <TabsContent value="trades" className="space-y-3 pt-2">
              <p className="text-sm text-secondary">
                Varje sida värderas efter spelets egen uppgraderingsstege
                (100 common = 1 rare, 15 rare = 1 epic, 10 epic = 1 legendary).
                Ett byte flaggas när ena sidan är minst 3 gånger mer värd än den andra.
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <SearchBox value={tradeQuery} onChange={setTradeQuery} placeholder="Sök på spelare..." />
                <Button variant="outline" onClick={() => setOnlyFlaggedTrades((v) => !v)} className="shrink-0">
                  {onlyFlaggedTrades ? "Visa alla" : "Visa bara flaggade"}
                </Button>
                <p className="text-xs text-secondary">
                  Visar {visibleTrades.length} av {trades.length} ({flaggedTradeCount} flaggade totalt)
                </p>
              </div>
              {visibleTrades.length === 0 ? (
                <p className="text-sm text-secondary rounded-xl border bg-surface p-4">
                  Inga byten matchar filtren.
                </p>
              ) : (
                <div className="rounded-xl border bg-surface overflow-x-auto max-h-[560px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-raised text-secondary sticky top-0">
                      <tr>
                        <th className="text-left px-4 py-2">Datum</th>
                        <th className="text-left px-4 py-2">Från {"→"} Till</th>
                        <th className="text-left px-4 py-2">Avsändaren ger</th>
                        <th className="text-left px-4 py-2">Mottagaren ger</th>
                        <th className="text-right px-4 py-2">Värde</th>
                        <th className="text-right px-4 py-2" title="Större sidan delat med mindre sidan">Kvot</th>
                        <th className="text-left px-4 py-2">Status</th>
                        <th className="text-right px-4 py-2">Flaggor</th>
                        <th className="text-right px-4 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visibleTrades.map((t) => (
                        <tr key={t.id} className={t.flags.length > 0 ? "bg-rarity-legendary/40" : undefined}>
                          <td className="px-4 py-2 text-secondary whitespace-nowrap">{formatDate(t.createdAt)}</td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            <span className={t.favours === "sender" ? "font-semibold" : undefined}>
                              {t.sender.username}
                            </span>
                            {" → "}
                            <span className={t.favours === "receiver" ? "font-semibold" : undefined}>
                              {t.receiver.username}
                            </span>
                          </td>
                          <td className="px-4 py-2">{formatSide(t.offeredCardIds, t.offeredDiamonds)}</td>
                          <td className="px-4 py-2">{formatSide(t.requestedCardIds, t.requestedDiamonds)}</td>
                          <td className="px-4 py-2 text-right whitespace-nowrap text-secondary">
                            {t.senderValue} / {t.receiverValue}
                          </td>
                          <td className="px-4 py-2 text-right font-medium">
                            {t.ratio === null ? "∞" : t.ratio + "x"}
                          </td>
                          <td className="px-4 py-2 capitalize text-secondary">{t.status}</td>
                          <td className="px-4 py-2 text-right"><FlagBadges flags={t.flags} /></td>
                          <td className="px-4 py-2 text-right">
                            {t.status === "accepted" && (
                              <Button
                                variant="outline"
                                onClick={() => {
                                  if (!window.confirm(`Ångra bytet mellan ${t.sender.username} och ${t.receiver.username}? Alla kort och diamanter går tillbaka.`)) return;
                                  reverseAdminTrade(t.id)
                                    .then(() => setTrades((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: "reversed" } : x))))
                                    .catch((err) => window.alert(err instanceof Error ? err.message : "Kunde inte ångra bytet."));
                                }}
                              >
                                Ångra
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>

            {/* Suspicious trading pairs */}
            <TabsContent value="pairs" className="space-y-3 pt-2">
              <p className="text-sm text-secondary">
                Par som har genomfört minst ett byte, sorterade efter hur mycket de
                liknar en person som handlar med sig själv. Inget här är ett bevis —
                <span className="font-medium"> Endast varandra</span> betyder att inget av
                kontona någonsin har bytt med någon annan.
              </p>
              <SearchBox value={pairQuery} onChange={setPairQuery} placeholder="Sök på spelare..." />
              {visibleTradePairs.length === 0 ? (
                <p className="text-sm text-secondary rounded-xl border bg-surface p-4">
                  {tradePairs.length === 0 ? "Inga genomförda byten än." : "Inga par matchar sökningen."}
                </p>
              ) : (
                <div className="rounded-xl border bg-surface overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-raised text-secondary">
                      <tr>
                        <th className="text-left px-4 py-2">Spelare</th>
                        <th className="text-right px-4 py-2">Byten</th>
                        <th className="text-right px-4 py-2">Ojämna</th>
                        <th className="text-right px-4 py-2" title="Andel av det minst aktiva kontots byten som sker med den här partnern">
                          Koncentration
                        </th>
                        <th className="text-right px-4 py-2" title="Antal olika motparter respektive konto har bytt med">
                          Motparter
                        </th>
                        <th className="text-right px-4 py-2" title="Nettovärde som flyttats till den ena spelaren">
                          Nettoflöde
                        </th>
                        <th className="text-right px-4 py-2" title="Tid mellan de två kontonas registrering">
                          Reg. isär
                        </th>
                        <th className="text-right px-4 py-2">Flaggor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visibleTradePairs.map((pair) => {
                        const winner = pair.netValueToA >= 0 ? pair.userA : pair.userB;
                        const netAbs = Math.abs(pair.netValueToA);
                        return (
                          <tr key={pair.key} className={pair.exclusive ? "bg-raised/50" : undefined}>
                            <td className="px-4 py-2">
                              <div className="font-medium">
                                {pair.userA.username} {"↔"} {pair.userB.username}
                              </div>
                              <div className="text-xs text-secondary">
                                {pair.userA.email} {"·"} {pair.userB.email}
                              </div>
                            </td>
                            <td className="px-4 py-2 text-right">{pair.tradeCount}</td>
                            <td className="px-4 py-2 text-right">
                              {pair.lopsidedCount > 0
                                ? <span className="text-rarity-legendary font-medium">{pair.lopsidedCount}</span>
                                : <span className="text-tertiary">0</span>}
                            </td>
                            <td className="px-4 py-2 text-right">{pair.concentration}%</td>
                            <td className="px-4 py-2 text-right text-secondary">
                              {pair.partnersA} / {pair.partnersB}
                            </td>
                            <td className="px-4 py-2 text-right">
                              {netAbs === 0
                                ? <span className="text-tertiary">jämnt</span>
                                : <span title={"Netto till " + winner.username}>
                                    {"→"} {winner.username} +{netAbs}
                                  </span>}
                            </td>
                            <td className="px-4 py-2 text-right text-secondary">
                              {formatSignupGap(pair.signupGapMinutes)}
                            </td>
                            <td className="px-4 py-2 text-right">
                              <span className="flex flex-wrap gap-1 justify-end">
                                {pair.exclusive && (
                                  <span className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-raised text-text">
                                    Endast varandra
                                  </span>
                                )}
                                {pair.registeredTogether && (
                                  <span className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-rarity-legendary/15 text-rarity-legendary">
                                    Samtidig reg.
                                  </span>
                                )}
                                {!pair.exclusive && !pair.registeredTogether && (
                                  <span className="text-tertiary">{"—"}</span>
                                )}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>

            {/* Announcements */}
            <TabsContent value="announcements" className="space-y-3 pt-2">
              <form
                onSubmit={(e) => void handlePublishAnnouncement(e)}
                className="rounded-xl border bg-surface p-4 space-y-3"
              >
                <div>
                  <label htmlFor="announcement-title" className="block text-sm text-text mb-1">
                    Rubrik
                  </label>
                  <input
                    id="announcement-title"
                    type="text"
                    value={newAnnouncementTitle}
                    onChange={(e) => setNewAnnouncementTitle(e.target.value)}
                    maxLength={80}
                    placeholder="Kort rubrik, t.ex. Ny funktion"
                    className="w-full h-10 rounded-md border border-hairline px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
                <div>
                  <label htmlFor="announcement-body" className="block text-sm text-text mb-1">
                    Text
                  </label>
                  <textarea
                    id="announcement-body"
                    value={newAnnouncementBody}
                    onChange={(e) => setNewAnnouncementBody(e.target.value)}
                    maxLength={1000}
                    rows={3}
                    placeholder="Meddelandetext"
                    className="w-full rounded-md border border-hairline px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
                {announcementError && <p className="text-sm text-danger">{announcementError}</p>}
                <Button
                  type="submit"
                  disabled={publishingAnnouncement || !newAnnouncementTitle.trim() || !newAnnouncementBody.trim()}
                  className="bg-accent hover:bg-accent text-accent-on"
                >
                  {publishingAnnouncement ? "Publicerar..." : "Publicera"}
                </Button>
              </form>

              {announcements.length === 0 ? (
                <p className="text-sm text-secondary rounded-xl border bg-surface p-4">Inga meddelanden publicerade.</p>
              ) : (
                <ul className="rounded-xl border bg-surface divide-y">
                  {announcements.map((a) => (
                    <li key={a.id} className="px-4 py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-medium text-sm">{a.title}</span>
                          <span className="text-xs text-tertiary">{formatDate(a.createdAt)}</span>
                        </div>
                        <p className="text-sm text-text mt-0.5">{a.body}</p>
                        <form
                          className="mt-2 flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const text = String(new FormData(e.currentTarget).get("banner") ?? "").trim();
                            setAdminAnnouncementBanner(a.id, text)
                              .then(() => setAnnouncements((prev) => prev.map((x) => (x.id === a.id ? { ...x, bannerText: text } : x))))
                              .catch((err) => setAnnouncementError(err instanceof Error ? err.message : "Kunde inte spara bannern."));
                          }}
                        >
                          <input
                            name="banner"
                            key={a.bannerText}
                            defaultValue={a.bannerText}
                            maxLength={100}
                            placeholder="Hem-banner (tom = ingen)"
                            aria-label="Bannertext på Hem"
                            className="flex-1 h-8 rounded-md border border-hairline px-2 text-xs"
                          />
                          <button type="submit" className="text-xs font-medium underline">Spara</button>
                        </form>
                      </div>
                      <button
                        onClick={() => void handleDeleteAnnouncement(a.id)}
                        disabled={deletingAnnouncementId === a.id}
                        className="text-danger hover:text-danger text-xs font-medium underline shrink-0"
                      >
                        {deletingAnnouncementId === a.id ? "Raderar..." : "Radera"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            {/* Card pool */}
            <TabsContent value="events">
              <AdminEvents onChanged={reloadPool} />
            </TabsContent>

            <TabsContent value="duells">
              <AdminDuells />
            </TabsContent>

            <TabsContent value="julkalender">
              <AdminJulkalender />
            </TabsContent>

            <TabsContent value="stats">
              <AdminStatsPanel onOpenUser={(id) => void openUser(id)} />
            </TabsContent>

            <TabsContent value="diamonds">
              <AdminDiamondFlowPanel />
            </TabsContent>

            <TabsContent value="pool" className="space-y-6 pt-2">
              <PoolSkewView skew={poolSkew} onChanged={reloadPool} />

              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-text">
                  Specialkort — ägare
                  <span className="ml-2 font-normal text-tertiary">
                    ({specialCards.filter((c) => c.owners.length > 0).length} av {specialCards.length} har en ägare)
                  </span>
                </h2>
                <div className="rounded-xl border bg-surface overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-raised text-secondary">
                      <tr>
                        <th className="text-left px-4 py-2">Kort</th>
                        <th className="text-left px-4 py-2">Ägare</th>
                        <th className="text-right px-4 py-2">Kvar i poolen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {specialCards.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-8 text-center text-secondary">
                            Det finns inga specialkort i katalogen.
                          </td>
                        </tr>
                      ) : (
                        specialCards.map((c) => (
                          <tr key={c.cardId}>
                            <td className="px-4 py-2 font-medium">{cardName(c.cardId)}</td>
                            <td className="px-4 py-2">
                              {c.owners.length === 0 ? (
                                <span className="text-tertiary">Ingen ännu</span>
                              ) : (
                                <div className="flex flex-wrap gap-x-3 gap-y-1">
                                  {c.owners.map((o) => (
                                    <button
                                      key={o.id}
                                      onClick={() => void openUser(o.id)}
                                      className="text-accent hover:text-accent underline"
                                    >
                                      {o.username}
                                      {o.firstName && o.lastName && (
                                        <span className="text-secondary"> ({o.firstName} {o.lastName})</span>
                                      )}
                                      {o.count > 1 && <span className="text-secondary"> ×{o.count}</span>}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2 text-right text-secondary">{c.remaining} / {c.total}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-text">Per raritet</h2>
                <div className="rounded-xl border bg-surface overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-raised text-secondary">
                      <tr>
                        <th className="text-left px-4 py-2">Raritet</th>
                        <th className="text-right px-4 py-2">Sålda</th>
                        <th className="text-right px-4 py-2">Kvar</th>
                        <th className="text-right px-4 py-2">Totalt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {overview && RARITY_ORDER.filter((r) => overview.pool.byRarity[r]).map((r) => {
                        const s = overview.pool.byRarity[r];
                        return (
                          <tr key={r}>
                            <td className="px-4 py-2 capitalize">{r}</td>
                            <td className="px-4 py-2 text-right">{s.bought}</td>
                            <td className="px-4 py-2 text-right">{s.remaining}</td>
                            <td className="px-4 py-2 text-right text-secondary">{s.total}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h2 className="text-sm font-semibold text-text">Per kort — sålda vs. kvar (detaljvy)</h2>
                  <SearchBox value={poolQuery} onChange={setPoolQuery} placeholder="Sök på kortnamn..." />
                </div>
                <div className="rounded-xl border bg-surface overflow-x-auto max-h-[480px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-raised text-secondary sticky top-0">
                      <tr>
                        <th className="text-left px-4 py-2">Kort</th>
                        <th className="text-left px-4 py-2">Raritet</th>
                        <th className="text-right px-4 py-2">Sålda</th>
                        <th className="text-right px-4 py-2">Kvar</th>
                        <th className="text-right px-4 py-2">Totalt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visiblePool.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-secondary">
                            Inga kort matchar sökningen.
                          </td>
                        </tr>
                      ) : (
                        visiblePool.map((p) => (
                          <tr key={p.cardId}>
                            <td className="px-4 py-2">{cardName(p.cardId)}</td>
                            <td className="px-4 py-2 capitalize text-secondary">{p.rarity}</td>
                            <td className="px-4 py-2 text-right">{p.bought}</td>
                            <td className="px-4 py-2 text-right">{p.remaining}</td>
                            <td className="px-4 py-2 text-right text-secondary">{p.total}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* User detail modal */}
      {(selectedUser || loadingUser) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="bg-surface rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold text-lg">
                  {loadingUser ? "Laddar..." : selectedUser?.user.username}
                </h3>
                {selectedUser && (
                  <div className="text-sm text-secondary mt-0.5">
                    {selectedUser.user.firstName && selectedUser.user.lastName
                      ? `${selectedUser.user.firstName} ${selectedUser.user.lastName} · `
                      : ""}
                    {selectedUser.user.email}
                    <span className="text-tertiary"> · med sedan {formatDate(selectedUser.user.createdAt)}</span>
                  </div>
                )}
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                className="text-tertiary hover:text-text text-xl leading-none shrink-0"
                aria-label="Stäng"
              >
                ×
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-8">
              {selectedUser && (
                <BanControl
                  key={selectedUser.user.id}
                  userId={selectedUser.user.id}
                  username={selectedUser.user.username}
                  bannedUntil={selectedUser.user.bannedUntil}
                  banReason={selectedUser.user.banReason}
                  onChanged={(bannedUntil) => {
                    setUsers((prev) => prev.map((u) => (u.id === selectedUser.user.id ? { ...u, bannedUntil } : u)));
                    void openUser(selectedUser.user.id);
                  }}
                />
              )}
              {selectedUser && (
                <DiamondGrantControl key={`grant-${selectedUser.user.id}`} userId={selectedUser.user.id}
                  onGranted={() => void openUser(selectedUser.user.id)} />
              )}
              {selectedUser && <UserDetail detail={selectedUser} />}
            </div>
          </div>
        </div>
      )}

      {/* Delete-user confirmation */}
      {userToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => (deleting ? null : setUserToDelete(null))}
        >
          <div
            className="bg-surface rounded-2xl w-full max-w-sm p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold text-lg">Radera {userToDelete.username}?</h3>
            <p className="text-sm text-secondary">
              Kontot, alla kort, kistor och pågående byten raderas permanent. Detta kan inte ångras.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setUserToDelete(null)} disabled={deleting}>
                Avbryt
              </Button>
              <Button
                onClick={() => void confirmDeleteUser()}
                disabled={deleting}
                className="bg-accent hover:bg-accent text-accent-on"
              >
                {deleting ? "Raderar..." : "Radera"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

const BAN_PRESETS = [
  { label: "1 dag", days: 1 },
  { label: "1 vecka", days: 7 },
  { label: "1 månad", days: 30 },
];

/**
 * Ban / lift-ban panel at the top of the player modal. A ban makes the account
 * read-only for the chosen number of days, cancels its pending trades and
 * hides its "vill byta" cards from the market (enforced server-side).
 */
function BanControl({
  userId,
  username,
  bannedUntil,
  banReason,
  onChanged,
}: {
  userId: string;
  username: string;
  bannedUntil: string | null;
  banReason: string | null;
  onChanged: (bannedUntil: string | null) => void;
}) {
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleBan() {
    setBusy(true);
    setError(null);
    try {
      const result = await banAdminUser(userId, days, reason.trim());
      setConfirming(false);
      setReason("");
      setNotice(
        result.cancelledTrades > 0
          ? `${result.cancelledTrades} pågående byte(n) avbröts.`
          : "Inga pågående byten att avbryta.",
      );
      onChanged(result.bannedUntil);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte stänga av spelaren.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUnban() {
    setBusy(true);
    setError(null);
    try {
      await unbanAdminUser(userId);
      setNotice("Avstängningen är hävd.");
      onChanged(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte häva avstängningen.");
    } finally {
      setBusy(false);
    }
  }

  if (bannedUntil) {
    return (
      <section className="rounded-xl border border-danger/40 bg-danger/15 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 text-sm text-danger">
          <div className="font-semibold">Avstängd till {formatDate(bannedUntil)}</div>
          {banReason && <div className="text-danger">Anledning: {banReason}</div>}
          {notice && <div className="text-danger text-xs mt-1">{notice}</div>}
          {error && <div className="text-danger text-xs mt-1">{error}</div>}
        </div>
        <Button variant="outline" onClick={() => void handleUnban()} disabled={busy}>
          {busy ? "Häver..." : "Häv avstängning"}
        </Button>
      </section>
    );
  }

  return (
    <section className="rounded-xl border p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-text">Stäng av spelare</h4>
        {notice && <span className="text-xs text-secondary">{notice}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {BAN_PRESETS.map((p) => (
          <button
            key={p.days}
            onClick={() => setDays(p.days)}
            className={`rounded-full border px-3 py-1 text-sm ${
              days === p.days ? "border-danger bg-danger/15 text-danger font-medium" : "text-text hover:bg-raised"
            }`}
          >
            {p.label}
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-sm text-text">
          <input
            type="number"
            min={1}
            max={365}
            value={days}
            onChange={(e) => setDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
            className="w-20 rounded-md border px-2 py-1"
          />
          dagar
        </label>
      </div>
      <input
        type="text"
        value={reason}
        maxLength={300}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Anledning (visas för spelaren, valfritt)"
        className="w-full rounded-md border px-3 py-2 text-sm"
      />
      {error && <p className="text-xs text-danger">{error}</p>}
      {confirming ? (
        <div className="rounded-lg bg-danger/15 p-3 text-sm text-danger space-y-2">
          <p>
            Stäng av <strong>{username}</strong> i {days} {days === 1 ? "dag" : "dagar"}? Kontot blir skrivskyddat,
            alla pågående byten avbryts och kort märkta "vill byta" döljs från marknaden tills avstängningen är slut.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Avbryt</Button>
            <Button
              onClick={() => void handleBan()}
              disabled={busy}
              className="bg-accent hover:bg-accent text-accent-on"
            >
              {busy ? "Stänger av..." : "Stäng av"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end">
          <Button onClick={() => setConfirming(true)} className="bg-accent hover:bg-accent text-accent-on">
            Stäng av i {days} {days === 1 ? "dag" : "dagar"}
          </Button>
        </div>
      )}
    </section>
  );
}

const TRADE_STATUS_LABEL: Record<string, string> = {
  pending: "Väntar",
  accepted: "Genomfört",
  rejected: "Avböjt",
  cancelled: "Avbrutet",
  countered: "Motbud lämnat",
};

/** Full picture of one player: balance, collection, chests, trades, partners. */
function UserDetail({ detail }: { detail: AdminUserDetail }) {
  const { state, totals, rarityCounts, cards, chests, achievements, trades, partners, upgrades, packsOpened } = detail;

  // Rarest first, then alphabetically — the interesting cards sort to the top.
  // rarityOrder is a rank map (special 0 … common 4), so lower sorts first.
  const sortedCards = useMemo(
    () =>
      [...cards].sort((a, b) => {
        const ra = cardById(a.cardId)?.rarity;
        const rb = cardById(b.cardId)?.rarity;
        const ia = ra ? rarityOrder[ra] : 99;
        const ib = rb ? rarityOrder[rb] : 99;
        return ia - ib || cardName(a.cardId).localeCompare(cardName(b.cardId), "sv");
      }),
    [cards],
  );

  return (
    <>
      {/* Key numbers */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Diamanter" value={state.diamonds} />
        <StatCard label="Kort totalt" value={totals.totalCards} />
        <StatCard label="Unika kort" value={totals.uniqueCards} />
        <StatCard label="Märkta vill byta" value={totals.markedForTrade} />
        <StatCard label="Kistor" value={totals.chests} />
        <StatCard
          label="Kistplatser"
          value={totals.chestSlots}
          hint={totals.chestSlotTypes.length > 0 ? `fast: ${totals.chestSlotTypes.join(", ")}` : undefined}
        />
        <StatCard label="Byten" value={totals.trades} />
        <StatCard label="Genomförda byten" value={totals.tradesAccepted} />
        <StatCard label="Paket öppnade" value={packsOpened} />
        <StatCard label="Uppgraderingar" value={upgrades.length} hint="loggade sedan statistiken infördes" />
      </section>

      <p className="text-xs text-secondary -mt-4">
        Dagliga diamanter:{" "}
        {state.lastDailyClaimDate
          ? `senast hämtade ${state.lastDailyClaimDate}`
          : "aldrig hämtade"}
        {state.canClaimDailyDiamonds ? " · kan hämta idag" : " · redan hämtade idag"}
        {" · "}
        {totals.achievementsClaimed} av {totals.achievementsTotal} prestationer uthämtade
      </p>
      <p className="text-xs text-secondary -mt-4">
        Duell: {detail.duell.record.won} vunna · {detail.duell.record.drawn} oavgjorda · {detail.duell.record.lost} förlorade
        {" · "}
        {detail.duell.reservedDiamonds} reserverade diamanter
      </p>

      {/* Rarity split */}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Samlingen per raritet</h4>
        <div className="flex flex-wrap gap-2">
          {RARITY_ORDER.map((r) => (
            <span key={r} className="rounded-lg border bg-raised px-3 py-1.5 text-sm">
              <span className="capitalize text-secondary">{r}</span>{" "}
              <span className="font-semibold">{rarityCounts[r] ?? 0}</span>
            </span>
          ))}
        </div>
      </section>

      {/* Chests */}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Kistor ({chests.length})</h4>
        {chests.length === 0 ? (
          <p className="text-sm text-secondary">Inga olåsta kistor.</p>
        ) : (
          <ul className="text-sm divide-y rounded-xl border">
            {chests.map((chest) => (
              <li key={chest.id} className="flex items-center justify-between px-4 py-2">
                <span>{chest.label}</span>
                <span className={chest.ready ? "text-success font-medium" : "text-secondary"}>
                  {chest.ready ? "Klar att öppnas" : `Klar ${new Date(chest.readyAt).toLocaleString("sv-SE")}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DiamondHistory history={detail.diamondHistory} />

      {/* Upgrade history */}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Uppgraderingar ({upgrades.length})</h4>
        {upgrades.length === 0 ? (
          <p className="text-sm text-secondary">Inga loggade uppgraderingar.</p>
        ) : (
          <div className="rounded-xl border overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-raised text-secondary sticky top-0">
                <tr>
                  <th className="text-left px-4 py-2">Tid</th>
                  <th className="text-left px-4 py-2">Nivå</th>
                  <th className="text-left px-4 py-2">Fick</th>
                  <th className="text-left px-4 py-2">Använde</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {upgrades.map((u) => <UpgradeRow key={u.id} upgrade={u} />)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Who they trade with */}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Handelspartners ({partners.length})</h4>
        {partners.length === 0 ? (
          <p className="text-sm text-secondary">Har inte genomfört några byten.</p>
        ) : (
          <div className="rounded-xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-raised text-secondary">
                <tr>
                  <th className="text-left px-4 py-2">Spelare</th>
                  <th className="text-right px-4 py-2">Byten</th>
                  <th className="text-right px-4 py-2">Ojämna</th>
                  <th className="text-right px-4 py-2" title="Nettovärde till den här spelaren">Netto</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {partners.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2 font-medium">{p.username}</td>
                    <td className="px-4 py-2 text-right">{p.acceptedTrades}</td>
                    <td className="px-4 py-2 text-right">
                      {p.flaggedTrades > 0
                        ? <span className="text-rarity-legendary font-medium">{p.flaggedTrades}</span>
                        : <span className="text-tertiary">0</span>}
                    </td>
                    <td className={"px-4 py-2 text-right " + (p.netValue > 0 ? "text-success" : p.netValue < 0 ? "text-danger" : "text-tertiary")}>
                      {p.netValue > 0 ? "+" : ""}{Math.round(p.netValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Trade history, from this player's point of view */}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Byteshistorik ({trades.length})</h4>
        {trades.length === 0 ? (
          <p className="text-sm text-secondary">Inga byten.</p>
        ) : (
          <div className="rounded-xl border overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-raised text-secondary sticky top-0">
                <tr>
                  <th className="text-left px-4 py-2">Datum</th>
                  <th className="text-left px-4 py-2">Motpart</th>
                  <th className="text-left px-4 py-2">Ger</th>
                  <th className="text-left px-4 py-2">Får</th>
                  <th className="text-right px-4 py-2">Netto</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-right px-4 py-2">Flaggor</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {trades.map((t) => (
                  <tr key={t.id} className={t.flags.length > 0 ? "bg-rarity-legendary/40" : undefined}>
                    <td className="px-4 py-2 text-secondary whitespace-nowrap">{formatDate(t.createdAt)}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <span className="text-tertiary">{t.direction === "sent" ? "→ " : "← "}</span>
                      {t.counterparty.username}
                      {t.isCounter && <span className="ml-1 text-[11px] text-text">(motbud)</span>}
                    </td>
                    <td className="px-4 py-2">{formatSide(t.givesCardIds, t.givesDiamonds)}</td>
                    <td className="px-4 py-2">{formatSide(t.getsCardIds, t.getsDiamonds)}</td>
                    <td className={"px-4 py-2 text-right whitespace-nowrap " + (t.netValue > 0 ? "text-success" : t.netValue < 0 ? "text-danger" : "text-tertiary")}>
                      {t.netValue > 0 ? "+" : ""}{Math.round(t.netValue)}
                    </td>
                    <td className="px-4 py-2 text-secondary whitespace-nowrap">
                      {TRADE_STATUS_LABEL[t.status] ?? t.status}
                    </td>
                    <td className="px-4 py-2 text-right"><FlagBadges flags={t.flags} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Claimed achievements */}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">
          Prestationer ({totals.achievementsClaimed} av {totals.achievementsTotal})
        </h4>
        {achievements.length === 0 ? (
          <p className="text-sm text-secondary">Inga uthämtade prestationer.</p>
        ) : (
          <div className="rounded-xl border overflow-x-auto max-h-56 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-raised text-secondary sticky top-0">
                <tr>
                  <th className="text-left px-4 py-2">Prestation</th>
                  <th className="text-right px-4 py-2">Belöning</th>
                  <th className="text-right px-4 py-2">Uthämtad</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {achievements.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2">{a.title}</td>
                    <td className="px-4 py-2 text-right text-secondary">
                      {a.reward === null ? "–" : `${a.reward} ◆`}
                    </td>
                    <td className="px-4 py-2 text-right text-secondary whitespace-nowrap">
                      {formatDate(a.claimedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* The collection itself */}
      <section className="space-y-3">
        <h4 className="text-sm font-semibold">
          Samling ({totals.uniqueCards} unika, {totals.totalCards} kort)
        </h4>
        {sortedCards.length === 0 ? (
          <p className="text-sm text-secondary">Inga kort.</p>
        ) : (
          <div className="flex flex-wrap gap-4">
            {sortedCards.map(({ cardId, count, markedForTrade }) => {
              const card = cardById(cardId);
              return (
                <div key={cardId} className="relative">
                  <CardPlaceholder
                    rarity={card?.rarity}
                    size="small"
                    name={card?.name ?? cardId}
                    danceStyle={card?.danceStyle}
                    event={card?.event}
                    designKey={card?.designKey}
                    showCaption
                  />
                  {count > 1 && (
                    <div className="absolute top-1.5 right-1.5 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold leading-none text-text pointer-events-none">
                      ×{count}
                    </div>
                  )}
                  {markedForTrade > 0 && (
                    <div className="absolute top-1.5 left-1.5 z-10 rounded bg-accent/90 px-1.5 py-0.5 text-[10px] font-bold leading-none text-accent-on pointer-events-none">
                      Byte {markedForTrade}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

function StatCard({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border bg-surface p-4">
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs text-secondary mt-1">{label}</div>
      {hint && <div className="text-[11px] text-tertiary mt-0.5">{hint}</div>}
    </div>
  );
}
