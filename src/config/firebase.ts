import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

/**
 * Dedicated namespace inside the shared Firebase Realtime Database.
 * DIAMOND SYSTEMS reads and writes strictly under /diamond_systems/ and never
 * touches unrelated paths belonging to other apps in the same Firebase project.
 */
export const DIAMOND_DB_ROOT = 'diamond_systems';
export const DEFAULT_DEVICE_ID =
  (import.meta.env.VITE_DIAMOND_DEVICE_ID as string | undefined)?.trim() || 'legion_y540';

const firebaseConfig = {
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ||
    'AIzaSyBHaS1pfG6O7NM6JmoQIujeWjyjXkoHRs',
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    'urban-growth-538ae.firebaseapp.com',
  databaseURL:
    (import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined) ||
    'https://urban-growth-538ae-default-rtdb.firebaseio.com',
  projectId:
    (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ||
    'urban-growth-538ae',
  storageBucket:
    (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ||
    'urban-growth-538ae.firebasestorage.app',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ||
    '1031639270057',
  appId:
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ||
    '1:1031639270057:web:959c8a45c874e1cd65dfb8',
  measurementId:
    (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined) ||
    'G-9N79CX0C9Y',
};

let appInstance: FirebaseApp | null = null;
let dbInstance: Database | null = null;
let authInstance: Auth | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirebaseDb(): Database {
  if (!dbInstance) {
    dbInstance = getDatabase(getFirebaseApp());
  }
  return dbInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseApp());
  }
  return authInstance;
}

export function getDevicePath(deviceId: string): string {
  const safeId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_DEVICE_ID;
  return `${DIAMOND_DB_ROOT}/devices/${safeId}`;
}

export function getDevicesRootPath(): string {
  return `${DIAMOND_DB_ROOT}/devices`;
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_URL = firebaseConfig.databaseURL;
