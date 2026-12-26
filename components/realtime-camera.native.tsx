import {
  Camera,
  type CameraRef,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
  usePhotoOutput,
} from "react-native-vision-camera";
import { useResizer } from "react-native-vision-camera-resizer";
import { useTensorflowModel } from "react-native-fast-tflite";
import { runOnJS } from "react-native-worklets";
import { Platform, StyleSheet, Text, View } from "react-native";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";
import { useSharedValue } from "react-native-reanimated";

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

type Props = {
  active: boolean;
  onBounds?: (bounds: RealtimeBounds | null) => void;
  children?: React.ReactNode;
};

const INPUT_SIZE = 256;
const MASK_THRESHOLD = 0.45;

function findMaskBounds(values: Float32Array, threshold: number): RealtimeBounds | null {
  const side = Math.round(Math.sqrt(values.length));
  if (side * side !== values.length) return null;
  let left = side;
  let top = side;
  let right = -1;
  let bottom = -1;
  let sum = 0;
  let count = 0;
  const rowCount = 16;
  const rowEdges = Array.from({ length: rowCount }, () => ({ left: side, right: -1, y: 0 }));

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
      const row = Math.min(rowCount - 1, Math.floor((y / side) * rowCount));
      const edge = rowEdges[row];
      edge.left = Math.min(edge.left, x);
      edge.right = Math.max(edge.right, x);
      edge.y = y;
    }
  }

  if (count < 12 || right < left || bottom < top) return null;
  const points = [
    ...rowEdges.filter((edge) => edge.right >= edge.left).map((edge) => ({ x: edge.left / side, y: edge.y / side })),
    ...rowEdges
      .filter((edge) => edge.right >= edge.left)
      .reverse()
      .map((edge) => ({ x: edge.right / side, y: edge.y / side })),
  ];

  return {
    left: left / side,
    top: top / side,
    right: (right + 1) / side,
    bottom: (bottom + 1) / side,
    confidence: sum / count,
    points,
  };
}

export const RealtimeCamera = forwardRef<RealtimeCameraRef, Props>(function RealtimeCamera(
  { active, onBounds, children },
  ref,
) {
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const cameraRef = useRef<CameraRef | null>(null);
  const photoOutput = usePhotoOutput({ quality: 0.72, containerFormat: "jpeg" });
  const model = useTensorflowModel(
    require("../assets/models/selfie-segmentation.tflite"),
    Platform.OS === "ios" ? ["core-ml"] : [],
  );
  const { resizer } = useResizer({
    width: INPUT_SIZE,
    height: INPUT_SIZE,
    channelOrder: "rgb",
    dataType: "float32",
    scaleMode: "cover",
    pixelLayout: "interleaved",
  });
  const lastPublishedAt = useSharedValue(0);

  const publishBounds = useCallback((bounds: RealtimeBounds | null) => onBounds?.(bounds), [onBounds]);
  const frameOutput = useFrameOutput({
    pixelFormat: "rgb",
    targetResolution: { width: INPUT_SIZE, height: INPUT_SIZE },
    dropFramesWhileBusy: true,
    onFrame(frame) {
      "worklet";
      if (frame.timestamp - lastPublishedAt.value < 0.08) {
        frame.dispose();
        return;
      }
      lastPublishedAt.value = frame.timestamp;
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

  useImperativeHandle(ref, () => ({
    async takePicture() {
      const photo = await photoOutput.capturePhotoToFile({}, {});
      return {
        uri: `file://${photo.filePath}`,
        width: photo.width,
        height: photo.height,
      };
    },
  }), [photoOutput]);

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
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={active}
        outputs={[photoOutput, frameOutput]}
      />
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  permission: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0D1B2A", padding: 24 },
  permissionText: { color: "#F5F1E8", textAlign: "center", fontSize: 15, lineHeight: 22 },
});
