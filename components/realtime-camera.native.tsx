import { Camera, useCameraDevice, useCameraPermission, useFrameOutput } from "react-native-vision-camera";
import { useResizer } from "react-native-vision-camera-resizer";
import { useTensorflowModel } from "react-native-fast-tflite";
import { runOnJS } from "react-native-worklets";
import { StyleSheet, Text, View } from "react-native";
import { useCallback } from "react";

type Bounds = { left: number; top: number; right: number; bottom: number; confidence: number };

type Props = {
  active: boolean;
  onBounds?: (bounds: Bounds | null) => void;
  children?: React.ReactNode;
};

const INPUT_SIZE = 256;
const MASK_THRESHOLD = 0.45;

function findMaskBounds(values: Float32Array, threshold: number): Bounds | null {
  const side = Math.round(Math.sqrt(values.length));
  if (side * side !== values.length) return null;
  let left = side;
  let top = side;
  let right = -1;
  let bottom = -1;
  let sum = 0;
  let count = 0;

  for (let y = 0; y < side; y += 2) {
    for (let x = 0; x < side; x += 2) {
      const value = values[y * side + x] ?? 0;
      if (value < threshold) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      sum += value;
      count += 1;
    }
  }

  if (count < 12 || right < left || bottom < top) return null;
  return {
    left: left / side,
    top: top / side,
    right: (right + 1) / side,
    bottom: (bottom + 1) / side,
    confidence: sum / count,
  };
}

export function RealtimeCamera({ active, onBounds, children }: Props) {
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const model = useTensorflowModel(require("../assets/models/selfie-segmentation.tflite"), ["core-ml"]);
  const { resizer } = useResizer({
    width: INPUT_SIZE,
    height: INPUT_SIZE,
    channelOrder: "rgb",
    dataType: "float32",
    scaleMode: "cover",
    pixelLayout: "interleaved",
  });

  const publishBounds = useCallback((bounds: Bounds | null) => onBounds?.(bounds), [onBounds]);
  const frameOutput = useFrameOutput({
    pixelFormat: "rgb",
    targetResolution: { width: INPUT_SIZE, height: INPUT_SIZE },
    dropFramesWhileBusy: true,
    onFrame(frame) {
      "worklet";
      if (model.state !== "loaded" || resizer == null || !frame.hasPixelBuffer) {
        frame.dispose();
        return;
      }

      const resized = resizer.resize(frame);
      frame.dispose();
      const source = new Float32Array(resized.getPixelBuffer());
      resized.dispose();
      const input = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
      const outputs = model.model.runSync([input]);
      const mask = outputs[0] ? new Float32Array(outputs[0]) : null;
      if (mask != null) runOnJS(publishBounds)(findMaskBounds(mask, MASK_THRESHOLD));
    },
  });

  if (!hasPermission) {
    return (
      <View style={styles.permission}>
        <Text style={styles.permissionText} onPress={() => void requestPermission()}>
          카메라 권한을 허용하면 실시간 외곽선이 시작됩니다.
        </Text>
      </View>
    );
  }
  if (device == null) return <View style={styles.permission} />;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Camera style={StyleSheet.absoluteFill} device={device} isActive={active} outputs={[frameOutput]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  permission: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0D1B2A", padding: 24 },
  permissionText: { color: "#F5F1E8", textAlign: "center", fontSize: 15, lineHeight: 22 },
});
