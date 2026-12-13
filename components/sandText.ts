/*
 * Frase da página de espera escrita com areia (pedido do Nani, dez/2026: "como se alguém tivesse escrito
 * na beira da praia"). As letras são de areia rosada, granulada, com relevo leve (luz de cima à esquerda) e
 * borda irregular de grão. Quando a água passa, a areia da letra se mistura com a areia da praia: os grãos
 * escorregam um pouco, a borda se espalha, grãos rosa saem da letra e grãos bege entram nela. Nunca some:
 * a mistura vai até 60% (shoreEngine.mixAt) e a frase continua legível.
 * Desenha num canvas próprio, por baixo do mar, na resolução da tela; só redesenha quando a mistura muda.
 */
type MixAt = (cssX: number, cssY: number) => number;

/* tone "sand": letra cavada na própria areia da praia, sem rosa (sulco mais escuro e úmido, borda de areia
   amontoada mais clara em volta); "pink": letra de areia rosada em relevo. */
export type SandTone = "sand" | "pink";

export function createSandText(mask: Float32Array, w: number, h: number, TS: number, tone: SandTone = "sand") {
  const dug = tone === "sand";
  // área da frase (com folga para os grãos que escorregam)
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 0.02) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const pad = Math.ceil(14 * TS);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const bw = Math.max(1, x1 - x0 + 1), bh = Math.max(1, y1 - y0 + 1);
  const n = bw * bh;
  const mk = new Float32Array(n);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) mk[y * bw + x] = mask[(y + y0) * w + x + x0];
  // máscara borrada (para onde a areia da letra se espalha)
  const blur = (src: Float32Array, r: number) => {
    const tmp = new Float32Array(n), out = new Float32Array(n), k = 2 * r + 1;
    for (let y = 0; y < bh; y++) { let acc = 0; for (let x = -r; x <= r; x++) acc += src[y * bw + Math.min(bw - 1, Math.max(0, x))];
      for (let x = 0; x < bw; x++) { tmp[y * bw + x] = acc / k; acc += src[y * bw + Math.min(bw - 1, x + r + 1)] - src[y * bw + Math.max(0, x - r)]; } }
    for (let x = 0; x < bw; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += tmp[Math.min(bh - 1, Math.max(0, y)) * bw + x];
      for (let y = 0; y < bh; y++) { out[y * bw + x] = acc / k; acc += tmp[Math.min(bh - 1, y + r + 1) * bw + x] - tmp[Math.max(0, y - r) * bw + x]; } }
    return out;
  };
  const soft = blur(blur(mk, Math.max(1, Math.round(1.2 * TS))), Math.max(1, Math.round(1.2 * TS)));
  const wide = blur(blur(mk, Math.round(5 * TS)), Math.round(5 * TS));
  // grãos (aleatório por pixel) e ruído suave para o escorregar da areia
  const g1 = new Float32Array(n), g2 = new Float32Array(n), g3 = new Float32Array(n);
  for (let i = 0; i < n; i++) { g1[i] = Math.random(); g2[i] = Math.random(); g3[i] = Math.random(); }
  const C = Math.max(4, Math.round(7 * TS)), gw = Math.ceil(bw / C) + 2, gh = Math.ceil(bh / C) + 2;
  const gridA = new Float32Array(gw * gh).map(() => Math.random()), gridB = new Float32Array(gw * gh).map(() => Math.random());
  const smooth = (g: Float32Array, x: number, y: number) => {
    const fx = x / C, fy = y / C, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const at = (arr: Float32Array, x: number, y: number) => {
    const xi = x | 0, yi = y | 0;
    return xi < 0 || yi < 0 || xi >= bw || yi >= bh ? 0 : arr[yi * bw + xi];
  };
  const img = new ImageData(bw, bh);
  const d32 = new Uint32Array(img.data.buffer);
  const mixCache = new Float32Array(n);
  // areia da praia (mesmo degradê do CSS da página) e areia rosa da letra
  const sandAt = (y: number) => {
    const q = y / h;
    return q < 0.6 ? [212 + 14 * q / 0.6, 191 + 19 * q / 0.6, 149 + 27 * q / 0.6] : [226 + 6 * (q - 0.6) / 0.4, 210 + 8 * (q - 0.6) / 0.4, 176 + 11 * (q - 0.6) / 0.4];
  };
  const pink = [208, 128, 168];
  const o = Math.max(1, Math.round(1.4 * TS));

  const render = (ctx: CanvasRenderingContext2D, mixAt: MixAt) => {
    // mistura de cada ponto (lida do mar, em pixels de CSS), uma vez por desenho
    for (let y = 0; y < bh; y += 2) for (let x = 0; x < bw; x += 2) {
      const v = mixAt((x + x0) / TS, (y + y0) / TS), i = y * bw + x;
      mixCache[i] = v; if (x + 1 < bw) mixCache[i + 1] = v; if (y + 1 < bh) { mixCache[i + bw] = v; if (x + 1 < bw) mixCache[i + bw + 1] = v; }
    }
    for (let y = 0; y < bh; y++) {
      const sand = sandAt(y + y0);
      for (let x = 0; x < bw; x++) {
        const i = y * bw + x, m = mixCache[i];
        // a areia escorrega: para cima (a onda puxa de volta para o mar) e um pouco para os lados
        const dx = (smooth(gridA, x, y) - 0.5) * 9 * TS * m, dy = -smooth(gridB, x, y) * 6 * TS * m;
        const sx = x + dx, sy = y + dy;
        const core = at(soft, sx, sy), spread = at(wide, sx, sy);
        const g = g1[i];
        // borda de grão: irregular, e mais espalhada quanto mais misturada
        const v = core * (1 - 0.45 * m) + spread * 0.55 * m + (g - 0.5) * (0.32 + 0.4 * m);
        let a = (v - 0.42) / 0.14; a = a < 0 ? 0 : a > 1 ? 1 : a;
        // grãos da letra soltos em volta dela
        if (a < 1 && g2[i] < spread * (0.18 + 0.7 * m)) a = Math.max(a, 0.85);
        if (a <= 0) {
          // letra cavada: a areia tirada do sulco fica amontoada em volta, um pouco mais clara
          const ring = dug ? spread * (1 - core) * 1.7 * (1 - 0.6 * m) : 0;
          if (ring > 0.06) {
            const sh = (g - 0.5) * 30 + 16;
            const R = Math.min(255, sand[0] + sh) | 0, G = Math.min(255, sand[1] + sh) | 0, B = Math.min(255, sand[2] + sh) | 0;
            d32[i] = ((Math.min(0.75, ring) * 255) << 24) | (B << 16) | (G << 8) | R;
          } else d32[i] = 0;
          continue;
        }
        // cor: areia da letra granulada; grãos da praia entrando na letra conforme mistura
        const ink = dug ? [sand[0] * 0.8, sand[1] * 0.76, sand[2] * 0.7] : pink;
        let r = ink[0] + (sand[0] - ink[0]) * 0.55 * m, gg = ink[1] + (sand[1] - ink[1]) * 0.55 * m, b = ink[2] + (sand[2] - ink[2]) * 0.55 * m;
        if (g3[i] < 0.12 + 0.35 * m) { const k = 0.6 + 0.4 * m; r += (sand[0] - r) * k; gg += (sand[1] - gg) * k; b += (sand[2] - b) * k; }
        const shade = (g - 0.5) * 34 + (g2[i] > 0.97 ? 38 : 0) - (g3[i] > 0.93 ? 30 : 0);
        // relevo: luz de cima à esquerda, sombra embaixo à direita (some aos poucos com a mistura)
        // (letra cavada: ao contrário, a borda de cima fica na sombra e a de baixo pega luz)
        const rel = (at(soft, sx - o, sy - o) - at(soft, sx + o, sy + o)) * (dug ? -70 : 46) * (1 - 0.8 * m);
        r += shade + rel; gg += shade + rel; b += shade + rel;
        const R = r < 0 ? 0 : r > 255 ? 255 : r | 0, G = gg < 0 ? 0 : gg > 255 ? 255 : gg | 0, B = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        d32[i] = (((a * 255) | 0) << 24) | (B << 16) | (G << 8) | R;
      }
    }
    ctx.putImageData(img, x0, y0);
  };
  return { render };
}
