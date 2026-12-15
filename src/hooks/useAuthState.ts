import { onAuthStateChanged, type User } from "firebase/auth";
import { useEffect, useMemo, useRef, useState } from "react";
import { auth } from "@/firebase/client";
import {
  getSessionSecret,
  readPersistedSession,
} from "@/firebase/persistedSession";
import {
  clearSessionHint,
  readSessionHint,
  writeSessionHint,
} from "@/utils/cache/sessionHint";
import {
  workspaceCache,
  type WorkspaceUser,
} from "@/utils/cache/workspaceCache";
import { clearOmniboxIndex } from "@/utils/omniboxIndex";

const BOOTSTRAP_TIMEOUT_MS = 2500;

const toCachedUser = ({ uid, email }: WorkspaceUser): WorkspaceUser => ({
  uid,
  email,
});

export const useAuthState = () => {
  const initialFirebaseUser = auth.currentUser;
  const [persistedSession] = useState(() => readPersistedSession());
  const [sessionHint] = useState(() => readSessionHint());

  const initialCachedSummary = initialFirebaseUser
    ? toCachedUser(initialFirebaseUser)
    : persistedSession
      ? toCachedUser(persistedSession)
      : sessionHint
        ? toCachedUser(sessionHint)
        : null;

  const [user, setUser] = useState<User | null>(initialFirebaseUser);
  const [cachedUser, setCachedUserState] = useState<WorkspaceUser | null>(
    initialCachedSummary,
  );
  const [cacheReady, setCacheReady] = useState(false);
  const [initializing, setInitializing] = useState(
    !initialFirebaseUser && !initialCachedSummary,
  );
  const [error, setError] = useState<Error | null>(null);
  const lastCachedUidRef = useRef<string | null>(
    initialCachedSummary?.uid ?? null,
  );

  useEffect(() => {
    let cancelled = false;
    let authEventSeq = 0;

    const isCurrent = (seq: number) => !cancelled && seq === authEventSeq;

    const bootstrapTimeout = window.setTimeout(() => {
      if (!cancelled) {
        setInitializing(false);
      }
    }, BOOTSTRAP_TIMEOUT_MS);

    const finishBootstrap = (seq: number) => {
      if (isCurrent(seq)) {
        window.clearTimeout(bootstrapTimeout);
        setInitializing(false);
      }
    };

    const adoptCache = (
      summary: WorkspaceUser,
      ready: boolean,
      seq: number,
    ) => {
      if (isCurrent(seq)) {
        writeSessionHint(summary);
        setCachedUserState(summary);
        setCacheReady(ready);
        lastCachedUidRef.current = summary.uid;
      }
    };

    const openCache = async (
      summary: WorkspaceUser,
      secret: string,
      seq: number,
    ) => {
      const ready = await workspaceCache.open(summary, secret);
      if (!isCurrent(seq)) {
        return false;
      }
      adoptCache(summary, ready, seq);
      return ready;
    };

    const closeCache = async (seq: number) => {
      clearSessionHint();
      clearOmniboxIndex();
      await workspaceCache.close({
        clearCollectionsFor: lastCachedUidRef.current,
      });
      if (!isCurrent(seq)) {
        return;
      }
      lastCachedUidRef.current = null;
      setCachedUserState(null);
      setCacheReady(false);
    };

    const bootstrap = async () => {
      const seq = authEventSeq;
      if (initialFirebaseUser) {
        const secret = getSessionSecret(initialFirebaseUser);
        if (secret) {
          await openCache(toCachedUser(initialFirebaseUser), secret, seq);
        } else if (isCurrent(seq)) {
          const summary = toCachedUser(initialFirebaseUser);
          writeSessionHint(summary);
          setCachedUserState(summary);
          lastCachedUidRef.current = summary.uid;
        }
        return;
      }

      if (persistedSession) {
        const { refreshToken } = persistedSession;
        if (
          await openCache(toCachedUser(persistedSession), refreshToken, seq)
        ) {
          finishBootstrap(seq);
        }
        return;
      }

      const restored = await workspaceCache.restore();
      if (!isCurrent(seq)) {
        return;
      }
      if (restored) {
        adoptCache(restored.user, restored.ready, seq);
        if (restored.ready) {
          finishBootstrap(seq);
        }
      }
    };

    void bootstrap();

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        const seq = ++authEventSeq;
        window.clearTimeout(bootstrapTimeout);
        setUser(nextUser);
        const settle = () => {
          if (isCurrent(seq)) {
            setInitializing(false);
          }
        };
        if (!nextUser) {
          void closeCache(seq).finally(settle);
          return;
        }

        const summary = toCachedUser(nextUser);
        const secret = getSessionSecret(nextUser);
        if (!secret) {
          if (isCurrent(seq)) {
            writeSessionHint(summary);
            setCachedUserState(summary);
            setCacheReady(false);
            lastCachedUidRef.current = summary.uid;
          }
          settle();
          return;
        }

        void openCache(summary, secret, seq).finally(settle);
      },
      (err) => {
        authEventSeq += 1;
        window.clearTimeout(bootstrapTimeout);
        setError(err);
        setInitializing(false);
      },
    );

    return () => {
      cancelled = true;
      window.clearTimeout(bootstrapTimeout);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const effectiveCachedUser = useMemo(
    () => (user ? toCachedUser(user) : cachedUser),
    [user, cachedUser],
  );

  return {
    user,
    cachedUser: effectiveCachedUser,
    initializing,
    error,
    cacheReady,
  };
};
