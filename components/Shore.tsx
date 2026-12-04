"use client";

import { useEffect, useRef } from "react";
import s from "./Shore.module.css";

/* Vai e vem da onda (6 s, com respiro irregular), no relógio da página: o som do mar usa o mesmo ritmo. */
export const swashAt = (t: number) => 0.5 - 0.5 * Math.cos((t / 6) * Math.PI * 2) * (0.85 + 0.15 * Math.sin(t * 0.7));

/*
 * O mar do cabeçalho [nov/2026, aprovado pelo Nani]: a água ocupa o menu inteiro e, logo abaixo dele,
 * a espuma lambe a página como uma beira de praia, deixando areia molhada quando volta.
 * Referências do Nani: fotos de beira de praia com espuma rendada. Desenhado em canvas, quadro a quadro,
 * em resolução reduzida (mais leve), a ~30 quadros por segundo e só com a aba visível.
 * A onda vai e volta a cada 6 s e a maré sobe um pouco com a rolagem. Com "reduzir movimento", fica parada.
 */
/* variant "header": mar no menu, beirinha abaixo dele. "screen": a tela inteira (abertura "Em breve"), a onda passa por cima do texto. */
export default function Shore({ variant = "header" }: { variant?: "header" | "screen" }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const header = cv?.parentElement;
    if (!cv || !header) return;
    const screen = variant === "screen";
    const M = screen ? 3 : 1; // multiplicador das medidas da espuma na tela cheia
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // ruído suave 2D (value noise, 3 oitavas), azulejado
    const N = 256;
    const base = new Float32Array(N * N);
    for (let i = 0; i < base.length; i++) base[i] = Math.random();
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const sm = (t: number) => t * t * (3 - 2 * t);
    const vnoise = (x: number, y: number, cell: number) => {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell), fx = sm(x / cell - gx), fy = sm(y / cell - gy);
      const m = (N / cell) | 0;
      const a = (i: number, j: number) => base[(((j % m) + m) % m) * N + (((i % m) + m) % m)];
      return lerp(lerp(a(gx, gy), a(gx + 1, gy), fx), lerp(a(gx, gy + 1), a(gx + 1, gy + 1), fx), fy);
    };
    const tex = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) tex[y * N + x] = vnoise(x, y, 32) * 0.5 + vnoise(x, y, 8) * 0.3 + vnoise(x, y, 4) * 0.2;
    const T = (x: number, y: number) => tex[((y | 0) & 255) * N + ((x | 0) & 255)];
    const line = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) line[i] = vnoise(i * 0.25, 7, 8) * 0.6 + vnoise(i, 31, 8) * 0.4;
    const L = (x: number) => { const i = Math.floor(x), f = x - i; return lerp(line[i & 1023], line[(i + 1) & 1023], sm(f)); };

    const SCALE = screen ? (window.matchMedia("(max-width: 700px)").matches ? 0.8 : 0.6) : 1; // cabeçalho em resolução cheia (menos pixelado, pedido do Nani) // resolução reduzida: o canvas amplia suave
    let W = 1, H = 1, navH = 0;
    let img = ctx.createImageData(1, 1);
    // página de espera: a frase entra no desenho do mar, para a água e a areia molhada mexerem nela
    let textMask: Float32Array | null = null;
    const buildTextMask = () => {
      textMask = null;
      const el = screen ? document.querySelector<HTMLElement>("[data-sand-text]") : null;
      if (!el) return;
      const off = document.createElement("canvas");
      off.width = W; off.height = H;
      const o = off.getContext("2d");
      if (!o) return;
      const cr = cv.getBoundingClientRect();
      el.querySelectorAll("span").forEach((sp) => {
        const st = getComputedStyle(sp);
        const r = sp.getBoundingClientRect();
        o.font = `${st.fontWeight} ${parseFloat(st.fontSize) * SCALE}px ${st.fontFamily}`;
        o.textAlign = "center";
        o.textBaseline = "alphabetic";
        // mesmo espaçamento entre letras do CSS, para a frase desenhada cair em cima da frase da página
        const ls = parseFloat(st.letterSpacing);
        if ("letterSpacing" in o) (o as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(isNaN(ls) ? 0 : ls) * SCALE}px`;
        const m = o.measureText(sp.textContent ?? "");
        const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
        const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
        const base = (r.top - cr.top) * SCALE + (r.height * SCALE - (asc + desc)) / 2 + asc;
        o.fillStyle = "#000";
        o.fillText(sp.textContent ?? "", (r.left - cr.left + r.width / 2) * SCALE, base);
      });
      const px = o.getImageData(0, 0, W, H).data;
      textMask = new Float32Array(W * H);
      for (let i = 0; i < textMask.length; i++) textMask[i] = px[i * 4 + 3] / 255;
    };
    const textAt = (x: number, y: number) => {
      if (!textMask) return 0;
      const xi = x | 0, yi = y | 0;
      if (xi < 0 || yi < 0 || xi >= W || yi >= H) return 0;
      return textMask[yi * W + xi];
    };
    // areia de base da página de espera (mesma cor do CSS), para a água e a areia molhada serem opacas sobre a frase
    const sandAt = (y: number, gx: number, gy: number) => {
      const q = y / H, g = (T(gx * 3.3 + 51, gy * 3.3) - 0.5) * 16;
      const c = q < 0.6 ? [lerp(212, 226, q / 0.6), lerp(191, 210, q / 0.6), lerp(149, 176, q / 0.6)] : [lerp(226, 232, (q - 0.6) / 0.4), lerp(210, 218, (q - 0.6) / 0.4), lerp(176, 187, (q - 0.6) / 0.4)];
      return [c[0] + g, c[1] + g, c[2] + g];
    };
    const pink = [214, 123, 191], pinkWet = [168, 84, 146];
    let wet = new Float32Array(1);
    const resize = () => {
      const r = cv.getBoundingClientRect();
      const nw = Math.max(1, Math.round(r.width * SCALE)), nh = Math.max(1, Math.round(r.height * SCALE));
      if (nw === W && nh === H && img) return; // mesmo tamanho: não apaga o canvas (evita piscar no celular)
      W = nw; H = nh;
      navH = screen ? 0 : header.getBoundingClientRect().height * SCALE;
      cv.width = W; cv.height = H;
      img = ctx.createImageData(W, H);
      wet = new Float32Array(W);
      buildTextMask();
    };

    // água funda, turquesa, rasa e transparente; espuma; areia molhada
    const deep = [23, 92, 116], mid = [63, 172, 186], shallow = [150, 214, 210], foam = [247, 246, 238], wetSand = [150, 118, 70];

    const draw = (t: number) => {
      const d = img.data;
      const scroll = Math.min(1, window.scrollY / 900);
      // sombra e areia molhada só depois que o vídeo da abertura passa (pedido do Nani): sobre o vídeo a onda fica limpa
      let ground = 1;
      const hero = screen ? null : document.querySelector<HTMLElement>('[aria-labelledby="hero-title"]');
      if (hero) {
        const hr = hero.getBoundingClientRect();
        const videoEnd = hr.top + hr.height * 0.85;
        const stripY = header.getBoundingClientRect().bottom + 30;
        ground = Math.max(0, Math.min(1, (stripY - videoEnd) / 150));
      }
      // dos cupons de serviço ("Welcome To the Groovy Beach.") em diante, a sombra e a areia molhada somem (pedido do Nani)
      const svc = screen ? null : document.getElementById("servicos");
      if (svc) {
        const sr = svc.getBoundingClientRect();
        const stripY = header.getBoundingClientRect().bottom + 30;
        // a partir dos cupons, sem sombra até o fim da página
        ground *= 1 - Math.max(0, Math.min(1, (stripY - sr.top + 40) / 120));
      }
      const swash = swashAt(t);
      d.fill(0);
            // tudo em pixels de tela (P), não em proporção da faixa: a beirinha é pequena, mas a oscilação precisa de amplitude
      const P = SCALE;
      const reach = screen ? H * (0.04 + 0.66 * swash) : navH + P * (3 + 7 * swash + 4 * scroll);
      const retreating = Math.sin((t / 6) * Math.PI * 2) < 0;
      const drift = t * 9;
      for (let x = 0; x < W; x++) {
        const X = x / SCALE;
        // línguas de espuma espaçadas: trechos quase retos e, de vez em quando, uma língua comprida avançando,
        // com períodos irregulares e cada uma respirando no seu tempo (orgânico, como nas fotos de referência)
        const s1 = 0.5 + 0.5 * Math.sin(X / (170 + 90 * L(X / 900 + 3)) + 3 * L(X / 600) + t * 0.22);
        const s2 = 0.5 + 0.5 * Math.sin(X / (95 + 40 * L(X / 500 + 11)) - t * 0.31 + 1.7);
        const tongue = Math.pow(s1, 4) * 26 + Math.pow(s2, 6) * 12 * (0.6 + 0.4 * Math.sin(t * 0.5 + X / 400));
        const edge = Math.max(navH + P, reach + P * M * (tongue + 2.2 * (L(X / 11 + t * 0.4) - 0.5) + 1.5 * Math.sin(X / 37 + t)));
        // areia molhada: começa um pouco além da água (a onda encharca mais que cobre) e seca devagar
        const soak = edge + P * (screen ? 6 : 10);
        if (soak > wet[x]) wet[x] = soak; else wet[x] -= (retreating ? 0.03 : 0.01) * (screen ? 4 : 1);
        const rimW = P * M * (2.5 + 3 * L(X / 6 + 40));
        const laceW = P * M * (9 + 10 * L(X / 30 + 9));
        const yEnd = Math.min(H, Math.max(edge, wet[x]) + P * M * 12);
        for (let y = 0; y < yEnd; y++) {
          const i = (y * W + x) * 4, dist = edge - y;
          let r = 0, g = 0, b = 0, a = 0;
          if (dist > 0) {
            const depth = Math.min(0.85, dist / (P * 30 * M * (screen ? 2 : 1) + navH * 0.6));
            const k = 1 - y / H;
            if (depth < 0.5) { const q = depth * 2; r = lerp(shallow[0], mid[0], q); g = lerp(shallow[1], mid[1], q); b = lerp(shallow[2], mid[2], q); }
            else { const q = (depth - 0.5) * 2 * (0.5 + 0.5 * k); r = lerp(mid[0], deep[0], q); g = lerp(mid[1], deep[1], q); b = lerp(mid[2], deep[2], q); }
            // cabeçalho: água opaca, nada da página aparece por trás dela (pedido do Nani); na página de espera segue translúcida
            a = screen ? Math.min(0.96, 0.32 + depth * 0.9) : 1;
            // sob o menu a água é opaca (o conteúdo da página não aparece por trás) e vai ficando transparente suave
            const solid = Math.max(0, Math.min(1, (navH + 14 * SCALE * 2 - y) / (14 * SCALE * 2)));
            a = lerp(a, 1, solid);
            const ripple = T(X * 0.9 + drift, (y / SCALE) * 2.4 - t * 14);
            const lift = (ripple - 0.5) * 38 * depth;
            r += lift; g += lift; b += lift;
            const n = T(X * 1.6 - drift * 0.6, (y / SCALE) * 1.6 + t * 6);
            let f = dist < rimW ? Math.min(1, 0.75 + (n - 0.3)) : 0;
            if (dist < laceW) {
              const m = T(X * 2.2 + drift * 0.2, (y / SCALE) * 2.2 + t * 4);
              const ridge = 1 - Math.abs(m - 0.5) * 2;
              const fade = 1 - dist / laceW;
              f = Math.max(f, Math.min(1, Math.max(0, (ridge - (0.86 - 0.22 * fade)) * 7)) * (0.55 + 0.45 * fade));
              if (n > 0.7 - 0.2 * fade) f = Math.max(f, 0.6 * fade);
            }
            const patch = T(X * 0.7 + drift * 0.3 + 90, (y / SCALE) * 0.9 - t * 9);
            const far = Math.max(0, 1 - dist / (P * 26 * M));
            f = Math.max(f, Math.min(1, Math.max(0, (patch - 0.66) * 6)) * far * 0.85);
            r = lerp(r, foam[0], f); g = lerp(g, foam[1], f); b = lerp(b, foam[2], f);
            a = Math.max(a, f * 0.98);
            if (textMask) {
              // embaixo da água: a frase aparece pela água, tremendo com a refração, mais apagada quanto mais fundo
              const dx = (ripple - 0.5) * 9 * P, dy = (T(X * 0.7 - drift, (y / SCALE) * 1.9 + t * 11) - 0.5) * 7 * P;
              const gc = sandAt(y, X, y / SCALE);
              const m = textAt(x + dx, y + dy) * (1 - depth * 0.7);
              const base = [lerp(gc[0], pinkWet[0], m), lerp(gc[1], pinkWet[1], m), lerp(gc[2], pinkWet[2], m)];
              r = lerp(base[0], r, a); g = lerp(base[1], g, a); b = lerp(base[2], b, a); a = 1;
            }
          } else {
            const w = wet[x] - y;
            if (w > 0 && textMask) {
              // areia molhada sobre a frase: a letra fica mais escura e meio borrada, como escrita na areia que a onda lambeu
              const k = Math.min(1, w / (P * 14));
              const gc = sandAt(y, X, y / SCALE);
              const soakT = Math.min(1, w / (P * 40));
              const m = textAt(x, y) * (1 - 0.3 * soakT);
              const pc = [lerp(pink[0], pinkWet[0], soakT), lerp(pink[1], pinkWet[1], soakT), lerp(pink[2], pinkWet[2], soakT)];
              r = lerp(lerp(gc[0], wetSand[0], 0.3), pc[0], m); g = lerp(lerp(gc[1], wetSand[1], 0.3), pc[1], m); b = lerp(lerp(gc[2], wetSand[2], 0.3), pc[2], m);
              a = k;
            } else if (w > 0) {
              a = Math.min(1, w / (P * 14)) * (screen ? 0.3 : 0.5) * ground;
              r = wetSand[0]; g = wetSand[1]; b = wetSand[2];
              if (T(X * 2.2, (y / SCALE) * 2.2) > 0.78) { r += 30; g += 30; b += 30; }
            }
            // sombra da espuma sobre a página, logo além da beira: dá volume à onda
            const sh = -dist / (P * 11 * M);
            if (sh < 1 && ground > 0) { const k = (1 - sh) * (1 - sh) * 0.5 * ground; r = lerp(r, 18, k / Math.max(a + k, 1e-3)); g = lerp(g, 44, k / Math.max(a + k, 1e-3)); b = lerp(b, 52, k / Math.max(a + k, 1e-3)); a = Math.min(1, a + k); }
            // borda suavizada (anti-serrilhado): meio pixel de espuma se mistura com o que está fora
            if (dist > -P) { const e = 1 + dist / P; r = lerp(r, foam[0], e); g = lerp(g, foam[1], e); b = lerp(b, foam[2], e); a = Math.max(a, e * 0.95); }
            if (dist > -P * 5 * M && T(X * 3.1 + 17, (y / SCALE) * 3.1) > 0.85) { r = foam[0]; g = foam[1]; b = foam[2]; a = Math.max(a, 0.5 * (1 + dist / (P * 5 * M))); }
          }
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a * 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    const touch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
    let raf = 0, last = 0, fps = touch ? 20 : 24, slow = 0, scrolling = 0;
    // celular: enquanto o dedo rola a página a onda espera (a rolagem fica lisa) e volta logo depois
    const onTouchScroll = () => { scrolling = performance.now() + 140; };
    if (touch && !screen) window.addEventListener("scroll", onTouchScroll, { passive: true });
    const tStill = 2;
    // aparelho lento (desenho passando de 10 ms): a onda passa a 12 quadros por segundo, para não travar o vídeo
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || now - last < 1000 / fps || now < scrolling) return;
      last = now;
      const a = performance.now();
      draw(now / 1000);
      if (performance.now() - a > 10 && ++slow > 20) fps = 12;
    };
    resize();
    // a frase usa a fonte do site: refaz a máscara quando a fonte terminar de carregar
    if (screen) document.fonts.ready.then(() => buildTextMask());
    draw(tStill);
    // tela cheia no celular: a barra do navegador aparecendo e sumindo muda só a altura; não redesenha por isso
    let lastW = window.innerWidth;
    const onResize = () => {
      if (screen && window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      resize(); draw(tStill);
    };
    const onScroll = () => draw(tStill);
    window.addEventListener("resize", onResize);
    if (reduce) window.addEventListener("scroll", onScroll, { passive: true });
    else raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onTouchScroll);
    };
  }, [variant]);

  return <canvas ref={ref} className={variant === "screen" ? s.screen : s.sea} aria-hidden="true" />;
}
