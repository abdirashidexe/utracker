/**
 * GroupContext – owns all data-fetching and side-effects for the group screens.
 *
 * GroupProvider is mounted by group/_layout.tsx and wraps both the Roster and
 * Map tabs, so both screens get the same live data without issuing duplicate
 * API calls.
 *
 * Responsibilities:
 *  - GET /group polling every POLL_MS (while the group layout is focused)
 *  - Offline cache read/write
 *  - Foreground heartbeat
 *  - Reconnect flush
 *  - Sharing mode tracking
 *  - Pending-fix tracking
 *  - Lost-alert retry and poll reconciliation
 *  - Push token registration
 *  - Leave (API call + cleanup + navigate)
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { addNetworkStateListener } from "expo-network";
import { useTranslation } from "react-i18next";
import type { GetGroupResponse } from "@ayna/shared";
import {
  loadGroupCache,
  saveGroupCache,
  loadSharingMode,
  clearSession,
  type SharingMode,
} from "../session/storage";
import { api, ApiError } from "../api/client";
import { flush, loadLastSent } from "../location/queue";
import { stopSharing, startForegroundHeartbeat } from "../location/sharing";
import { POLL_MS } from "../config";
import {
  applyLostPoll,
  beginLost,
  beginResolve,
  loadLost,
  saveLocalFix,
  syncLost,
  type LostAlert,
} from "../alerts/lost";
import { sendFreshFix } from "../location/fresh";
import { registerPushToken } from "../alerts/push";

// ---------------------------------------------------------------------------
// Context shape
// ---------------------------------------------------------------------------

export interface GroupContextValue {
  data: GetGroupResponse | null;
  isOffline: boolean;
  cacheAge: number | null;
  sharingMode: SharingMode;
  hasPending: boolean;
  lastSentAt: number | null;
  /** Updated every 30 s – use for computing "X min ago" strings without calling Date.now() in render. */
  renderTime: number;
  lostAlert: LostAlert | null;
  /** Shows an Alert confirmation and then calls doLeave() if confirmed. */
  leave: () => void;
  startLost: () => Promise<void>;
  resolveLost: () => Promise<void>;
  refreshLost: () => Promise<void>;
  /** Fetch GET /group immediately instead of waiting for the next poll. */
  refresh: () => Promise<void>;
}

const GroupContext = createContext<GroupContextValue | null>(null);

