import type { FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
  type Persistence,
} from "firebase/auth";

// IndexedDB first avoids localStorage quota pressure (e.g. favicon cache) and
// migrates any existing browserLocalPersistence session once on first load
// without ever calling setPersistence() at runtime.
export const AUTH_PERSISTENCE: Persistence[] = [
  indexedDBLocalPersistence,
  browserLocalPersistence,
];

type InitAuthDeps = {
  initializeAuth?: typeof initializeAuth;
  getAuth?: typeof getAuth;
  persistence?: Persistence[];
};

export const initAuth = (app: FirebaseApp, deps: InitAuthDeps = {}): Auth => {
  const init = deps.initializeAuth ?? initializeAuth;
  const fallback = deps.getAuth ?? getAuth;
  const persistence = deps.persistence ?? AUTH_PERSISTENCE;

  try {
    return init(app, { persistence });
  } catch {
    return fallback(app);
  }
};
