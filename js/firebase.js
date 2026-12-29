import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyB71_jJcL_KVtS9z7dKErYsdwpf4bn4Yzc",
  authDomain: "festora-230d3.firebaseapp.com",
  projectId: "festora-230d3",
  storageBucket: "festora-230d3.firebasestorage.app",
  messagingSenderId: "824326792498",
  appId: "1:824326792498:web:cc84af167c286045ec632b",
  measurementId: "G-WY8E7PZJJN"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export { app, auth, db, storage };