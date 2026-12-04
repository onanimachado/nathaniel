"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { hero } from "@/content/site";
import type { Dict } from "@/lib/i18n";
import s from "./Hero.module.css";

/*
 * Abertura: só o logo, no centro. Atrás roda o vídeo (hero.video em content/site.ts),
 * como na abertura do Vacation. Sem vídeo, fica o degradê da capa do MIV.
 */
export default function Hero({ t }: { t: Dict }) {
  const logo = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  /* O vídeo só começa quando já tem o bastante carregado para rodar liso; até lá fica a capa (poster).
     Assim a abertura não engasga enquanto o resto da página ainda está carregando. */
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const start = () => {
      v.play().catch(() => {});
    };
    // no iPhone o navegador não pré-carrega o vídeo antes do play, então o "canplaythrough" pode nunca chegar:
    // no toque, pede o play logo; e qualquer toque na página tenta de novo (modo de economia de bateria bloqueia)
    const touch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
    const retry = () => { if (v.paused) start(); };
    if (v.readyState >= 4 || touch) start();
    else v.addEventListener("canplaythrough", start, { once: true });
    window.addEventListener("touchstart", retry, { passive: true, once: true });
    return () => { v.removeEventListener("canplaythrough", start); window.removeEventListener("touchstart", retry); };
  }, []);

  function onMove(e: React.PointerEvent<HTMLElement>) {
    if (!logo.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    logo.current.style.transform = `translate(${x * 14}px, ${y * 10}px)`;
  }

  return (
    <section className={s.hero} onPointerMove={onMove} aria-labelledby="hero-title">
      {/* Fundo, vídeo e banho de cor somem em transparência embaixo, revelando o degradê da página */}
      <div className={s.media} aria-hidden="true">
        <div className={s.paint} />
        {hero.video && (
          <video ref={video} className={s.video} muted loop playsInline preload="auto" poster={hero.poster ?? undefined}>
            <source src={hero.video} type="video/mp4" />
          </video>
        )}
        {/* o banho rosa e azul já vem gravado no vídeo (mais leve que misturar cor por cima a cada quadro) */}
      </div>
      <h1 id="hero-title" className="sr-only">{t.hero.title}</h1>
      <div className={s.center} data-parallax="40">
        <div className={s.logo} ref={logo}>
          <Image src="/brand/logo-azul.svg" alt={t.hero.title} width={1256} height={1226} priority />
        </div>
      </div>
    </section>
  );
}
