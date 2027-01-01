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
 *  - Pause / resume sharing
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { addNetworkStateListener } from "expo-network";
import { useTranslation } from "react-i18next";
import type { GetGroupResponse } from "@ayna/shared";
import {
  loadGroupCache,
  saveGroupCache,
  loadCachedAt,
  loadSharingMode,
  savePaused,
  saveSessionEndReason,
  clearSession,
  type SharingMode,
  type SessionEndReason,
} from "../session/storage";
import { api, ApiError } from "../api/client";
import { flush, loadLastSent, hasPendingFix } from "../location/queue";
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
import { displayClock } from "../utils/clock";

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
  /** Server-aligned clock that keeps advancing while offline. */
  clock: number;
  lostAlert: LostAlert | null;
  /** Shows an Alert confirmation and then calls doLeave() if confirmed. */
  leave: () => void;
  startLost: () => Promise<void>;
  resolveLost: () => Promise<void>;
  refreshLost: () => Promise<void>;
  /** Fetch GET /group immediately instead of waiting for the next poll. */
  refresh: () => Promise<void>;
  setPaused: (paused: boolean) => Promise<void>;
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

  const leavingRef = useRef(false);

  const clock = data
    ? displayClock(data.server_time, cacheAge, renderTime)
    : renderTime;

  const refreshLost = useCallback(async () => {
    setLostAlert(await loadLost());
  }, []);

  const endSession = useCallback(
    async (reason: SessionEndReason) => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      await saveSessionEndReason(reason);
      await stopSharing();
      await clearSession();
      router.replace("/welcome");
    },
    [router],
  );

  const applyGroup = useCallback(async (result: GetGroupResponse, pollStartedAt: number) => {
    if (result.group.trip_ends_at <= result.server_time) {
      await endSession("trip_ended");
      return false;
    }
    setData(result);
    setIsOffline(false);
    await saveGroupCache(result);
    await savePaused(result.me.paused);
    setCacheAge(Date.now());
    const alert = await applyLostPoll(result.me.lost_at, pollStartedAt);
    setLostAlert(alert);
    return true;
  }, [endSession]);

  useEffect(() => {
    const timer = setInterval(() => setRenderTime(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void (async () => {
      const cache = await loadGroupCache();
      if (cache) {
        setData(cache);
        setCacheAge(await loadCachedAt());
        await savePaused(cache.me.paused);
      }
      setSharingMode(await loadSharingMode());
      const ls = await loadLastSent();
      if (ls) setLastSentAt(ls.sentAt);
      setHasPending(await hasPendingFix());
      setLostAlert(await loadLost());
      void registerPushToken();
    })();
  }, []);

  useEffect(() => {
    const cleanup = startForegroundHeartbeat();
    return cleanup;
  }, []);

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

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void loadSharingMode().then(setSharingMode);
      }
    });
    return () => sub.remove();
  }, []);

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
          const kept = await applyGroup(result, pollStartedAt);
          if (!kept) return;
        } catch (err) {
          if (!alive) return;
          if (err instanceof ApiError && err.status === 401) {
            await endSession("removed");
            return;
          }
          if (err instanceof ApiError && err.status === 410) {
            await endSession("trip_ended");
            return;
          }
          setIsOffline(true);
          if (alive) setLostAlert(await loadLost());
        }

        try {
          await flush();
        } catch {
          // 401/410 handled above on the next poll
        }
        const ls = await loadLastSent();
        if (ls) setLastSentAt(ls.sentAt);
        if (alive) setHasPending(await hasPendingFix());

        if (alive) {
          timer = setTimeout(() => void poll(), POLL_MS);
        }
      };

      void poll();
      return () => {
        alive = false;
        if (timer !== null) clearTimeout(timer);
      };
    }, [applyGroup, endSession]),
  );

  useEffect(() => {
    const timer = setInterval(async () => {
      setHasPending(await hasPendingFix());
      const ls = await loadLastSent();
      if (ls) setLastSentAt(ls.sentAt);
    }, 5_000);
    return () => clearInterval(timer);
  }, []);

  const doLeave = useCallback(async () => {
    leavingRef.current = true;
    try {
      await api.deleteMe();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        leavingRef.current = false;
        Alert.alert(t("group.leave"), t("group.leaveNeedColeader"));
        return;
      }
      if (!(err instanceof ApiError && (err.status === 401 || err.status === 410))) {
        leavingRef.current = false;
        Alert.alert(t("group.leave"), t("common.noNetwork"));
        return;
      }
    }
    await stopSharing();
    await clearSession();
    router.replace("/welcome");
  }, [router, t]);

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
      await applyGroup(result, pollStartedAt);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await endSession("removed");
        return;
      }
      if (err instanceof ApiError && err.status === 410) {
        await endSession("trip_ended");
        return;
      }
      setIsOffline(true);
    }
  }, [applyGroup, endSession]);

  const setPaused = useCallback(
    async (paused: boolean) => {
      await api.patchMe({ paused });
      await savePaused(paused);
      await refresh();
    },
    [refresh],
  );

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
        clock,
        lostAlert,
        leave,
        startLost,
        resolveLost,
        refreshLost,
        refresh,
        setPaused,
      }}
    >
      {children}
    </GroupContext.Provider>
  );
}
