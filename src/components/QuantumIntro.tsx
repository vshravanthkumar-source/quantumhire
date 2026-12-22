import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface QuantumIntroProps {
  onComplete: () => void;
}

export function OrbitRingsGraphic({ size = 180 }: { size?: number }) {
  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: size, height: size, perspective: 800 }}
      aria-hidden="true"
    >
      {/* Orbit 1 — Gold */}
      <div
        className="qh-ring-a absolute inset-0 rounded-full border-2 border-[#f5cf7a]/85"
        style={{
          transformStyle: 'preserve-3d',
          boxShadow: '0 0 18px rgba(245, 207, 122, 0.35), inset 0 0 12px rgba(245, 207, 122, 0.2)',
        }}
      >
        <span
          className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-[#f5cf7a]"
          style={{ boxShadow: '0 0 14px 4px rgba(245, 207, 122, 0.85)' }}
        />
      </div>

      {/* Orbit 2 — Aqua */}
      <div
        className="qh-ring-b absolute inset-2 rounded-full border-2 border-[#7ff3e1]/80"
        style={{
          transformStyle: 'preserve-3d',
          boxShadow: '0 0 18px rgba(127, 243, 225, 0.35)',
        }}
      >
        <span
          className="absolute -right-1.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-[#7ff3e1]"
          style={{ boxShadow: '0 0 14px 4px rgba(127, 243, 225, 0.9)' }}
        />
      </div>

      {/* Orbit 3 — Violet */}
      <div
        className="qh-ring-c absolute inset-4 rounded-full border-2 border-[#b25cff]/80"
        style={{
          transformStyle: 'preserve-3d',
          boxShadow: '0 0 18px rgba(178, 92, 255, 0.38)',
        }}
      >
        <span
          className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#b25cff]"
          style={{ boxShadow: '0 0 14px 4px rgba(178, 92, 255, 0.9)' }}
        />
      </div>

      {/* Center atom core */}
      <div
        className="relative flex h-12 w-12 items-center justify-center rounded-full"
        style={{
          background: 'radial-gradient(circle at 35% 35%, #fff8ea 0%, #f5cf7a 36%, #b25cff 80%, #10061f 100%)',
          boxShadow: '0 0 32px rgba(245, 207, 122, 0.55), 0 0 56px rgba(178, 92, 255, 0.35)',
        }}
      >
        <span className="qh-font-display text-xl font-bold text-[#10061f]">Q</span>
      </div>
    </div>
  );
}

export function QuantumIntro({ onComplete }: QuantumIntroProps) {
  const [exiting, setExiting] = useState(false);

  const finish = useCallback(() => {
    setExiting((prev) => {
      if (prev) return true;
      window.setTimeout(() => {
        try {
          sessionStorage.setItem('qh_intro_played', '1');
        } catch {
          // Ignore storage restrictions
        }
        onComplete();
      }, 420);
      return true;
    });
  }, [onComplete]);

  useEffect(() => {
    try {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const alreadyPlayed = sessionStorage.getItem('qh_intro_played') === '1';
      if (reduced || alreadyPlayed) {
        onComplete();
        return;
      }
    } catch {
      onComplete();
      return;
    }

    const timer = window.setTimeout(finish, 3100);
    const onSkip = () => finish();
    window.addEventListener('keydown', onSkip);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onSkip);
    };
  }, [finish, onComplete]);

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label="Skip Quantum Hire intro animation"
      onClick={finish}
      initial={{ opacity: 1, scale: 1 }}
      animate={exiting ? { opacity: 0, scale: 1.18, filter: 'blur(8px)' } : { opacity: 1, scale: 1 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#10061f] px-6 text-center select-none"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 65% 60% at 10% 8%, rgba(74, 20, 107, 0.78), transparent 62%), radial-gradient(ellipse 60% 58% at 92% 92%, rgba(11, 74, 87, 0.78), transparent 62%)',
      }}
    >
      <motion.div
        initial={{ scale: 0.35, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
      >
        <OrbitRingsGraphic size={190} />
      </motion.div>

      <motion.h1
        initial={{ opacity: 0, filter: 'blur(14px)', letterSpacing: '0.42em', y: 12 }}
        animate={{ opacity: 1, filter: 'blur(0px)', letterSpacing: '0.18em', y: 0 }}
        transition={{ delay: 0.75, duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
        className="qh-font-display qh-gold-shimmer mt-10 text-3xl font-bold uppercase sm:text-5xl"
      >
        Quantum Hire
      </motion.h1>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.65, duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        className="mt-4 text-sm tracking-[0.26em] uppercase text-[#cdbfe0]"
      >
        Evidence-based hiring
      </motion.p>

      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.65 }}
        transition={{ delay: 1.2, duration: 0.6 }}
        className="absolute bottom-8 text-xs tracking-wide text-[#cdbfe0]"
      >
        Click or press any key to skip
      </motion.span>
    </motion.div>
  );
}

export function OrbitTransitionOverlay() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.08 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-[#10061f]/95 backdrop-blur-md"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 65% 58% at 12% 10%, rgba(74, 20, 107, 0.7), transparent 62%), radial-gradient(ellipse 60% 58% at 90% 90%, rgba(11, 74, 87, 0.7), transparent 62%)',
      }}
      aria-live="polite"
      aria-label="Opening dashboard"
    >
      <OrbitRingsGraphic size={130} />
      <p className="qh-font-display mt-6 text-xl tracking-[0.12em] text-[#f5cf7a]">
        Entering Workspace
      </p>
    </motion.div>
  );
}
