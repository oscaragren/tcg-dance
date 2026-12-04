import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { BottomTabBar, Header } from "../../components/web/Header";
import { BanBanner } from "../../components/web/BanBanner";
import { Hero } from "../../components/web/Hero";
import { FeaturedCollection } from "../../components/web/FeaturedCollection";
import { HowItWorks } from "../../components/web/HowItWorks";
import { Faq } from "../../components/web/Faq";
import { Footer } from "../../components/web/Footer";
import { fetchCurrentUser, logoutUser } from "../../utils/authApi";
import { fetchDuellOverview } from "../../utils/duellApi";
import { DIAMONDS_EVENT, RESERVED_EVENT, MAINTENANCE_EVENT, fetchChests, fetchGameState, fetchIncomingTradeCount, fetchMaintenance, type MaintenanceStatus } from "../../utils/gameApi";
import MaintenancePage from "./MaintenancePage";
import type { AuthUser } from "../../types/auth";
import { AuthPage } from "./AuthPage";
import { CompleteProfilePage } from "./CompleteProfilePage";
import { CollectionPage } from "./CollectionPage";
import { LoggedInHomePage } from "./LoggedInHomePage";
import { ButikPage } from "./ButikPage";
import { TradePage } from "./TradePage";
import { NewTradePage } from "./NewTradePage";
import { ResetPasswordPage } from "./ResetPasswordPage";
import { PrivacyPage } from "./PrivacyPage";
import { TopplistaPage } from "./TopplistaPage";
import { JulkalenderPage } from "./JulkalenderPage";
import { PlayerCollectionPage } from "./PlayerCollectionPage";
import { AdminPage } from "./AdminPage";
import { DuellPage } from "./DuellPage";
import { DuellGamePage } from "./DuellGamePage";
import { featuredCollection } from "../../data/packs";


function LandingPage() {
  return (
    <main>
      <Hero />
{featuredCollection && <FeaturedCollection collection={featuredCollection} />}
      <HowItWorks />
      <Faq />
    </main>
  );
}

function HomePage({ currentUser, pendingTradeCount }: { currentUser: AuthUser | null; pendingTradeCount: number }) {
  return currentUser
    ? <LoggedInHomePage username={currentUser.username} userEmail={currentUser.email} pendingTradeCount={pendingTradeCount} />
    : <LandingPage />;
}

/** Poll interval for the pending-trade badge. */
const TRADE_BADGE_POLL_MS = 60_000;

/** Poll interval for the ready-chest badge on "Samling". */
const CHEST_BADGE_POLL_MS = 60_000;

