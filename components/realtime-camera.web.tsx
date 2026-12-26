import type { ReactNode } from "react";

type Bounds = { left: number; top: number; right: number; bottom: number; confidence: number };

type Props = { active: boolean; onBounds?: (bounds: Bounds | null) => void; children?: ReactNode };

export function RealtimeCamera({ children }: Props) {
  return children ?? null;
}
