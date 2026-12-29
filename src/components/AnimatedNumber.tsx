import { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  value: number | null;
  decimals?: number;
  suffix?: string;
  unavailableLabel?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = '',
  unavailableLabel = '—',
  className = '',
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState<number | null>(value);
  const currentRef = useRef<number | null>(value);

  useEffect(() => {
    if (value === null || !Number.isFinite(value)) {
      currentRef.current = null;
      setDisplay(null);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || currentRef.current === null) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }

    const startVal = currentRef.current;
    const endVal = value;
    const duration = 260;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + (endVal - startVal) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  if (display === null) {
    return (
      <span className={`tabular-nums text-[#6b7280] ${className}`}>
        {unavailableLabel}
      </span>
    );
  }

  const formatted = display.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={`tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}
