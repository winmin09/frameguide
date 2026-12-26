import { forwardRef, useImperativeHandle } from "react";
import type { ReactNode } from "react";

export type RealtimePoint = { x: number; y: number };
export type RealtimeBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  confidence: number;
  points: RealtimePoint[];
};
export type RealtimeCameraRef = {
  takePicture: () => Promise<{ uri: string; width: number; height: number }>;
};

type Props = { active: boolean; onBounds?: (bounds: RealtimeBounds | null) => void; children?: ReactNode };

export const RealtimeCamera = forwardRef<RealtimeCameraRef, Props>(function RealtimeCamera({ children }, ref) {
  useImperativeHandle(ref, () => ({
    async takePicture() {
      throw new Error("Realtime camera is not available on web");
    },
  }), []);
  return children ?? null;
});
