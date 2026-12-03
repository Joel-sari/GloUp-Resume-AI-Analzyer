import { useEffect } from "react";

/**
 * One pointer listener for the whole page: lights up the `.review-card` /
 * `.spotlight-card` under the cursor (a light on its border plus a faint
 * glow inside). Mouse only, and off for users who prefer reduced motion.
 *
 * Performance: each light is a fixed-size gradient circle drawn once and
 * slid under the cursor with transform, inside a layer whose mask/clip never
 * changes. Moving the gradient's position in CSS instead repainted the whole
 * card on every mouse move, which made tall cards (the Breakdown tab) lag
 * badly in Safari. One pair of lights is shared and moved into whichever
 * card the cursor is over.
 */
export function useCardSpotlight() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const make = (className: string) => {
      const layer = document.createElement("span");
      layer.className = className;
      layer.setAttribute("aria-hidden", "true");
      const disc = document.createElement("span");
      layer.appendChild(disc);
      return { layer, disc };
    };
    const ring = make("spotlight-ring");
    const glow = make("spotlight-glow");

    let lit: HTMLElement | null = null;
    // the lit card's position, measured once and again only after a scroll or
    // resize: reading it on every mouse move forced a layout each time
    let rect: DOMRect | null = null;
    let frame = 0;
    let x = 0;
    let y = 0;

    const place = () => {
      frame = 0;
      // the discs are centred on the cursor (ring disc: 840px, glow disc: 1200px)
      ring.disc.style.transform = `translate3d(${x - 420}px, ${y - 420}px, 0)`;
      glow.disc.style.transform = `translate3d(${x - 600}px, ${y - 600}px, 0)`;
    };

    const leave = () => {
      if (!lit) return;
      lit.dataset.lit = "false";
      lit = null;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const card = (e.target as Element | null)?.closest?.(".review-card, .spotlight-card") as HTMLElement | null;
      if (card !== lit) {
        leave();
        if (!card) return;
        // move the shared lights into this card (last children, so they never shift React's own nodes)
        card.append(ring.layer, glow.layer);
        lit = card;
        rect = null;
      }
      if (!card) return;
      rect ??= card.getBoundingClientRect();
      x = e.clientX - rect.left;
      y = e.clientY - rect.top;
      card.dataset.lit = "true";
      if (!frame) frame = requestAnimationFrame(place);
    };

    const remeasure = () => {
      rect = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    // capture: scrolling inside any container also moves the card
    window.addEventListener("scroll", remeasure, { passive: true, capture: true });
    window.addEventListener("resize", remeasure, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", remeasure, { capture: true });
      window.removeEventListener("resize", remeasure);
      cancelAnimationFrame(frame);
      leave();
      ring.layer.remove();
      glow.layer.remove();
    };
  }, []);
}
