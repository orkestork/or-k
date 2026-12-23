// A small synthesized score for each themed world. Layers come in as the world wakes up (level 0..1).
const ST = {
  aldea:  { bpm: 112, root: 45, ch: [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]], lead: 'square', arp: [0, 2, 1, 3, 2, 1, 3, 2], kick: [0, 4, 8, 12], sn: [4, 12] },
  molino: { bpm: 118, root: 48, ch: [[0, 4, 7, 11], [-3, 0, 4, 7], [2, 5, 9, 12], [-5, -1, 2, 5]], lead: 'sawtooth', arp: [0, 3, 2, 3, 1, 3, 2, 1], kick: [0, 4, 8, 12], sn: [4, 12], off: true },
  bosque: { bpm: 102, root: 50, ch: [[0, 4, 7, 9], [-5, -1, 2, 7], [-3, 0, 4, 7], [5, 9, 12, 16]], lead: 'triangle', arp: [0, 1, 2, 3, 2, 3, 1, 2], kick: [0, 7, 10], sn: [4, 12] },
  lago:   { bpm: 92, root: 53, ch: [[0, 4, 7, 14], [-3, 0, 4, 9], [5, 9, 12, 16], [-5, 2, 7, 11]], lead: 'sine', arp: [0, 2, 3, 1, 3, 2, 0, 3], kick: [0, 10], sn: [8] },
  torre:  { bpm: 122, root: 47, ch: [[0, 3, 7, 12], [3, 7, 10, 15], [-2, 2, 5, 10], [-4, 0, 3, 8]], lead: 'square', arp: [0, 1, 2, 3, 0, 1, 2, 3], kick: [0, 4, 8, 12], sn: [4, 12], off: true },
  ruinas: { bpm: 108, root: 50, ch: [[0, 3, 7, 14], [5, 9, 12, 15], [0, 3, 7, 10], [-2, 2, 5, 9]], lead: 'triangle', arp: [0, 3, 1, 3, 2, 3, 1, 2], kick: [0, 6, 10], sn: [4, 12] },
  helada: { bpm: 80, root: 46, ch: [[0, 3, 7, 10], [-4, 0, 3, 8], [-7, -4, 0, 5], [-5, -1, 2, 7]], lead: 'sine', arp: [0, 2, 3, 2, 1, 2, 3, 1], kick: [0, 11], sn: [8] },
  volcan: { bpm: 98, root: 48, ch: [[0, 4, 7, 14], [-5, -1, 2, 7], [-3, 0, 4, 7], [-7, -3, 0, 4]], lead: 'triangle', arp: [0, 2, 1, 2, 3, 2, 1, 2], kick: [0, 7, 8], sn: [4, 12] },
};
let timer = 0, bus = null, ctx = null, level = 0;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function scoreLevel(x) { level = x; }
export function stopScore() { clearInterval(timer); timer = 0; if (bus && ctx) { const b = bus; b.gain.cancelScheduledValues(ctx.currentTime); b.gain.setTargetAtTime(0, ctx.currentTime, 0.25); setTimeout(() => b.disconnect(), 1800); } bus = null; }
export function startScore(id, ac, out, reverb) {
  stopScore(); const s = ST[id]; if (!s || !ac) return; ctx = ac; level = 0;
  bus = ac.createGain(); bus.gain.setValueAtTime(0, ac.currentTime); bus.gain.linearRampToValueAtTime(1.2, ac.currentTime + 2.5); bus.connect(out); const send = ac.createGain(); send.gain.value = 0.35; bus.connect(send); send.connect(reverb);
  const mine = bus, nb = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const note = (m, t, d, v, type, cut = 2400, att = 0.008) => { const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = type; o.frequency.value = hz(m); f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(f); f.connect(g); g.connect(mine); o.start(t); o.stop(t + d + 0.05); return o; };
  const noise = (t, d, v, hp) => { const n = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(); n.buffer = nb; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); n.connect(f); f.connect(g); g.connect(mine); n.start(t); n.stop(t + d); };
  const st = 60 / s.bpm / 4; let step = 0, at = ac.currentTime + 0.4;
  const play = (i, t) => {
    const q = i % 16, bar = Math.floor(i / 16), c = s.ch[bar % 4], L = level;
    if (q === 0) c.forEach((n) => note(s.root + 12 + n, t, st * 17, 0.055, 'triangle', 900 + L * 900, st * 3));
    if (q % 4 === 0 || (s.off && q % 4 === 2)) note(s.root - 12 + c[0] + (s.off && q % 4 === 2 ? 12 : 0), t, st * 3, 0.2, 'triangle', 700);
    if (q % 2 === 0) note(s.root + 24 + c[s.arp[(i / 2) % 8]], t, st * 3.2, 0.035 + L * 0.03, s.lead, 1300 + L * 2200);
    if (L > 0.08) { if (s.kick.includes(q)) { const o = note(40, t, 0.24, 0.42, 'sine', 900, 0.002); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.12); } if (q % 4 === 2) noise(t, 0.05, 0.05, 7000); }
    if (L > 0.3) { if (s.sn.includes(q)) noise(t, 0.16, 0.12, 1700); if (q % 2 === 1) noise(t, 0.03, 0.025, 8500); }
    if (L > 0.55 && [0, 3, 6, 10].includes(q)) note(s.root + 36 + c[(bar * 3 + q) % 4], t, st * 4, 0.06, 'sine', 5000);
  };
  timer = setInterval(() => { if (ac.state !== 'running') return; if (at < ac.currentTime - 0.2) at = ac.currentTime + 0.05; while (at < ac.currentTime + 0.28) { play(step++, at); at += st; } }, 90);
}
