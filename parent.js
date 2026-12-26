// Dedicated Parent Portal for my.nijoogami.ats
(function () {
  const DATA = window.APP_DATA;
  const root = document.getElementById('parentRoot');
  const logoutBtn = document.getElementById('parentLogoutBtn');
  let currentUser = null;
  let remoteState = null;

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function formatDate(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('el-GR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  }

  function renderLogin(errMsg = '') {
    logoutBtn.style.display = 'none';
    root.innerHTML = `
      <section class="card" style="max-width:440px;margin:28px auto">
        <h2 style="margin-top:0;text-align:center">🔐 Σύνδεση Γονέα</h2>
        <p style="font-size:0.88rem;color:#cbd5e1;text-align:center">
          Συνδέσου με το <strong>ίδιο email &amp; κωδικό</strong> του παιδιού για να βλέπεις live την πρόοδό του από το κινητό ή τον υπολογιστή σου.
        </p>
        <div class="auth-err ${errMsg ? 'show' : ''}" id="pErr">${errMsg}</div>
        <label class="skill-meta" for="pEmail">Email</label>
        <input class="input" type="email" id="pEmail" placeholder="email λογαριασμού" style="margin-bottom:10px" />
        <label class="skill-meta" for="pPass">Κωδικός</label>
        <input class="input" type="password" id="pPass" placeholder="••••••" style="margin-bottom:14px" />
        <button class="btn btn-cyan" id="pLoginBtn" style="width:100%">🔑 Είσοδος στον Πίνακα Γονέα</button>
      </section>
    `;

    document.getElementById('pLoginBtn').onclick = async () => {
      const email = document.getElementById('pEmail').value.trim();
      const pass = document.getElementById('pPass').value;
      if (!email || !pass) return renderLogin('Συμπλήρωσε email και κωδικό.');
      try {
        await window.CLOUD.signIn(email, pass);
      } catch (err) {
        renderLogin(err.message);
      }
    };
  }

  function renderDashboard() {
    logoutBtn.style.display = 'inline-flex';
    const st = remoteState || {};
    const stats = st.skillStats || {};
    const totalAns = Object.values(stats).reduce((s, x) => s + (x.total || 0), 0);
    const totalOk = Object.values(stats).reduce((s, x) => s + (x.ok || 0), 0);
    const acc = totalAns > 0 ? Math.round((totalOk / totalAns) * 100) : 0;
    const streak = st.streak || 0;
    const tracksCount = Object.keys(st.tracksDone || {}).length;
    const theoryCount = (st.masteredTheory || []).length;
    const theoryTotal = (window.THEORY_CARDS || []).length;
    const revengeCount = (st.revengeIds || []).length;

    let weakest = null;
    for (const [skill, sObj] of Object.entries(stats)) {
      if ((sObj.total || 0) >= 2) {
        const p = Math.round((sObj.ok / sObj.total) * 100);
        if (!weakest || p < weakest.p) weakest = { skill, p };
      }
    }

    root.innerHTML = `
      <section class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border-color:var(--lime)">
        <div>
          <div style="font-size:0.8rem;color:#94a3b8">Παίκτης / Λογαριασμός</div>
          <div style="font-size:1.15rem;font-weight:900">${st.playerName || 'Ακαδημάκος'} <span style="font-size:0.82rem;color:#94a3b8;font-weight:600">(${currentUser.email})</span></div>
          <div style="font-size:0.78rem;color:#a3e635">Τελευταίος συγχρονισμός: ${formatDate(st.updatedAt)}</div>
        </div>
        <button class="btn btn-cyan" id="refreshBtn">🔄 Ανανέωση</button>
      </section>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-val">${streak} 🔥</div><div class="kpi-lbl">Σερί (Στόχος: 7)</div></div>
        <div class="kpi"><div class="kpi-val">${st.sessionsCompleted || 0}</div><div class="kpi-lbl">Αποστολές</div></div>
        <div class="kpi"><div class="kpi-val">${acc}%</div><div class="kpi-lbl">Ακρίβεια</div></div>
        <div class="kpi"><div class="kpi-val">${st.lastExamScore !== null && st.lastExamScore !== undefined ? st.lastExamScore + '/100' : '—'}</div><div class="kpi-lbl">Τελ. Προσομ.</div></div>
        <div class="kpi"><div class="kpi-val">${theoryCount}/${theoryTotal}</div><div class="kpi-lbl">Θεωρία ⚡</div></div>
        <div class="kpi"><div class="kpi-val">${tracksCount}/${DATA.tracks.length}</div><div class="kpi-lbl">Πίστες</div></div>
      </div>

      <section class="card goal-card">
        <div class="goal-head">
          <div class="goal-title">🤝 Εβδομαδιαίος Στόχος: ${st.realReward || '4 ώρες στον υπολογιστή!'}</div>
          <span class="ac-badge" style="color:${streak >= 7 ? '#a3e635' : '#fde68a'}">
            ${streak >= 7 ? '✅ Κερδήθηκε!' : `${streak} / 7 ημέρες`}
          </span>
        </div>
        <div style="font-size:0.84rem;color:#cbd5e1">
          Ασπίδες Streak: <strong>${st.shields || 0}</strong> • Νομίσματα: <strong>${st.coins || 0}</strong> • Διαμάντια: <strong>${st.gems || 0}</strong> • Εκκρεμή λάθη («Ρεβάνς»): <strong>${revengeCount}</strong>
        </div>
      </section>

      <section class="card">
        <h3 style="margin-top:0">📊 Επίδοση ανά Δεξιότητα</h3>
        ${weakest
          ? `<p style="font-size:0.88rem;color:#fde68a;margin-top:0">💡 <strong>Πρόταση:</strong> Λίγη έξτρα εξάσκηση σε <strong>${DATA.skillLabels[weakest.skill]}</strong> (${weakest.p}%) και στην αντίστοιχη κάρτα <strong>Pit Stop</strong>.</p>`
          : `<p style="font-size:0.86rem;color:#94a3b8;margin-top:0">Μόλις απαντήσει σε περισσότερες ερωτήσεις θα εμφανιστούν εδώ οι στοχευμένες προτάσεις.</p>`}
        ${Object.entries(DATA.skillLabels).map(([key, label]) => {
          const sObj = stats[key] || { ok: 0, total: 0 };
          const p = sObj.total > 0 ? Math.round((sObj.ok / sObj.total) * 100) : 0;
          return `
            <div class="skill-row">
              <div class="skill-meta">
                <span>${label}</span>
                <span>${sObj.total > 0 ? `${sObj.ok}/${sObj.total} (${p}%)` : 'Χωρίς δεδομένα'}</span>
              </div>
              <div class="bar"><div class="bar-fill ${p >= 75 ? 'lime' : p >= 50 ? 'amber' : ''}" style="width:${p}%"></div></div>
            </div>
          `;
        }).join('')}
      </section>

      <section class="card">
        <h3 style="margin-top:0">🎁 Διαχείριση Κινήτρου (Μόνο για Γονέα)</h3>
        <label class="skill-meta" for="cfgName">Όνομα παιδιού</label>
        <input class="input" id="cfgName" value="${st.playerName || 'Ακαδημάκος'}" style="margin-bottom:10px" />
        <label class="skill-meta" for="cfgReward">Ανταμοιβή εβδομαδιαίου σερί (7 ημέρες)</label>
        <input class="input" id="cfgReward" value="${st.realReward || '4 ώρες στον υπολογιστή!'}" style="margin-bottom:12px" />
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-cyan" id="saveCfgBtn">💾 Αποθήκευση</button>
          <button class="btn btn-lime" id="giftShieldBtn">🛡️ Δώσε +1 Ασπίδα</button>
          <button class="btn btn-pink" id="giftCoinsBtn">🪙 Δώσε +50 Νομίσματα</button>
          <button class="btn btn-ghost" id="resetCloudBtn">🗑️ Μηδενισμός Προόδου</button>
        </div>
      </section>
    `;

    document.getElementById('refreshBtn').onclick = () => loadAndRender();

    document.getElementById('saveCfgBtn').onclick = async () => {
      remoteState = Object.assign({}, remoteState, {
        playerName: document.getElementById('cfgName').value.trim() || 'Ακαδημάκος',
        realReward: document.getElementById('cfgReward').value.trim() || '4 ώρες στον υπολογιστή!',
      });
      await window.CLOUD.saveNow(currentUser.uid, remoteState);
      showToast('✅ Αποθηκεύτηκε στο Cloud!');
      renderDashboard();
    };

    document.getElementById('giftShieldBtn').onclick = async () => {
      remoteState = Object.assign({}, remoteState, { shields: (remoteState.shields || 0) + 1 });
      await window.CLOUD.saveNow(currentUser.uid, remoteState);
      showToast('🛡️ Στάλθηκε +1 Ασπίδα Streak!');
      renderDashboard();
    };

    document.getElementById('giftCoinsBtn').onclick = async () => {
      remoteState = Object.assign({}, remoteState, { coins: (remoteState.coins || 0) + 50 });
      await window.CLOUD.saveNow(currentUser.uid, remoteState);
      showToast('🪙 Στάλθηκαν +50 νομίσματα!');
      renderDashboard();
    };

    document.getElementById('resetCloudBtn').onclick = async () => {
      if (!confirm('Σίγουρα θέλετε να μηδενιστεί η πρόοδος στο Cloud;')) return;
      remoteState = {
        playerName: remoteState.playerName || 'Ακαδημάκος',
        xp: 0, coins: 100, gems: 5, streak: 0, lastPlayDate: null, shields: 1,
        realReward: remoteState.realReward || '4 ώρες στον υπολογιστή!',
        owned: ['av_akadimakos', 'suit_none', 'pet_none', 'bg_default'],
        equipped: { avatar: 'av_akadimakos', suit: 'suit_none', pet: 'pet_none', bg: 'bg_default' },
        tracksDone: {}, revengeIds: [], revengeWins: 0, badges: [],
        bestCombo: 0, sessionsCompleted: 0, examsCompleted: 0, lastExamScore: null,
        bestSpeedScore: 0, bossWins: 0, skillStats: {}, masteredTheory: [], boughtCount: 0,
      };
      await window.CLOUD.saveNow(currentUser.uid, remoteState);
      showToast('Η πρόοδος μηδενίστηκε.');
      renderDashboard();
    };
  }

  async function loadAndRender() {
    if (!currentUser) return renderLogin();
    root.innerHTML = `<section class="card" style="text-align:center">⏳ Φόρτωση δεδομένων από το Cloud...</section>`;
    try {
      remoteState = (await window.CLOUD.loadProgress(currentUser.uid)) || {};
      renderDashboard();
    } catch (err) {
      root.innerHTML = `<section class="card" style="text-align:center"><p style="color:#fb7185">${err.message}</p><button class="btn btn-cyan" id="retryBtn">Ξαναδοκίμασε</button></section>`;
      document.getElementById('retryBtn').onclick = () => loadAndRender();
    }
  }

  logoutBtn.onclick = async () => {
    await window.CLOUD.signOut();
    showToast('Αποσυνδέθηκες.');
  };

  if (!window.CLOUD || !window.CLOUD.isAvailable()) {
    root.innerHTML = `<section class="card" style="text-align:center">📡 Δεν υπάρχει σύνδεση στο Firebase Cloud. Έλεγξε το internet σου.</section>`;
  } else {
    window.CLOUD.onAuthChange((user) => {
      currentUser = user;
      if (user) loadAndRender();
      else renderLogin();
    });
  }
})();
