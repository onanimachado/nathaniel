"use client";

import { Children, useEffect, useRef } from "react";

/*
 * Fila infinita na horizontal, movida por transform (não por rolagem nativa), para não brigar com a
 * rolagem suave da página: a roda do mouse e o deslizar vertical continuam rolando a página normalmente.
 * Anda sozinha devagar (menos com "reduzir movimento"), para com o mouse em cima ou durante o toque,
 * e dá para arrastar com mouse ou dedo e rolar para o lado no trackpad. Repete os itens e dá a volta sem fim.
 * Só anima enquanto está visível na tela.
 */
const COPIES = 3;
const SPEED = 0.35; // px por quadro

export default function Loop({ children, className, trackClassName }: { children: React.ReactNode; className?: string; trackClassName?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);

  useEffect(() => {
    const el = box.current, tr = track.current;
    if (!el || !tr) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lap = tr.scrollWidth / COPIES;
    let x = 0, raf = 0, visible = false, hover = false, dragging = false, holdUntil = 0;
    let startX = 0, startY = 0, startPos = 0, axis: "x" | "y" | null = null, moved = false;

    const draw = () => {
      if (lap > 0) x = ((x % lap) + lap) % lap;
      tr.style.transform = `translate3d(${-x}px,0,0)`;
    };
    const tick = () => {
      raf = 0;
      if (!visible) return;
      if (!reduce && !hover && !dragging && performance.now() > holdUntil && !document.hidden) {
        x += SPEED;
        draw();
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (!raf) raf = requestAnimationFrame(tick); };

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
    io.observe(el);

    // trackpad: só o gesto lateral move a fila; o vertical segue para a página
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      x += e.deltaX;
      holdUntil = performance.now() + 1200;
      draw();
    };
    const down = (e: PointerEvent) => {
      dragging = true; axis = null; moved = false;
      startX = e.clientX; startY = e.clientY; startPos = x;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!axis && Math.abs(dx) + Math.abs(dy) > 6) axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axis === "y") { dragging = false; return; } // gesto vertical: deixa a página rolar
      if (axis === "x") {
        moved = true;
        x = startPos - dx;
        draw();
      }
    };
    const up = () => {
      if (dragging) holdUntil = performance.now() + 1500;
      dragging = false;
    };
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };
    const enter = (e: PointerEvent) => { if (e.pointerType === "mouse") hover = true; };
    const leave = () => { hover = false; };
    const resize = () => { lap = tr.scrollWidth / COPIES; draw(); };

    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    window.addEventListener("resize", resize);
    draw();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div ref={box} className={className}>
      <div ref={track} className={trackClassName}>
        {Array.from({ length: COPIES }, (_, c) =>
          items.map((it, i) => (
            <div key={`${c}-${i}`} aria-hidden={c !== 0 || undefined} style={{ display: "contents" }}>
              {it}
            </div>
          )),
        )}
      </div>
    </div>
  );
}
