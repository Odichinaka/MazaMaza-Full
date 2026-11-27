"use client";

// The browser's Firebase connection: Auth, Firestore and the Realtime Database (drivers' live GPS).
// Created on first use, and pointed at the local emulators when NEXT_PUBLIC_FIREBASE_EMULATORS=1.

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, type Database } from "firebase/database";
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, type Firestore } from "firebase/firestore";
import { EMULATOR_HOST, EMULATORS, firebaseConfig, PER_TAB } from "./env";

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let rtdb: Database | null = null;

export function firebaseApp() {
  app ??= getApps().length ? getApp() : initializeApp(firebaseConfig);
  return app;
}

export function firebaseAuth() {
  if (auth) return auth;
  auth = initializeAuth(firebaseApp(), {
    // With the emulators each tab keeps its own sign-in, so one browser can be a customer in one tab and a
    // driver in another. Real users stay signed in across tabs and restarts.
    persistence: PER_TAB ? browserSessionPersistence : [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  if (EMULATORS) {
    connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
    // The emulator never sends real texts, so skip the reCAPTCHA check too.
    auth.settings.appVerificationDisabledForTesting = true;
  }
  return auth;
}

export function firestore() {
  if (db) return db;
  db = initializeFirestore(firebaseApp(), { localCache: memoryLocalCache(), ignoreUndefinedProperties: true });
  if (EMULATORS) connectFirestoreEmulator(db, EMULATOR_HOST, 8080);
  return db;
}

export function realtimeDb() {
  if (rtdb) return rtdb;
  rtdb = getDatabase(firebaseApp());
  if (EMULATORS) connectDatabaseEmulator(rtdb, EMULATOR_HOST, 9000);
  return rtdb;
}
