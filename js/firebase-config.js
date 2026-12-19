// ============================================================
// CẤU HÌNH FIREBASE CHO KITSINHHOAT (Bản Free Spark - Không dùng Storage)
// ============================================================
// Cách 1: Dán trực tiếp firebaseConfig của bạn vào DEFAULT_FIREBASE_CONFIG bên dưới.
// Cách 2: Mở trang chủ KitSinhHoat -> bấm nút "⚙️ Cài đặt Firebase" -> dán config (lưu vào localStorage).
// Lưu ý: Chỉ cần bật Authentication (Anonymous), Realtime Database (RTDB) và Cloud Firestore. KHÔNG cần Storage hay Billing!

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  get,
  update,
  remove,
  push,
  onValue,
  onChildAdded,
  query,
  orderByChild,
  limitToFirst,
  serverTimestamp,
  onDisconnect
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query as fsQuery,
  orderBy,
  serverTimestamp as fsServerTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDbddYJ74jQd6dpA2Uc9W_ZjhJ6RZSPdUQ",
  authDomain: "kitsinhhoat-web.firebaseapp.com",
  databaseURL: "https://kitsinhhoat-web-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "kitsinhhoat-web",
  messagingSenderId: "697479085433",
  appId: "1:697479085433:web:e2b9d7337b31af2189c3a8"
};

const STORAGE_KEY = "kitsinhhoat_firebase_config_v1";

export function getSavedFirebaseConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Không đọc được config từ localStorage:", e);
  }
  if (DEFAULT_FIREBASE_CONFIG.apiKey && DEFAULT_FIREBASE_CONFIG.projectId) {
    return DEFAULT_FIREBASE_CONFIG;
  }
  return null;
}

export function saveFirebaseConfig(configObj) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(configObj));
}

export function clearFirebaseConfig() {
  localStorage.removeItem(STORAGE_KEY);
}

export function isFirebaseConfigured() {
  const cfg = getSavedFirebaseConfig();
  return Boolean(cfg && cfg.apiKey && cfg.projectId);
}

export function hasRtdbConfigured() {
  const cfg = getSavedFirebaseConfig();
  return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.databaseURL);
}

let _app = null;
let _auth = null;
let _db = null;
let _fs = null;
let _anonPromise = null;

export function initFirebase() {
  const cfg = getSavedFirebaseConfig();
  if (!cfg) return { app: null, auth: null, rtdb: null, firestore: null, configured: false };

  if (!_app) {
    _app = getApps().length ? getApps()[0] : initializeApp(cfg);
  }
  if (!_auth) {
    _auth = getAuth(_app);
  }
  if (!_db && cfg.databaseURL) {
    _db = getDatabase(_app);
  }
  if (!_fs) {
    _fs = getFirestore(_app);
  }
  return { app: _app, auth: _auth, rtdb: _db, firestore: _fs, configured: true };
}

// Đăng nhập ẩn danh ngầm (không cần user nhập email/mật khẩu) để thỏa mãn Security Rules auth != null
export function ensureAnonAuth() {
  const { auth, configured } = initFirebase();
  if (!configured || !auth) return Promise.resolve(null);
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (_anonPromise) return _anonPromise;

  _anonPromise = new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        unsub();
        resolve(user);
        return;
      }
      try {
        const cred = await signInAnonymously(auth);
        unsub();
        resolve(cred.user);
      } catch (err) {
        console.warn("Anonymous Auth chưa được bật trên Firebase Console:", err?.code || err);
        unsub();
        resolve(null);
      }
    });
  });
  return _anonPromise;
}

export const rtdbApi = {
  ref,
  set,
  get,
  update,
  remove,
  push,
  onValue,
  onChildAdded,
  query,
  orderByChild,
  limitToFirst,
  serverTimestamp,
  onDisconnect
};

export const firestoreApi = {
  collection,
  doc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query: fsQuery,
  orderBy,
  serverTimestamp: fsServerTimestamp
};
