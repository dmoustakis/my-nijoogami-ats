// Extra motivation systems for my.nijoogami.ats:
// 1. Car Evolution  2. ROBO-TURBO Evolution  3. Daily Quests + Chest
// 4. Weekly Robot League  5. Real-World Coupons
window.EXTRAS = {
  carLevels: [
    { minLv: 1, name: 'Street Rookie', icon: '🚗', flame: '💨', color: '#38bdf8' },
    { minLv: 3, name: 'Neon Drift', icon: '🚙', flame: '⚡', color: '#a855f7' },
    { minLv: 5, name: 'Turbo GT', icon: '🏎️', flame: '🔥', color: '#f43f8e' },
    { minLv: 8, name: 'Hyper Carbon', icon: '🏎️', flame: '💥', color: '#a3e635' },
    { minLv: 12, name: 'Mythic Plasma', icon: '🚀', flame: '🌟', color: '#fbbf24' },
  ],

  roboEvos: [
    { minLv: 1, name: 'ROBO-TURBO', tag: 'Mark I', icon: '🤖', color: '#22d3ee' },
    { minLv: 4, name: 'ROBO-TURBO', tag: 'Mark II', icon: '🦾', color: '#a855f7' },
    { minLv: 7, name: 'ROBO-TURBO', tag: 'Nitro Prime', icon: '⚡', color: '#a3e635' },
    { minLv: 10, name: 'ROBO-TURBO', tag: 'Cyber Titan', icon: '🛸', color: '#fbbf24' },
  ],

  dailyQuestDefs: [
    { id: 'math5', label: '5 σωστές στα Μαθηματικά', target: 5, icon: '📐' },
    { id: 'theory1', label: '1 κάρτα Pit Stop (ή Άθλος)', target: 1, icon: '⚡' },
    { id: 'play1', label: 'Ολοκλήρωσε 1 αποστολή / παιχνίδι', target: 1, icon: '🏁' },
  ],

  leagueRivals: [
    { name: 'PixelBot', icon: '🤖', ratePerDay: 95 },
    { name: 'TurboX', icon: '🏎️', ratePerDay: 130 },
    { name: 'Nova99', icon: '🌟', ratePerDay: 70 },
    { name: 'ShadowBot', icon: '🥷', ratePerDay: 110 },
  ],

  defaultCoupons: [
    { id: 'cp_pc30', name: '+30\' Υπολογιστής', icon: '💻', price: 400 },
    { id: 'cp_movie', name: 'Επιλέγω Ταινία / Φαγητό', icon: '🍕', price: 650 },
    { id: 'cp_gift', name: 'Μικρό Δωράκι / Έξοδος', icon: '🎁', price: 1200 },
  ],

  getCarEvo(lv) {
    let best = this.carLevels[0];
    for (const c of this.carLevels) if (lv >= c.minLv) best = c;
    return best;
  },

  getRoboEvo(lv) {
    let best = this.roboEvos[0];
    for (const r of this.roboEvos) if (lv >= r.minLv) best = r;
    return best;
  },

  getWeekKey() {
    const d = new Date();
    const day = d.getDay() || 7; // 1=Mon..7=Sun
    const monday = new Date(d);
    monday.setDate(d.getDate() - day + 1);
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
  },

  getDayOfWeekIndex() {
    return new Date().getDay() || 7; // 1..7
  },
};
