/** Original 120 BPM synth loop. Render once with sample-accurate timing, including tails across the seam. */
export function soundtrack(ctx: AudioContext, output: AudioNode) {
  const hz = 22048, bar = hz * 2, step = bar / 16;
  const buffer = ctx.createBuffer(2, 16 * bar, hz);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const tau = 2 * Math.PI;
  const sine = (cycles: number) => Math.sin(tau * cycles);
  const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
  function voice(start: number, seconds: number, pan: number, wave: (t: number) => number) {
    const n = Math.round(seconds * hz);
    for (let i = 0; i < n; i++) {
      const k = (start + i) % left.length;
      const sample = wave(i / hz) * Math.min(1, i / 56, (n-i) / 260);
      left[k] += sample * (1 - pan);
      right[k] += sample * (1 + pan);
    }
  }
  const chords = [[38,53,57,60,64], [34,53,57,62,65], [41,53,57,60,67], [36,52,55,60,62]];
  const motif = [0,2,3,1,2,4,3,2];
  for (let i = 0; i < 16; i++) {
    const at = i * bar, chord = chords[i % 4], drop = i === 7 || i === 15;
    for (const [j, note] of chord.slice(1).entries()) {
      const f = freq(note);
      voice(at, 2.4, j % 2 ? .4 : -.4, t => .032 * Math.min(t*4,1,(2.4-t)*2) * (sine(f*t) + .6*sine(f*1.004*t)));
    }
    for (const k of drop ? [0,6] : [0,3,6,8,11,14]) {
      const f = freq(chord[0] + (k === 11 ? 12 : 0));
      voice(at+k*step,.34,0,t => .22 * Math.exp(-7*t) * (sine(f*t) + .32*sine(2*f*t)));
    }
    for (let j = 0; j < 8; j++) {
      const k = j*2;
      if (drop && k > 7) break;
      const start = at+k*step;
      if (k % 4 === 0) voice(start,.35,0,t => .35*sine(49*t + 1.65*(1-Math.exp(-45*t)))*Math.exp(-14*t));
      if (k % 8 === 4) voice(start,.22,.1,t => .13 * (Math.random()*2-1 + .5*sine(188*t)) * Math.exp(-24*t));
      if (k % 4) voice(start,.09,-.25,t => .05 * (Math.random()*2-1) * Math.exp(-44*t));
      if (i < 4 && j % 2 || !motif[j]) continue;
      const f = freq(chord[motif[j]] + (i >= 8 && i < 12 ? 12 : 0));
      for (const echo of [0,1]) voice(start + (echo * 3 + (j === 3 ? 1 : 0)) * step,.55,echo ? .55 : -.25,
        t => (echo ? .033 : .1) * Math.exp(-9*t) * (sine(f*t) + .28*sine(f*2*t)));
    }
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(output);
  source.start();
}
