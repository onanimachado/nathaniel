/*
 * Motor de desenho do mar (components/Shore.tsx), sem DOM: roda na página ou num worker (shore.worker.ts).
 * O worker tira o desenho, pixel a pixel, da linha principal do navegador: a rolagem do celular não trava
 * e a onda continua andando enquanto a página rola.
 */

/* Vai e vem da onda (6 s, com respiro irregular), no relógio da página: o som do mar usa o mesmo ritmo. */
export const swashAt = (t: number) => 0.5 - 0.5 * Math.cos((t / 6) * Math.PI * 2) * (0.85 + 0.15 * Math.sin(t * 0.7));

export function createShoreEngine(screen: boolean, SCALE: number) {
    const M = screen ? 3 : 1; // multiplicador das medidas da espuma na tela cheia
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

    let W = 1, H = 1, navH = 0;
    let img = new ImageData(1, 1);
    let textMask: Float32Array | null = null;
    let cEdge = new Float32Array(0), cRim = new Float32Array(0), cLace = new Float32Array(0), cOff = new Float32Array(0), cWdt = new Float32Array(0), cCrestEnd = new Float32Array(0), cYEnd = new Int32Array(0);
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
    const setSize = (w: number, h: number, nav: number) => {
      W = w; H = h; navH = nav;
      img = new ImageData(W, H);
      wet = new Float32Array(W);
    };
    // a frase vai se desmanchando com a água, aos poucos (pedido do Nani, dez/2026): cada pixel guarda quanto tempo
    // ficou embaixo d'água (erosão) e some quando passa do seu limite, que varia em grãos e pedaços (ruído),
    // então a letra se desfaz em migalhas, como escrita na areia. Recomeça inteira a cada visita.
    let ero = new Float32Array(0), thr = new Float32Array(0), cov = new Float32Array(0);
    let tx0 = 0, tx1 = 0, ty0 = 0, ty1 = -1, lastT = -1;
    const ERODE_RATE = 1 / 10; // por segundo embaixo d'água: começa a desbotar em ~5 s e chega ao máximo em ~1 min (pedido do Nani: ninguém fica muito tempo na página)
    const setTextMask = (m: Float32Array | null) => {
      textMask = m; lastT = -1;
      if (!m) { ty1 = -1; return; }
      ero = new Float32Array(W * H); thr = new Float32Array(W * H); cov = new Float32Array(W * H);
      tx0 = W; tx1 = -1; ty0 = H; ty1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        // contorno um pouco mais largo que a letra (cobre o serrilhado da frase da página quando ela some)
        let c = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = textAt(x + dx, y + dy); if (v > c) c = v; }
        cov[i] = Math.min(1, c * 2);
        if (cov[i] > 0) { if (x < tx0) tx0 = x; if (x > tx1) tx1 = x; if (y < ty0) ty0 = y; if (y > ty1) ty1 = y; }
        const X = x / SCALE, Y = y / SCALE;
        const n = T(X * 0.45 + 200, Y * 0.45 + 70) * 0.6 + T(X * 2.6 + 13, Y * 2.6) * 0.4;
        thr[i] = Math.max(0.08, (n - 0.25) / 0.5);
      }
    };
    // quanto da letra já se desfez neste pixel (0 inteira, 1 sumiu)
    // nunca some de todo (pedido do Nani: sempre dá para ler, só vai se integrando na areia): a maior parte da letra
    // desbota até ~45%, e só migalhas soltas (os pontos de limite mais baixo) vão quase até o fim
    const goneAt = (i: number) => {
      const e = (ero[i] - thr[i]) / 0.18;
      if (e <= 0) return 0;
      const crumb = (0.35 - thr[i]) / 0.2, cap = 0.45 + 0.4 * (crumb <= 0 ? 0 : crumb >= 1 ? 1 : crumb);
      return (e >= 1 ? 1 : e) * cap;
    };

    // água funda, turquesa, rasa e transparente; espuma; areia molhada
    const deep = [23, 92, 116], mid = [63, 172, 186], shallow = [150, 214, 210], foam = [247, 246, 238], wetSand = [150, 118, 70];

    const draw = (t: number, scroll: number, ground: number) => {
      const d = img.data;
      const d32 = new Uint32Array(d.buffer, d.byteOffset, d.length >> 2); // pixels RGBA (little-endian)
      const swash = swashAt(t);
      const dt = lastT < 0 ? 0 : Math.max(0, Math.min(0.12, t - lastT)); lastT = t;
      d.fill(0);
            // tudo em pixels de tela (P), não em proporção da faixa: a beirinha é pequena, mas a oscilação precisa de amplitude
      const P = SCALE;
      const reach = screen ? H * (0.04 + 0.66 * swash) : navH + P * (4 + 13 * swash + 4 * scroll); // cabeçalho: vai e vem maior (pedido do Nani: mais movimento)
      // crista: mais alta quando a onda avança, baixa quando ela recua
      const vel = (swashAt(t + 0.1) - swash) * 10;
      const crestAmt = screen ? 0 : Math.max(0.35, Math.min(1, 0.55 + vel * 1.4));
      const sp = screen ? 1 : 1.7; // velocidade das línguas e da beira no cabeçalho
      const retreating = Math.sin((t / 6) * Math.PI * 2) < 0;
      const drift = t * 9;
      // areia seca por cima do pedaço da frase que a água já levou (a frase da página fica embaixo do canvas),
      // com uma mancha rosa bem fraquinha onde a tinta se dissolveu
      let cr = 0, cg = 0, cb = 0, ca = 0;
      const coverText = (x: number, y: number) => {
        const i = y * W + x, gone = goneAt(i);
        ca = gone * cov[i];
        if (ca <= 0) { ca = 0; return; }
        const gc = sandAt(y, x / SCALE, y / SCALE), st = 0.1 * textAt(x, y);
        cr = lerp(gc[0], pinkWet[0], st); cg = lerp(gc[1], pinkWet[1], st); cb = lerp(gc[2], pinkWet[2], st);
      };
      // 1ª passada, por coluna: a beira, a renda e a crista de cada coluna
      if (cEdge.length !== W) { cEdge = new Float32Array(W); cRim = new Float32Array(W); cLace = new Float32Array(W); cOff = new Float32Array(W); cWdt = new Float32Array(W); cCrestEnd = new Float32Array(W); cYEnd = new Int32Array(W); }
      let maxY = 0;
      for (let x = 0; x < W; x++) {
        const X = x / SCALE;
        // línguas de espuma espaçadas: trechos quase retos e, de vez em quando, uma língua comprida avançando,
        // com períodos irregulares e cada uma respirando no seu tempo (orgânico, como nas fotos de referência)
        const s1 = 0.5 + 0.5 * Math.sin(X / (170 + 90 * L(X / 900 + 3)) + 3 * L(X / 600) + t * 0.22 * sp);
        const s2 = 0.5 + 0.5 * Math.sin(X / (95 + 40 * L(X / 500 + 11)) - t * 0.31 * sp + 1.7);
        const tongue = Math.pow(s1, 4) * 26 + Math.pow(s2, 6) * 12 * (0.6 + 0.4 * Math.sin(t * 0.5 + X / 400));
        const edge = Math.max(navH + P, reach + P * M * (tongue + 2.2 * (L(X / 11 + t * 0.4 * sp) - 0.5) + 1.5 * Math.sin(X / 37 + t * sp)));
        // areia molhada: começa um pouco além da água (a onda encharca mais que cobre) e seca devagar
        const soak = edge + P * (screen ? 6 : 10);
        if (soak > wet[x]) wet[x] = soak; else wet[x] -= (retreating ? 0.03 : 0.01) * (screen ? 4 : 1);
        const rimW = P * M * (2.5 + 3 * L(X / 6 + 40));
        const laceW = P * M * (9 + 10 * L(X / 30 + 9));
        const off = P * (8 + 5 * L(X / 70 + t * 0.5)) * (0.8 + 0.4 * crestAmt);
        const wdt = P * (2.4 + 1.8 * L(X / 23 + t * 0.7)) * (0.7 + 0.6 * crestAmt);
        const crestEnd = off * 1.9 + P * 14;
        const yEnd = Math.min(H, Math.max(edge, wet[x]) + P * M * 12);
        cEdge[x] = edge; cRim[x] = rimW; cLace[x] = laceW; cOff[x] = off; cWdt[x] = wdt; cCrestEnd[x] = crestEnd;
        cYEnd[x] = Math.ceil(yEnd); if (cYEnd[x] > maxY) maxY = cYEnd[x];
      }
      // 2ª passada, linha por linha (na ordem da memória da imagem: bem mais rápido)
      for (let y = 0; y < maxY; y++) {
        for (let x = 0; x < W; x++) {
          if (y >= cYEnd[x]) continue;
          const X = x / SCALE, edge = cEdge[x], rimW = cRim[x], laceW = cLace[x], off = cOff[x], wdt = cWdt[x], crestEnd = cCrestEnd[x];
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
            // só calcula espuma, renda e crista perto da beira (longe dela é só água: bem mais leve)
            let f = 0;
            if (dist < laceW) {
              const n = T(X * 1.6 - drift * 0.6, (y / SCALE) * 1.6 + t * 6);
              if (dist < rimW) f = Math.min(1, 0.75 + (n - 0.3));
              const m = T(X * 2.2 + drift * 0.2, (y / SCALE) * 2.2 + t * 4);
              const ridge = 1 - Math.abs(m - 0.5) * 2;
              const fade = 1 - dist / laceW;
              f = Math.max(f, Math.min(1, Math.max(0, (ridge - (0.86 - 0.22 * fade)) * 7)) * (0.55 + 0.45 * fade));
              if (n > 0.7 - 0.2 * fade) f = Math.max(f, 0.6 * fade);
            }
            const far = Math.max(0, 1 - dist / (P * 26 * M));
            if (far > 0) {
              const patch = T(X * 0.7 + drift * 0.3 + 90, (y / SCALE) * 0.9 - t * 9);
              f = Math.max(f, Math.min(1, Math.max(0, (patch - 0.66) * 6)) * far * 0.85);
            }
            if (crestAmt > 0 && dist < crestEnd) {
              // crista da onda (cabeçalho): uma faixa de espuma branca e rendada logo atrás da beira, que sobe quando a onda avança,
              // e a face da onda mais clara e verde-água logo atrás dela
              const cd = (dist - off) / wdt;
              if (cd > -2.6 && cd < 2.6) {
                const streak = T(X * 1.4 + t * 26, (y / SCALE) * 3.2 - t * 5);
                const crest = Math.exp(-cd * cd) * (0.45 + 0.55 * streak) * crestAmt;
                f = Math.max(f, Math.min(1, crest * 1.25));
              }
              const fd = (dist - off * 1.9) / (P * 6);
              if (fd > -2.4 && fd < 2.4) {
                const face = Math.exp(-fd * fd) * 0.35 * crestAmt;
                r = lerp(r, 120, face); g = lerp(g, 214, face); b = lerp(b, 210, face);
              }
            }
            r = lerp(r, foam[0], f); g = lerp(g, foam[1], f); b = lerp(b, foam[2], f);
            a = Math.max(a, f * 0.98);
            if (textMask) {
              // embaixo da água: a frase aparece pela água, tremendo com a refração, mais apagada quanto mais fundo
              const dx = (ripple - 0.5) * 9 * P, dy = (T(X * 0.7 - drift, (y / SCALE) * 1.9 + t * 11) - 0.5) * 7 * P;
              const gc = sandAt(y, X, y / SCALE);
              const pi = y * W + x;
              ero[pi] += dt * ERODE_RATE * (0.6 + depth);
              const m = textAt(x + dx, y + dy) * (1 - depth * 0.7) * (1 - goneAt(pi));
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
              const m = textAt(x, y) * (1 - 0.3 * soakT) * (1 - goneAt(y * W + x));
              const pc = [lerp(pink[0], pinkWet[0], soakT), lerp(pink[1], pinkWet[1], soakT), lerp(pink[2], pinkWet[2], soakT)];
              r = lerp(lerp(gc[0], wetSand[0], 0.3), pc[0], m); g = lerp(lerp(gc[1], wetSand[1], 0.3), pc[1], m); b = lerp(lerp(gc[2], wetSand[2], 0.3), pc[2], m);
              a = k;
            } else if (textMask && cov[y * W + x] > 0) {
              coverText(x, y);
              r = cr; g = cg; b = cb; a = ca;
            } else if (w > 0) {
              a = Math.min(1, w / (P * 14)) * (screen ? 0.3 : 0.5) * ground;
              r = wetSand[0]; g = wetSand[1]; b = wetSand[2];
              if (T(X * 2.2, (y / SCALE) * 2.2) > 0.78) { r += 30; g += 30; b += 30; }
            }
            // sombra da espuma sobre a página, logo além da beira: dá volume à onda
            // sem sombra no cabeçalho (pedido do Nani, dez/2026); só na página de espera
            const sh = -dist / (P * 11 * M);
            if (screen && sh < 1 && ground > 0) { const k = (1 - sh) * (1 - sh) * 0.5 * ground; r = lerp(r, 18, k / Math.max(a + k, 1e-3)); g = lerp(g, 44, k / Math.max(a + k, 1e-3)); b = lerp(b, 52, k / Math.max(a + k, 1e-3)); a = Math.min(1, a + k); }
            // borda suavizada (anti-serrilhado): meio pixel de espuma se mistura com o que está fora
            if (dist > -P) { const e = 1 + dist / P; r = lerp(r, foam[0], e); g = lerp(g, foam[1], e); b = lerp(b, foam[2], e); a = Math.max(a, e * 0.95); }
            if (dist > -P * 5 * M && T(X * 3.1 + 17, (y / SCALE) * 3.1) > 0.85) { r = foam[0]; g = foam[1]; b = foam[2]; a = Math.max(a, 0.5 * (1 + dist / (P * 5 * M))); }
          }
          // grava o pixel de uma vez (32 bits), já arredondado e limitado a 0..255
          const R = r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0, G = g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0;
          const B = b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0, A = a <= 0 ? 0 : a >= 1 ? 255 : (a * 255 + 0.5) | 0;
          d32[i >> 2] = (A << 24) | (B << 16) | (G << 8) | R;
        }
      }
      // frase fora do alcance da água neste quadro: só a areia por cima do que já se desfez
      if (textMask) for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
        if (y < cYEnd[x] || cov[y * W + x] <= 0) continue;
        coverText(x, y);
        if (ca <= 0) continue;
        d32[y * W + x] = (((ca * 255 + 0.5) | 0) << 24) | (((cb + 0.5) | 0) << 16) | (((cg + 0.5) | 0) << 8) | ((cr + 0.5) | 0);
      }
      return img;
    };
    return { setSize, setTextMask, draw };
}
