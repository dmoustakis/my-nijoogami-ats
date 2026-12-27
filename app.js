// my.nijoogami.ats — Main Game Engine
(function () {
  const DATA = window.APP_DATA;
  const SAVE_KEY = 'my_nijoogami_ats_v1';
  let cloudUser = null;
  let cloudReady = false;
  let syncStatus = 'local'; // 'local' | 'pending' | 'synced' | 'error'
  let isAiChatSending = false;
  let aiGenAbort = null;
  let aiGenSeq = 0;

  function storageKeyFor(uid) {
    return uid ? `${SAVE_KEY}_uid_${uid}` : `${SAVE_KEY}_guest`;
  }

  function esc(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const defaultState = () => ({
    playerName: 'Ακαδημάκος',
    xp: 0,
    coins: 100, // starter bonus so shop feels exciting early
    gems: 5,
    streak: 0,
    lastPlayDate: null, // 'YYYY-MM-DD'
    shields: 1, // 1 free starter Ασπίδα Streak
    realReward: '4 ώρες στον υπολογιστή!',
    owned: ['av_akadimakos', 'suit_none', 'pet_none', 'bg_default'],
    equipped: {
      avatar: 'av_akadimakos',
      suit: 'suit_none',
      pet: 'pet_none',
      bg: 'bg_default',
    },
    tracksDone: {}, // { trackId: stars (1-3) }
    revengeIds: [], // question IDs answered wrong
    revengeWins: 0,
    badges: [],
    bestCombo: 0,
    sessionsCompleted: 0,
    examsCompleted: 0,
    lastExamScore: null,
    bestSpeedScore: 0,
    bossWins: 0,
    skillStats: {}, // { skill: { ok: 0, total: 0 } }
    riddleDate: null,
    riddleSolvedToday: false,
    boughtCount: 0,
    masteredTheory: [],
    parentEmail: '',
    bigGoalTitle: 'Μεγάλο Βραβείο (μαζί με γονιό!)',
    bigGoalXp: 2000,
    diagnosticReport: null,
    examHistory: [],
    vocabDone: [],
    duelsPlayed: 0,
    dailyQuests: { date: null, math5: 0, theory1: 0, play1: 0, chestOpened: false },
    weeklyXp: { week: null, xp: 0 },
    coupons: null, // defaults to window.EXTRAS.defaultCoupons
    couponRequests: [], // [{ id, name, icon, price, date, status: 'pending'|'approved'|'rejected' }]
    timeStats: { totalSec: 0, weekKey: null, weeklySec: 0, totalTimed: 0 },
    resetVersion: 0,
  });

  let state = loadState(null);
  let currentView = 'home';
  let activeQuiz = null;
  let timerHandle = null;
  let shopTab = 'avatar';
  let theoryTab = 'all';

  // --- Helpers ---
  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function daysBetween(a, b) {
    if (!a || !b) return 999;
    const da = new Date(a + 'T00:00:00');
    const db = new Date(b + 'T00:00:00');
    return Math.round((db - da) / 86400000);
  }

  function loadState(uid = null) {
    try {
      const raw = localStorage.getItem(storageKeyFor(uid));
      if (raw) return Object.assign(defaultState(), JSON.parse(raw));
    } catch {}
    return defaultState();
  }

  function saveState() {
    const key = storageKeyFor(cloudUser ? cloudUser.uid : null);
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {}
    if (cloudUser && cloudReady && window.CLOUD) {
      window.CLOUD.scheduleSave(cloudUser.uid, state, (st) => {
        syncStatus = st;
        updateSyncIcon();
      });
    }
  }

  function updateSyncIcon() {
    const cBtn = document.getElementById('cloudBtn');
    if (!cBtn) return;
    if (!cloudUser) {
      cBtn.textContent = '☁️';
      cBtn.classList.remove('cloud-on');
      cBtn.title = 'Σύνδεση / Εγγραφή (Cloud)';
    } else if (syncStatus === 'pending') {
      cBtn.textContent = '⏳';
      cBtn.classList.add('cloud-on');
      cBtn.title = `Συγχρονισμός... (${cloudUser.email})`;
    } else if (syncStatus === 'error') {
      cBtn.textContent = '⚠️';
      cBtn.classList.remove('cloud-on');
      cBtn.title = `Σφάλμα συγχρονισμού — πάτα για επανάληψη (${cloudUser.email})`;
    } else {
      cBtn.textContent = '✅';
      cBtn.classList.add('cloud-on');
      cBtn.title = `Συγχρονισμένο: ${cloudUser.email}`;
    }
  }

  function getLevel(xp) {
    // 100 XP per level, scaling gently
    let lv = 1;
    let rem = xp;
    let need = 100;
    while (rem >= need) {
      rem -= need;
      lv++;
      need = Math.round(100 + (lv - 1) * 35);
    }
    return { lv, cur: rem, need };
  }

  function getRankName(lv) {
    let r = DATA.ranks[0].name;
    for (const item of DATA.ranks) {
      if (lv >= item.minLv) r = item.name;
    }
    return r;
  }

  function getItem(id) {
    return DATA.shopItems.find((i) => i.id === id);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2300);
  }

  function setRobotMsg(msg) {
    const el = document.getElementById('robotMsg');
    if (el) el.textContent = msg;
  }

  function recordPlayToday() {
    const today = todayStr();
    if (state.lastPlayDate === today) return;
    if (!state.lastPlayDate) {
      state.streak = 1;
    } else {
      const diff = daysBetween(state.lastPlayDate, today);
      if (diff === 1) {
        state.streak += 1;
      } else if (diff === 2 && state.shields > 0) {
        state.shields -= 1;
        state.streak += 1;
        showToast('🛡️ Η Ασπίδα Streak έσωσε το σερί σου!');
        setRobotMsg('Ουφ! Η Ασπίδα Streak ενεργοποιήθηκε και το σερί σου συνεχίζεται! 🛡️🔥');
      } else if (diff > 1) {
        state.streak = 1;
      }
    }
    state.lastPlayDate = today;
    saveState();
    checkBadges();
  }

  function ensureDailyAndWeekly() {
    if (!window.EXTRAS) return;
    const today = todayStr();
    if (!state.dailyQuests || state.dailyQuests.date !== today) {
      state.dailyQuests = { date: today, math5: 0, theory1: 0, play1: 0, chestOpened: false };
    }
    const wk = window.EXTRAS.getWeekKey();
    if (!state.weeklyXp || state.weeklyXp.week !== wk) {
      state.weeklyXp = { week: wk, xp: 0 };
    }
    if (!Array.isArray(state.coupons)) {
      state.coupons = window.EXTRAS.defaultCoupons.map((c) => ({ ...c }));
    }
    if (!Array.isArray(state.couponRequests)) {
      state.couponRequests = [];
    }
    if (!state.timeStats || state.timeStats.weekKey !== wk) {
      const prevTotal = (state.timeStats && state.timeStats.totalSec) || 0;
      const prevTimed = (state.timeStats && state.timeStats.totalTimed) || 0;
      state.timeStats = { totalSec: prevTotal, weekKey: wk, weeklySec: 0, totalTimed: prevTimed };
    }
  }

  function bumpQuest(key, amt = 1) {
    ensureDailyAndWeekly();
    if (state.dailyQuests[key] !== undefined) {
      state.dailyQuests[key] += amt;
    }
  }

  function addRewards({ xp = 0, coins = 0, gems = 0 }) {
    ensureDailyAndWeekly();
    const before = getLevel(state.xp).lv;
    state.xp += xp;
    state.weeklyXp.xp = (state.weeklyXp.xp || 0) + xp;
    state.coins += coins;
    state.gems += gems;
    const after = getLevel(state.xp).lv;
    saveState();
    updateHUD();
    if (after > before) {
      SFX.levelUp();
      launchConfetti(120);
      openModal(`
        <div style="font-size:3rem">🎉⭐</div>
        <h2 class="neon-cyan" style="margin:6px 0">LEVEL UP! Επίπεδο ${after}!</h2>
        <p style="color:#cbd5e1">Νέος τίτλος: <strong>${getRankName(after)}</strong></p>
        <p style="color:#fde68a;font-weight:800">+50 🪙 & +2 💎 μπόνους!</p>
        <button class="btn btn-cyan" onclick="window.closeModal()">Πάμε Γκάζι!</button>
      `);
      state.coins += 50;
      state.gems += 2;
      saveState();
      updateHUD();
      checkBadges();
    }
  }

  function unlockBadge(id) {
    if (state.badges.includes(id)) return;
    const b = DATA.badges.find((x) => x.id === id);
    if (!b) return;
    state.badges.push(id);
    state.coins += 40;
    state.gems += 1;
    saveState();
    updateHUD();
    showToast(`🏆 Νέο Τρόπαιο: ${b.name}! (+40🪙 +1💎)`);
  }

  function checkBadges() {
    if (state.sessionsCompleted >= 1) unlockBadge('first_race');
    if (state.streak >= 3) unlockBadge('streak_3');
    if (state.streak >= 7) unlockBadge('streak_7');
    if (state.bestCombo >= 5) unlockBadge('combo_5');
    if (state.bossWins >= 1) unlockBadge('boss_slayer');
    if (state.bestSpeedScore >= 8) unlockBadge('speed_demon');
    if (state.revengeWins >= 3) unlockBadge('revenge_win');
    if (state.boughtCount >= 1) unlockBadge('shop_buyer');
    if (state.examsCompleted >= 1) unlockBadge('exam_hero');
    if (Object.keys(state.tracksDone).length >= 4) unlockBadge('tracks_4');
    if (getLevel(state.xp).lv >= 5) unlockBadge('lv_5');
    if ((state.masteredTheory || []).length >= 6) unlockBadge('theory_master');
    if (state.diagnosticReport) unlockBadge('diag_done');
    if ((state.duelsPlayed || 0) >= 1) unlockBadge('family_duel');
    if ((state.vocabDone || []).length >= 4) unlockBadge('vocab_champ');
  }

  function recordSkill(skill, ok, elapsedSec = 0) {
    ensureDailyAndWeekly();
    const sec = Math.min(300, Math.max(0, Math.round(elapsedSec)));
    if (sec > 0) {
      state.timeStats.totalSec = (state.timeStats.totalSec || 0) + sec;
      state.timeStats.weeklySec = (state.timeStats.weeklySec || 0) + sec;
      state.timeStats.totalTimed = (state.timeStats.totalTimed || 0) + 1;
    }
    if (!skill || skill === 'mixed') return;
    if (!state.skillStats[skill]) {
      state.skillStats[skill] = { ok: 0, total: 0, timeSum: 0, timedCount: 0, fastWrong: 0 };
    }
    const st = state.skillStats[skill];
    st.total += 1;
    if (sec > 0) {
      st.timeSum = (st.timeSum || 0) + sec;
      st.timedCount = (st.timedCount || 0) + 1;
    }
    if (ok) {
      st.ok += 1;
    } else if (sec > 0 && sec <= 6) {
      st.fastWrong = (st.fastWrong || 0) + 1;
    }
  }

  function clearTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  window.openModal = function (html) {
    document.getElementById('modalCard').innerHTML = html;
    document.getElementById('modalOverlay').classList.add('open');
  };
  window.closeModal = function () {
    document.getElementById('modalOverlay').classList.remove('open');
  };

  function updateHUD() {
    const lv = getLevel(state.xp).lv;
    document.getElementById('hudStreak').textContent = state.streak;
    document.getElementById('hudShield').textContent = `🛡️${state.shields}`;
    document.getElementById('hudCoins').textContent = state.coins;
    document.getElementById('hudGems').textContent = state.gems;
    document.getElementById('hudLevel').textContent = `Lv.${lv}`;
    document.body.dataset.bg = (getItem(state.equipped.bg) || {}).value || 'default';
    document.getElementById('soundToggleBtn').textContent = SFX.isMuted() ? '🔇' : '🔊';

    // Update ROBO-TURBO evolution in HUD bar
    if (window.EXTRAS) {
      const evo = window.EXTRAS.getRoboEvo(lv);
      const rAv = document.getElementById('robotAvatar');
      if (rAv) rAv.textContent = evo.icon;
      const rTag = document.querySelector('.robot-tag');
      if (rTag) rTag.textContent = evo.tag;
    }

    updateSyncIcon();

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === currentView);
    });
  }

  function navigate(view) {
    clearTimer();
    if (aiGenAbort) { aiGenAbort.abort(); aiGenAbort = null; }
    aiGenSeq += 1;
    activeQuiz = null;
    document.body.classList.remove('turbo-fever');
    currentView = view;
    updateHUD();
    const main = document.getElementById('mainView');
    if (view === 'home') renderHome(main);
    else if (view === 'map') renderMap(main);
    else if (view === 'theory') renderTheory(main);
    else if (view === 'arcade') renderArcade(main);
    else if (view === 'vocab') renderVocabHub(main);
    else if (view === 'shop') renderShop(main);
    else if (view === 'trophies') renderTrophies(main);
    else if (view === 'progress') renderProgress(main);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function findTheoryCardForQuestion(q) {
    const cards = window.THEORY_CARDS || [];
    if (q.theoryId) {
      const exact = cards.find((c) => c.id === q.theoryId);
      if (exact) return exact;
    }
    return cards.find((c) => c.skill === q.skill) || null;
  }

  window.openTheoryModal = function (cardId) {
    const card = (window.THEORY_CARDS || []).find((c) => c.id === cardId);
    if (!card) return;
    SFX.click();
    openModal(`
      <div class="theory-modal-box">
        <div style="font-size:0.75rem;font-weight:900;color:#22d3ee;letter-spacing:0.6px">⚡ PIT STOP — ΜΥΣΤΙΚΟ ΘΕΩΡΙΑΣ</div>
        <h3>${card.icon} ${card.title}</h3>
        <ul class="theory-rules" style="margin-bottom:10px">${card.rules.map((r) => `<li>${r}</li>`).join('')}</ul>
        <div class="theory-ex" style="margin-bottom:8px"><strong>Παράδειγμα:</strong> ${card.example}</div>
        <div class="theory-trap" style="margin-bottom:14px">⚠️ <strong>Παγίδα:</strong> ${card.trap}</div>
        <div style="text-align:center">
          <button class="btn btn-cyan" onclick="window.closeModal()">Το 'πιασα! 💪</button>
        </div>
      </div>
    `);
  };

  // ================= VIEWS =================

  function getSmartRecommendation() {
    const entries = Object.entries(DATA.skillLabels).map(([skill, label]) => {
      const s = state.skillStats[skill] || { ok: 0, total: 0, timeSum: 0, fastWrong: 0 };
      const pct = s.total > 0 ? Math.round((s.ok / s.total) * 100) : null;
      return { skill, label, ok: s.ok, total: s.total, pct, fastWrong: s.fastWrong || 0 };
    });

    const tested = entries.filter((e) => e.total >= 2);
    if (!state.diagnosticReport && tested.length < 3) {
      return {
        type: 'diagnostic',
        skills: [],
        theoryCard: null,
        badge: 'Πρώτο βήμα',
        title: '🩺 Ξεκίνα με το Διαγνωστικό!',
        msg: 'Κάνε το σύντομο Διαγνωστικό (14 ερωτήσεις) ώστε να φτιάξω τεστ κομμένα και ραμμένα στα μέτρα σου!',
        btnLabel: '🚀 Κάνε Διαγνωστικό',
      };
    }

    const weakest = tested
      .slice()
      .sort((a, b) => (a.pct - b.pct) || (b.fastWrong - a.fastWrong));

    const weak = weakest.filter((e) => e.pct < 75 || e.fastWrong >= 2).slice(0, 2);
    if (weak.length > 0) {
      const top = weak[0];
      const cards = (window.THEORY_CARDS || []).filter((c) => c.skill === top.skill);
      const unmastered = cards.find((c) => !(state.masteredTheory || []).includes(c.id));
      const theoryCard = unmastered || cards[0] || null;
      const msg = top.fastWrong >= 2 && top.pct < 70
        ? `Στην ενότητα «${top.label}» έφυγες λίγο γρήγορα! Πάμε ένα ήρεμο προσαρμοσμένο τεστ για να το απογειώσεις;`
        : `Στο «${top.label}» (${top.pct}%) έχουμε χώρο για +XP! Έφτιαξα ένα προσαρμοσμένο τεστ${weak[1] ? ` μαζί με «${weak[1].label}»` : ''} για σένα.`;
      return {
        type: 'adaptive',
        skills: weak.map((w) => w.skill),
        theoryCard,
        badge: `Δυναμικό • ${top.pct}%`,
        title: `🎯 Συμβουλή Coach: ${top.label}`,
        msg,
        btnLabel: '🚀 Προσαρμοσμένο Τεστ (8 ερ.)',
      };
    }

    return {
      type: 'levelup',
      skills: [],
      theoryCard: null,
      badge: 'Όλα δυνατά! 🔥',
      title: '🏆 Σούπερ Επίπεδο! Πάμε για Level Up;',
      msg: 'Όλες οι ενότητες που δοκίμασες είναι δυνατές! Κάνε ένα προσαρμοσμένο τεστ ταχύτητας ή βάλε στόχο μια Προσομοίωση.',
      btnLabel: '⚡ Μικτό Τεστ Πρωταθλητή',
    };
  }

  function startAdaptiveTest(targetSkills = []) {
    SFX.click();
    let pool = [];
    if (targetSkills.length > 0) {
      // 6 questions from weak skills (prioritizing revenge/wrong ones) + 2 confidence-builders
      const weakQs = DATA.questions.filter((q) => targetSkills.includes(q.skill));
      const revengeFirst = shuffle(weakQs.filter((q) => (state.revengeIds || []).includes(q.id)));
      const restWeak = shuffle(weakQs.filter((q) => !(state.revengeIds || []).includes(q.id)));
      const pickedWeak = [...revengeFirst, ...restWeak].slice(0, 6);
      const pickedIds = new Set(pickedWeak.map((q) => q.id));
      const strongBoost = shuffle(DATA.questions.filter((q) => !pickedIds.has(q.id))).slice(0, 8 - pickedWeak.length);
      pool = shuffle([...pickedWeak, ...strongBoost]);
    } else {
      pool = shuffle(DATA.questions).slice(0, 8);
    }

    const label = targetSkills.length > 0
      ? `🎯 Προσαρμοσμένο: ${targetSkills.map((s) => DATA.skillLabels[s]).join(' & ')}`
      : '⚡ Τεστ Πρωταθλητή';

    launchQuiz({
      mode: 'adaptive',
      title: label,
      questions: pool,
      allowHelps: true,
    });
  }

  function renderHome(main) {
    ensureDailyAndWeekly();
    const { lv, cur, need } = getLevel(state.xp);
    const pct = Math.min(100, Math.round((cur / need) * 100));
    const av = getItem(state.equipped.avatar) || { icon: '⚽', name: 'Ακαδημάκος' };
    const suit = getItem(state.equipped.suit);
    const pet = getItem(state.equipped.pet);
    const car = window.EXTRAS ? window.EXTRAS.getCarEvo(lv) : { icon: '🏎️', name: 'Turbo GT', flame: '🔥', color: '#22d3ee' };
    const weekCount = Math.min(7, state.streak % 7 === 0 && state.streak > 0 ? 7 : state.streak % 7);
    const goalMet = state.streak >= 7;
    const qDefs = window.EXTRAS ? window.EXTRAS.dailyQuestDefs : [];
    const allQuestsDone = qDefs.length > 0 && qDefs.every((q) => (state.dailyQuests[q.id] || 0) >= q.target);
    const chestReady = allQuestsDone && !state.dailyQuests.chestOpened;
    const rec = getSmartRecommendation();

    main.innerHTML = `
      <section class="card hero-card">
        <div class="avatar-stage">
          ${suit && suit.label ? `<span class="suit-badge">${suit.label}</span>` : ''}
          <span>${av.icon}</span>
          ${pet && pet.id !== 'pet_none' ? `<span class="pet-badge" title="${pet.name}">${pet.icon}</span>` : ''}
        </div>
        <div class="hero-info">
          <h1>
            <span>Γεια σου, <span class="neon-cyan">${esc(state.playerName)}</span>!</span>
            <span class="rank-chip">${esc(getRankName(lv))}</span>
          </h1>
          <div class="xp-row">
            <span>Επίπεδο ${lv}</span>
            <span>${cur} / ${need} XP</span>
          </div>
          <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>
          <div class="garage-strip" style="border-color:${car.color}">
            <span style="font-size:1.25rem">${car.flame}${car.icon}</span>
            <span style="color:${car.color}">Αμάξι: ${car.name}</span>
            <span style="margin-left:auto;color:#fde68a">Εβδ. XP: ${state.weeklyXp.xp || 0}</span>
          </div>
        </div>
      </section>

      <section class="card" style="border-color:${chestReady ? 'var(--amber)' : 'var(--border)'}">
        <div class="goal-head">
          <div class="goal-title" style="color:${chestReady ? '#fde68a' : '#22d3ee'}">🎯 3 Καθημερινές Αποστολές &amp; Σεντούκι</div>
          <span class="ac-badge" style="color:${state.dailyQuests.chestOpened ? '#a3e635' : chestReady ? '#fde68a' : '#cbd5e1'}">
            ${state.dailyQuests.chestOpened ? '✅ Σεντούκι ανοίχτηκε' : chestReady ? '🎁 ΕΤΟΙΜΟ!' : 'Σήμερα'}
          </span>
        </div>
        ${qDefs.map((q) => {
          const val = Math.min(q.target, state.dailyQuests[q.id] || 0);
          const done = val >= q.target;
          return `
            <div class="quest-row ${done ? 'done' : ''}">
              <span style="font-size:1.2rem">${done ? '✅' : q.icon}</span>
              <span class="quest-info">${q.label}</span>
              <span class="ac-badge">${val}/${q.target}</span>
            </div>
          `;
        }).join('')}
        ${chestReady ? `
          <button class="btn btn-pink" id="openChestBtn" style="width:100%;margin-top:6px">🎁 Άνοιξε το Neon Mystery Chest!</button>
        ` : ''}
      </section>

      <section class="card" style="border-color:rgba(163,230,53,0.5);background:linear-gradient(135deg,rgba(163,230,53,0.12),rgba(34,211,238,0.1))">
        <div class="goal-head">
          <div class="goal-title" style="color:#a3e635">${rec.title}</div>
          <span class="ac-badge" style="color:#d9f99d">${rec.badge}</span>
        </div>
        <p style="font-size:0.86rem;color:#e2e8f0;margin:0 0 10px">${rec.msg}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-lime" id="smartActionBtn">${rec.btnLabel}</button>
          ${rec.theoryCard ? `<button class="btn btn-ghost" onclick="window.openTheoryModal('${rec.theoryCard.id}')">⚡ Δες το Μυστικό: ${rec.theoryCard.title}</button>` : ''}
        </div>
      </section>

      <section class="dual-goals" style="margin-bottom:14px">
        <div class="card goal-card" style="margin-bottom:0">
          <div class="goal-head">
            <div class="goal-title">🔥 Μικρός Στόχος: ${esc(state.realReward)}</div>
            <span class="ac-badge" style="color:${goalMet ? '#a3e635' : '#fde68a'}">
              ${goalMet ? '✅ OK!' : `${state.streak} / 7`}
            </span>
          </div>
          <div class="streak-dots">
            ${[1, 2, 3, 4, 5, 6, 7].map((d) => `
              <div class="s-dot ${d <= (goalMet ? 7 : weekCount) ? 'done' : ''}">
                ${d <= (goalMet ? 7 : weekCount) ? '🔥' : '•'}<br>Μ${d}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card" style="margin-bottom:0;border-color:rgba(168,85,247,0.5);background:linear-gradient(135deg,rgba(168,85,247,0.16),rgba(34,211,238,0.12))">
          <div class="goal-head">
            <div class="goal-title" style="color:#e9d5ff">🏆 Μεγάλος Στόχος: ${esc(state.bigGoalTitle || 'Μεγάλο Βραβείο')}</div>
            <span class="ac-badge" style="color:${state.xp >= (state.bigGoalXp || 2000) ? '#a3e635' : '#e9d5ff'}">
              ${state.xp >= (state.bigGoalXp || 2000) ? '✅!' : `${Math.min(100, Math.round((state.xp / (state.bigGoalXp || 2000)) * 100))}%`}
            </span>
          </div>
          <div class="xp-row" style="margin-top:4px">
            <span>Συνολικό XP</span>
            <span>${state.xp} / ${state.bigGoalXp || 2000} XP</span>
          </div>
          <div class="bar"><div class="bar-fill" style="width:${Math.min(100, Math.round((state.xp / (state.bigGoalXp || 2000)) * 100))}%"></div></div>
        </div>
      </section>

      <div class="sec-head">
        <h2>🏁 Γρήγορη Εκκίνηση</h2>
      </div>

      <div class="grid-2">
        <button class="action-card primary" id="btnDailyMission">
          <div class="ac-top">
            <span class="ac-emoji">🚀</span>
            <span class="ac-badge">~10 λεπτά • 8 ερωτ.</span>
          </div>
          <div>
            <h3 class="ac-title">Ημερήσια Αποστολή</h3>
            <p class="ac-desc">Μικτό κουίζ Γλώσσας & Μαθηματικών με βοήθειες & μπόνους XP!</p>
          </div>
        </button>

        <button class="action-card pink" id="btnRevenge">
          <div class="ac-top">
            <span class="ac-emoji">🔁</span>
            <span class="ac-badge">${state.revengeIds.length} ερωτήσεις</span>
          </div>
          <div>
            <h3 class="ac-title">Αποστολή «Ρεβάνς»</h3>
            <p class="ac-desc">
              ${state.revengeIds.length > 0
                ? 'Νίκησε τα παλιά σου λάθη και κέρδισε διπλά νομίσματα!'
                : 'Δεν έχεις ανοιχτά λάθη! Όλα καθαρά προς το παρόν.'}
            </p>
          </div>
        </button>

        <button class="action-card amber" id="btnExamSim">
          <div class="ac-top">
            <span class="ac-emoji">🎓</span>
            <span class="ac-badge">3 Σετ • 40 ερ.</span>
          </div>
          <div>
            <h3 class="ac-title">Πλήρης Προσομοίωση</h3>
            <p class="ac-desc">Ακριβής μορφή Πρότυπων (Ομάδα Α' 2μ. & Β' 3μ. — άριστα 100).</p>
          </div>
        </button>

        <button class="action-card lime" id="btnGoArcade">
          <div class="ac-top">
            <span class="ac-emoji">🎮</span>
            <span class="ac-badge">6 παιχνίδια</span>
          </div>
          <div>
            <h3 class="ac-title">Arcade &amp; Οικογενειακή Μάχη</h3>
            <p class="ac-desc">Γονέας vs Παιδί, 12 Άθλοι Λέξεων, 60", Boss Fight &amp; Γρίφος!</p>
          </div>
        </button>
      </div>

      <div class="grid-2" style="margin-top:12px">
        <button class="action-card" id="btnDiagnostic" style="border-color:rgba(52,211,153,0.45);background:linear-gradient(135deg,rgba(52,211,153,0.14),rgba(15,23,42,0.92))">
          <div class="ac-top">
            <span class="ac-emoji">🩺</span>
            <span class="ac-badge" style="color:${state.diagnosticReport ? '#a3e635' : '#fde68a'}">${state.diagnosticReport ? `✅ ${state.diagnosticReport.scorePct}%` : '14 ερωτ.'}</span>
          </div>
          <div>
            <h3 class="ac-title">Διαγνωστικό Εκκίνησης</h3>
            <p class="ac-desc">Βρες το επίπεδό σου σε όλες τις δεξιότητες (αναφορά και στον γονέα).</p>
          </div>
        </button>

        <button class="action-card" id="btnGoTheory" style="border-color:rgba(34,211,238,0.45);background:linear-gradient(135deg,rgba(34,211,238,0.14),rgba(168,85,247,0.14))">
          <div class="ac-top">
            <span class="ac-emoji">⚡</span>
            <span class="ac-badge" style="color:#a3e635">${(state.masteredTheory || []).length}/${(window.THEORY_CARDS || []).length}</span>
          </div>
          <div>
            <h3 class="ac-title">Pit Stop — Μυστικά Θεωρίας</h3>
            <p class="ac-desc">16 γρήγορες flip-cards (όχι κατεβατά!) με +25🪙 η καθεμία!</p>
          </div>
        </button>
      </div>
    `;

    document.getElementById('btnDailyMission').onclick = () => startDailyMission();
    document.getElementById('btnRevenge').onclick = () => startRevengeMission();
    document.getElementById('btnExamSim').onclick = () => openExamPicker();
    document.getElementById('btnGoArcade').onclick = () => navigate('arcade');
    document.getElementById('btnDiagnostic').onclick = () => startDiagnostic();
    document.getElementById('btnGoTheory').onclick = () => navigate('theory');
    document.getElementById('smartActionBtn').onclick = () => {
      if (rec.type === 'diagnostic') startDiagnostic();
      else startAdaptiveTest(rec.skills);
    };
    const chestBtn = document.getElementById('openChestBtn');
    if (chestBtn) {
      chestBtn.onclick = () => {
        ensureDailyAndWeekly();
        const stillDone = qDefs.every((q) => (state.dailyQuests[q.id] || 0) >= q.target);
        if (!stillDone || state.dailyQuests.chestOpened) {
          renderHome(main);
          return;
        }
        state.dailyQuests.chestOpened = true;
        const prizes = [
          { coins: 120, gems: 2, shields: 0, text: '+120 🪙 & +2 💎' },
          { coins: 80, gems: 3, shields: 0, text: '+80 🪙 & +3 💎' },
          { coins: 100, gems: 1, shields: 1, text: '+100 🪙, +1 💎 & +1 🛡️ Ασπίδα!' },
        ];
        const p = pickRandom(prizes);
        state.shields += p.shields;
        addRewards({ xp: 60, coins: p.coins, gems: p.gems });
        SFX.levelUp();
        launchConfetti(130);
        openModal(`
          <div style="font-size:3.2rem">🎁✨</div>
          <h2 class="neon-cyan" style="margin:6px 0">Neon Mystery Chest!</h2>
          <p style="font-size:1.05rem;font-weight:900;color:#fde68a">${p.text}</p>
          <p style="font-size:0.86rem;color:#cbd5e1">+60 μπόνους XP για τις 3 καθημερινές αποστολές!</p>
          <button class="btn btn-cyan" onclick="window.closeModal()">Τέλεια!</button>
        `);
        renderHome(main);
      };
    }
  }

  function renderTheory(main) {
    const allCards = window.THEORY_CARDS || [];
    const mastered = state.masteredTheory || [];
    const cards = theoryTab === 'all' ? allCards : allCards.filter((c) => c.subject === theoryTab);
    const pct = allCards.length ? Math.round((mastered.length / allCards.length) * 100) : 0;

    main.innerHTML = `
      <div class="sec-head">
        <h2>⚡ Pit Stop — Μυστικά Θεωρίας</h2>
        <span class="ac-badge" style="color:#a3e635">${mastered.length} / ${allCards.length} έτοιμες</span>
      </div>
      <section class="card" style="padding:12px 14px;margin-bottom:12px">
        <div class="xp-row" style="margin-top:0">
          <span>Πάτα μια κάρτα για να δεις το «cheat», απάντησε στην ερώτηση-αστραπή & κέρδισε +20 XP +25🪙!</span>
          <span>${pct}%</span>
        </div>
        <div class="bar"><div class="bar-fill lime" style="width:${pct}%"></div></div>
      </section>

      <div class="tabs">
        <button class="tab-btn ${theoryTab === 'all' ? 'active' : ''}" data-ttab="all">🌟 Όλα (${allCards.length})</button>
        <button class="tab-btn ${theoryTab === 'lang' ? 'active' : ''}" data-ttab="lang">📖 Γλώσσα (8)</button>
        <button class="tab-btn ${theoryTab === 'math' ? 'active' : ''}" data-ttab="math">📐 Μαθηματικά (8)</button>
      </div>

      <div class="theory-grid">
        ${cards.map((c) => {
          const isMastered = mastered.includes(c.id);
          return `
            <div class="flip-card ${isMastered ? 'mastered' : ''}" id="fc_${c.id}">
              <div class="flip-inner">
                <div class="flip-face flip-front" data-flip="${c.id}" role="button" tabindex="0" aria-label="Άνοιγμα κάρτας ${esc(c.title)}">
                  <div class="ac-top">
                    <span class="flip-front-icon">${c.icon}</span>
                    <span class="ac-badge" style="color:${isMastered ? '#a3e635' : '#fde68a'}">${isMastered ? '✅ Mastered' : c.tag}</span>
                  </div>
                  <div>
                    <div class="flip-front-title">${c.title}</div>
                    <div class="ac-desc">${c.subject === 'lang' ? 'Νεοελληνική Γλώσσα' : 'Μαθηματικά'} • ${DATA.skillLabels[c.skill] || ''}</div>
                  </div>
                  <div style="font-size:0.8rem;font-weight:800;color:#22d3ee">🔄 Πάτα για να ανοίξεις το μυστικό!</div>
                </div>
                <div class="flip-face flip-back">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong style="color:#22d3ee;font-size:0.9rem">${c.icon} ${c.title}</strong>
                    <button class="btn btn-ghost" style="padding:3px 8px;font-size:0.72rem" data-unflip="${c.id}">↺</button>
                  </div>
                  <ul class="theory-rules">${c.rules.map((r) => `<li>${r}</li>`).join('')}</ul>
                  <div class="theory-ex">${c.example}</div>
                  <div class="theory-trap">⚠️ ${c.trap}</div>
                  <div class="mini-check">
                    <div class="mini-check-q">⚡ Τσεκ (10"): ${c.check.q}</div>
                    <div class="mini-opts">
                      ${c.check.options.map((opt, idx) => `
                        <button class="mini-opt" data-cid="${c.id}" data-oi="${idx}">${esc(opt)}</button>
                      `).join('')}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    main.querySelectorAll('[data-ttab]').forEach((btn) => {
      btn.onclick = () => {
        SFX.click();
        theoryTab = btn.dataset.ttab;
        renderTheory(main);
      };
    });
    main.querySelectorAll('[data-flip]').forEach((el) => {
      const flipIt = () => {
        SFX.click();
        document.getElementById(`fc_${el.dataset.flip}`).classList.add('flipped');
      };
      el.onclick = flipIt;
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          flipIt();
        }
      };
    });
    main.querySelectorAll('[data-unflip]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        SFX.click();
        document.getElementById(`fc_${el.dataset.unflip}`).classList.remove('flipped');
      };
    });
    main.querySelectorAll('.mini-opt').forEach((btn) => {
      btn.onclick = () => {
        const cid = btn.dataset.cid;
        const oi = Number(btn.dataset.oi);
        const card = allCards.find((x) => x.id === cid);
        if (!card) return;
        const siblings = main.querySelectorAll(`.mini-opt[data-cid="${cid}"]`);
        siblings.forEach((s) => s.classList.remove('ok', 'bad'));
        if (oi === card.check.ans) {
          btn.classList.add('ok');
          SFX.correct(2);
          setRobotMsg('Τέλεια! Το κλείδωσες το μυστικό! ⚡🤖');
          if (!state.masteredTheory) state.masteredTheory = [];
          bumpQuest('theory1', 1);
          if (!state.masteredTheory.includes(cid)) {
            state.masteredTheory.push(cid);
            addRewards({ xp: 20, coins: 25, gems: 0 });
            recordPlayToday();
            checkBadges();
            launchConfetti(45);
            showToast('⚡ Μυστικό ξεκλειδώθηκε! +20 XP +25🪙');
            document.getElementById(`fc_${cid}`).classList.add('mastered');
          } else {
            saveState();
            showToast('✅ Ωραία επανάληψη!');
          }
        } else {
          btn.classList.add('bad');
          SFX.wrong();
          setRobotMsg('Δες το παράδειγμα από πάνω και ξαναδοκίμασε! 💪');
        }
      };
    });
  }

  function renderMap(main) {
    main.innerHTML = `
      <div class="sec-head">
        <h2>🗺️ Χάρτης Πιστών (${Object.keys(state.tracksDone).length}/${DATA.tracks.length})</h2>
      </div>
      <div class="track-list">
        ${DATA.tracks.map((t, idx) => {
          const stars = state.tracksDone[t.id] || 0;
          const prevDone = idx === 0 || !!state.tracksDone[DATA.tracks[idx - 1].id];
          const unlocked = prevDone;
          const cls = stars > 0 ? 'done unlocked' : unlocked ? 'unlocked' : 'locked';
          return `
            <div class="track-node ${cls}" data-track="${t.id}" ${unlocked ? 'role="button" tabindex="0"' : ''}>
              <div class="track-num">${unlocked ? t.icon : '🔒'}</div>
              <div class="track-info">
                <div class="track-title">${t.title}</div>
                <div class="track-meta">${t.desc} • ${t.count} ερωτήσεις</div>
              </div>
              <div class="track-stars">
                ${stars > 0 ? '⭐'.repeat(stars) + '☆'.repeat(3 - stars) : unlocked ? '▶️' : '🔒'}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    main.querySelectorAll('.track-node.unlocked').forEach((el) => {
      const go = () => {
        SFX.click();
        startTrack(Number(el.dataset.track));
      };
      el.onclick = go;
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      };
    });
  }

  function renderArcade(main) {
    const today = todayStr();
    const riddleDone = state.riddleDate === today && state.riddleSolvedToday;
    main.innerHTML = `
      <div class="sec-head">
        <h2>🎮 Neon Arcade — Μίνι-Παιχνίδια</h2>
      </div>
      <div class="grid-2">
        <button class="action-card primary" id="mgSpeed">
          <div class="ac-top">
            <span class="ac-emoji">⏱️</span>
            <span class="ac-badge">Ρεκόρ: ${state.bestSpeedScore}</span>
          </div>
          <div>
            <h3 class="ac-title">Αγώνας Ταχύτητας (60")</h3>
            <p class="ac-desc">Πόσες σωστές ερωτήσεις προλαβαίνεις πριν τελειώσει ο χρόνος;</p>
          </div>
        </button>

        <button class="action-card pink" id="mgBoss">
          <div class="ac-top">
            <span class="ac-emoji">👾</span>
            <span class="ac-badge">Νίκες: ${state.bossWins}</span>
          </div>
          <div>
            <h3 class="ac-title">Boss Fight: Robo-Rex</h3>
            <p class="ac-desc">Κάθε σωστή απάντηση του κόβει ζωή! Προστάτεψε το αμάξι σου!</p>
          </div>
        </button>

        <button class="action-card lime" id="mgWords">
          <div class="ac-top">
            <span class="ac-emoji">🔤</span>
            <span class="ac-badge">8 λέξεις</span>
          </div>
          <div>
            <h3 class="ac-title">Μάχη Λέξεων</h3>
            <p class="ac-desc">Γρήγορα συνώνυμα & αντώνυμα για να γίνεις αστέρι στη Γλώσσα!</p>
          </div>
        </button>

        <button class="action-card amber" id="mgRiddle">
          <div class="ac-top">
            <span class="ac-emoji">🧠</span>
            <span class="ac-badge">${riddleDone ? '✅ Λύθηκε σήμερα' : '+60🪙 +1💎'}</span>
          </div>
          <div>
            <h3 class="ac-title">Γρίφος της Ημέρας</h3>
            <p class="ac-desc">Μία έξυπνη μαθηματική σπαζοκεφαλιά με μπόνους ανταμοιβή!</p>
          </div>
        </button>

        <button class="action-card" id="mgVocabHub" style="border-color:rgba(34,211,238,0.5);background:linear-gradient(135deg,rgba(34,211,238,0.16),rgba(168,85,247,0.16))">
          <div class="ac-top">
            <span class="ac-emoji">📚</span>
            <span class="ac-badge">${(state.vocabDone || []).length}/${(window.VOCAB_CHALLENGES || []).length} άθλοι</span>
          </div>
          <div>
            <h3 class="ac-title">Πρωτάθλημα Λέξεων (12 Άθλοι)</h3>
            <p class="ac-desc">72 εξεταστικές λέξεις σε κάρτες «+10 πόντοι» &amp; γρήγορα κουίζ!</p>
          </div>
        </button>

        <button class="action-card" id="mgFamilyDuel" style="border-color:rgba(244,63,142,0.55);background:linear-gradient(135deg,rgba(244,63,142,0.18),rgba(251,191,36,0.14))">
          <div class="ac-top">
            <span class="ac-emoji">👨‍👦</span>
            <span class="ac-badge">2 παίκτες!</span>
          </div>
          <div>
            <h3 class="ac-title">Γονέας vs ${esc(state.playerName)}</h3>
            <p class="ac-desc">«Για να δούμε, ποιος θα κερδίσει;» — 10 ερωτήσεις εναλλάξ!</p>
          </div>
        </button>

        <button class="action-card" id="mgInfiniteAI" style="border-color:rgba(168,85,247,0.65);background:linear-gradient(135deg,rgba(168,85,247,0.24),rgba(34,211,238,0.18))">
          <div class="ac-top">
            <span class="ac-emoji">✨</span>
            <span class="ac-badge" style="color:#e9d5ff">Gemini AI • ∞</span>
          </div>
          <div>
            <h3 class="ac-title">Άπειρη Ερώτηση (AI)</h3>
            <p class="ac-desc">Νέα, μοναδική ερώτηση επί τόπου στο ύφος των Πρότυπων!</p>
          </div>
        </button>

        <button class="action-card" id="mgFriendBattle" style="border-color:rgba(52,211,153,0.6);background:linear-gradient(135deg,rgba(52,211,153,0.2),rgba(34,211,238,0.16))">
          <div class="ac-top">
            <span class="ac-emoji">⚔️</span>
            <span class="ac-badge" style="color:#a3e635">Viber / Link</span>
          </div>
          <div>
            <h3 class="ac-title">Κόντρα με Φίλο!</h3>
            <p class="ac-desc">Παίξε 10 ερωτήσεις, στείλε το link στον φίλο σου &amp; δες ποιος νίκησε!</p>
          </div>
        </button>
      </div>
    `;

    document.getElementById('mgSpeed').onclick = () => startSpeedRace();
    document.getElementById('mgBoss').onclick = () => startBossFight();
    document.getElementById('mgWords').onclick = () => startWordBattle();
    document.getElementById('mgRiddle').onclick = () => startDailyRiddle();
    document.getElementById('mgVocabHub').onclick = () => navigate('vocab');
    document.getElementById('mgFamilyDuel').onclick = () => startFamilyDuel();
    document.getElementById('mgInfiniteAI').onclick = () => openInfiniteAiPicker();
    document.getElementById('mgFriendBattle').onclick = () => openFriendBattleModal();
  }

  function renderVocabHub(main) {
    const list = window.VOCAB_CHALLENGES || [];
    const done = state.vocabDone || [];
    main.innerHTML = `
      <div class="sec-head">
        <h2>📚 Πρωτάθλημα Λέξεων (${done.length}/${list.length})</h2>
        <button class="btn btn-ghost" style="padding:6px 12px;font-size:0.82rem" id="backArcadeBtn">← Arcade</button>
      </div>
      <div class="grid-2">
        ${list.map((vc) => {
          const isDone = done.includes(vc.id);
          return `
            <button class="action-card ${isDone ? 'lime' : 'primary'}" data-vc="${vc.id}">
              <div class="ac-top">
                <span class="ac-emoji">${vc.icon}</span>
                <span class="ac-badge">${isDone ? '✅ Ολοκληρώθηκε' : '6 λέξεις • +60🪙'}</span>
              </div>
              <div>
                <h3 class="ac-title">${vc.title}</h3>
                <p class="ac-desc">${vc.words.map((x) => x.w).slice(0, 4).join(', ')}...</p>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
    document.getElementById('backArcadeBtn').onclick = () => navigate('arcade');
    main.querySelectorAll('[data-vc]').forEach((b) => {
      b.onclick = () => openVocabChallenge(b.dataset.vc);
    });
  }

  function openVocabChallenge(vcId) {
    const vc = (window.VOCAB_CHALLENGES || []).find((x) => x.id === vcId);
    if (!vc) return;
    SFX.click();
    const main = document.getElementById('mainView');
    main.innerHTML = `
      <div class="sec-head">
        <h2>${vc.icon} ${vc.title}</h2>
        <button class="btn btn-ghost" style="padding:6px 12px;font-size:0.82rem" id="backVocabBtn">← Άθλοι</button>
      </div>
      <section class="card">
        <p style="font-size:0.86rem;color:#cbd5e1;margin-top:0">Ρίξε μια γρήγορη ματιά στις 6 λέξεις — και μετά πάτα <strong>«Ξεκίνα το Κουίζ!»</strong> για +60🪙 &amp; +40 XP!</p>
        <div style="display:grid;gap:9px;margin-bottom:16px">
          ${vc.words.map((item) => `
            <div class="word-card">
              <div>
                <div class="word-title">${item.w}</div>
                <div class="word-def">${item.def}</div>
              </div>
              <span class="word-pts">+10 π.</span>
            </div>
          `).join('')}
        </div>
        <button class="btn btn-cyan" id="startVcQuizBtn" style="width:100%">🚀 Ξεκίνα το Κουίζ (${vc.words.length} ερωτήσεις)</button>
      </section>
    `;
    document.getElementById('backVocabBtn').onclick = () => renderVocabHub(main);
    document.getElementById('startVcQuizBtn').onclick = () => {
      // Pick distractors from OTHER challenges to avoid near-synonym collisions within same theme
      const otherDefs = (window.VOCAB_CHALLENGES || [])
        .filter((c) => c.id !== vc.id)
        .flatMap((c) => c.words);
      const qs = shuffle(vc.words).map((item, idx) => {
        const distractors = shuffle(otherDefs).slice(0, 3);
        const opts = shuffle([item, ...distractors]);
        return {
          id: `vc_${vc.id}_${idx}`,
          skill: 'vocab',
          subject: 'lang',
          group: 'A',
          q: `Τι σημαίνει η λέξη «${item.w}»;`,
          options: opts.map((o) => o.def),
          ans: opts.findIndex((o) => o.w === item.w),
          hint: 'Θυμήσου την κάρτα που μόλις διάβασες!',
          explain: `«${item.w}»: ${item.def}.`,
        };
      });
      launchQuiz({
        mode: 'vocab_challenge',
        vocabId: vc.id,
        title: vc.title,
        questions: qs,
        allowHelps: false,
      });
    };
  }

  function renderShop(main) {
    ensureDailyAndWeekly();
    const cats = [
      { id: 'avatar', label: '🧑‍🚀 Avatar' },
      { id: 'suit', label: '🛡️ Στολές' },
      { id: 'pet', label: '🐾 Pets' },
      { id: 'bg', label: '🌌 Εφέ/Φόντα' },
      { id: 'boost', label: '⚡ Ασπίδες' },
      { id: 'coupons', label: '🎁 Δώρα' },
    ];
    if (shopTab === 'coupons') {
      const coupons = state.coupons || [];
      const reqs = state.couponRequests || [];
      main.innerHTML = `
        <div class="sec-head">
          <h2>🎁 Κουπόνια Πραγματικών Δώρων</h2>
        </div>
        <div class="tabs">
          ${cats.map((c) => `
            <button class="tab-btn ${shopTab === c.id ? 'active' : ''}" data-tab="${c.id}">${c.label}</button>
          `).join('')}
        </div>
        <p style="font-size:0.84rem;color:#cbd5e1;margin-top:0">Εξαργύρωσε τα νομίσματά σου σε αληθινές ανταμοιβές — το αίτημα πάει κατευθείαν στον γονέα σου!</p>
        <div class="grid-3">
          ${coupons.map((cp) => `
            <div class="shop-item">
              <div class="shop-icon">${esc(cp.icon || '🎁')}</div>
              <div class="shop-name">${esc(cp.name)}</div>
              <div class="shop-price">${Number(cp.price) || 0} 🪙</div>
              <button class="btn btn-pink" data-redeem="${esc(cp.id)}">Εξαργύρωση</button>
            </div>
          `).join('')}
        </div>
        ${reqs.length > 0 ? `
          <section class="card" style="margin-top:14px">
            <h3 style="margin-top:0;font-size:0.96rem">📜 Τα αιτήματά μου</h3>
            ${reqs.slice().reverse().slice(0, 6).map((r) => `
              <div class="quest-row ${r.status === 'approved' ? 'done' : ''}">
                <span>${esc(r.icon || '🎁')}</span>
                <span class="quest-info">${esc(r.name)}</span>
                <span class="ac-badge">${r.status === 'approved' ? '✅ Εγκρίθηκε' : r.status === 'rejected' ? '↩️ Επιστροφή' : '⏳ Αναμονή'}</span>
              </div>
            `).join('')}
          </section>
        ` : ''}
      `;
      main.querySelectorAll('.tab-btn').forEach((b) => {
        b.onclick = () => { SFX.click(); shopTab = b.dataset.tab; renderShop(main); };
      });
      main.querySelectorAll('[data-redeem]').forEach((b) => {
        b.onclick = () => {
          const cp = coupons.find((x) => x.id === b.dataset.redeem);
          if (!cp) return;
          if (state.coins < cp.price) {
            SFX.wrong();
            showToast('Μάζεψε λίγα ακόμα νομίσματα 🪙!');
            return;
          }
          state.coins -= cp.price;
          state.couponRequests.push({
            id: `req_${Date.now()}`,
            name: cp.name,
            icon: cp.icon || '🎁',
            price: cp.price,
            date: todayStr(),
            status: 'pending',
          });
          SFX.buy();
          launchConfetti(60);
          saveState();
          updateHUD();
          showToast(cloudUser ? `🎁 Ζήτησες «${cp.name}»! Στάλθηκε στον γονέα!` : `⏳ Αποθηκεύτηκε τοπικά — συνδέσου (☁️) για να πάει στον γονέα!`);
          renderShop(main);
        };
      });
      return;
    }
    const items = DATA.shopItems.filter((i) => i.cat === shopTab);
    main.innerHTML = `
      <div class="sec-head">
        <h2>🛒 Neon Shop & Γκαράζ</h2>
      </div>
      <div class="tabs">
        ${cats.map((c) => `
          <button class="tab-btn ${shopTab === c.id ? 'active' : ''}" data-tab="${c.id}">${c.label}</button>
        `).join('')}
      </div>
      <div class="grid-3">
        ${items.map((item) => {
          const isOwned = !item.consumable && state.owned.includes(item.id);
          const isEq = !item.consumable && state.equipped[item.cat] === item.id;
          const iconCur = item.currency === 'gems' ? '💎' : '🪙';
          return `
            <div class="shop-item ${isEq ? 'equipped' : ''}">
              <div class="shop-icon">${item.icon}</div>
              <div class="shop-name">${item.name}</div>
              ${item.consumable
                ? `<div class="shop-price">Έχεις: ${state.shields} • ${item.price} ${iconCur}</div>
                   <button class="btn btn-cyan" data-buy="${item.id}">Αγορά +1</button>`
                : isEq
                ? `<span class="ac-badge" style="color:#a3e635;border-color:#a3e635">✅ Ενεργό</span>`
                : isOwned
                ? `<button class="btn btn-lime" data-eq="${item.id}">Εξοπλισμός</button>`
                : `<div class="shop-price">${item.price} ${iconCur}</div>
                   <button class="btn btn-cyan" data-buy="${item.id}">Αγορά</button>`
              }
            </div>
          `;
        }).join('')}
      </div>
    `;

    main.querySelectorAll('.tab-btn').forEach((b) => {
      b.onclick = () => {
        SFX.click();
        shopTab = b.dataset.tab;
        renderShop(main);
      };
    });

    main.querySelectorAll('[data-buy]').forEach((b) => {
      b.onclick = () => {
        const item = getItem(b.dataset.buy);
        const bal = item.currency === 'gems' ? state.gems : state.coins;
        if (bal < item.price) {
          SFX.wrong();
          showToast('Δεν φτάνουν ακόμα τα νομίσματα/διαμάντια! Παίξε μια πίστα 💪');
          return;
        }
        if (item.currency === 'gems') state.gems -= item.price;
        else state.coins -= item.price;

        if (item.consumable) {
          state.shields += 1;
          showToast('🛡️ Πήρες +1 Ασπίδα Streak!');
        } else {
          state.owned.push(item.id);
          state.equipped[item.cat] = item.id;
          state.boughtCount += 1;
          showToast(`✨ Ξεκλείδωσες: ${item.name}!`);
        }
        SFX.buy();
        launchConfetti(45);
        saveState();
        checkBadges();
        updateHUD();
        renderShop(main);
      };
    });

    main.querySelectorAll('[data-eq]').forEach((b) => {
      b.onclick = () => {
        const item = getItem(b.dataset.eq);
        state.equipped[item.cat] = item.id;
        SFX.click();
        saveState();
        updateHUD();
        renderShop(main);
        showToast(`Ενεργοποιήθηκε: ${item.name}`);
      };
    });
  }

  function renderTrophies(main) {
    main.innerHTML = `
      <div class="sec-head">
        <h2>🏆 Τρόπαια & Badges (${state.badges.length}/${DATA.badges.length})</h2>
      </div>
      <div class="grid-2">
        ${DATA.badges.map((b) => {
          const got = state.badges.includes(b.id);
          return `
            <div class="badge-card ${got ? 'earned' : 'locked'}">
              <div class="badge-icon">${got ? b.icon : '🔒'}</div>
              <div>
                <div class="badge-name">${b.name}</div>
                <div class="badge-desc">${b.desc}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderProgress(main) {
    ensureDailyAndWeekly();
    const totalAns = Object.values(state.skillStats).reduce((s, x) => s + x.total, 0);
    const totalOk = Object.values(state.skillStats).reduce((s, x) => s + x.ok, 0);
    const acc = totalAns > 0 ? Math.round((totalOk / totalAns) * 100) : 0;

    // Weekly robot league
    const dayIdx = window.EXTRAS ? window.EXTRAS.getDayOfWeekIndex() : 1;
    const rivals = (window.EXTRAS ? window.EXTRAS.leagueRivals : []).map((r) => ({
      name: r.name,
      icon: r.icon,
      xp: r.ratePerDay * dayIdx,
      me: false,
    }));
    const league = [
      ...rivals,
      { name: `${state.playerName} (Εσύ)`, icon: (getItem(state.equipped.avatar) || { icon: '⚽' }).icon, xp: state.weeklyXp.xp || 0, me: true },
    ].sort((a, b) => b.xp - a.xp);

    // find strongest & next-to-level-up skill
    let strongest = null;
    let focusSkill = null;
    for (const [skill, st] of Object.entries(state.skillStats)) {
      if (st.total >= 1) {
        const p = Math.round((st.ok / st.total) * 100);
        if (!strongest || p > strongest.p) strongest = { skill, p };
        if (!focusSkill || p < focusSkill.p) focusSkill = { skill, p };
      }
    }

    main.innerHTML = `
      <div class="sec-head">
        <h2>📊 Η Πρόοδός μου</h2>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-val">${state.sessionsCompleted}</div><div class="kpi-lbl">Αποστολές</div></div>
        <div class="kpi"><div class="kpi-val">${acc}%</div><div class="kpi-lbl">Ευστοχία</div></div>
        <div class="kpi"><div class="kpi-val">x${state.bestCombo}</div><div class="kpi-lbl">Καλ. Combo</div></div>
        <div class="kpi"><div class="kpi-val">${(state.masteredTheory || []).length}/${(window.THEORY_CARDS || []).length}</div><div class="kpi-lbl">Μυστικά ⚡</div></div>
      </div>

      <section class="card">
        <h3 style="margin-top:0">💪 Οι Δυνάμεις μου ανά Ενότητα</h3>
        ${strongest ? `<p style="font-size:0.86rem;color:#a3e635;margin-top:0">🔥 Δυνατό σου σημείο: <strong>${DATA.skillLabels[strongest.skill]}</strong> (${strongest.p}%)</p>` : ''}
        ${focusSkill && focusSkill.p < 75 ? `<p style="font-size:0.86rem;color:#fde68a;margin-top:0">⚡ Επόμενος στόχος: <strong>${DATA.skillLabels[focusSkill.skill]}</strong> — πάμε μια πίστα ή Pit Stop!</p>` : ''}
        ${Object.entries(DATA.skillLabels).map(([key, label]) => {
          const st = state.skillStats[key] || { ok: 0, total: 0 };
          const p = st.total > 0 ? Math.round((st.ok / st.total) * 100) : 0;
          return `
            <div class="skill-row">
              <div class="skill-meta">
                <span>${label}</span>
                <span>${st.total > 0 ? `${st.ok}/${st.total} (${p}%)` : '—'}</span>
              </div>
              <div class="bar"><div class="bar-fill ${p >= 75 ? 'lime' : p >= 50 ? 'amber' : ''}" style="width:${p}%"></div></div>
            </div>
          `;
        }).join('')}
      </section>

      <section class="card" style="border-color:rgba(251,191,36,0.45)">
        <h3 style="margin-top:0">🏆 Εβδομαδιαίο Πρωτάθλημα (Ρομποτική Λίγκα)</h3>
        ${league.map((row, i) => `
          <div class="league-row ${row.me ? 'me' : ''}">
            <span class="league-pos">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</span>
            <span style="font-size:1.2rem">${row.icon}</span>
            <span style="flex:1">${esc(row.name)}</span>
            <span style="color:#fde68a">${row.xp} XP</span>
          </div>
        `).join('')}
      </section>

      <section class="card" style="text-align:center">
        <div style="font-size:0.86rem;color:#cbd5e1;margin-bottom:10px">
          ${state.lastExamScore !== null ? `Τελευταία Προσομοίωση: <strong class="neon-cyan">${state.lastExamScore} / 100</strong>` : 'Δεν έχεις κάνει ακόμα Πλήρη Προσομοίωση.'}
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">
          <button class="btn btn-cyan" onclick="window.openAuthModal()">${cloudUser ? '☁️ Συγχρονισμός Cloud' : '☁️ Σύνδεση Λογαριασμού'}</button>
          <a href="manual.html" class="btn btn-ghost" style="text-decoration:none">📖 Οδηγός Χρήσης</a>
        </div>
      </section>
    `;
  }

  // ================= QUIZ & GAME MODES =================

  function startDailyMission() {
    SFX.click();
    const qs = shuffle(DATA.questions).slice(0, 8);
    launchQuiz({
      mode: 'mission',
      title: '🚀 Ημερήσια Αποστολή',
      questions: qs,
      allowHelps: true,
      trackId: null,
    });
  }

  function startTrack(trackId) {
    const track = DATA.tracks.find((t) => t.id === trackId);
    if (!track) return;
    let pool = track.skill === 'mixed'
      ? DATA.questions
      : DATA.questions.filter((q) => q.skill === track.skill);
    if (pool.length < track.count) {
      pool = pool.concat(shuffle(DATA.questions.filter((q) => !pool.includes(q))));
    }
    const qs = shuffle(pool).slice(0, track.count);
    launchQuiz({
      mode: 'track',
      title: track.title,
      questions: qs,
      allowHelps: true,
      trackId: track.id,
    });
  }

  function startRevengeMission() {
    if (state.revengeIds.length === 0) {
      showToast('🎉 Δεν έχεις λάθη για Ρεβάνς!');
      return;
    }
    SFX.click();
    const qs = state.revengeIds
      .map((id) => DATA.questions.find((q) => q.id === id))
      .filter(Boolean)
      .slice(0, 10);
    launchQuiz({
      mode: 'revenge',
      title: '🔁 Αποστολή «Ρεβάνς»',
      questions: qs,
      allowHelps: true,
    });
  }

  function openExamPicker() {
    SFX.click();
    openModal(`
      <h3 style="margin-top:0;color:#22d3ee">🎓 Διάλεξε Σετ Προσομοίωσης</h3>
      <p style="font-size:0.84rem;color:#cbd5e1;margin-top:0">40 ερωτήσεις • 150 λεπτά • Άριστα 100 (Ομάδα Α' 2μ. &amp; Β' 3μ.)</p>
      <div style="display:grid;gap:8px;margin-bottom:12px">
        <button class="btn btn-cyan" id="exSet1">📘 Σετ 1: Focus 2026 &amp; Δεξιότητες</button>
        <button class="btn btn-pink" id="exSet2">📙 Σετ 2: Focus 2025 &amp; Επίσημα</button>
        <button class="btn btn-lime" id="exSet3">🎲 Σετ 3: Πλήρες Τυχαίο Μίγμα</button>
      </div>
      <button class="btn btn-ghost" onclick="window.closeModal()">Κλείσιμο</button>
    `);
    document.getElementById('exSet1').onclick = () => { closeModal(); startExamSim('Σετ 1 (2026)', 'b26_'); };
    document.getElementById('exSet2').onclick = () => { closeModal(); startExamSim('Σετ 2 (2025)', 'b25_'); };
    document.getElementById('exSet3').onclick = () => { closeModal(); startExamSim('Σετ 3 (Μίγμα)', null); };
  }

  window.openInfiniteAiPicker = function () {
    SFX.click();
    openModal(`
      <div style="text-align:left">
        <h3 style="margin:0 0 6px;text-align:center;color:#e9d5ff">✨ Άπειρη Ερώτηση (Gemini AI)</h3>
        <p style="font-size:0.84rem;color:#cbd5e1;text-align:center;margin:0 0 12px">
          Διάλεξε θέμα &amp; δυσκολία — ο AI φτιάχνει μια ολοκαίνουργια ερώτηση μόνο για σένα!
        </p>
        <label class="skill-meta" for="aiTopic">Θέμα</label>
        <select class="input" id="aiTopic" style="margin-bottom:10px">
          <option value="mixed">🎲 Μικτό (Γλώσσα &amp; Μαθηματικά)</option>
          <option value="math">📐 Μαθηματικά (γενικά)</option>
          <option value="lang">📖 Νεοελληνική Γλώσσα (γενικά)</option>
          <option value="fractions">🍕 Κλάσματα &amp; Δεκαδικοί</option>
          <option value="percents">⚡ Ποσοστά &amp; Αναλογίες</option>
          <option value="geometry">📐 Γεωμετρία</option>
          <option value="problems">🧠 Λογικά Προβλήματα / ΕΚΠ / Μ.Ο.</option>
          <option value="vocab">🔤 Λεξιλόγιο &amp; Οικογένειες</option>
          <option value="grammar">🧩 Γραμματική &amp; Συντακτικό</option>
          <option value="reading">📖 Σύντομη Κατανόηση / Σχήματα Λόγου</option>
        </select>
        <label class="skill-meta" for="aiGroup">Δυσκολία</label>
        <select class="input" id="aiGroup" style="margin-bottom:14px">
          <option value="A">Ομάδα Α' (4 επιλογές — 2 μονάδες)</option>
          <option value="B">Ομάδα Β' (5 επιλογές — 3 μονάδες, πιο δύσκολη!)</option>
        </select>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">
          <button class="btn btn-pink" id="aiGenGoBtn">✨ Δημιούργησε Ερώτηση!</button>
          <button class="btn btn-ghost" onclick="window.closeModal()">Κλείσιμο</button>
        </div>
      </div>
    `);
    document.getElementById('aiGenGoBtn').onclick = () => {
      const topic = document.getElementById('aiTopic').value;
      const group = document.getElementById('aiGroup').value;
      closeModal();
      startInfiniteAIQuestion(topic, group);
    };
  };

  async function startInfiniteAIQuestion(topic = 'mixed', group = 'A') {
    if (aiGenAbort) aiGenAbort.abort();
    const mySeq = ++aiGenSeq;
    const ctrl = new AbortController();
    aiGenAbort = ctrl;
    const main = document.getElementById('mainView');
    main.innerHTML = `
      <section class="card" style="text-align:center;padding:34px 18px">
        <div style="font-size:2.8rem;margin-bottom:8px">🤖✨</div>
        <h3 style="margin:0 0 6px" class="neon-cyan">Ο ROBO-TURBO φτιάχνει νέα ερώτηση...</h3>
        <p style="color:#94a3b8;font-size:0.88rem;margin:0">Περίμενε 2–4 δευτερόλεπτα!</p>
      </section>
    `;
    try {
      const hdrs = { 'Content-Type': 'application/json' };
      if (window.CLOUD && window.CLOUD.getIdToken) {
        const tok = await window.CLOUD.getIdToken();
        if (tok) hdrs.Authorization = `Bearer ${tok}`;
      }
      const res = await fetch('/.netlify/functions/generate-question', {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({ topic, group }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (mySeq !== aiGenSeq) return; // User navigated away
      if (!res.ok || !data.question) {
        throw new Error(data.error || 'Δεν ήταν δυνατή η δημιουργία ερώτησης.');
      }
      aiGenAbort = null;
      launchQuiz({
        mode: 'infinite_ai',
        aiTopic: topic,
        aiGroup: group,
        title: '✨ Άπειρη Ερώτηση (AI)',
        questions: [data.question],
        allowHelps: true,
      });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (mySeq !== aiGenSeq) return;
      aiGenAbort = null;
      main.innerHTML = `
        <section class="card" style="text-align:center;padding:24px 16px">
          <div style="font-size:2.4rem">📡</div>
          <h3 style="margin:6px 0">Δεν μπόρεσα να φτιάξω ερώτηση</h3>
          <p style="color:#fb7185;font-size:0.88rem">${esc(err.message)}</p>
          <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap">
            <button class="btn btn-pink" id="aiRetryBtn">🔄 Ξαναδοκίμασε</button>
            <button class="btn btn-ghost" id="aiBackBtn">← Arcade</button>
          </div>
        </section>
      `;
      document.getElementById('aiRetryBtn').onclick = () => startInfiniteAIQuestion(topic, group);
      document.getElementById('aiBackBtn').onclick = () => navigate('arcade');
    }
  }

  function startDiagnostic() {
    SFX.click();
    const skills = Object.keys(DATA.skillLabels);
    const qs = [];
    // Include 1 REAL reading comprehension passage (2 questions) instead of only figurative language!
    const passageKeys = Object.keys(DATA.passages);
    const chosenPassage = pickRandom(passageKeys);
    skills.forEach((sk) => {
      if (sk === 'reading') {
        const pQs = DATA.questions.filter((q) => q.skill === 'reading' && q.passageId === chosenPassage);
        qs.push(...pQs.slice(0, 2));
      } else {
        const pool = shuffle(DATA.questions.filter((q) => q.skill === sk && !q.passageId));
        qs.push(...pool.slice(0, 2));
      }
    });
    launchQuiz({
      mode: 'diagnostic',
      title: '🩺 Διαγνωστικό Εκκίνησης',
      questions: qs,
      allowHelps: false,
      diagBySkill: {},
    });
  }

  // --- Friend Battle (Shareable Link / Code — zero personal data!) ---
  function encodeBattle(payload) {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeBattle(code) {
    try {
      const b64 = String(code || '').trim().replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!data || !Array.isArray(data.ids) || data.ids.length < 1 || data.ids.length > 20) return null;
      return {
        n: String(data.n || 'Φίλος').slice(0, 24),
        ids: data.ids.filter((id) => DATA.questions.some((q) => q.id === id)),
        s: Number(data.s) || 0,
        t: Number(data.t) || 0,
      };
    } catch {
      return null;
    }
  }

  function startFriendBattle(challenger = null) {
    SFX.click();
    let qs;
    if (challenger && challenger.ids.length > 0) {
      qs = challenger.ids.map((id) => DATA.questions.find((q) => q.id === id)).filter(Boolean);
    } else {
      const lang5 = shuffle(DATA.questions.filter((q) => q.subject === 'lang' && !q.passageId)).slice(0, 5);
      const math5 = shuffle(DATA.questions.filter((q) => q.subject === 'math' && !q.passageId)).slice(0, 5);
      qs = shuffle([...lang5, ...math5]);
    }
    launchQuiz({
      mode: 'friend_battle',
      title: challenger ? `⚔️ Κόντρα με ${challenger.n}` : '⚔️ Κόντρα με Φίλο',
      questions: qs,
      allowHelps: false,
      challenger,
    });
  }

  function openFriendBattleModal() {
    SFX.click();
    openModal(`
      <div>
        <div style="font-size:2.4rem">⚔️</div>
        <h3 style="margin:6px 0;color:#22d3ee">Κόντρα με Φίλο!</h3>
        <p style="font-size:0.84rem;color:#cbd5e1;margin:0 0 14px">
          Παίζετε τις <strong>ίδιες 10 ερωτήσεις</strong> (5 Γλώσσα + 5 Μαθηματικά) χωρίς να μοιράζεστε email ή προσωπικά στοιχεία!
        </p>
        <div style="display:grid;gap:8px;margin-bottom:14px">
          <button class="btn btn-cyan" id="fbNewBtn">🚀 Φτιάξε Νέα Πρόκληση (10 ερ.)</button>
        </div>
        <div style="text-align:left;border-top:1px solid rgba(148,163,184,0.2);padding-top:12px">
          <label class="skill-meta" for="fbCodeIn">🔑 Έχεις κωδικό ή link από φίλο;</label>
          <div style="display:flex;gap:6px">
            <input class="input" id="fbCodeIn" placeholder="Κάνε paste τον κωδικό..." />
            <button class="btn btn-lime" id="fbJoinBtn">Πάμε!</button>
          </div>
        </div>
        <div style="margin-top:12px">
          <button class="btn btn-ghost" onclick="window.closeModal()">Κλείσιμο</button>
        </div>
      </div>
    `);
    document.getElementById('fbNewBtn').onclick = () => { closeModal(); startFriendBattle(null); };
    document.getElementById('fbJoinBtn').onclick = () => {
      let raw = document.getElementById('fbCodeIn').value.trim();
      if (raw.includes('battle=')) {
        raw = raw.split('battle=')[1].split('&')[0];
      }
      const ch = decodeBattle(raw);
      if (!ch || ch.ids.length === 0) {
        showToast('⚠️ Μη έγκυρος κωδικός πρόκλησης!');
        return;
      }
      closeModal();
      startFriendBattle(ch);
    };
  }

  function startFamilyDuel() {
    SFX.click();
    const qs = shuffle(DATA.questions.filter((q) => !q.passageId)).slice(0, 10);
    launchQuiz({
      mode: 'duel',
      title: `👨‍👦 Γονέας vs ${state.playerName}`,
      questions: qs,
      allowHelps: false,
      kidScore: 0,
      parentScore: 0,
    });
  }

  function startExamSim(label = 'Σετ Προσομοίωσης', priorityPrefix = null) {
    SFX.click();
    const sortByPriority = (arr) => {
      if (!priorityPrefix) return shuffle(arr);
      const pri = shuffle(arr.filter((q) => q.id && q.id.startsWith(priorityPrefix)));
      const rest = shuffle(arr.filter((q) => !q.id || !q.id.startsWith(priorityPrefix)));
      return [...pri, ...rest];
    };
    const langA = sortByPriority(DATA.questions.filter((q) => q.subject === 'lang' && q.group === 'A'));
    const langB = sortByPriority(DATA.questions.filter((q) => q.subject === 'lang' && q.group === 'B'));
    const mathA = sortByPriority(DATA.questions.filter((q) => q.subject === 'math' && q.group === 'A'));
    const mathB = sortByPriority(DATA.questions.filter((q) => q.subject === 'math' && q.group === 'B'));

    const fillTo = (arr, need) => {
      const out = arr.slice(0, need);
      let i = 0;
      while (out.length < need && arr.length > 0) {
        out.push(arr[i % arr.length]);
        i++;
      }
      return out;
    };

    const qs = [
      ...fillTo(langA, 10),
      ...fillTo(langB, 10),
      ...fillTo(mathA, 10),
      ...fillTo(mathB, 10),
    ];

    launchQuiz({
      mode: 'exam',
      examLabel: label,
      title: `🎓 ${label}`,
      questions: qs,
      allowHelps: false,
      timeLimit: 150 * 60, // 150 minutes
      examScore: 0,
    });
  }

  function startSpeedRace() {
    SFX.click();
    const qs = shuffle(DATA.questions.filter((q) => !q.passageId));
    launchQuiz({
      mode: 'speed',
      title: '⏱️ Αγώνας Ταχύτητας (60")',
      questions: qs,
      allowHelps: false,
      timeLimit: 60,
    });
  }

  function startBossFight() {
    SFX.click();
    const qs = shuffle(DATA.questions.filter((q) => !q.passageId));
    launchQuiz({
      mode: 'boss',
      title: '👾 Boss Fight: Robo-Rex',
      questions: qs,
      allowHelps: true,
      bossHp: 6,
      bossMaxHp: 6,
      playerHp: 3,
      playerMaxHp: 3,
    });
  }

  function startWordBattle() {
    SFX.click();
    const pairs = shuffle(DATA.wordBattlePairs).slice(0, 8).map((p, i) => ({
      id: `wb_${i}`,
      skill: 'vocab',
      subject: 'lang',
      group: 'A',
      q: p.mode === 'syn'
        ? `Ποιο είναι το ΣΥΝΩΝΥΜΟ της λέξης «${p.word}»;`
        : `Ποιο είναι το ΑΝΤΩΝΥΜΟ (αντίθετο) της λέξης «${p.word}»;`,
      options: p.options,
      ans: p.ans,
      hint: p.mode === 'syn' ? 'Ψάξε λέξη με ΙΔΙΑ σημασία!' : 'Ψάξε λέξη με ΑΝΤΙΘΕΤΗ σημασία!',
      explain: `Η σωστή απάντηση είναι «${p.options[p.ans]}».`,
    }));
    launchQuiz({
      mode: 'words',
      title: '🔤 Μάχη Λέξεων',
      questions: pairs,
      allowHelps: false,
      timeLimit: 90,
    });
  }

  function startDailyRiddle() {
    SFX.click();
    const idx = new Date().getDate() % DATA.dailyRiddles.length;
    const r = DATA.dailyRiddles[idx];
    launchQuiz({
      mode: 'riddle',
      title: '🧠 Γρίφος της Ημέρας',
      questions: [{ ...r, id: 'riddle_today', skill: 'problems', subject: 'math', group: 'B' }],
      allowHelps: true,
    });
  }

  function launchQuiz(cfg) {
    clearTimer();
    activeQuiz = {
      ...cfg,
      idx: 0,
      answeredCount: 0,
      correct: 0,
      combo: 0,
      answered: false,
      eliminated: [],
      hintShown: false,
      helps5050: cfg.allowHelps ? 2 : 0,
      helpsHint: cfg.allowHelps ? 3 : 0,
      timeLeft: cfg.timeLimit || null,
      endsAt: cfg.timeLimit ? Date.now() + cfg.timeLimit * 1000 : null,
      examScore: 0,
      examAnswers: {},
      startedAt: Date.now(),
      qShownAt: Date.now(),
    };

    if (activeQuiz.endsAt !== null) {
      timerHandle = setInterval(() => {
        if (!activeQuiz || !activeQuiz.endsAt) return clearTimer();
        activeQuiz.timeLeft = Math.max(0, Math.round((activeQuiz.endsAt - Date.now()) / 1000));
        const tEl = document.getElementById('quizTimer');
        if (tEl) {
          tEl.textContent = formatTime(activeQuiz.timeLeft);
          tEl.classList.toggle('danger', activeQuiz.timeLeft <= 15);
        }
        if (activeQuiz.timeLeft <= 0) {
          clearTimer();
          finishQuiz();
        }
      }, 500);
    }

    renderQuizQuestion();
  }

  function formatTime(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `⏱️ ${m}:${String(r).padStart(2, '0')}`;
  }

  function renderQuizQuestion() {
    const qz = activeQuiz;
    const main = document.getElementById('mainView');
    if (qz.idx >= qz.questions.length) {
      return finishQuiz();
    }

    const q = qz.questions[qz.idx];
    qz.qShownAt = Date.now();
    const passage = q.passageId ? DATA.passages[q.passageId] : null;
    const letters = ['Α', 'Β', 'Γ', 'Δ', 'Ε'];
    const progPct = Math.round(((qz.idx) / qz.questions.length) * 100);

    main.innerHTML = `
      <div class="card">
        <div class="quiz-header">
          <button class="btn btn-ghost" id="exitQuizBtn" style="padding:6px 12px;font-size:0.82rem">← Έξοδος</button>
          <span class="quiz-chip">${qz.mode === 'speed' ? `Σκορ: ${qz.correct}` : `${qz.idx + 1} / ${qz.questions.length}`}</span>
          ${qz.timeLeft !== null ? `<span class="quiz-chip timer" id="quizTimer">${formatTime(qz.timeLeft)}</span>` : ''}
          ${qz.combo >= 3
            ? `<span class="fever-pill">🔥 TURBO FEVER x2!</span>`
            : qz.combo === 2
            ? `<span class="quiz-chip" style="color:#a3e635;border-color:#a3e635">⚡ x2</span>`
            : ''}
          ${qz.mode === 'exam' ? `<span class="quiz-chip" style="color:#fde68a">Ομάδα ${q.group}' (${q.group === 'A' ? '2μ.' : '3μ.'})</span>` : ''}
        </div>

        <div class="race-track-bar">
          <div class="bar"><div class="bar-fill lime" style="width:${qz.mode === 'speed' ? 100 : progPct}%"></div></div>
          <span class="race-car-pin" style="left:${qz.mode === 'speed' ? 50 : Math.max(4, Math.min(96, progPct))}%">
            ${(window.EXTRAS ? window.EXTRAS.getCarEvo(getLevel(state.xp).lv).icon : '🏎️')}
          </span>
        </div>

        ${qz.mode === 'exam' ? `
          <div class="exam-palette">
            ${qz.questions.map((_, i) => `
              <button class="ep-dot ${i === qz.idx ? 'current' : ''} ${qz.examAnswers[i] !== undefined ? 'answered' : ''}" data-jump="${i}">${i + 1}</button>
            `).join('')}
          </div>
        ` : ''}

        ${qz.mode === 'duel' ? `
          <div class="vs-banner">
            <div class="fighter">
              <div class="f-icon">${(getItem(state.equipped.avatar) || { icon: '⚽' }).icon}</div>
              <div class="f-name">${esc(state.playerName)}: <strong>${qz.kidScore}</strong></div>
            </div>
            <div class="vs-text">VS</div>
            <div class="fighter">
              <div class="f-icon">👨‍👩‍👦</div>
              <div class="f-name">Γονέας: <strong>${qz.parentScore}</strong></div>
            </div>
          </div>
          <div class="vs-turn-chip ${qz.idx % 2 === 0 ? 'kid' : 'parent'}">
            ${qz.idx % 2 === 0 ? `⚽ Σειρά σου, ${esc(state.playerName)}!` : '👨‍👩‍👦 Σειρά σου, Γονέα!'}
          </div>
        ` : ''}

        ${qz.mode === 'boss' ? `
          <div class="boss-arena">
            <div class="fighter">
              <div class="f-icon">${(getItem(state.equipped.avatar) || { icon: '⚽' }).icon}</div>
              <div class="f-name">${esc(state.playerName)}</div>
              <div class="bar"><div class="bar-fill lime" style="width:${(qz.playerHp / qz.playerMaxHp) * 100}%"></div></div>
            </div>
            <div class="vs-text">VS</div>
            <div class="fighter">
              <div class="f-icon">👾</div>
              <div class="f-name">ROBO-REX (${qz.bossHp}/${qz.bossMaxHp})</div>
              <div class="bar"><div class="bar-fill hp" style="width:${(qz.bossHp / qz.bossMaxHp) * 100}%"></div></div>
            </div>
          </div>
        ` : ''}

        ${passage ? `
          <div class="passage-box">
            <div class="p-title">📖 ${esc(passage.title)}</div>
            ${passage.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
          </div>
        ` : ''}

        <p class="q-prompt">${esc(q.q)}</p>

        <div class="choices" id="choicesBox">
          ${q.options.map((opt, idx) => `
            <button class="choice-btn ${qz.mode === 'exam' && qz.examAnswers[qz.idx] === idx ? 'selected-exam' : ''}" data-idx="${idx}">
              <span class="choice-letter">${letters[idx]}</span>
              <span>${esc(opt)}</span>
            </button>
          `).join('')}
        </div>

        ${qz.mode === 'exam' ? `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-top:14px">
            <button class="btn btn-ghost" id="examPrevBtn" ${qz.idx === 0 ? 'disabled' : ''}>← Προηγούμενη</button>
            <button class="btn btn-cyan" id="examNextBtn" ${qz.idx >= qz.questions.length - 1 ? 'disabled' : ''}>Επόμενη →</button>
            <button class="btn btn-pink" id="examSubmitBtn">📝 Υποβολή (${Object.keys(qz.examAnswers).length}/${qz.questions.length})</button>
          </div>
        ` : ''}

        ${qz.allowHelps ? `
          <div class="powerups">
            <button class="btn btn-ghost" id="btn5050" ${qz.helps5050 <= 0 ? 'disabled' : ''}>
              ✂️ 50/50 (${qz.helps5050})
            </button>
            <button class="btn btn-ghost" id="btnHint" ${qz.helpsHint <= 0 ? 'disabled' : ''}>
              💡 Tip από ROBO-TURBO (${qz.helpsHint})
            </button>
          </div>
        ` : ''}

        <div id="hintArea"></div>
        <div id="explainArea"></div>
      </div>
    `;

    document.getElementById('exitQuizBtn').onclick = () => navigate('home');

    if (qz.mode === 'exam') {
      main.querySelectorAll('[data-jump]').forEach((b) => {
        b.onclick = () => {
          qz.idx = Number(b.dataset.jump);
          renderQuizQuestion();
        };
      });
      const prevBtn = document.getElementById('examPrevBtn');
      const nextBtn = document.getElementById('examNextBtn');
      const subBtn = document.getElementById('examSubmitBtn');
      if (prevBtn) prevBtn.onclick = () => { if (qz.idx > 0) { qz.idx -= 1; renderQuizQuestion(); } };
      if (nextBtn) nextBtn.onclick = () => { if (qz.idx < qz.questions.length - 1) { qz.idx += 1; renderQuizQuestion(); } };
      if (subBtn) subBtn.onclick = () => {
        const unanswered = qz.questions.length - Object.keys(qz.examAnswers).length;
        if (unanswered > 0 && !confirm(`Έχεις ${unanswered} αναπάντητες ερωτήσεις. Θέλεις να υποβάλεις το διαγώνισμα;`)) return;
        finishQuiz();
      };
    }

    if (qz.allowHelps) {
      document.getElementById('btn5050').onclick = () => {
        if (qz.answered || qz.helps5050 <= 0) return;
        const allBtns = [...main.querySelectorAll('.choice-btn')];
        const activeWrongs = q.options
          .map((_, i) => i)
          .filter((i) => i !== q.ans && !allBtns[i].classList.contains('eliminated'));
        if (activeWrongs.length <= 1) return;
        SFX.click();
        qz.helps5050 -= 1;
        const toDrop = shuffle(activeWrongs).slice(0, activeWrongs.length - 1);
        toDrop.forEach((i) => {
          if (allBtns[i]) allBtns[i].classList.add('eliminated');
        });
        document.getElementById('btn5050').textContent = `✂️ 50/50 (${qz.helps5050})`;
        document.getElementById('btn5050').disabled = true;
      };

      document.getElementById('btnHint').onclick = () => {
        if (qz.answered || qz.helpsHint <= 0) return;
        SFX.click();
        qz.helpsHint -= 1;
        document.getElementById('hintArea').innerHTML = `<div class="hint-box">🤖 <strong>ROBO-TURBO Tip:</strong> ${esc(q.hint || 'Διάβασε προσεκτικά τι ζητάει η ερώτηση!')}</div>`;
        document.getElementById('btnHint').textContent = `💡 Tip από ROBO-TURBO (${qz.helpsHint})`;
        if (qz.helpsHint <= 0) document.getElementById('btnHint').disabled = true;
      };
    }

    main.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.onclick = () => handleAnswer(Number(btn.dataset.idx));
    });
  }

  function handleAnswer(choiceIdx) {
    const qz = activeQuiz;
    if (!qz) return;
    // True Exam Mode: store answer silently, no instant reveal — allow changing freely until submit!
    if (qz.mode === 'exam') {
      SFX.click();
      qz.examAnswers[qz.idx] = choiceIdx;
      if (qz.idx < qz.questions.length - 1) {
        qz.idx += 1;
      }
      renderQuizQuestion();
      return;
    }
    if (qz.answered) return;
    qz.answered = true;

    const q = qz.questions[qz.idx];
    const ok = choiceIdx === q.ans;
    const elapsedSec = qz.qShownAt ? Math.max(1, Math.round((Date.now() - qz.qShownAt) / 1000)) : 0;
    qz.answeredCount += 1;
    const btns = document.querySelectorAll('.choice-btn');
    btns.forEach((b) => (b.disabled = true));
    if (btns[q.ans]) btns[q.ans].classList.add('correct');
    if (!ok && btns[choiceIdx]) btns[choiceIdx].classList.add('wrong');

    // Exclude parent turns in VS mode and Speed mode from child's Coach stats
    const isParentTurn = qz.mode === 'duel' && qz.idx % 2 === 1;
    if (!isParentTurn && qz.mode !== 'speed') {
      recordSkill(q.skill, ok, elapsedSec);
    }

    if (qz.mode === 'diagnostic') {
      if (!qz.diagBySkill[q.skill]) qz.diagBySkill[q.skill] = { ok: 0, total: 0 };
      qz.diagBySkill[q.skill].total += 1;
      if (ok) qz.diagBySkill[q.skill].ok += 1;
    }

    if (qz.mode === 'duel') {
      if (ok) {
        if (qz.idx % 2 === 0) qz.kidScore += 1;
        else qz.parentScore += 1;
        SFX.correct(2);
      } else {
        SFX.wrong();
      }
    } else if (ok) {
      qz.correct += 1;
      qz.combo += 1;
      if (qz.combo > state.bestCombo) state.bestCombo = qz.combo;
      if (q.subject === 'math') bumpQuest('math5', 1);
      if (qz.combo >= 3) {
        document.body.classList.add('turbo-fever');
        qz.feverHits = (qz.feverHits || 0) + 1;
      }
      if (qz.mode === 'exam') qz.examScore += q.group === 'A' ? 2 : 3;
      if (qz.mode === 'boss') {
        qz.bossHp -= 1;
        SFX.hit();
      } else {
        SFX.correct(qz.combo);
      }
      setRobotMsg(pickRandom(DATA.robotQuips.correct));

      // if solved in revenge, remove from revenge queue
      if (qz.mode === 'revenge') {
        state.revengeIds = state.revengeIds.filter((id) => id !== q.id);
        state.revengeWins += 1;
      }
    } else {
      qz.combo = 0;
      document.body.classList.remove('turbo-fever');
      if (qz.mode === 'boss') qz.playerHp -= 1;
      SFX.wrong();
      if (elapsedSec > 0 && elapsedSec <= 5 && qz.mode !== 'speed') {
        setRobotMsg('Πάτησες πολύ γρήγορα! Διάβασε λίγο πιο ήρεμα την επόμενη — έχεις χρόνο! 🔧');
      } else {
        setRobotMsg(pickRandom(DATA.robotQuips.wrong));
      }

      // Only add resolvable DATA.questions IDs to revenge queue
      const isStaticQ = DATA.questions.some((x) => x.id === q.id);
      if (isStaticQ && !state.revengeIds.includes(q.id)) {
        state.revengeIds.push(q.id);
      }
    }

    saveState();

    // Speed race auto-advances fast (guard exact quiz instance)
    if (qz.mode === 'speed') {
      setTimeout(() => {
        if (activeQuiz !== qz) return;
        qz.answered = false;
        qz.idx += 1;
        renderQuizQuestion();
      }, 420);
      return;
    }

    // Check boss fight end
    const bossEnded = qz.mode === 'boss' && (qz.bossHp <= 0 || qz.playerHp <= 0);

    const theoryCard = findTheoryCardForQuestion(q);

    document.getElementById('explainArea').innerHTML = `
      <div class="explain-box ${ok ? 'good' : 'bad'}">
        <div style="font-weight:900;margin-bottom:4px;color:${ok ? '#34d399' : '#fb7185'}">
          ${ok ? '✅ Σωστό! Μπράβο!' : '❌ Λάθος — καλή προσπάθεια!'}
        </div>
        <div>${esc(q.explain || '')}</div>
        <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px">
          ${qz.mode === 'infinite_ai'
            ? `<button class="btn btn-pink" id="nextAiBtn">✨ Άλλη Άπειρη Ερώτηση!</button>
               <button class="btn btn-cyan" id="nextQBtn">🏁 Τέλος</button>`
            : `<button class="btn btn-cyan" id="nextQBtn">
                ${bossEnded || qz.idx + 1 >= qz.questions.length ? '🏁 Δες Αποτελέσματα' : 'Επόμενη →'}
               </button>`}
          ${theoryCard ? `<button class="btn btn-ghost" onclick="window.openTheoryModal('${theoryCard.id}')">⚡ Δες το Μυστικό</button>` : ''}
        </div>
      </div>
    `;

    const nextAiBtn = document.getElementById('nextAiBtn');
    if (nextAiBtn) {
      nextAiBtn.onclick = () => {
        if (ok) addRewards({ xp: 24, coins: 22, gems: 0 });
        recordPlayToday();
        startInfiniteAIQuestion(qz.aiTopic || 'mixed', qz.aiGroup || 'A');
      };
    }

    document.getElementById('nextQBtn').onclick = () => {
      SFX.click();
      if (bossEnded) return finishQuiz();
      qz.answered = false;
      qz.idx += 1;
      renderQuizQuestion();
    };
  }

  function finishQuiz() {
    clearTimer();
    document.body.classList.remove('turbo-fever');
    const qz = activeQuiz;
    if (!qz) return;
    activeQuiz = null;

    recordPlayToday();
    state.sessionsCompleted += 1;
    bumpQuest('play1', 1);
    if (qz.mode === 'vocab_challenge') bumpQuest('theory1', 1);

    const total = (qz.mode === 'speed' || qz.mode === 'boss')
      ? Math.max(1, qz.answeredCount || qz.correct)
      : Math.max(1, qz.questions.length);
    const pct = qz.questions.length === 0 ? 0 : Math.round((qz.correct / total) * 100);

    let xp = qz.correct * 18 + 15 + (qz.feverHits || 0) * 12;
    let coins = qz.correct * 14 + 10 + (qz.feverHits || 0) * 10;
    let gems = pct >= 80 ? 2 : 0;
    let headline = '🏁 Τερματισμός!';
    let sub = `Σωστές: ${qz.correct} / ${total} (${pct}%)`;

    if (qz.mode === 'track' && qz.trackId) {
      const stars = pct >= 85 ? 3 : pct >= 60 ? 2 : pct >= 35 ? 1 : 0;
      const prev = state.tracksDone[qz.trackId] || 0;
      if (stars > prev) state.tracksDone[qz.trackId] = stars;
      if (stars >= 1) headline = `🏁 Πίστα Ολοκληρώθηκε! ${'⭐'.repeat(stars)}`;
    } else if (qz.mode === 'revenge') {
      coins *= 2;
      headline = '🔁 Ρεβάνς Ολοκληρώθηκε!';
    } else if (qz.mode === 'adaptive') {
      xp += 25;
      coins += 20;
      headline = '🎯 Προσαρμοσμένη Προπόνηση Ολοκληρώθηκε!';
      sub = `Σωστές: ${qz.correct} / ${total} (${pct}%) — η συμβουλή στην Αρχική ανανεώθηκε δυναμικά!`;
    } else if (qz.mode === 'diagnostic') {
      state.diagnosticReport = {
        date: todayStr(),
        scorePct: pct,
        ok: qz.correct,
        total: qz.questions.length,
        bySkill: qz.diagBySkill,
      };
      xp = 80;
      coins = 70;
      gems = 2;
      headline = `🩺 Διαγνωστικό Ολοκληρώθηκε! (${pct}%)`;
      sub = 'Η αναφορά εκκίνησης στάλθηκε στην Πύλη Γονέα!';
    } else if (qz.mode === 'duel') {
      state.duelsPlayed = (state.duelsPlayed || 0) + 1;
      const winText = qz.kidScore > qz.parentScore
        ? `🏆 Νίκησε ο ${state.playerName}!`
        : qz.kidScore < qz.parentScore
        ? '👏 Νίκησε ο Γονέας!'
        : '🤝 Ισοπαλία!';
      headline = winText;
      sub = `${state.playerName} ${qz.kidScore} – ${qz.parentScore} Γονέας`;
      xp = 60 + qz.kidScore * 15;
      coins = 50 + qz.kidScore * 12;
      gems = qz.kidScore >= qz.parentScore ? 2 : 1;
    } else if (qz.mode === 'friend_battle') {
      const elapsedTotal = qz.startedAt ? Math.max(1, Math.round((Date.now() - qz.startedAt) / 1000)) : 0;
      const ch = qz.challenger;
      xp = 50 + qz.correct * 16;
      coins = 40 + qz.correct * 12;
      gems = qz.correct >= 7 ? 2 : 1;
      const myCode = encodeBattle({
        n: String(state.playerName || 'Παίκτης').slice(0, 24),
        ids: qz.questions.map((x) => x.id),
        s: qz.correct,
        t: elapsedTotal,
      });
      const base = `${location.origin}${location.pathname}`;
      const shareUrl = `${base}?battle=${myCode}`;
      if (ch) {
        const myWin = qz.correct > ch.s || (qz.correct === ch.s && elapsedTotal < ch.t);
        const tie = qz.correct === ch.s && elapsedTotal === ch.t;
        headline = tie ? '🤝 Απόλυτη Ισοπαλία!' : myWin ? `🏆 Νίκησες τον ${ch.n}!` : `👏 Νίκησε ο ${ch.n}!`;
        sub = `${state.playerName}: ${qz.correct}/${total} (${elapsedTotal}") vs ${ch.n}: ${ch.s}/${total} (${ch.t}")`;
      } else {
        headline = `⚔️ Σκορ Πρόκλησης: ${qz.correct}/${total} (${elapsedTotal}")`;
        sub = 'Στείλε το link στον φίλο σου για να παίξει τις ΙΔΙΕΣ 10 ερωτήσεις!';
      }
      qz._shareUrl = shareUrl;
      qz._shareCode = myCode;
    } else if (qz.mode === 'vocab_challenge' && qz.vocabId) {
      if (!state.vocabDone) state.vocabDone = [];
      if (!state.vocabDone.includes(qz.vocabId)) {
        state.vocabDone.push(qz.vocabId);
      }
      xp = 40;
      coins = 60;
      gems = pct >= 80 ? 1 : 0;
      headline = '📚 Άθλος Λεξιλογίου Ολοκληρώθηκε!';
    } else if (qz.mode === 'exam') {
      // Grade true exam mode on submit
      let sc = 0;
      let okCnt = 0;
      qz.questions.forEach((eq, i) => {
        const picked = qz.examAnswers[i];
        const isRight = picked === eq.ans;
        if (picked !== undefined) {
          recordSkill(eq.skill, isRight, 0);
        }
        if (isRight) {
          okCnt += 1;
          sc += eq.group === 'A' ? 2 : 3;
        }
      });
      qz.correct = okCnt;
      qz.examScore = sc;
      state.examsCompleted += 1;
      state.lastExamScore = qz.examScore;
      if (!state.examHistory) state.examHistory = [];
      state.examHistory.push({
        date: todayStr(),
        score: qz.examScore,
        correct: qz.correct,
        label: qz.examLabel || 'Προσομοίωση',
        durationSec: qz.startedAt ? Math.round((Date.now() - qz.startedAt) / 1000) : null,
      });
      if (state.examHistory.length > 20) state.examHistory = state.examHistory.slice(-20);
      xp = 120 + qz.examScore;
      coins = 80 + qz.examScore;
      gems = qz.examScore >= 60 ? 5 : 2;
      headline = `🎓 Βαθμός Προσομοίωσης: ${qz.examScore} / 100`;
      sub = `Σωστές απαντήσεις: ${qz.correct} / 40`;
    } else if (qz.mode === 'speed') {
      if (qz.correct > state.bestSpeedScore) state.bestSpeedScore = qz.correct;
      headline = `⏱️ Τέλος Αγώνα! ${qz.correct} σωστές!`;
      sub = `Καλύτερο ρεκόρ: ${state.bestSpeedScore}`;
    } else if (qz.mode === 'boss') {
      if (qz.bossHp <= 0) {
        state.bossWins += 1;
        gems += 3;
        coins += 80;
        headline = '🏆 ΝΙΚΗΣΕΣ ΤΟΝ ROBO-REX!';
        sub = 'Μυθική νίκη, ακαδημάκο!';
      } else {
        headline = '💥 Ο Robo-Rex άντεξε αυτή τη φορά!';
        sub = 'Κέρδισες XP και πάμε ξανά πιο δυνατοί!';
      }
    } else if (qz.mode === 'words') {
      if (pct >= 80) unlockBadge('word_master');
      headline = '🔤 Μάχη Λέξεων — Τέλος!';
    } else if (qz.mode === 'riddle') {
      const today = todayStr();
      if (qz.correct === 1 && !(state.riddleDate === today && state.riddleSolvedToday)) {
        state.riddleDate = today;
        state.riddleSolvedToday = true;
        coins = 60;
        gems = 1;
        xp = 45;
        headline = '🧠 Έλυσες τον Γρίφο της Ημέρας!';
      }
    }

    addRewards({ xp, coins, gems });
    checkBadges();
    SFX.finish();
    if (pct >= 60 || qz.bossHp <= 0) launchConfetti(100);

    const main = document.getElementById('mainView');
    main.innerHTML = `
      <section class="card" style="text-align:center;padding:26px 18px">
        <div style="font-size:3.2rem;margin-bottom:6px">${pct >= 80 ? '🏆' : pct >= 50 ? '🎉' : '💪'}</div>
        <h2 style="margin:0 0 6px">${esc(headline)}</h2>
        <p style="color:#cbd5e1;margin:0 0 18px">${esc(sub)}</p>
        <div class="kpi-grid" style="max-width:420px;margin:0 auto 20px">
          <div class="kpi"><div class="kpi-val">+${xp}</div><div class="kpi-lbl">XP ⭐</div></div>
          <div class="kpi"><div class="kpi-val">+${coins}</div><div class="kpi-lbl">Νομίσματα 🪙</div></div>
          <div class="kpi"><div class="kpi-val">+${gems}</div><div class="kpi-lbl">Διαμάντια 💎</div></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px">
          ${qz._shareUrl ? `<button class="btn btn-pink" id="copyBattleBtn">📤 Αντιγραφή Link για Φίλο</button>` : ''}
          <button class="btn btn-cyan" id="resHomeBtn">🏠 Αρχική</button>
          <button class="btn btn-pink" id="resMapBtn">🗺️ Πίστες</button>
          <button class="btn btn-lime" id="resArcadeBtn">🎮 Arcade</button>
        </div>
      </section>
    `;

    const cb = document.getElementById('copyBattleBtn');
    if (cb) {
      cb.onclick = async () => {
        const msg = `⚔️ Σε προκαλώ στο my.nijoogami.ats! Παίξε τις ίδιες 10 ερωτήσεις:\n${qz._shareUrl}`;
        try {
          await navigator.clipboard.writeText(msg);
          showToast('📤 Αντιγράφηκε! Στείλ’ το στο Viber/WhatsApp!');
        } catch {
          prompt('Αντέγραψε το link:', qz._shareUrl);
        }
      };
    }

    document.getElementById('resHomeBtn').onclick = () => navigate('home');
    document.getElementById('resMapBtn').onclick = () => navigate('map');
    document.getElementById('resArcadeBtn').onclick = () => navigate('arcade');
  }

  // --- Cloud Auth Modal & Auto Sync ---
  window.openAuthModal = function () {
    SFX.click();
    if (!window.CLOUD || !window.CLOUD.isAvailable()) {
      openModal(`
        <div style="font-size:2.4rem">📡</div>
        <h3 style="margin:6px 0">Χωρίς σύνδεση στο Cloud</h3>
        <p style="color:#cbd5e1;font-size:0.9rem">Αυτή τη στιγμή η εφαρμογή τρέχει offline (ή χωρίς internet). Η πρόοδος αποθηκεύεται κανονικά σε αυτή τη συσκευή!</p>
        <button class="btn btn-cyan" onclick="window.closeModal()">Εντάξει</button>
      `);
      return;
    }

    if (cloudUser) {
      openModal(`
        <div style="font-size:2.4rem">✅</div>
        <h3 style="margin:6px 0;color:#a3e635">Συνδεδεμένος στο Cloud!</h3>
        <p style="color:#cbd5e1;font-size:0.86rem;margin-bottom:12px">Λογαριασμός παιδιού: <strong>${esc(cloudUser.email)}</strong></p>
        <div style="text-align:left;margin-bottom:12px">
          <label class="skill-meta" for="childParentEmail">👨‍👩‍👦 Email Γονέα (για να βλέπει την πρόοδό μου)</label>
          <input class="input" type="email" id="childParentEmail" placeholder="π.χ. parent@gmail.com" value="${esc(state.parentEmail || '')}" />
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">
          <button class="btn btn-cyan" id="syncNowBtn">💾 Αποθήκευση &amp; Sync</button>
          <button class="btn btn-ghost" id="changePassBtn">🔑 Αλλαγή κωδικού</button>
          <button class="btn btn-ghost" id="logoutBtn">🚪 Αποσύνδεση</button>
          <button class="btn btn-lime" onclick="window.closeModal()">Κλείσιμο</button>
        </div>
      `);
      document.getElementById('changePassBtn').onclick = async () => {
        try {
          await window.CLOUD.resetPassword(cloudUser.email);
          showToast('📩 Στάλθηκε email αλλαγής κωδικού στο email σου!');
        } catch (err) {
          showToast(err.message || 'Σφάλμα αποστολής');
        }
      };
      document.getElementById('syncNowBtn').onclick = async () => {
        try {
          state.parentEmail = document.getElementById('childParentEmail').value.trim().toLowerCase();
          try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {}
          await window.CLOUD.saveNow(cloudUser.uid, state);
          showToast('☁️ Αποθηκεύτηκε & συγχρονίστηκε!');
          closeModal();
        } catch (err) {
          showToast(err.message || 'Σφάλμα συγχρονισμού');
        }
      };
      document.getElementById('logoutBtn').onclick = async () => {
        await window.CLOUD.signOut();
        showToast('Αποσυνδέθηκες.');
        closeModal();
      };
      return;
    }

    openModal(`
      <div style="text-align:left">
        <h3 style="margin:0 0 6px;text-align:center;color:#22d3ee">☁️ Λογαριασμός my.nijoogami.ats</h3>
        <p style="font-size:0.84rem;color:#cbd5e1;text-align:center;margin:0 0 14px">
          Φτιάξε δικό σου χρήστη για να κρατάς XP, σερί & τρόπαια σε κινητό, tablet & PC!
        </p>
        <div class="auth-err" id="authErr"></div>
        <label class="skill-meta" for="authEmail">Email</label>
        <input class="input" type="email" id="authEmail" placeholder="π.χ. akadimakos@gmail.com" style="margin-bottom:10px" />
        <label class="skill-meta" for="authPass">Κωδικός (τουλ. 6 χαρακτήρες)</label>
        <input class="input" type="password" id="authPass" placeholder="••••••" style="margin-bottom:14px" />
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">
          <button class="btn btn-cyan" id="authSignInBtn">🔑 Σύνδεση</button>
          <button class="btn btn-pink" id="authSignUpBtn">✨ Νέος Λογαριασμός</button>
          <button class="btn btn-ghost" id="authResetBtn">📩 Ξέχασα κωδικό</button>
          <button class="btn btn-ghost" onclick="window.closeModal()">Αργότερα</button>
        </div>
      </div>
    `);

    const errBox = document.getElementById('authErr');
    const showErr = (m) => { errBox.textContent = m; errBox.classList.add('show'); };

    document.getElementById('authResetBtn').onclick = async () => {
      const email = document.getElementById('authEmail').value.trim();
      if (!email) return showErr('Γράψε πρώτα το email σου στο πεδίο από πάνω!');
      errBox.classList.remove('show');
      try {
        await window.CLOUD.resetPassword(email);
        showToast('📩 Στάλθηκε email αλλαγής κωδικού! Έλεγξε τα εισερχόμενα/spam.');
      } catch (err) {
        showErr(err.message);
      }
    };

    async function doAuth(isSignUp) {
      const email = document.getElementById('authEmail').value.trim();
      const pass = document.getElementById('authPass').value;
      if (!email || !pass) return showErr('Συμπλήρωσε email και κωδικό.');
      errBox.classList.remove('show');
      try {
        if (isSignUp) await window.CLOUD.signUp(email, pass);
        else await window.CLOUD.signIn(email, pass);
        closeModal();
        showToast('🎉 Συνδέθηκες! Συγχρονίζουμε...');
      } catch (err) {
        showErr(err.message);
      }
    }

    document.getElementById('authSignInBtn').onclick = () => doAuth(false);
    document.getElementById('authSignUpBtn').onclick = () => doAuth(true);
  };

  // --- AI ROBO-TURBO Chat ---
  const aiHistory = [];

  function getActiveQuestionContext() {
    if (!activeQuiz || !activeQuiz.questions || activeQuiz.idx >= activeQuiz.questions.length) return '';
    const q = activeQuiz.questions[activeQuiz.idx];
    const status = activeQuiz.answered ? 'Ο μαθητής έχει ήδη απαντήσει.' : 'Ο μαθητής ΔΕΝ έχει απαντήσει ακόμα — δώσε hint, όχι την απάντηση!';
    return `Ερώτηση: ${q.q} | Επιλογές: ${q.options.join(' / ')} | ${status}`;
  }

  window.openRoboChat = function (prefill = '') {
    if (activeQuiz && activeQuiz.mode === 'exam') {
      showToast('🎓 Κατά τη διάρκεια της Προσομοίωσης ο AI βοηθός ξεκουράζεται!');
      return;
    }
    SFX.click();
    if (aiHistory.length === 0) {
      aiHistory.push({
        role: 'model',
        text: 'Γεια σου, ακαδημάκο! Είμαι ο AI ROBO-TURBO 🤖⚡ Ρώτα με ό,τι απορία έχεις στα Μαθηματικά, στη Γλώσσα ή για την ερώτηση στην οθόνη σου!',
      });
    }

    const renderLog = () => {
      const logEl = document.getElementById('aiChatLog');
      if (!logEl) return;
      logEl.innerHTML = aiHistory
        .map((m) => `<div class="ai-msg ${m.role === 'model' ? 'bot' : 'user'}">${m.text.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`)
        .join('');
      logEl.scrollTop = logEl.scrollHeight;
    };

    openModal(`
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <div style="font-weight:900;color:#22d3ee">🤖 AI ROBO-TURBO <span class="robot-tag">Live</span></div>
          <button class="btn btn-ghost" style="padding:3px 9px;font-size:0.78rem" onclick="window.closeModal()">✕</button>
        </div>
        <div class="ai-chat-log" id="aiChatLog"></div>
        <div class="ai-chips">
          <button class="ai-chip" data-chip="Δώσε μου ένα μικρό hint!">💡 Δώσε hint</button>
          <button class="ai-chip" data-chip="Εξήγησέ μου με απλό παράδειγμα!">⚡ Απλό παράδειγμα</button>
          <button class="ai-chip" data-chip="Πες μου ένα εύκολο κόλπο να το θυμάμαι!">🧠 Κόλπο μνήμης</button>
        </div>
        <div class="ai-input-row">
          <input class="input" id="aiInput" placeholder="Ρώτα τον ROBO-TURBO..." value="${esc(prefill)}" />
          <button class="btn btn-cyan" id="aiSendBtn">➤</button>
        </div>
      </div>
    `);
    renderLog();

    const sendAiBtnAuth = async (url, payload) => {
      const hdrs = { 'Content-Type': 'application/json' };
      if (window.CLOUD && window.CLOUD.getIdToken) {
        const tok = await window.CLOUD.getIdToken();
        if (tok) hdrs.Authorization = `Bearer ${tok}`;
      }
      return fetch(url, { method: 'POST', headers: hdrs, body: JSON.stringify(payload) });
    };

    async function sendAi(text) {
      if (isAiChatSending) return;
      const msg = (text !== undefined ? text : document.getElementById('aiInput').value).trim();
      if (!msg) return;
      const input = document.getElementById('aiInput');
      const sendBtn = document.getElementById('aiSendBtn');
      input.value = '';
      isAiChatSending = true;
      sendBtn.disabled = true;
      aiHistory.push({ role: 'user', text: msg });
      const placeholder = { role: 'model', text: '⏳ Σκέφτομαι...' };
      aiHistory.push(placeholder);
      renderLog();

      try {
        const res = await sendAiBtnAuth('/.netlify/functions/robo-turbo', {
          message: msg,
          context: getActiveQuestionContext(),
          history: aiHistory.filter((m) => m !== placeholder).slice(-7, -1),
        });
        const data = await res.json();
        placeholder.text = !res.ok
          ? `⚠️ ${data.error || 'Ο AI βοηθός δεν είναι διαθέσιμος αυτή τη στιγμή.'}`
          : data.reply;
        if (res.ok) SFX.correct(1);
      } catch {
        placeholder.text = '📡 Ο AI ROBO-TURBO χρειάζεται σύνδεση στο internet & ενεργοποίηση από τον γονέα!';
      }
      isAiChatSending = false;
      if (sendBtn) sendBtn.disabled = false;
      renderLog();
    }

    document.getElementById('aiSendBtn').onclick = () => sendAi();
    document.getElementById('aiInput').onkeydown = (e) => {
      if (e.key === 'Enter') sendAi();
    };
    document.querySelectorAll('.ai-chip').forEach((chip) => {
      chip.onclick = () => sendAi(chip.dataset.chip);
    });
  };

  // --- Wire global nav ---
  document.getElementById('goHomeBtn').onclick = () => { SFX.click(); navigate('home'); };
  document.getElementById('cloudBtn').onclick = () => window.openAuthModal();
  document.getElementById('soundToggleBtn').onclick = () => { SFX.toggleMute(); updateHUD(); };
  document.getElementById('robotPepBtn').onclick = () => window.openRoboChat();
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.onclick = () => {
      SFX.click();
      navigate(btn.dataset.view);
    };
  });
  document.getElementById('modalOverlay').onclick = (e) => {
    if (e.target.id === 'modalOverlay') closeModal();
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  // Boot!
  navigate('home');

  // Auto-open Friend Battle challenge if launched via ?battle=... link
  try {
    const bp = new URLSearchParams(location.search).get('battle');
    if (bp) {
      const ch = decodeBattle(bp);
      if (ch && ch.ids.length > 0) {
        history.replaceState({}, '', location.pathname);
        setTimeout(() => {
          openModal(`
            <div style="font-size:2.6rem">⚔️</div>
            <h3 style="margin:6px 0;color:#22d3ee">Πρόκληση από ${esc(ch.n)}!</h3>
            <p style="font-size:0.9rem;color:#cbd5e1">
              Σκορ να νικήσεις: <strong>${ch.s}/${ch.ids.length}</strong> σε <strong>${ch.t}"</strong>.<br/>
              Ίδιες ακριβώς ερωτήσεις! Είσαι έτοιμος;
            </p>
            <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap">
              <button class="btn btn-pink" id="acceptBattleBtn">⚔️ Αποδοχή!</button>
              <button class="btn btn-ghost" onclick="window.closeModal()">Αργότερα</button>
            </div>
          `);
          document.getElementById('acceptBattleBtn').onclick = () => {
            closeModal();
            startFriendBattle(ch);
          };
        }, 350);
      }
    }
  } catch {}

  // Listen to Firebase Auth state with strict per-UID isolation
  if (window.CLOUD && window.CLOUD.isAvailable()) {
    window.CLOUD.onAuthChange(async (user) => {
      if (window.CLOUD.cancelPendingSave) window.CLOUD.cancelPendingSave();
      cloudReady = false;
      cloudUser = user;
      updateHUD();
      if (user) {
        const uid = user.uid;
        try {
          const remote = await window.CLOUD.loadProgress(uid);
          if (!cloudUser || cloudUser.uid !== uid) return;
          if (remote) {
            const remoteRv = Number(remote.resetVersion) || 0;
            const localRv = Number(state.resetVersion) || 0;
            state = Object.assign(defaultState(), remote);
            if (remoteRv > localRv) {
              showToast('🔄 Εφαρμόστηκε μηδενισμός προόδου από τον γονέα.');
            } else {
              showToast('☁️ Φορτώθηκε η πρόοδός σου!');
            }
          } else {
            state = loadState(uid);
            showToast('☁️ Φορτώθηκε η τοπική πρόοδός σου!');
          }
          cloudReady = true;
          syncStatus = 'synced';
          updateSyncIcon();
          try { localStorage.setItem(storageKeyFor(uid), JSON.stringify(state)); } catch {}
          if (!remote) {
            await window.CLOUD.saveNow(uid, state);
          }
          if (!activeQuiz) navigate(currentView);
          else updateHUD();
        } catch (err) {
          console.warn('Cloud sync error:', err);
          state = loadState(uid);
          cloudReady = true;
          if (!activeQuiz) navigate(currentView);
        }
      } else {
        state = loadState(null);
        cloudReady = false;
        if (!activeQuiz) navigate(currentView);
        else updateHUD();
      }
    });
  }
})();
