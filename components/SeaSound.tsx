"use client";

import { useEffect, useRef, useState } from "react";
import { swashAt } from "./Shore";
import s from "./SeaSound.module.css";

/*
 * Som do mar da abertura "Em breve", sintetizado no navegador (ruído filtrado, sem arquivo de áudio
 * nem música de terceiros) e no mesmo ritmo da onda desenhada (swashAt): a onda quebra quando avança
 * e chia quando volta. Os navegadores só deixam tocar som depois de um toque ou clique, então o som
 * liga no primeiro toque em qualquer lugar da página; o botão no canto liga e desliga.
 */
export default function SeaSound({ on: onLabel, off: offLabel }: { on: string; off: string }) {
  const [playing, setPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const master = useRef<GainNode | null>(null);
  const timer = useRef<number>(0);
  const muted = useRef(false);

  const build = () => {
    if (ctxRef.current) return ctxRef.current;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    ctxRef.current = ctx;
    // ruído marrom (grave, como mar ao longe) e ruído branco (chiado da espuma), 4 s em laço
    const len = ctx.sampleRate * 4;
    const brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = brown.getChannelData(0), w = white.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const r = Math.random() * 2 - 1;
      last = (last + 0.02 * r) / 1.02;
      b[i] = last * 3.5;
      w[i] = r;
    }
    const src = (buf: AudioBuffer) => { const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; n.start(); return n; };
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    master.current = out;

    const rumble = ctx.createBiquadFilter(); rumble.type = "lowpass"; rumble.frequency.value = 420;
    const rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0.35;
    src(brown).connect(rumble).connect(rumbleGain).connect(out);

    const wash = ctx.createBiquadFilter(); wash.type = "bandpass"; wash.Q.value = 0.6; wash.frequency.value = 900;
    const washGain = ctx.createGain(); washGain.gain.value = 0;
    src(white).connect(wash).connect(washGain).connect(out);

    // acompanha a onda: avançando, a quebra (mais grave e forte); voltando, o chiado (mais agudo e fraco)
    let prev = swashAt(performance.now() / 1000);
    timer.current = window.setInterval(() => {
      const t = performance.now() / 1000, now = ctx.currentTime;
      const sw = swashAt(t), v = sw - prev;
      prev = sw;
      const advancing = v > 0;
      const amt = Math.min(1, Math.abs(v) * 40);
      washGain.gain.setTargetAtTime(advancing ? 0.05 + 0.4 * amt : 0.04 + 0.16 * amt, now, 0.25);
      wash.frequency.setTargetAtTime(advancing ? 600 + 500 * sw : 1800 + 1400 * (1 - sw), now, 0.4);
      rumble.frequency.setTargetAtTime(300 + 500 * sw, now, 0.5);
    }, 100);
    return ctx;
  };

  const fade = (to: number) => {
    const ctx = ctxRef.current, g = master.current;
    if (!ctx || !g) return;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setTargetAtTime(to, ctx.currentTime, to > 0 ? 0.8 : 0.25);
  };

  const start = () => {
    const ctx = build();
    ctx.resume().then(() => { fade(0.275); setPlaying(true); }).catch(() => {});
  };
  const stop = () => { fade(0); setPlaying(false); };

  // primeiro toque, clique ou tecla em qualquer lugar liga o som (regra dos navegadores)
  useEffect(() => {
    const first = () => {
      if (!muted.current) start();
      window.removeEventListener("pointerdown", first);
      window.removeEventListener("keydown", first);
    };
    window.addEventListener("pointerdown", first);
    window.addEventListener("keydown", first);
    return () => {
      window.removeEventListener("pointerdown", first);
      window.removeEventListener("keydown", first);
      window.clearInterval(timer.current);
      ctxRef.current?.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <button
      type="button"
      className={`${s.btn} ${playing ? s.on : ""}`}
      aria-pressed={playing}
      aria-label={playing ? offLabel : onLabel}
      title={playing ? offLabel : onLabel}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => { if (playing) { muted.current = true; stop(); } else { muted.current = false; start(); } }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
        {playing ? (
          <path d="M16 8.5c1.2 1 1.9 2.2 1.9 3.5s-.7 2.5-1.9 3.5M18.5 6c2 1.6 3 3.6 3 6s-1 4.4-3 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        ) : (
          <path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}
