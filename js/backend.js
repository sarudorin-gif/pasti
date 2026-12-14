// ------------------------------------------------------------------
//  Backend: talks to Firebase (Auth + Firestore).
//  If no Firebase config is set, a local "demo" backend is used instead
//  so you can click through the whole site before connecting Firebase.
//
//  Both backends expose the same functions:
//    onAuth(cb)              cb(user | null), user = {uid, name, isAdmin}
//    signUp(name, password)  logIn(name, password)  logOut()
//    watchMenu(cb)           cb({ itemId: { soldOut: true|false } })
//    setSoldOut(id, bool)
//    placeOrder(order)       -> resolves to "PT-1042"
//    watchMyOrders(uid, cb)  watchAllOrders(cb)   (cb gets an array, newest first)
//    setStatus(orderId, status)   status: preparing | on_the_way | completed
// ------------------------------------------------------------------
(function () {
  const FB_VERSION = "10.12.2";
  const EMAIL_DOMAIN = "pasttill.app"; // names become  maria@pasttill.app  behind the scenes

  // "Maria Clara" -> "mariaclara"   "Niño" -> "nino"
  function nameKey(name) {
    return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function friendlyError(code) {
    switch (code) {
      case "auth/email-already-in-use":
      case "name-taken":
        return "That name is already taken. Try adding your last name or a number.";
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
      case "auth/invalid-login-credentials":
      case "bad-login":
        return "Your name or password is incorrect.";
      case "auth/weak-password":
        return "Use at least 8 characters for your password.";
      case "auth/too-many-requests":
        return "Too many tries. Wait a few minutes, then try again.";
      case "auth/network-request-failed":
        return "No connection. Check your internet and try again.";
      case "auth/operation-not-allowed":
        return "Sign-in is turned off in Firebase. Enable Email/Password in Authentication → Sign-in method.";
      case "auth/unauthorized-domain":
        return "This website address isn't allowed yet. Add it in Firebase → Authentication → Settings → Authorized domains.";
      case "permission-denied":
        return "The database refused this action. Check your Firestore security rules.";
      default:
        return "Something went wrong (" + code + "). Try again.";
    }
  }

  function isConfigured(cfg) {
    return cfg && cfg.apiKey && !String(cfg.apiKey).startsWith("PASTE");
  }

  // ================================================================
  //  FIREBASE BACKEND
  // ================================================================
  async function firebaseBackend(cfg) {
    const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(base + "firebase-app.js"),
      import(base + "firebase-auth.js"),
      import(base + "firebase-firestore.js")
    ]);
    const { initializeApp } = appMod;
    const { getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
      signInWithEmailAndPassword, signOut, updateProfile } = authMod;
    const { getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where,
      orderBy, onSnapshot, runTransaction, serverTimestamp } = fsMod;

    const app = initializeApp(cfg);
    const auth = getAuth(app);
    const db = getFirestore(app);

    let signupInFlight = null;

    async function buildProfile(fbUser) {
      if (signupInFlight) { try { await signupInFlight; } catch (e) { /* handled by caller */ } }
      let name = fbUser.displayName || "";
      let isAdmin = false;
      try {
        const snap = await getDoc(doc(db, "users", fbUser.uid));
        if (snap.exists()) {
          const d = snap.data();
          name = d.name || name;
          isAdmin = d.role === "admin";
        }
      } catch (e) { console.warn("Could not read user profile", e); }
      return { uid: fbUser.uid, name: name || "friend", isAdmin };
    }

    function toOrder(d) {
      const data = d.data();
      const ts = data.createdAt && data.createdAt.toDate ? data.createdAt.toDate() : new Date();
      return { id: d.id, ...data, createdAt: ts };
    }

    return {
      mode: "firebase",
      nameKey, friendlyError,

      onAuth(cb) {
        onAuthStateChanged(auth, async (u) => cb(u ? await buildProfile(u) : null));
      },

      async signUp(name, password) {
        const key = nameKey(name);
        if (key.length < 2) throw { code: "short-name" };
        signupInFlight = (async () => {
          const cred = await createUserWithEmailAndPassword(auth, `${key}@${EMAIL_DOMAIN}`, password);
          await updateProfile(cred.user, { displayName: name });
          await setDoc(doc(db, "users", cred.user.uid), { name, nameKey: key, createdAt: serverTimestamp() });
        })();
        try { await signupInFlight; } finally { signupInFlight = null; }
      },

      async logIn(name, password) {
        await signInWithEmailAndPassword(auth, `${nameKey(name)}@${EMAIL_DOMAIN}`, password);
      },

      logOut() { return signOut(auth); },

      watchMenu(cb) {
        return onSnapshot(collection(db, "menu"), (snap) => {
          const map = {};
          snap.forEach((d) => (map[d.id] = d.data()));
          cb(map);
        }, (e) => { console.warn("menu", e); cb({}); });
      },

      setSoldOut(id, soldOut) {
        return setDoc(doc(db, "menu", id), { soldOut }, { merge: true });
      },

      async placeOrder(order) {
        const counterRef = doc(db, "counters", "orders");
        const orderRef = doc(collection(db, "orders"));
        let orderNo = "";
        await runTransaction(db, async (tx) => {
          const c = await tx.get(counterRef);
          const next = c.exists() ? c.data().next + 1 : 1001;
          orderNo = "PT-" + next;
          tx.set(counterRef, { next });
          tx.set(orderRef, { ...order, orderNo, status: "preparing", createdAt: serverTimestamp() });
        });
        return orderNo;
      },

      watchMyOrders(uid, cb) {
        // Sorted in the browser so you don't need to create a Firestore index.
        const q = query(collection(db, "orders"), where("uid", "==", uid));
        return onSnapshot(q, (snap) => {
          const list = snap.docs.map(toOrder).sort((a, b) => b.createdAt - a.createdAt);
          cb(list);
        }, (e) => { console.warn("orders", e); cb([]); });
      },

      watchAllOrders(cb) {
        const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
        return onSnapshot(q, (snap) => cb(snap.docs.map(toOrder)),
          (e) => { console.warn("all orders", e); cb(null); });
      },

      setStatus(orderId, status) {
        return updateDoc(doc(db, "orders", orderId), { status });
      }
    };
  }

  // ================================================================
  //  DEMO BACKEND (localStorage, this browser only)
  // ================================================================
  function demoBackend() {
    const K = { users: "pt-demo-users", session: "pt-demo-session", orders: "pt-demo-orders",
      menu: "pt-demo-menu", counter: "pt-demo-counter" };
    const listeners = { auth: [], menu: [], orders: [] };

    const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
    const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };

    async function hash(s) {
      if (window.crypto && crypto.subtle) {
        const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
        return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
      return "plain:" + s;
    }

    function current() {
      const uid = read(K.session, null);
      const u = uid && read(K.users, {})[uid];
      // In demo mode every account can open the Admin page so you can test it.
      return u ? { uid, name: u.name, isAdmin: true } : null;
    }
    const emitAuth = () => listeners.auth.forEach((cb) => cb(current()));
    const loadOrders = () => read(K.orders, []).map((o) => ({ ...o, createdAt: new Date(o.createdAt) }))
      .sort((a, b) => b.createdAt - a.createdAt);
    const emitOrders = () => listeners.orders.forEach((l) => l());

    return {
      mode: "demo",
      nameKey, friendlyError,

      onAuth(cb) { listeners.auth.push(cb); setTimeout(() => cb(current()), 0); },

      async signUp(name, password) {
        const key = nameKey(name);
        if (key.length < 2) throw { code: "short-name" };
        const users = read(K.users, {});
        if (users[key]) throw { code: "name-taken" };
        users[key] = { name, pw: await hash(password) };
        write(K.users, users);
        write(K.session, key);
        emitAuth();
      },

      async logIn(name, password) {
        const key = nameKey(name);
        const u = read(K.users, {})[key];
        if (!u || u.pw !== (await hash(password))) throw { code: "bad-login" };
        write(K.session, key);
        emitAuth();
      },

      async logOut() { localStorage.removeItem(K.session); emitAuth(); },

      watchMenu(cb) {
        const fire = () => cb(read(K.menu, {}));
        listeners.menu.push(fire); fire();
      },

      async setSoldOut(id, soldOut) {
        const m = read(K.menu, {}); m[id] = { soldOut }; write(K.menu, m);
        listeners.menu.forEach((f) => f());
      },

      async placeOrder(order) {
        const next = read(K.counter, 1000) + 1;
        write(K.counter, next);
        const orderNo = "PT-" + next;
        const all = read(K.orders, []);
        all.push({ ...order, id: "o" + Date.now(), orderNo, status: "preparing", createdAt: new Date().toISOString() });
        write(K.orders, all);
        emitOrders();
        return orderNo;
      },

      watchMyOrders(uid, cb) {
        const fire = () => cb(loadOrders().filter((o) => o.uid === uid));
        listeners.orders.push(fire); fire();
      },

      watchAllOrders(cb) {
        const fire = () => cb(loadOrders());
        listeners.orders.push(fire); fire();
      },

      async setStatus(orderId, status) {
        const all = read(K.orders, []);
        const o = all.find((x) => x.id === orderId);
        if (o) { o.status = status; write(K.orders, all); emitOrders(); }
      }
    };
  }

  window.createBackend = async function () {
    const cfg = window.FIREBASE_CONFIG;
    if (!isConfigured(cfg)) return demoBackend();
    try {
      return await firebaseBackend(cfg);
    } catch (e) {
      console.error("Firebase failed to load, falling back to demo mode", e);
      return demoBackend();
    }
  };
})();
