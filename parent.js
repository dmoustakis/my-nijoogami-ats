// Dedicated Parent Portal for my.nijoogami.ats (Separate Parent Account!)
(function () {
  const DATA = window.APP_DATA;
  const root = document.getElementById('parentRoot');
  const logoutBtn = document.getElementById('parentLogoutBtn');
  const passBtn = document.getElementById('parentPassBtn');
  let currentUser = null;
  let children = [];
  let activeChildIdx = 0;

  function esc(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2500);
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

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    if (s < 60) return `${s}"`;
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m < 60) return r > 0 ? `${m}λ ${r}"` : `${m}λ`;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h}ω ${rm}λ`;
  }

  function getSkillComment(sObj) {
    const total = (sObj && sObj.total) || 0;
    const ok = (sObj && sObj.ok) || 0;
    const timeSum = (sObj && sObj.timeSum) || 0;
    const timedCount = (sObj && sObj.timedCount) !== undefined ? sObj.timedCount : total;
    const fastWrong = (sObj && sObj.fastWrong) || 0;
    const pct = total > 0 ? Math.round((ok / total) * 100) : 0;
    const avgSec = timedCount > 0 && timeSum > 0 ? Math.round(timeSum / timedCount) : null;

    if (total < 4) {
      return { level: 'none', color: '#94a3b8', badge: '⚪ Λίγα δεδομένα', note: 'Χρειάζονται 4+ ανεξάρτητες απαντήσεις για ένδειξη.', avgSec, pct };
    }
    if (pct >= 80) {
      const fastTag = avgSec !== null && avgSec <= 20 ? ' (γρήγορος & ακριβής!)' : '';
      return { level: 'strong', color: '#a3e635', badge: '🟢 Δυνατό σημείο', note: `Πολύ καλή εικόνα στις τελευταίες απαντήσεις${fastTag}.`, avgSec, pct };
    }
    if (fastWrong >= 2 && pct < 70) {
      return { level: 'rush', color: '#fb923c', badge: '🟠 Γρήγορα λάθη', note: `Παρατηρήθηκαν ${fastWrong} λάθη σε ≤6" — αξίζει μια πιο ήρεμη ανάγνωση.`, avgSec, pct };
    }
    if (pct < 55) {
      return { level: 'gap', color: '#fb7185', badge: '🔴 Ένδειξη έλλειψης', note: 'Προτείνεται η αντίστοιχη κάρτα Pit Stop & επανάληψη.', avgSec, pct };
    }
    if (avgSec !== null && avgSec >= 45) {
      return { level: 'slow', color: '#fde68a', badge: '🟡 Θέλει ρυθμό', note: 'Καλή κατανόηση, αλλά χρειάζεται λίγη περισσότερη ταχύτητα.', avgSec, pct };
    }
    return { level: 'mid', color: '#fde68a', badge: '🟡 Σε καλό δρόμο', note: 'Λίγη ακόμα εξάσκηση για να σταθεροποιηθεί πάνω από 80%.', avgSec, pct };
  }

  function renderLogin(errMsg = '') {
    logoutBtn.style.display = 'none';
    if (passBtn) passBtn.style.display = 'none';
    root.innerHTML = `
      <section class="card" style="max-width:460px;margin:24px auto">
        <h2 style="margin-top:0;text-align:center">🔐 Λογαριασμός Γονέα</h2>
        <p style="font-size:0.86rem;color:#cbd5e1;text-align:center;line-height:1.5">
          Φτιάξε το <strong>δικό σου</strong> email &amp; κωδικό γονέα.<br/>
          Στην εφαρμογή του παιδιού (κουμπί <strong>☁️</strong>), δήλωσε αυτό το email στο πεδίο <strong>«Email Γονέα»</strong> και θα συνδεθούν αυτόματα!
        </p>
        <div class="auth-err ${errMsg ? 'show' : ''}" id="pErr">${errMsg}</div>
        <label class="skill-meta" for="pEmail">Email Γονέα</label>
        <input class="input" type="email" id="pEmail" placeholder="π.χ. parent@gmail.com" style="margin-bottom:10px" />
        <label class="skill-meta" for="pPass">Κωδικός (τουλ. 6 χαρακτήρες)</label>
        <input class="input" type="password" id="pPass" placeholder="••••••" style="margin-bottom:14px" />
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center">
          <button class="btn btn-cyan" id="pLoginBtn">🔑 Σύνδεση</button>
          <button class="btn btn-pink" id="pSignUpBtn">✨ Νέος Λογαριασμός Γονέα</button>
          <button class="btn btn-ghost" id="pResetBtn">📩 Ξέχασα κωδικό</button>
        </div>
      </section>
    `;

    document.getElementById('pResetBtn').onclick = async () => {
      const email = document.getElementById('pEmail').value.trim();
      if (!email) return renderLogin('Γράψε πρώτα το email σου στο πεδίο από πάνω!');
      try {
        await window.CLOUD.resetPassword(email);
        showToast('📩 Στάλθηκε email αλλαγής κωδικού! Έλεγξε τα εισερχόμενα/spam.');
      } catch (err) {
        renderLogin(err.message);
      }
    };

    async function doAuth(isSignUp) {
      const email = document.getElementById('pEmail').value.trim();
      const pass = document.getElementById('pPass').value;
      if (!email || !pass) return renderLogin('Συμπλήρωσε email και κωδικό.');
      try {
        if (isSignUp) await window.CLOUD.signUp(email, pass);
        else await window.CLOUD.signIn(email, pass);
      } catch (err) {
        renderLogin(err.message);
      }
    }

    document.getElementById('pLoginBtn').onclick = () => doAuth(false);
    document.getElementById('pSignUpBtn').onclick = () => doAuth(true);
  }

  function renderNoChildren() {
    logoutBtn.style.display = 'inline-flex';
    if (passBtn) passBtn.style.display = 'inline-flex';
    const needsVerify = currentUser && !currentUser.emailVerified;
    root.innerHTML = `
      ${needsVerify ? `
        <section class="card" style="max-width:560px;margin:0 auto 14px;border-color:var(--amber);background:rgba(251,191,36,0.12);text-align:center">
          <div style="font-weight:900;color:#fde68a;margin-bottom:6px">📧 Επιβεβαίωση Email Γονέα</div>
          <p style="font-size:0.86rem;color:#fef3c7;margin:0 0 10px">
            Αν ενεργοποίησες τα ασφαλή <code>firestore.rules</code>, το email σου πρέπει να επιβεβαιωθεί μία φορά για να βλέπεις το παιδί.
          </p>
          <button class="btn btn-lime" id="sendVerifyBtn">📨 Στείλε Email Επιβεβαίωσης</button>
        </section>
      ` : ''}
      <section class="card" style="max-width:560px;margin:20px auto;text-align:center">
        <div style="font-size:2.6rem">🔗</div>
        <h2 style="margin:6px 0">Δεν έχει συνδεθεί ακόμα παιδί</h2>
        <p style="color:#cbd5e1;font-size:0.9rem;line-height:1.55">
          Είσαι συνδεδεμένος ως <strong>${esc(currentUser.email)}</strong>.<br/><br/>
          Για να δεις εδώ live την πρόοδο του γιου σου:<br/>
          1. Άνοιξε την εφαρμογή του παιδιού (<a href="index.html" style="color:#22d3ee">index.html</a>)<br/>
          2. Πάτα το εικονίδιο <strong>☁️ / ✅</strong> πάνω δεξιά<br/>
          3. Στο πεδίο <strong>«Email Γονέα»</strong> γράψε: <strong style="color:#a3e635">${esc(currentUser.email)}</strong><br/>
          4. Πάτα <strong>«💾 Αποθήκευση &amp; Sync»</strong> και μετά «🔄 Ανανέωση» εδώ!
        </p>
        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:14px">
          <button class="btn btn-cyan" id="retryChildrenBtn">🔄 Ανανέωση</button>
          <a href="index.html" class="btn btn-ghost" style="text-decoration:none">🎮 Άνοιγμα Εφαρμογής</a>
        </div>
      </section>
    `;
    document.getElementById('retryChildrenBtn').onclick = () => loadAndRender();
    const vb = document.getElementById('sendVerifyBtn');
    if (vb) {
      vb.onclick = async () => {
        try {
          await window.CLOUD.sendVerificationEmail();
          showToast('📨 Στάλθηκε email επιβεβαίωσης! Πάτα το link και μετά ξανασυνδέσου.');
        } catch (err) {
          showToast(err.message || 'Σφάλμα αποστολής');
        }
      };
    }
  }

  function renderDashboard() {
    logoutBtn.style.display = 'inline-flex';
    if (passBtn) passBtn.style.display = 'inline-flex';
    if (!children.length) return renderNoChildren();
    if (activeChildIdx >= children.length) activeChildIdx = 0;
    const child = children[activeChildIdx];
    const targetUid = child.uid;
    const st = child;
    const stats = st.skillStats || {};
    const totalAns = Object.values(stats).reduce((s, x) => s + (x.total || 0), 0);
    const totalOk = Object.values(stats).reduce((s, x) => s + (x.ok || 0), 0);
    const totalFastWrong = Object.values(stats).reduce((s, x) => s + (x.fastWrong || 0), 0);
    const acc = totalAns > 0 ? Math.round((totalOk / totalAns) * 100) : 0;
    const tStats = st.timeStats || {};
    const curWk = window.EXTRAS ? window.EXTRAS.getWeekKey() : null;
    const weeklySec = curWk && tStats.weekKey === curWk ? (tStats.weeklySec || 0) : 0;
    const avgQSec = (tStats.totalTimed || 0) > 0 ? Math.round((tStats.totalSec || 0) / tStats.totalTimed) : 0;
    const streak = st.streak || 0;
    const tracksCount = Object.keys(st.tracksDone || {}).length;
    const theoryCount = (st.masteredTheory || []).length;
    const theoryTotal = (window.THEORY_CARDS || []).length;
    const revengeCount = (st.revengeIds || []).length;

    const strongSkills = [];
    const gapSkills = [];
    const rushSkills = [];
    Object.entries(DATA.skillLabels).forEach(([key, label]) => {
      const c = getSkillComment(stats[key]);
      if (c.level === 'strong') strongSkills.push(label);
      if (c.level === 'gap') gapSkills.push(label);
      if (c.level === 'rush') rushSkills.push(label);
    });

    root.innerHTML = `
      ${children.length > 1 ? `
        <div class="tabs">
          ${children.map((c, i) => `
            <button class="tab-btn ${i === activeChildIdx ? 'active' : ''}" data-cidx="${i}">
              👤 ${esc(c.playerName || 'Παιδί ' + (i + 1))}
            </button>
          `).join('')}
        </div>
      ` : ''}

      <section class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border-color:var(--lime)">
        <div>
          <div style="font-size:0.8rem;color:#94a3b8">Γονέας: <strong>${esc(currentUser.email)}</strong></div>
          <div style="font-size:1.15rem;font-weight:900">Πρόοδος: <span class="neon-cyan">${esc(st.playerName || 'Ακαδημάκος')}</span></div>
          <div style="font-size:0.78rem;color:#a3e635">Τελευταίος συγχρονισμός: ${esc(formatDate(st.updatedAt))}</div>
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
        <div class="kpi"><div class="kpi-val">${formatDuration(weeklySec)}</div><div class="kpi-lbl">Χρόνος Εβδ.</div></div>
        <div class="kpi"><div class="kpi-val">${avgQSec > 0 ? formatDuration(avgQSec) : '—'}</div><div class="kpi-lbl">Μ.Ο./Ερώτηση</div></div>
        <div class="kpi"><div class="kpi-val" style="color:${totalFastWrong >= 3 ? '#fb923c' : '#22d3ee'}">${totalFastWrong}</div><div class="kpi-lbl">Γρήγορα Λάθη</div></div>
      </div>

      <section class="card" style="border-color:rgba(34,211,238,0.45);background:linear-gradient(135deg,rgba(34,211,238,0.12),rgba(15,23,42,0.94))">
        <h3 style="margin-top:0">📋 Σύνοψη &amp; Σχόλια Coach</h3>
        <div style="display:grid;gap:6px;font-size:0.88rem;line-height:1.5">
          <div>🟢 <strong>Χωρίς έλλειψη (Δυνατά σημεία):</strong> ${strongSkills.length ? strongSkills.join(', ') : '<em>Θα φανούν μόλις συμπληρωθούν 3+ ερωτήσεις ανά ενότητα.</em>'}</div>
          <div>🔴 <strong>Ελλείψεις (Πού να εστιάσετε):</strong> ${gapSkills.length ? gapSkills.join(', ') : '<em>Δεν εντοπίστηκε σημαντική έλλειψη!</em>'}</div>
          <div>🟠 <strong>Έλεγχος βιασύνης:</strong> ${totalFastWrong >= 2 ? `Εντοπίστηκαν <strong>${totalFastWrong}</strong> λάθη σε ≤6 δευτερόλεπτα${rushSkills.length ? ` (κυρίως σε: ${rushSkills.join(', ')})` : ''}. Θύμισέ του να διαβάζει λίγο πιο ήρεμα.` : 'Πολύ καλή ψυχραιμία — δεν βιάζεται!'}</div>
          <div>⏱️ <strong>Συνολικός χρόνος μελέτης:</strong> ${formatDuration(tStats.totalSec || 0)} (${tStats.totalTimed || 0} χρονομετρημένες απαντήσεις).</div>
        </div>
      </section>

      <section class="card goal-card">
        <div class="goal-head">
          <div class="goal-title">🔥 Μικρός Στόχος: ${esc(st.realReward || '4 ώρες στον υπολογιστή!')}</div>
          <span class="ac-badge" style="color:${streak >= 7 ? '#a3e635' : '#fde68a'}">
            ${streak >= 7 ? '✅ Κερδήθηκε!' : `${streak} / 7 ημέρες`}
          </span>
        </div>
        <div style="font-size:0.84rem;color:#cbd5e1;margin-bottom:8px">
          🏆 Μεγάλος Στόχος: <strong>${esc(st.bigGoalTitle || 'Μεγάλο Βραβείο')}</strong> (${Number(st.xp) || 0} / ${Number(st.bigGoalXp) || 2000} XP)
        </div>
        <div style="font-size:0.82rem;color:#94a3b8">
          Ασπίδες Streak: <strong>${st.shields || 0}</strong> • Νομίσματα: <strong>${st.coins || 0}</strong> • Διαμάντια: <strong>${st.gems || 0}</strong> • Ρεβάνς: <strong>${revengeCount}</strong> • Άθλοι Λέξεων: <strong>${(st.vocabDone || []).length}/12</strong>
        </div>
      </section>

      ${st.diagnosticReport ? `
        <section class="card" style="border-color:rgba(52,211,153,0.45)">
          <h3 style="margin-top:0">🩺 Αναφορά Διαγνωστικού Εκκίνησης (${st.diagnosticReport.date})</h3>
          <p style="font-size:0.88rem;color:#a3e635;margin-top:0">
            Συνολικό σκορ: <strong>${st.diagnosticReport.ok}/${st.diagnosticReport.total} (${st.diagnosticReport.scorePct}%)</strong>
          </p>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px">
            ${Object.entries(st.diagnosticReport.bySkill || {}).map(([sk, v]) => `
              <div class="kpi" style="padding:8px">
                <div class="kpi-val" style="font-size:1.1rem">${v.ok}/${v.total}</div>
                <div class="kpi-lbl">${DATA.skillLabels[sk] || sk}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      ${Array.isArray(st.examHistory) && st.examHistory.length > 0 ? `
        <section class="card">
          <h3 style="margin-top:0">📈 Ιστορικό Προσομοιώσεων (/100)</h3>
          <div class="chart-box">
            <svg viewBox="0 0 ${Math.max(320, st.examHistory.length * 64)} 150" style="width:100%;max-width:640px;height:150px">
              ${st.examHistory.map((ex, i) => {
                const bw = 36;
                const gap = 24;
                const x = 18 + i * (bw + gap);
                const h = Math.max(8, Math.round((ex.score / 100) * 95));
                const y = 115 - h;
                return `
                  <rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="7" fill="${ex.score >= 70 ? '#a3e635' : ex.score >= 50 ? '#fbbf24' : '#22d3ee'}" opacity="0.88"></rect>
                  <text x="${x + bw / 2}" y="${y - 6}" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="800">${ex.score}</text>
                  <text x="${x + bw / 2}" y="135" text-anchor="middle" fill="#94a3b8" font-size="10">${(ex.date || '').slice(5)}</text>
                `;
              }).join('')}
              <line x1="10" y1="115" x2="${Math.max(310, st.examHistory.length * 64 - 10)}" y2="115" stroke="rgba(148,163,184,0.35)" stroke-width="1"></line>
            </svg>
          </div>
        </section>
      ` : ''}

      <section class="card">
        <h3 style="margin-top:0">📊 Αναλυτική Επίδοση, Χρόνος &amp; Σχόλιο ανά Δεξιότητα</h3>
        ${Object.entries(DATA.skillLabels).map(([key, label]) => {
          const sObj = stats[key] || { ok: 0, total: 0 };
          const c = getSkillComment(sObj);
          return `
            <div class="skill-row" style="padding:10px;border-radius:12px;background:rgba(7,12,28,0.6);border:1px solid rgba(148,163,184,0.16)">
              <div class="skill-meta" style="flex-wrap:wrap;gap:6px">
                <span><strong>${label}</strong></span>
                <span>
                  ${sObj.total > 0 ? `${sObj.ok}/${sObj.total} (${c.pct}%)` : '—'}
                  ${c.avgSec !== null ? ` • ⏱️ ${formatDuration(c.avgSec)}/ερ.` : ''}
                </span>
              </div>
              <div class="bar" style="margin:5px 0"><div class="bar-fill ${c.pct >= 75 ? 'lime' : c.pct >= 50 ? 'amber' : ''}" style="width:${c.pct}%"></div></div>
              <div style="font-size:0.8rem;color:${c.color}"><strong>${c.badge}:</strong> ${c.note}</div>
            </div>
          `;
        }).join('')}
      </section>

      ${Array.isArray(st.couponRequests) && st.couponRequests.some((r) => r.status === 'pending') ? `
        <section class="card" style="border-color:var(--pink);background:linear-gradient(135deg,rgba(244,63,142,0.16),rgba(15,23,42,0.95))">
          <h3 style="margin-top:0">🎁 Αιτήματα Κουπονιών (Αναμένουν έγκριση!)</h3>
          ${st.couponRequests.filter((r) => r.status === 'pending').map((r) => `
            <div class="quest-row" style="justify-content:space-between;flex-wrap:wrap">
              <span class="quest-info">${esc(r.icon || '🎁')} <strong>${esc(r.name)}</strong> (${Number(r.price) || 0}🪙 • ${esc(r.date || '')})</span>
              <div style="display:flex;gap:6px">
                <button class="btn btn-lime" style="padding:5px 10px;font-size:0.78rem" data-app-req="${esc(r.id)}">✅ Έγκριση</button>
                <button class="btn btn-ghost" style="padding:5px 10px;font-size:0.78rem" data-rej-req="${esc(r.id)}">↩️ Απόρριψη</button>
              </div>
            </div>
          `).join('')}
        </section>
      ` : ''}

      <section class="card">
        <h3 style="margin-top:0">🎁 Δύο Στόχοι, Δύο Βραβεία (Μόνο για Γονέα)</h3>
        <label class="skill-meta" for="cfgName">Όνομα παιδιού</label>
        <input class="input" id="cfgName" value="${esc(st.playerName || 'Ακαδημάκος')}" style="margin-bottom:10px" />
        <label class="skill-meta" for="cfgReward">🔥 Μικρός Στόχος (7 ημέρες σερί)</label>
        <input class="input" id="cfgReward" value="${esc(st.realReward || '4 ώρες στον υπολογιστή!')}" style="margin-bottom:10px" />
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:12px">
          <div>
            <label class="skill-meta" for="cfgBigTitle">🏆 Μεγάλος Στόχος (βραβείο)</label>
            <input class="input" id="cfgBigTitle" value="${esc(st.bigGoalTitle || 'Μεγάλο Βραβείο (μαζί με γονιό!)')}" />
          </div>
          <div>
            <label class="skill-meta" for="cfgBigXp">Στόχος XP</label>
            <input class="input" type="number" id="cfgBigXp" value="${Number(st.bigGoalXp) || 2000}" />
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-cyan" id="saveCfgBtn">💾 Αποθήκευση</button>
          <button class="btn btn-lime" id="giftShieldBtn">🛡️ Δώσε +1 Ασπίδα</button>
          <button class="btn btn-pink" id="giftCoinsBtn">🪙 Δώσε +50 Νομίσματα</button>
          <button class="btn btn-ghost" id="resetCloudBtn">🗑️ Μηδενισμός Προόδου</button>
        </div>
      </section>
    `;

    root.querySelectorAll('[data-cidx]').forEach((b) => {
      b.onclick = () => {
        activeChildIdx = Number(b.dataset.cidx);
        renderDashboard();
      };
    });

    document.getElementById('refreshBtn').onclick = () => loadAndRender();

    async function saveChildPatch(patch, toastMsg) {
      // Send ONLY the changed fields to Firestore so we never clobber child's newer XP!
      await window.CLOUD.patchChildFields(targetUid, patch);
      children[activeChildIdx] = { ...child, ...patch, updatedAt: Date.now() };
      showToast(toastMsg);
      renderDashboard();
    }

    document.getElementById('saveCfgBtn').onclick = () =>
      saveChildPatch(
        {
          playerName: document.getElementById('cfgName').value.trim() || 'Ακαδημάκος',
          realReward: document.getElementById('cfgReward').value.trim() || '4 ώρες στον υπολογιστή!',
          bigGoalTitle: document.getElementById('cfgBigTitle').value.trim() || 'Μεγάλο Βραβείο!',
          bigGoalXp: Math.max(100, Number(document.getElementById('cfgBigXp').value) || 2000),
        },
        '✅ Αποθηκεύτηκαν οι 2 στόχοι στο Cloud!'
      );

    document.getElementById('giftShieldBtn').onclick = async () => {
      try {
        await window.CLOUD.incrementChildField(targetUid, 'shields', 1);
        children[activeChildIdx] = { ...child, shields: (child.shields || 0) + 1, updatedAt: Date.now() };
        showToast('🛡️ Στάλθηκε +1 Ασπίδα Streak (atomic)!');
        renderDashboard();
      } catch (err) {
        showToast(err.message || 'Σφάλμα αποστολής');
      }
    };

    document.getElementById('giftCoinsBtn').onclick = async () => {
      try {
        await window.CLOUD.incrementChildField(targetUid, 'coins', 50);
        children[activeChildIdx] = { ...child, coins: (child.coins || 0) + 50, updatedAt: Date.now() };
        showToast('🪙 Στάλθηκαν +50 νομίσματα (atomic)!');
        renderDashboard();
      } catch (err) {
        showToast(err.message || 'Σφάλμα αποστολής');
      }
    };

    root.querySelectorAll('[data-app-req]').forEach((b) => {
      b.onclick = async () => {
        try {
          const res = await window.CLOUD.resolveCouponRequest(targetUid, b.dataset.appReq, 'approved');
          if (!res.ok) return showToast('Το αίτημα έχει ήδη διεκπεραιωθεί.');
          children[activeChildIdx] = { ...child, couponRequests: res.updatedReqs, updatedAt: Date.now() };
          showToast('✅ Το κουπόνι εγκρίθηκε!');
          renderDashboard();
        } catch (err) {
          showToast(err.message || 'Σφάλμα έγκρισης');
        }
      };
    });

    root.querySelectorAll('[data-rej-req]').forEach((b) => {
      b.onclick = async () => {
        try {
          const res = await window.CLOUD.resolveCouponRequest(targetUid, b.dataset.rejReq, 'rejected');
          if (!res.ok) return showToast('Το αίτημα έχει ήδη διεκπεραιωθεί.');
          children[activeChildIdx] = {
            ...child,
            couponRequests: res.updatedReqs,
            coins: (child.coins || 0) + res.refund,
            updatedAt: Date.now(),
          };
          showToast(`↩️ Απορρίφθηκε (atomic επιστροφή ${res.refund}🪙).`);
          renderDashboard();
        } catch (err) {
          showToast(err.message || 'Σφάλμα απόρριψης');
        }
      };
    });

    document.getElementById('resetCloudBtn').onclick = () => {
      if (!confirm('Σίγουρα θέλετε να μηδενιστεί η πρόοδος στο Cloud;')) return;
      saveChildPatch(
        {
          xp: 0, coins: 100, gems: 5, streak: 0, lastPlayDate: null, shields: 1,
          owned: ['av_akadimakos', 'suit_none', 'pet_none', 'bg_default'],
          equipped: { avatar: 'av_akadimakos', suit: 'suit_none', pet: 'pet_none', bg: 'bg_default' },
          tracksDone: {}, revengeIds: [], revengeWins: 0, badges: [],
          bestCombo: 0, sessionsCompleted: 0, examsCompleted: 0, lastExamScore: null,
          bestSpeedScore: 0, bossWins: 0, skillStats: {}, masteredTheory: [], boughtCount: 0,
          examHistory: [], diagnosticReport: null, vocabDone: [], duelsPlayed: 0,
          riddleDate: null, riddleSolvedToday: false,
          dailyQuests: { date: null, math5: 0, theory1: 0, play1: 0, chestOpened: false },
          weeklyXp: { week: null, xp: 0 },
          couponRequests: [],
          timeStats: { totalSec: 0, weekKey: null, weeklySec: 0, totalTimed: 0 },
          resetVersion: (child.resetVersion || 0) + 1,
        },
        'Η πρόοδος μηδενίστηκε.'
      );
    };
  }

  async function loadAndRender() {
    if (!currentUser) return renderLogin();
    logoutBtn.style.display = 'inline-flex';
    if (passBtn) passBtn.style.display = 'inline-flex';
    root.innerHTML = `<section class="card" style="text-align:center">⏳ Φόρτωση δεδομένων από το Cloud...</section>`;
    try {
      children = await window.CLOUD.loadChildrenByParentEmail(currentUser.email);
      renderDashboard();
    } catch (err) {
      const needsVerify = currentUser && !currentUser.emailVerified;
      root.innerHTML = `
        <section class="card" style="text-align:center;max-width:560px;margin:16px auto">
          <p style="color:#fb7185;font-weight:800;margin-top:0">${esc(err.message)}</p>
          ${needsVerify ? `
            <div style="padding:12px;border-radius:12px;background:rgba(251,191,36,0.12);border:1px solid var(--amber);margin:12px 0">
              <div style="font-weight:900;color:#fde68a;margin-bottom:4px">📧 Το email σου (${esc(currentUser.email)}) δεν έχει επιβεβαιωθεί ακόμα!</div>
              <p style="font-size:0.84rem;color:#fef3c7;margin:0 0 10px">
                Πάτα το κουμπί από κάτω, άνοιξε το email επιβεβαίωσης (έλεγξε και τα <strong>spam</strong>), πάτα το link και μετά κάνε <strong>Έξοδος → Σύνδεση</strong>.
              </p>
              <button class="btn btn-lime" id="errVerifyBtn">📨 Στείλε Email Επιβεβαίωσης</button>
            </div>
          ` : `
            <p style="font-size:0.82rem;color:#94a3b8">
              Έλεγξε στο Firebase Console ότι έκανες <strong>Publish</strong> τα rules από το <code>firestore.rules</code>
              και ότι το παιδί έχει γράψει το email <strong>${esc(currentUser.email)}</strong> στο πεδίο «Email Γονέα».
            </p>
          `}
          <button class="btn btn-cyan" id="retryBtn">🔄 Ξαναδοκίμασε</button>
        </section>`;
      const evb = document.getElementById('errVerifyBtn');
      if (evb) {
        evb.onclick = async () => {
          try {
            await window.CLOUD.sendVerificationEmail();
            showToast('📨 Στάλθηκε! Έλεγξε εισερχόμενα & spam.');
          } catch (e2) {
            showToast(e2.message || 'Σφάλμα αποστολής');
          }
        };
      }
      document.getElementById('retryBtn').onclick = async () => {
        try { await currentUser.reload(); } catch {}
        loadAndRender();
      };
    }
  }

  logoutBtn.onclick = async () => {
    await window.CLOUD.signOut();
    showToast('Αποσυνδέθηκες.');
  };
  if (passBtn) {
    passBtn.onclick = async () => {
      if (!currentUser || !currentUser.email) return;
      try {
        await window.CLOUD.resetPassword(currentUser.email);
        showToast('📩 Στάλθηκε email αλλαγής κωδικού!');
      } catch (err) {
        showToast(err.message || 'Σφάλμα αποστολής');
      }
    };
  }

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