export function useGroupContext(): GroupContextValue {
  const ctx = useContext(GroupContext);
  if (!ctx) {
    throw new Error("useGroupContext must be used inside GroupProvider");
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function GroupProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();

  const [data, setData] = useState<GetGroupResponse | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [cacheAge, setCacheAge] = useState<number | null>(null);
  const [sharingMode, setSharingMode] = useState<SharingMode>("off");
  const [hasPending, setHasPending] = useState(false);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [renderTime, setRenderTime] = useState(Date.now);
  const [lostAlert, setLostAlert] = useState<LostAlert | null>(null);

  // Track whether we're already handling a 401/410 to avoid double-redirect.
  const leavingRef = useRef(false);

  const refreshLost = useCallback(async () => {
    setLostAlert(await loadLost());
  }, []);

  // -------------------------------------------------------------------------
  // renderTime ticker (every 30 s)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const timer = setInterval(() => setRenderTime(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // -------------------------------------------------------------------------
  // Bootstrap: load cache + sharing mode on mount
  // -------------------------------------------------------------------------
  useEffect(() => {
    void (async () => {
      const cache = await loadGroupCache();
      if (cache) {
        setData(cache);
        setCacheAge(Date.now());
      }
      setSharingMode(await loadSharingMode());
      const ls = await loadLastSent();
      if (ls) setLastSentAt(ls.sentAt);
      setLostAlert(await loadLost());
      void registerPushToken();
    })();
  }, []);

  // -------------------------------------------------------------------------
  // Foreground heartbeat
  // -------------------------------------------------------------------------
  useEffect(() => {
    const cleanup = startForegroundHeartbeat();
    return cleanup;
  }, []);

  // -------------------------------------------------------------------------
  // Reconnect flush
  // -------------------------------------------------------------------------
  useEffect(() => {
    const sub = addNetworkStateListener((state) => {
      if (state.isConnected) {
        void flush().catch(() => {});
        void syncLost()
          .then(setLostAlert)
          .catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // -------------------------------------------------------------------------
  // Polling (while this layout is focused)
  // -------------------------------------------------------------------------
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let alive = true;

      const poll = async () => {
        const pollStartedAt = Date.now();
        try {
          await syncLost();
          const result = await api.getGroup();
          if (!alive) return;
          setData(result);
          setIsOffline(false);
          await saveGroupCache(result);
          setCacheAge(Date.now());
          const alert = await applyLostPoll(result.me.lost_at, pollStartedAt);
          if (alive) setLostAlert(alert);
        } catch (err) {
          if (!alive) return;
          if (err instanceof ApiError && (err.status === 401 || err.status === 410)) {
            if (!leavingRef.current) {
              leavingRef.current = true;
              await stopSharing();
              await clearSession();
              router.replace("/welcome");
            }
            return;
          }
          setIsOffline(true);
          if (alive) setLostAlert(await loadLost());
        }

        // Drain queue after every poll attempt.
        try {
          await flush();
        } catch {
          // 401/410 handled above on the next poll
        }
        const ls = await loadLastSent();
        if (ls) setLastSentAt(ls.sentAt);

        if (alive) {
          timer = setTimeout(() => void poll(), POLL_MS);
        }
      };

      void poll();
      return () => {
        alive = false;
        if (timer !== null) clearTimeout(timer);
      };
    }, [router]),
  );

  // -------------------------------------------------------------------------
  // Pending-fix checker (every 5 s)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const timer = setInterval(async () => {
      const ls = await loadLastSent();
      setHasPending(ls === null);
      if (ls) setLastSentAt(ls.sentAt);
    }, 5_000);
    return () => clearInterval(timer);
  }, []);

  // -------------------------------------------------------------------------
  // Leave
  // -------------------------------------------------------------------------
  const doLeave = useCallback(async () => {
    leavingRef.current = true;
    try {
      await api.deleteMe();
    } catch {
      // best-effort; still clear local session
    }
    await stopSharing();
    await clearSession();
    router.replace("/welcome");
  }, [router]);

  const leave = useCallback(() => {
    Alert.alert(t("group.leave"), t("group.leaveConfirm"), [
      { text: t("group.leaveCancel"), style: "cancel" },
      {
        text: t("group.leaveConfirmButton"),
        style: "destructive",
        onPress: () => void doLeave(),
      },
    ]);
  }, [t, doLeave]);

  const startLost = useCallback(async () => {
    const alert = await beginLost();
    setLostAlert(alert);
    // Alert first, then GPS: a high-accuracy fix can take a long time indoors.
    void syncLost().then((synced) => {
      setLostAlert(synced);
    });
    void sendFreshFix().then(async (loc) => {
      if (!loc) return;
      await saveLocalFix({
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        accuracy: loc.coords.accuracy,
        recorded_at: loc.timestamp,
      });
    });
  }, []);

  const resolveLost = useCallback(async () => {
    await beginResolve();
    setLostAlert(await loadLost());
    const next = await syncLost();
    setLostAlert(next);
  }, []);

  const refresh = useCallback(async () => {
    const pollStartedAt = Date.now();
    try {
      const result = await api.getGroup();
      setData(result);
      setIsOffline(false);
      await saveGroupCache(result);
      setCacheAge(Date.now());
      const alert = await applyLostPoll(result.me.lost_at, pollStartedAt);
      setLostAlert(alert);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 410)) {
        if (!leavingRef.current) {
          leavingRef.current = true;
          await stopSharing();
          await clearSession();
          router.replace("/welcome");
        }
        return;
      }
      setIsOffline(true);
    }
  }, [router]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <GroupContext.Provider
      value={{
        data,
        isOffline,
        cacheAge,
        sharingMode,
        hasPending,
        lastSentAt,
        renderTime,
        lostAlert,
        leave,
        startLost,
        resolveLost,
        refreshLost,
        refresh,
      }}
    >
      {children}
    </GroupContext.Provider>
  );
}
