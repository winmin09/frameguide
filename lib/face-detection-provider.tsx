import { FaceDetectionProvider as NativeFaceDetectionProvider } from "@infinitered/react-native-mlkit-face-detection";
import type { PropsWithChildren } from "react";

export function FaceDetectionProvider({ children }: PropsWithChildren) {
  return (
    <NativeFaceDetectionProvider
      options={{
        performanceMode: "fast",
        contourMode: true,
        landmarkMode: true,
        classificationMode: true,
        isTrackingEnabled: true,
      }}
    >
      {children}
    </NativeFaceDetectionProvider>
  );
}
