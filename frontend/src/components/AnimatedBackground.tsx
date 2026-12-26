import { useEffect, useRef } from 'react';

/**
 * Playful, GPU-accelerated ambient background layer for both Light & Dark modes:
 * drifting gradient orbs, floating architectural shapes, fading dot grid,
 * gliding light sweep, and a zero-rerender cursor spotlight.
 */
export function AnimatedBackground() {
  const spotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const handleMove = (e: PointerEvent) => {
      if (!spotRef.current) return;
      spotRef.current.style.setProperty('--cx', `${e.clientX}px`);
      spotRef.current.style.setProperty('--cy', `${e.clientY}px`);
      spotRef.current.style.opacity = '1';
    };

    const handleLeave = () => {
      if (!spotRef.current) return;
      spotRef.current.style.opacity = '0';
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    document.addEventListener('pointerleave', handleLeave);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      document.removeEventListener('pointerleave', handleLeave);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
    >
      {/* Fading Architectural Dot Grid */}
      <div className="bg-dot-matrix absolute inset-0" />

      {/* Drifting Luminous Orbs */}
      <div className="bg-orb bg-orb-1" />
      <div className="bg-orb bg-orb-2" />
      <div className="bg-orb bg-orb-3" />

      {/* Diagonal Soft Light Sweep */}
      <div className="bg-light-sweep" />

      {/* Interactive Cursor Spotlight */}
      <div ref={spotRef} className="bg-cursor-spot" />

      {/* Playful Floating Architectural Shapes */}
      <div className="bg-shape bg-shape-square-1" />
      <div className="bg-shape bg-shape-ring-1" />
      <div className="bg-shape bg-shape-diamond-1" />
      <div className="bg-shape bg-shape-pill-1" />
      <div className="bg-shape bg-shape-square-2" />
      <div className="bg-shape bg-shape-dot-1" />
      <div className="bg-shape bg-shape-dot-2" />
      <div className="bg-shape bg-shape-cross-1">+</div>
      <div className="bg-shape bg-shape-cross-2">+</div>
      <div className="bg-shape bg-shape-cross-3">+</div>
    </div>
  );
}
