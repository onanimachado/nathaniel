"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

/*
 * Rolagem suave (Lenis) e paralaxe (GSAP ScrollTrigger), controlados por atributos no HTML:
 *   data-parallax="60"   desloca o elemento no eixo Y ao longo da rolagem (px; negativo inverte)
 *   data-drift="80"      desloca no eixo X
 *   data-parallax-img    a imagem de dentro se move dentro da moldura
 * Tudo fica desligado para quem pede menos movimento no sistema.
 */
export default function Motion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // no celular a barra do navegador muda a altura da tela o tempo todo: não recalcula tudo por isso
      ScrollTrigger.config({ ignoreMobileResize: true });
      // rolagem suave só no computador; no toque fica a rolagem nativa do celular (a suave dava travadas e pulos)
      const touch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
      const lenis = touch ? null : new Lenis({ lerp: 0.1, anchors: true });
      lenis?.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis?.raf(time * 1000);
      if (lenis) { gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0); }

      const scrub = (trigger: Element) => ({ trigger, start: "top bottom", end: "bottom top", scrub: true });

      // paralaxe só no computador: no celular, menos coisa mexendo durante a rolagem
      if (!touch) gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((el) => {
        const d = parseFloat(el.dataset.parallax ?? "0");
        gsap.fromTo(el, { y: -d }, { y: d, ease: "none", scrollTrigger: scrub(el) });
      });

      if (!touch) gsap.utils.toArray<HTMLElement>("[data-drift]").forEach((el) => {
        const d = parseFloat(el.dataset.drift ?? "0");
        gsap.fromTo(el, { x: d }, { x: -d, ease: "none", scrollTrigger: scrub(el) });
      });

      if (!touch) gsap.utils.toArray<HTMLElement>("[data-parallax-img]").forEach((frame) => {
        const img = frame.querySelector("img");
        if (!img) return;
        gsap.fromTo(img, { yPercent: -7, scale: 1.16 }, { yPercent: 7, scale: 1.16, ease: "none", scrollTrigger: scrub(frame) });
      });

      /* Fundo em degradê ligado à rolagem: as seções ficam transparentes e a cor do
         fundo da página passa suavemente de uma seção para a outra. */
      const root = document.documentElement;
      const tone = (name: string) => getComputedStyle(root).getPropertyValue(`--${name}`).trim();
      const bgs = gsap.utils.toArray<HTMLElement>("[data-bg]");
      if (bgs.length) {
        root.classList.add("bg-flow");
        gsap.set(document.body, { backgroundColor: tone(bgs[0].dataset.bg ?? "beige") });
        bgs.forEach((sec, i) => {
          if (i === 0) return;
          const from = tone(bgs[i - 1].dataset.bg ?? "beige");
          const to = tone(sec.dataset.bg ?? "beige");
          gsap.fromTo(document.body, { backgroundColor: from }, {
            backgroundColor: to,
            ease: "none",
            immediateRender: false,
            scrollTrigger: { trigger: sec, start: "top 90%", end: "top 30%", scrub: true },
          });
        });
      }

      return () => {
        root.classList.remove("bg-flow");
        gsap.set(document.body, { clearProps: "backgroundColor" });
        gsap.ticker.remove(tick);
        lenis?.destroy();
      };
    });

    return () => mm.revert();
  }, []);

  return null;
}
