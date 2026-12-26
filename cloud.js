// Cloud save. The phone copy stays the working copy; this mirrors it to Firestore.
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/firebase-";
const LINK = "three-habits-uid";

export async function startCloud(app) {
  // app = { get, replace, hasData, status, button, day, backupFile }
  const config = (await import("./firebase-config.js")).default;
  if (!config) return null;
  const [core, auth, db] = await Promise.all(["app", "auth", "firestore"].map(n => import(SDK + n + ".js")));
  const fb = core.initializeApp(config), login = auth.getAuth(fb), store = db.getFirestore(fb);
  let uid = null, stop = null, ready = false, remote = null, timer = null;

  const main = () => db.doc(store, "users", uid, "data", "main");
  const linked = () => { try { return localStorage.getItem(LINK) === uid; } catch (e) { return false; } };
  const fail = e => app.status(e && e.code === "permission-denied"
    ? "Cloud refused. Check the rules in Firebase." : "Could not reach the cloud. Your entries are safe on this phone.");

  async function push() {
    clearTimeout(timer); timer = null;
    if (!uid || !ready) return;
    const state = app.get(), json = JSON.stringify(state);
    if (remote && remote.json === json) return;
    app.status("Saving to cloud…");
    try {
      // keep the older copy once a day, so a wrong delete can be undone
      if (remote) {
        const old = db.doc(store, "users", uid, "backups", app.day());
        db.getDoc(old).then(s => s.exists() || db.setDoc(old, { json: remote.json })).catch(() => {});
      }
      const data = { json, updated: state.updated || 0 };
      await db.setDoc(main(), data);
      remote = data; app.status("Saved to cloud ✓");
    } catch (e) { fail(e); }
  }

  function receive(snap) {
    // a saved-on-device answer is not proof of what the cloud holds
    if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
    remote = snap.exists() ? snap.data() : null;
    const local = app.get();
    if (remote && !linked()) {
      // first sign-in on this phone
      if (app.hasData() && remote.json !== JSON.stringify(local)) {
        if (confirm("Your cloud already has entries. OK = use the cloud copy. A backup file of this phone's entries is downloaded first. Cancel = stop and change nothing.")) {
          app.backupFile();
        } else { auth.signOut(login); return; }
      }
      app.replace(JSON.parse(remote.json));
    } else if (remote && remote.updated > (local.updated || 0)) {
      app.replace(JSON.parse(remote.json));
    }
    try { localStorage.setItem(LINK, uid); } catch (e) {}
    ready = true;
    app.status("Saved to cloud ✓");
    push();
  }

  auth.onAuthStateChanged(login, user => {
    if (stop) stop();
    stop = null; ready = false; remote = null; uid = user ? user.uid : null;
    app.button(user ? "Sign out" : "Sign in with Google");
    if (!user) return app.status("Not signed in. Entries are only on this phone.");
    app.status("Connecting…");
    stop = db.onSnapshot(main(), { includeMetadataChanges: true }, receive, fail);
  });

  return {
    changed() { if (!uid) return; clearTimeout(timer); timer = setTimeout(push, 1500); },
    flush() { if (timer) push(); },
    async toggle() {
      if (login.currentUser) return auth.signOut(login);
      try { await auth.signInWithPopup(login, new auth.GoogleAuthProvider()); }
      catch (e) { app.status("Sign-in did not finish (" + (e.code || "error") + ")."); }
    },
    async restore(day) {
      if (!uid || !ready) return alert("Sign in first.");
      try {
        const s = await db.getDoc(db.doc(store, "users", uid, "backups", day));
        if (!s.exists()) return alert("No cloud copy for that day.");
        if (confirm("Replace your entries with the copy from " + day + "?")) { app.replace({ ...JSON.parse(s.data().json), updated: Date.now() }); push(); }
      } catch (e) { fail(e); }
    }
  };
}
