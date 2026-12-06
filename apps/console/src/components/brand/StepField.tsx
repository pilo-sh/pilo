import { useId } from 'react';
import type { Step } from './brand.types';
import { SIGNAL_COLOR } from './brand.constants';

// The Pilo step: a plateau, a sigmoid rise (tension 0.5), a plateau (brand book, stepD).
export function stepPath(x0: number, x1: number, y: number, steps: readonly Step[]): string {
  let d = `M${x0} ${y}`;
  let current = y;
  for (const step of steps) {
    const next = current + step.dy;
    const k = step.len * 0.5;
    d += `H${step.at}C${step.at + k} ${current} ${step.at + step.len - k} ${next} ${step.at + step.len} ${next}`;
    current = next;
  }
  return `${d}H${x1}`;
}

// A field of parallel step lines in currentColor, fading in from the left, one of them in the
// signal colour with a pulse along it (still when the system asks for reduced motion).
export function StepField({
  width,
  height,
  lines,
  gap,
  y,
  steps,
  drift,
  highlight,
  className,
}: {
  width: number;
  height: number;
  lines: number;
  gap: number;
  y: number;
  steps: readonly Step[];
  drift: number;
  highlight: number;
  className?: string;
}) {
  const id = `field${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const path = (index: number) =>
    stepPath(
      -20,
      width + 20,
      y - index * gap,
      steps.map((step) => ({ ...step, at: step.at + index * drift })),
    );
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={width} y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="0.5" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="1" stopColor="currentColor" stopOpacity="1" />
        </linearGradient>
      </defs>
      {Array.from({ length: lines }, (_, index) => (
        <path
          key={index}
          d={path(index)}
          fill="none"
          stroke={`url(#${id})`}
          strokeOpacity={0.35 + 0.65 * (1 - index / Math.max(1, lines - 1))}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <path
        d={path(highlight)}
        fill="none"
        stroke={SIGNAL_COLOR}
        strokeOpacity="0.28"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={path(highlight)}
        fill="none"
        stroke={SIGNAL_COLOR}
        strokeWidth={1.6}
        pathLength={1000}
        strokeDasharray="90 910"
        strokeLinecap="round"
        className="pilo-flow"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
