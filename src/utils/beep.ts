// Bunyi "tit" pendek via Web Audio API (tanpa file audio).
let ctx: AudioContext | null = null;

export const beep = (frequency = 1000, durationMs = 90, volume = 0.15) => {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    // Browser menangguhkan audio sampai ada interaksi user; scan/Enter dihitung interaksi.
    if (ctx.state === "suspended") void ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = frequency;
    gain.gain.value = volume;
    osc.connect(gain);
    gain.connect(ctx.destination);

    const t = ctx.currentTime;
    // Fade-out singkat agar tidak ada bunyi "klik" di akhir
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durationMs / 1000);
    osc.start(t);
    osc.stop(t + durationMs / 1000 + 0.02);
  } catch {
    /* audio tidak tersedia: abaikan, jangan ganggu alur scan */
  }
};