/** Poll interval for the maintenance switch. */
const MAINTENANCE_POLL_MS = 60_000;

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [pendingTradeCount, setPendingTradeCount] = useState(0);
  const [diamonds, setDiamonds] = useState<number | null>(null);
  const [reserved, setReserved] = useState(0);
  const [duellBadge, setDuellBadge] = useState(0);
  const [hasReadyChest, setHasReadyChest] = useState(false);
  const [maintenance, setMaintenance] = useState<MaintenanceStatus | null>(null);
  const location = useLocation();

  // Maintenance mode: check on load, on a slow timer, and whenever any API
  // call comes back 503. The admin panel stays reachable while it is on.
  useEffect(() => {
    let cancelled = false;
    function refresh() {
      fetchMaintenance().then((m) => { if (!cancelled) setMaintenance(m); }).catch(() => {});
    }
    refresh();
    const timer = setInterval(refresh, MAINTENANCE_POLL_MS);
    window.addEventListener(MAINTENANCE_EVENT, refresh);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener(MAINTENANCE_EVENT, refresh); };
  }, []);

  // Header diamond balance. Seeded on login and on each navigation; kept live
  // in between by the DIAMONDS_EVENT any diamond-moving request emits.
  useEffect(() => {
    if (!currentUser) { setDiamonds(null); setReserved(0); return; }

    let cancelled = false;
    fetchGameState()
      .then((state) => { if (!cancelled) { setDiamonds(state.diamonds); setReserved(state.reservedDiamonds ?? 0); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [currentUser, location.pathname]);

  useEffect(() => {
    function onDiamonds(event: Event) {
      setDiamonds((event as CustomEvent<number>).detail);
    }
    function onReserved(event: Event) {
      setReserved((event as CustomEvent<number>).detail);
    }
    window.addEventListener(DIAMONDS_EVENT, onDiamonds);
    window.addEventListener(RESERVED_EVENT, onReserved);
    return () => {
      window.removeEventListener(DIAMONDS_EVENT, onDiamonds);
      window.removeEventListener(RESERVED_EVENT, onReserved);
    };
  }, []);

  // Keep the "Byte" badge fresh: refresh on every navigation (so it clears as
  // soon as an offer is handled) and on a slow timer while the tab is open.
  useEffect(() => {
    if (!currentUser) { setPendingTradeCount(0); return; }

    let cancelled = false;
    function refresh() {
      fetchIncomingTradeCount()
        .then(({ count }) => { if (!cancelled) setPendingTradeCount(count); })
        .catch(() => {});
    }

    refresh();
    const timer = setInterval(refresh, TRADE_BADGE_POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [currentUser, location.pathname]);

  // "Duell" badge: Duells waiting on the player's move plus incoming Utmaningar.
  useEffect(() => {
    if (!currentUser) { setDuellBadge(0); return; }
    let cancelled = false;
    function refresh() {
      fetchDuellOverview().then(({ badge }) => { if (!cancelled) setDuellBadge(badge); }).catch(() => {});
    }
    refresh();
    const timer = setInterval(refresh, TRADE_BADGE_POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [currentUser, location.pathname]);

  // Keep the "Samling" chest dot fresh: refresh on every navigation (so it
  // clears as soon as a ready chest is collected) and on a slow timer while
  // the tab is open, same pattern as the "Byte" badge above.
  useEffect(() => {
    if (!currentUser) { setHasReadyChest(false); return; }

    let cancelled = false;
    function refresh() {
      fetchChests()
        .then((data) => {
          if (cancelled) return;
          const ready = data.chests.some((c) => Date.parse(c.readyAt) <= Date.now());
          setHasReadyChest(ready);
        })
        .catch(() => {});
    }

    refresh();
    const timer = setInterval(refresh, CHEST_BADGE_POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [currentUser, location.pathname]);

  useEffect(() => {
    async function loadSession() {
      try {
        const user = await fetchCurrentUser();
        setCurrentUser(user);
      } catch {
        setCurrentUser(null);
      } finally {
        setIsAuthLoading(false);
      }
    }
    void loadSession();
  }, []);

  function handleLogin(user: AuthUser) {
    setCurrentUser(user);
  }

  async function handleLogout() {
    try {
      await logoutUser();
    } catch {
      // intentional
    }
    setCurrentUser(null);
    setPendingTradeCount(0);
    setDiamonds(null);
    setHasReadyChest(false);
    setDuellBadge(0);
  }

  if (maintenance?.on && !/^\/admin(\/|$)/.test(location.pathname)) {
    return <MaintenancePage status={maintenance} />;
  }

  if (isAuthLoading) {
    return <div className="min-h-screen bg-surface" />;
  }

  // Hard gate for accounts that predate mandatory first/last names: nothing but
  // the completion form renders until they are filled in. The admin panel is
  // exempt because it has its own password login and must stay reachable even
  // if the operator's own player account is incomplete; the privacy policy is
  // exempt because it has to be readable before agreeing to hand over a name.
  const GATE_EXEMPT_PATHS = ["/admin", "/integritetspolicy"];
  const isGateExempt = GATE_EXEMPT_PATHS.some((p) => location.pathname.startsWith(p));

  if (currentUser && !currentUser.profileComplete && !isGateExempt) {
    return (
      <div className="min-h-screen bg-background">
        <CompleteProfilePage
          currentUser={currentUser}
          onComplete={setCurrentUser}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-background text-text ${currentUser ? "pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0" : ""}`}>
      <Header
        username={currentUser?.username ?? null}
        onLogout={handleLogout}
        pendingTradeCount={pendingTradeCount}
        diamonds={diamonds}
        reservedDiamonds={reserved}
        hasReadyChest={hasReadyChest}
        duellBadge={duellBadge}
      />
      {currentUser?.bannedUntil && (
        <BanBanner
          bannedUntil={currentUser.bannedUntil}
          reason={currentUser.banReason}
          onExpired={() => { fetchCurrentUser().then(setCurrentUser).catch(() => {}); }}
        />
      )}
      <Routes>
        <Route path="/"         element={<HomePage currentUser={currentUser} pendingTradeCount={pendingTradeCount} />} />
        <Route path="/samling"      element={<CollectionPage userEmail={currentUser?.email ?? null} />} />
        <Route path="/samling/byte" element={<Navigate to="/samling" replace />} />
        <Route path="/butik"    element={<ButikPage currentUser={currentUser} />} />
        <Route path="/handel"   element={<Navigate to="/butik" replace />} />
        <Route path="/uppgradering" element={<Navigate to="/samling" replace />} />
        <Route path="/topplista" element={<TopplistaPage currentUser={currentUser} />} />
        <Route path="/julkalender" element={<JulkalenderPage currentUser={currentUser} />} />
        <Route path="/byte"     element={<TradePage currentUser={currentUser} />} />
        <Route path="/byte/ny"  element={<NewTradePage currentUser={currentUser} />} />
        <Route path="/byte/marknad" element={<Navigate to="/byte" replace />} />
        <Route path="/duell"    element={<DuellPage currentUser={currentUser} />} />
        <Route path="/duell/:id" element={<DuellGamePage currentUser={currentUser} />} />
        <Route path="/spelare/:userId" element={<PlayerCollectionPage currentUser={currentUser} />} />
        <Route path="/auth"                  element={<AuthPage onLogin={handleLogin} />} />
        <Route path="/aterstall-losenord"   element={<ResetPasswordPage />} />
        <Route path="/integritetspolicy"    element={<PrivacyPage />} />
        <Route path="/admin"                 element={<AdminPage />} />
      </Routes>
      <Footer />
      {currentUser && <BottomTabBar pendingTradeCount={pendingTradeCount} hasReadyChest={hasReadyChest} duellBadge={duellBadge} />}
    </div>
  );
}
