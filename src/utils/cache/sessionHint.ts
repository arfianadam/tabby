import type { WorkspaceUser } from "./workspaceCache.ts";

export const SESSION_HINT_KEY = "tabby:sessionHint:v1";

type SyncStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const getDefaultStorage = (): SyncStorage | null => {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const isSessionHint = (value: unknown): value is WorkspaceUser => {
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Partial<WorkspaceUser>;
  if (typeof record.uid !== "string" || record.uid.trim().length === 0) {
    return false;
  }
  if (
    typeof record.email !== "undefined" &&
    record.email !== null &&
    typeof record.email !== "string"
  ) {
    return false;
  }
  return true;
};

/** Non-secret display hint so new tabs paint the dashboard before IndexedDB opens. */
export const readSessionHint = (
  storage: SyncStorage | null = getDefaultStorage(),
): WorkspaceUser | null => {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(SESSION_HINT_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (isSessionHint(parsed)) {
      return { uid: parsed.uid, email: parsed.email };
    }
  } catch {
    // Fall through and drop corrupt hint data.
  }
  try {
    storage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors.
  }
  return null;
};

export const writeSessionHint = (
  user: WorkspaceUser,
  storage: SyncStorage | null = getDefaultStorage(),
): void => {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      SESSION_HINT_KEY,
      JSON.stringify({ uid: user.uid, email: user.email }),
    );
  } catch {
    // Best-effort hint; ignore quota/security errors.
  }
};

export const clearSessionHint = (
  storage: SyncStorage | null = getDefaultStorage(),
): void => {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors.
  }
};
