// Firebase Auth + Firestore Cloud Sync for my.nijoogami.ats
(function () {
  const firebaseConfig = {
    apiKey: 'AIzaSyBn9D4rlbd8pr1jw9mTM2h47RM04C8k0dg',
    authDomain: 'my-nijoogami-ats.firebaseapp.com',
    projectId: 'my-nijoogami-ats',
    storageBucket: 'my-nijoogami-ats.firebasestorage.app',
    messagingSenderId: '455362739147',
    appId: '1:455362739147:web:f5a4d2ddbdc07b0b2c544e',
  };

  let auth = null;
  let db = null;
  let saveTimer = null;
  let ready = false;

  try {
    if (window.firebase && typeof window.firebase.initializeApp === 'function') {
      if (!window.firebase.apps || window.firebase.apps.length === 0) {
        window.firebase.initializeApp(firebaseConfig);
      }
      auth = window.firebase.auth();
      db = window.firebase.firestore();
      ready = true;
    }
  } catch (err) {
    console.warn('Firebase init skipped:', err);
  }

  function friendlyError(err) {
    const code = (err && err.code) || '';
    if (code === 'auth/email-already-in-use') return 'Αυτό το email χρησιμοποιείται ήδη. Δοκίμασε «Σύνδεση»!';
    if (code === 'auth/invalid-email') return 'Το email δεν είναι έγκυρο.';
    if (code === 'auth/weak-password') return 'Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες.';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Λάθος email ή κωδικός.';
    }
    if (code === 'auth/network-request-failed') return 'Δεν υπάρχει σύνδεση στο internet.';
    if (code === 'permission-denied') return 'Δεν υπάρχουν δικαιώματα στο Firestore — έλεγξε τα Rules!';
    return (err && err.message) || 'Κάτι πήγε στραβά. Ξαναδοκίμασε!';
  }

  window.CLOUD = {
    isAvailable() {
      return ready;
    },
    getCurrentUser() {
      return ready && auth ? auth.currentUser : null;
    },
    onAuthChange(cb) {
      if (!ready || !auth) {
        cb(null);
        return;
      }
      auth.onAuthStateChanged(cb);
    },
    async signUp(email, password) {
      if (!ready) throw new Error('Το Cloud δεν είναι διαθέσιμο (έλεγξε το internet).');
      try {
        const res = await auth.createUserWithEmailAndPassword(email.trim(), password);
        return res.user;
      } catch (err) {
        throw new Error(friendlyError(err));
      }
    },
    async signIn(email, password) {
      if (!ready) throw new Error('Το Cloud δεν είναι διαθέσιμο (έλεγξε το internet).');
      try {
        const res = await auth.signInWithEmailAndPassword(email.trim(), password);
        return res.user;
      } catch (err) {
        throw new Error(friendlyError(err));
      }
    },
    async resetPassword(email) {
      if (!ready) throw new Error('Το Cloud δεν είναι διαθέσιμο (έλεγξε το internet).');
      const clean = String(email || '').trim();
      if (!clean) throw new Error('Γράψε πρώτα το email σου στο πεδίο από πάνω!');
      try {
        await auth.sendPasswordResetEmail(clean);
      } catch (err) {
        throw new Error(friendlyError(err));
      }
    },
    async sendVerificationEmail() {
      if (!ready || !auth || !auth.currentUser) {
        throw new Error('Δεν είσαι συνδεδεμένος.');
      }
      try {
        await auth.currentUser.sendEmailVerification();
      } catch (err) {
        throw new Error(friendlyError(err));
      }
    },
    async getIdToken() {
      if (!ready || !auth || !auth.currentUser) return null;
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return null;
      }
    },
    async signOut() {
      clearTimeout(saveTimer);
      if (!ready || !auth) return;
      await auth.signOut();
    },
    cancelPendingSave() {
      clearTimeout(saveTimer);
    },
    async loadProgress(uid) {
      if (!ready || !db || !uid) return null;
      const snap = await db.collection('users').doc(uid).get();
      return snap.exists ? snap.data() : null;
    },
    async loadChildrenByParentEmail(email) {
      if (!ready || !db || !email) return [];
      const clean = String(email).trim().toLowerCase();
      const snap = await db.collection('users').where('parentEmail', '==', clean).get();
      const list = [];
      snap.forEach((doc) => list.push({ uid: doc.id, ...doc.data() }));
      return list;
    },
    // Sends ONLY the changed fields (true patch) so parent edits never overwrite child's latest XP!
    async patchChildFields(childUid, patch) {
      if (!ready || !db || !childUid || !patch || typeof patch !== 'object') return;
      await db.collection('users').doc(childUid).set(
        {
          ...patch,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    },
    async saveChildProgress(childUid, stateObj) {
      return this.patchChildFields(childUid, stateObj);
    },
    // Atomic increment helper for gifting coins/shields without clobbering concurrent child progress
    async incrementChildField(childUid, field, amount) {
      if (!ready || !db || !childUid || !field) return;
      const fv = window.firebase.firestore.FieldValue;
      await db.collection('users').doc(childUid).update({
        [field]: fv.increment(amount),
        updatedAt: Date.now(),
      });
    },
    // Atomic transaction for coupon approval / rejection (prevents double-refunds & lost coins!)
    async resolveCouponRequest(childUid, reqId, decision) {
      if (!ready || !db || !childUid || !reqId) return { ok: false, reason: 'unavailable' };
      const ref = db.collection('users').doc(childUid);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return { ok: false, reason: 'missing' };
        const data = snap.data() || {};
        const reqs = Array.isArray(data.couponRequests) ? data.couponRequests.slice() : [];
        const idx = reqs.findIndex((r) => r && r.id === reqId);
        if (idx === -1) return { ok: false, reason: 'not_found' };
        if (reqs[idx].status !== 'pending') return { ok: false, reason: 'already_resolved' };
        const nextStatus = decision === 'approved' ? 'approved' : 'rejected';
        const refund = nextStatus === 'rejected' ? Math.max(0, Number(reqs[idx].price) || 0) : 0;
        reqs[idx] = { ...reqs[idx], status: nextStatus };
        const patch = { couponRequests: reqs, updatedAt: Date.now() };
        if (refund > 0) {
          patch.coins = (Number(data.coins) || 0) + refund;
        }
        tx.update(ref, patch);
        return { ok: true, status: nextStatus, refund, updatedReqs: reqs };
      });
    },
    scheduleSave(uid, stateObj, onStatus) {
      if (!ready || !db || !uid) return;
      clearTimeout(saveTimer);
      if (onStatus) onStatus('pending');
      saveTimer = setTimeout(async () => {
        try {
          await db.collection('users').doc(uid).set(
            {
              ...stateObj,
              updatedAt: Date.now(),
            },
            { merge: true }
          );
          if (onStatus) onStatus('synced');
        } catch (err) {
          console.warn('Cloud save failed:', err);
          if (onStatus) onStatus('error');
        }
      }, 1100);
    },
    async saveNow(uid, stateObj) {
      if (!ready || !db || !uid) return;
      clearTimeout(saveTimer);
      await db.collection('users').doc(uid).set(
        {
          ...stateObj,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    },
  };
})();
