"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PortalSlug } from "./auth";
import { applyAction, newSeed, type Action, type ActionType, type Args } from "./reducer";
import type { AppState } from "./types";
import { todayISO, weekStartOf } from "./utils";

/** How often to pick up other people's changes (approvals, check-ins…) while the tab is open. */
const REFRESH_MS = 60_000;

type Fetched = { state?: AppState; error?: string; wrongPortal?: PortalSlug };

async function api(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<{ status: number; data: Fetched }> {
  let payload: string | undefined;
  try {
    payload = body === undefined ? undefined : JSON.stringify(body);
  } catch {
    return { status: 400, data: { error: "That change couldn't be sent. Please reload the page." } };
  }
  try {
    const res = await fetch(path, {
      method,
      headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
      body: payload,
      cache: "no-store",
    });
    return { status: res.status, data: (await res.json().catch(() => ({}))) as Fetched };
  } catch {
    return { status: 0, data: { error: "Can't reach the server. Check your internet connection." } };
  }
}

/**
 * Data lives on the server (Neon Postgres). Changes are applied here straight away for a snappy
 * UI, then sent to the server one at a time; the server's answer replaces the local copy.
 */
function useStoreValue() {
  /** What the server last confirmed. */
  const confirmed = useRef<AppState | null>(null);
  /** Changes sent (or about to be) but not confirmed yet, oldest first. */
  const pending = useRef<Action[]>([]);
  const sending = useRef(false);
  /** confirmed + pending, as last shown; actions apply on top of this. */
  const latest = useRef<AppState | null>(null);

  const [state, setState] = useState<AppState | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  /** False until the first answer from the server: we don't know yet whether anyone is signed in. */
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Server state with the not-yet-confirmed changes replayed on top. */
  const show = useCallback(() => {
    let s = confirmed.current;
    if (s) for (const a of pending.current) {
      try {
        s = applyAction(s, s.currentUserId, a);
      } catch {
        /* the server will reject it too */
      }
    }
    latest.current = s;
    setState(s);
    setSessionId(s?.currentUserId ?? null);
  }, []);

  const accept = useCallback(
    (status: number, data: Fetched) => {
      if (status === 401) {
        confirmed.current = null;
        pending.current = [];
      } else if (data.state) confirmed.current = data.state;
      show();
      setLoaded(true);
    },
    [show],
  );

  const refresh = useCallback(async () => {
    if (pending.current.length || sending.current) return;
    const { status, data } = await api("/api/state");
    if (status === 0 || status >= 500) {
      setLoaded(true);
      if (!confirmed.current) setError(data.error ?? "Couldn't load your workspace.");
      return;
    }
    if (pending.current.length || sending.current) return; // a change started meanwhile; its answer is newer
    accept(status, data);
  }, [accept]);

  useEffect(() => {
    void refresh();
    const tick = () => document.visibilityState === "visible" && void refresh();
    const id = setInterval(tick, REFRESH_MS);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
    };
  }, [refresh]);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (pending.current.length) {
        const { status, data } = await api("/api/action", pending.current[0]);
        if (status === 0) {
          // offline or server unreachable: keep the change and try again shortly
          setError(data.error ?? null);
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        pending.current.shift();
        if (status === 401) pending.current = [];
        if (data.error && status !== 401) setError(data.error);
        accept(status, data);
      }
    } finally {
      sending.current = false;
    }
  }, [accept]);

  const dispatch = useCallback(
    (action: Action) => {
      const base = latest.current;
      if (!base) return;
      try {
        applyAction(base, base.currentUserId, action); // refuse straight away what the server would refuse
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
      pending.current.push(action);
      show();
      void flush();
    },
    [show, flush],
  );

  const actions = useMemo(() => {
    const act =
      <K extends ActionType>(type: K) =>
      (...args: Args<K>) =>
        // buttons wired as onClick={actions.pauseTimer} pass the click event along; it isn't data
        dispatch({ type, args: args.filter((x) => !(x && typeof x === "object" && "nativeEvent" in x)), seed: newSeed() } as unknown as Action);

    return {
      /** Username + password sign-in. Resolves to an error message, or null when signed in. */
      signIn: async (portal: PortalSlug, username: string, password: string) => {
        const { status, data } = await api("/api/auth/login", { portal, username, password });
        if (status !== 200) return { error: data.error ?? "Sign-in failed.", wrongPortal: data.wrongPortal };
        await refresh();
        return null;
      },

      signOut: async () => {
        pending.current = [];
        confirmed.current = null;
        show();
        await api("/api/auth/logout", {});
      },

      /** Resolves to an error message, or null when changed. */
      changePassword: async (current: string, next: string) => {
        const { status, data } = await api("/api/auth/password", { current, next });
        if (status !== 200) return data.error ?? "Couldn't change the password.";
        accept(status, data);
        return null;
      },

      refresh,
      dismissError: () => setError(null),

      updateEntry: act("updateEntry"),
      setCellMinutes: act("setCellMinutes"),
      startTimer: act("startTimer"),
      pauseTimer: act("pauseTimer"),
      stopTimer: act("stopTimer"),
      dismissPaused: act("dismissPaused"),
      discardTimer: act("discardTimer"),
      updateTimer: act("updateTimer"),
      addEntry: act("addEntry"),
      createTask: act("createTask"),
      updateTask: act("updateTask"),
      addToMyTeam: act("addToMyTeam"),
      deleteTask: act("deleteTask"),
      markPresent: act("markPresent"),
      markLogout: act("markLogout"),
      logYoga: act("logYoga"),
      addTimeOff: act("addTimeOff"),
      addUnavailability: act("addUnavailability"),
      removeUnavailability: act("removeUnavailability"),
      saveCheckin: act("saveCheckin"),
      saveWeeklyUpdate: act("saveWeeklyUpdate"),
      removeWeeklyReport: act("removeWeeklyReport"),
      addPlannedTask: act("addPlannedTask"),
      updatePlannedTask: act("updatePlannedTask"),
      removePlannedTask: act("removePlannedTask"),
      submitTimesheet: act("submitTimesheet"),
      reviewTimesheet: act("reviewTimesheet"),
      addUser: act("addUser"),
      resetPassword: act("resetPassword"),
      updateUser: act("updateUser"),
      addProject: act("addProject"),
      updateProject: act("updateProject"),
      deleteProject: act("deleteProject"),
      addMeeting: act("addMeeting"),
      updateMeeting: act("updateMeeting"),
      deleteMeeting: act("deleteMeeting"),
      removeMeetingFile: act("removeMeetingFile"),
      /** Resolves once every change made so far has reached the server. */
      whenSaved: async () => {
        while (pending.current.length || sending.current) await new Promise((r) => setTimeout(r, 100));
      },
      updateSettings: act("updateSettings"),
    };
  }, [dispatch, refresh, show, accept]);

  return { state, actions, sessionId, loaded, error };
}

type StoreValue = ReturnType<typeof useStoreValue>;
const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export type Actions = StoreValue["actions"];

/** Raw store access; `state` is null until loaded from the server, or while signed out. */
export function useStoreRaw() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

/** Store access for pages rendered inside the app shell (state is guaranteed loaded). */
export function useStore() {
  const { state, actions } = useStoreRaw();
  if (!state) throw new Error("Store not loaded yet");
  const me = state.users.find((u) => u.id === state.currentUserId) ?? state.users[0];
  const today = todayISO();
  return { state, actions, me, today, weekStart: weekStartOf(today) };
}
