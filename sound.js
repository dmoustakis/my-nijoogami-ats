// Synthesized gaming sound effects (zero external files) + Confetti
(function () {
  let ctx = null;
  let muted = false;

  try {
    muted = localStorage.getItem('nijoogami_muted') === '1';
  } catch {}

  function getCtx() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.14, delay = 0) {
    if (muted) return;
    const ac = getCtx();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  window.SFX = {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      try {
        localStorage.setItem('nijoogami_muted', muted ? '1' : '0');
      } catch {}
      if (!muted) this.click();
      return muted;
    },
    click() {
      tone(520, 0.06, 'triangle', 0.08);
    },
    correct(combo = 1) {
      const base = Math.min(880, 520 + combo * 45);
      tone(base, 0.11, 'triangle', 0.14, 0);
      tone(base * 1.25, 0.14, 'triangle', 0.13, 0.08);
      if (combo >= 3) {
        tone(base * 1.5, 0.2, 'sine', 0.12, 0.16);
      }
    },
    wrong() {
      tone(210, 0.16, 'sawtooth', 0.09, 0);
      tone(165, 0.22, 'sawtooth', 0.08, 0.1);
    },
    hit() {
      tone(140, 0.09, 'square', 0.12, 0);
      tone(320, 0.07, 'triangle', 0.09, 0.04);
    },
    buy() {
      tone(660, 0.09, 'sine', 0.12, 0);
      tone(880, 0.12, 'sine', 0.12, 0.07);
      tone(1100, 0.16, 'triangle', 0.1, 0.14);
    },
    levelUp() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, i) => tone(n, 0.18, 'triangle', 0.14, i * 0.09));
    },
    finish() {
      const notes = [440, 554, 659, 880];
      notes.forEach((n, i) => tone(n, 0.22, 'sine', 0.13, i * 0.1));
    },
  };

  window.launchConfetti = function (count = 95) {
    const canvas = document.getElementById('confettiCanvas');
    if (!canvas) return;
    const c = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#22d3ee', '#f43f8e', '#a3e635', '#fbbf24', '#a855f7', '#ffffff'];
    const pieces = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.width,
      y: -10 - Math.random() * 140,
      w: 6 + Math.random() * 7,
      h: 9 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 5,
      vy: 3.2 + Math.random() * 4.8,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let frame = 0;
    function step() {
      c.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.fillStyle = p.color;
        c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c.restore();
      });
      frame++;
      if (frame < 135) {
        requestAnimationFrame(step);
      } else {
        c.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    step();
  };
})();
