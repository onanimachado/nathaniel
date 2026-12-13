"use client";

import { useEffect, useRef } from "react";
import { createShoreEngine, swashAt } from "./shoreEngine";
import { createSandText } from "./sandText";
import s from "./Shore.module.css";

export { swashAt };

/*
 * O mar do cabeçalho [nov/2026, aprovado pelo Nani]: a água ocupa o menu inteiro e, logo abaixo dele,
 * a espuma lambe a página como uma beira de praia, deixando areia molhada quando volta.
 * Referências do Nani: fotos de beira de praia com espuma rendada. O desenho (components/shoreEngine.ts)
 * roda num worker (shore.worker.ts) quando o navegador deixa [dez/2026]: assim a rolagem do celular fica lisa
 * e a onda não trava nem para enquanto a página rola. Sem worker, desenha aqui mesmo.
 * A onda vai e volta a cada 6 s e a maré sobe um pouco com a rolagem. Com "reduzir movimento", fica parada.
 */
/* variant "header": mar no menu, beirinha abaixo dele. "screen": a tela inteira (abertura "Em breve"), a onda passa por cima do texto. */
export default function Shore({ variant = "header" }: { variant?: "header" | "screen" }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = ref.current;
    const header = box?.parentElement;
    if (!box || !header) return;
    const screen = variant === "screen";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // cabeçalho na resolução da tela (até 2x, telas de retina): sem pixel (pedido do Nani); o worker dá conta
    const SCALE = screen ? (window.matchMedia("(max-width: 700px)").matches ? 0.8 : 0.6) : Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const tStill = 2;

    // um canvas novo a cada montagem (um canvas entregue ao worker não volta)
    const cv = document.createElement("canvas");
    box.appendChild(cv);

    // estado da página que a onda usa: rolagem (maré) e "chão" (sombra e areia molhada)
    const pageState = () => {
      const scroll = Math.min(1, window.scrollY / 900);
      let ground = 1;
      if (screen) return { scroll, ground };
      // sombra e areia molhada só depois que o vídeo da abertura passa (pedido do Nani): sobre o vídeo a onda fica limpa
      const hb = header.getBoundingClientRect().bottom + 30;
      const hero = document.querySelector<HTMLElement>('[aria-labelledby="hero-title"]');
      if (hero) {
        const hr = hero.getBoundingClientRect();
        ground = Math.max(0, Math.min(1, (hb - (hr.top + hr.height * 0.85)) / 150));
      }
      // dos cupons de serviço ("Welcome To the Groovy Beach.") em diante, sem sombra e areia molhada até o fim (pedido do Nani)
      const svc = document.getElementById("servicos");
      if (svc) ground *= 1 - Math.max(0, Math.min(1, (hb - svc.getBoundingClientRect().top + 40) / 120));
      return { scroll, ground };
    };

    let W = 0, H = 0;
    const measure = () => {
      const r = cv.getBoundingClientRect();
      return { w: Math.max(1, Math.round(r.width * SCALE)), h: Math.max(1, Math.round(r.height * SCALE)), nav: screen ? 0 : header.getBoundingClientRect().height * SCALE };
    };

    /* ---------- cabeçalho com worker ---------- */
    const canWorker = !screen && typeof Worker !== "undefined" && "transferControlToOffscreen" in cv;
    if (canWorker) {
      let worker: Worker | null = null;
      try {
        worker = new Worker(new URL("./shore.worker.ts", import.meta.url));
        const off = cv.transferControlToOffscreen();
        worker.postMessage({ type: "init", canvas: off, scale: SCALE, fps: 60, still: reduce }, [off]);
      } catch {
        worker?.terminate();
        worker = null;
      }
      if (worker) {
        const w = worker;
        const sendSize = () => {
          const m = measure();
          if (m.w === W && m.h === H) return; // mesmo tamanho (ex.: barra do navegador no celular): nada a refazer
          W = m.w; H = m.h;
          w.postMessage({ type: "size", ...m });
        };
        let ls = -1, lg = -1, raf = 0;
        const sendState = () => {
          raf = 0;
          const st = pageState();
          if (Math.abs(st.scroll - ls) > 0.002 || Math.abs(st.ground - lg) > 0.01) {
            ls = st.scroll; lg = st.ground;
            w.postMessage({ type: "state", ...st });
          }
        };
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(sendState); };
        const onVis = () => w.postMessage({ type: "visible", visible: !document.hidden });
        sendState(); sendSize();
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", sendSize);
        document.addEventListener("visibilitychange", onVis);
        return () => {
          cancelAnimationFrame(raf);
          window.removeEventListener("scroll", onScroll);
          window.removeEventListener("resize", sendSize);
          document.removeEventListener("visibilitychange", onVis);
          w.terminate();
          cv.remove();
        };
      }
    }

    /* ---------- sem worker (e a página de espera): desenha aqui ---------- */
    const ctx = cv.getContext("2d");
    if (!ctx) { cv.remove(); return; }
    const engine = createShoreEngine(screen, SCALE);
    // página de espera: a frase vira areia escrita na praia (components/sandText.ts), num canvas por baixo do mar,
    // na resolução da tela; o mar guarda onde a água passou (máscara em baixa resolução) para a areia ir se misturando
    const textEl = screen ? document.querySelector<HTMLElement>("[data-sand-text]") : null;
    const TS = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    const tc = textEl ? document.createElement("canvas") : null;
    if (tc) box.insertBefore(tc, cv);
    const tctx = tc?.getContext("2d") ?? null;
    let sand: ReturnType<typeof createSandText> | null = null;
    const maskOf = (scale: number, w: number, h: number) => {
      if (!textEl) return null;
      const off = document.createElement("canvas");
      off.width = w; off.height = h;
      const o = off.getContext("2d");
      if (!o) return null;
      const cr = cv.getBoundingClientRect();
      textEl.querySelectorAll("span").forEach((sp) => {
        const st = getComputedStyle(sp);
        const r = sp.getBoundingClientRect();
        o.font = `${st.fontWeight} ${parseFloat(st.fontSize) * scale}px ${st.fontFamily}`;
        o.textAlign = "center";
        o.textBaseline = "alphabetic";
        // mesmo espaçamento entre letras do CSS, para a frase desenhada cair em cima da frase da página
        const ls = parseFloat(st.letterSpacing);
        if ("letterSpacing" in o) (o as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(isNaN(ls) ? 0 : ls) * scale}px`;
        const m = o.measureText(sp.textContent ?? "");
        const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
        const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
        const base = (r.top - cr.top) * scale + (r.height * scale - (asc + desc)) / 2 + asc;
        o.fillStyle = "#000";
        o.fillText(sp.textContent ?? "", (r.left - cr.left + r.width / 2) * scale, base);
      });
      const px = o.getImageData(0, 0, w, h).data;
      const mask = new Float32Array(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3] / 255;
      return mask;
    };
    const paintSand = () => { if (sand && tctx) sand.render(tctx, (x, y) => engine.mixAt(x * SCALE, y * SCALE)); };
    const buildText = () => {
      if (!textEl || !tc || !tctx) return;
      engine.setTextMask(maskOf(SCALE, W, H));
      const r = cv.getBoundingClientRect();
      const tw = Math.max(1, Math.round(r.width * TS)), th = Math.max(1, Math.round(r.height * TS));
      tc.width = tw; tc.height = th;
      const m = maskOf(TS, tw, th);
      sand = m ? createSandText(m, tw, th, TS, "pink") : null; // "pink": areia rosada (o Nani viu a versão "sand", cavada sem rosa, e preferiu o rosa)
      paintSand();
      // a frase da página fica só para leitores de tela e para quem está sem JavaScript
      if (sand) textEl.style.color = "transparent";
    };
    const resize = () => {
      const m = measure();
      if (m.w === W && m.h === H) return; // mesmo tamanho: não apaga o canvas (evita piscar no celular)
      W = m.w; H = m.h;
      cv.width = W; cv.height = H;
      engine.setSize(W, H, m.nav);
      buildText();
    };
    const paint = (t: number) => { const st = pageState(); ctx.putImageData(engine.draw(t, st.scroll, st.ground), 0, 0); };

    let raf = 0, last = 0, fps = 24, slow = 0, lastSand = 0;
    // aparelho lento (desenho passando de 10 ms): a onda passa a 12 quadros por segundo
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || now - last < 1000 / fps) return;
      last = now;
      const a = performance.now();
      paint(now / 1000);
      if (performance.now() - a > 10 && ++slow > 20) fps = 12;
      // a areia da frase se mistura devagar: redesenha algumas vezes por segundo
      if (sand && now - lastSand > 300) { lastSand = now; paintSand(); }
    };
    resize();
    // a frase usa a fonte do site: refaz a máscara quando a fonte terminar de carregar
    if (screen) document.fonts.ready.then(buildText);
    paint(tStill);
    // tela cheia no celular: a barra do navegador aparecendo e sumindo muda só a altura; não redesenha por isso
    let lastW = window.innerWidth;
    const onResize = () => {
      if (screen && window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      resize(); paint(tStill);
    };
    const onScroll = () => paint(tStill);
    window.addEventListener("resize", onResize);
    if (reduce) window.addEventListener("scroll", onScroll, { passive: true });
    else raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      cv.remove();
      tc?.remove();
      if (textEl) textEl.style.color = "";
    };
  }, [variant]);

  return <div ref={ref} className={variant === "screen" ? s.screen : s.sea} aria-hidden="true" />;
}
