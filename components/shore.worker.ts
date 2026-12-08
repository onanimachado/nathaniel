/*
 * Worker do mar do cabeçalho: desenha a onda fora da linha principal do navegador.
 * A página só manda o tamanho e o estado da rolagem; o desenho pixel a pixel acontece aqui,
 * então a rolagem fica lisa no celular e a onda não para enquanto a página rola.
 */
import { createShoreEngine } from "./shoreEngine";

type Msg =
  | { type: "init"; canvas: OffscreenCanvas; scale: number; fps: number; still: boolean }
  | { type: "size"; w: number; h: number; nav: number }
  | { type: "state"; scroll: number; ground: number }
  | { type: "visible"; visible: boolean };

let engine: ReturnType<typeof createShoreEngine> | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let canvas: OffscreenCanvas | null = null;
let scroll = 0, ground = 1, visible = true, still = false;
let fps = 30, slow = 0, last = 0, timer = 0;

const paint = (t: number) => {
  if (!engine || !ctx) return;
  ctx.putImageData(engine.draw(t, scroll, ground), 0, 0);
};

const loop = () => {
  timer = 0;
  if (!visible || still) return;
  const now = performance.now();
  if (now - last >= 1000 / fps - 4) {
    last = now;
    const a = performance.now();
    paint(now / 1000);
    // aparelho lento: desce para 30 e depois 20 quadros por segundo
    const took = performance.now() - a;
    if (took > 1000 / fps * 0.8 && ++slow > 20) { fps = fps > 30 ? 30 : 20; slow = 0; }
  }
  // no compasso da tela quando o navegador deixa (mais liso); senão, por relógio
  const w = self as unknown as { requestAnimationFrame?: (cb: () => void) => number };
  timer = w.requestAnimationFrame ? w.requestAnimationFrame(loop) : (self.setTimeout(loop, 1000 / fps / 2) as unknown as number);
};
const start = () => { if (!timer) loop(); };

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === "init") {
    canvas = m.canvas;
    ctx = canvas.getContext("2d");
    engine = createShoreEngine(false, m.scale);
    fps = m.fps; still = m.still;
  } else if (m.type === "size") {
    if (!canvas || !engine) return;
    canvas.width = m.w; canvas.height = m.h;
    engine.setSize(m.w, m.h, m.nav);
    paint(still ? 2 : performance.now() / 1000);
    start();
  } else if (m.type === "state") {
    scroll = m.scroll; ground = m.ground;
    if (still) paint(2);
  } else if (m.type === "visible") {
    visible = m.visible;
    if (visible) start();
  }
};
