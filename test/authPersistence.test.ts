import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  type Auth,
  type Dependencies,
} from "firebase/auth";
import { AUTH_PERSISTENCE, initAuth } from "../src/firebase/initAuth.ts";

const fakeApp = { name: "[DEFAULT]" } as FirebaseApp;
const fakeAuth = { name: "[DEFAULT]" } as Auth;

test("AUTH_PERSISTENCE puts IndexedDB before browserLocalPersistence", () => {
  assert.deepEqual(AUTH_PERSISTENCE, [
    indexedDBLocalPersistence,
    browserLocalPersistence,
  ]);
});

test("initAuth configures persistence upfront via initializeAuth without a popup resolver", () => {
  let receivedApp: FirebaseApp | null = null;
  let receivedDeps: Dependencies | undefined;
  let fallbackCalled = false;

  const result = initAuth(fakeApp, {
    initializeAuth: (app, deps) => {
      receivedApp = app;
      receivedDeps = deps;
      return fakeAuth;
    },
    getAuth: () => {
      fallbackCalled = true;
      return fakeAuth;
    },
  });

  assert.equal(result, fakeAuth);
  assert.equal(receivedApp, fakeApp);
  assert.deepEqual(receivedDeps, { persistence: AUTH_PERSISTENCE });
  assert.equal(fallbackCalled, false);
});

test("initAuth falls back to getAuth when auth is already initialized", () => {
  let fallbackApp: FirebaseApp | null = null;

  const result = initAuth(fakeApp, {
    initializeAuth: () => {
      throw new Error("auth/already-initialized");
    },
    getAuth: (app) => {
      fallbackApp = app ?? null;
      return fakeAuth;
    },
  });

  assert.equal(result, fakeAuth);
  assert.equal(fallbackApp, fakeApp);
});

test("firebase client initializes auth via initAuth and never mutates persistence with setPersistence", () => {
  const clientSource = readFileSync(
    new URL("../src/firebase/client.ts", import.meta.url),
    "utf8",
  );

  assert.match(clientSource, /\binitAuth\s*\(/);
  assert.doesNotMatch(clientSource, /\bsetPersistence\b/);
});
