import { Ionicons } from "@expo/vector-icons";
import { RealtimeCamera, type RealtimeBounds, type RealtimeCameraRef } from "@/components/realtime-camera";
import { useFacesInPhoto, detectObjects, loadDefaultModel } from "@/lib/on-device-detection";
import { useCameraPermissions } from "expo-camera";
import { StatusBar } from "expo-status-bar";
import { DeviceMotion } from "expo-sensors";
import { useEffect, useMemo, useRef, useState } from "react";
import Svg, { Polyline } from "react-native-svg";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type SubjectMode = "person" | "object";
type FilterKey = "natural" | "warm" | "cool" | "mono";
type PhotoSize = { width: number; height: number };
type DetectionFrame = { origin: { x: number; y: number }; size: { x: number; y: number } };

const COLORS = {
  ink: "#0D1B2A",
  inkSoft: "#16283A",
  cream: "#F5F1E8",
  paper: "#FCFAF5",
  muted: "#84909A",
  line: "rgba(245, 241, 232, 0.25)",
  mint: "#9FE6D1",
  coral: "#FF8D70",
  coralSoft: "#FFE4DC",
};

const FILTERS: Array<{ key: FilterKey; label: string; tint: string }> = [
  { key: "natural", label: "자연스럽게", tint: "rgba(245,241,232,0.04)" },
  { key: "warm", label: "따뜻하게", tint: "rgba(255,164,106,0.21)" },
  { key: "cool", label: "차갑게", tint: "rgba(117,190,224,0.20)" },
  { key: "mono", label: "흑백", tint: "rgba(12,18,24,0.52)" },
];

const SUBJECT_COPY: Record<
  SubjectMode,
  {
    label: string;
    shortLabel: string;
    score: string;
    angle: string;
    hint: string;
    helper: string;
    image: number;
  }
> = {
  person: {
    label: "인물",
    shortLabel: "인물",
    score: "94",
    angle: "눈을 상단 1/3선에",
    hint: "시선 방향에 여백을 남겨보세요",
    helper: "얼굴이 향한 쪽으로 공간을 남기면 사진이 더 자연스럽게 열려요.",
    image: 0,
  },
  object: {
    label: "사물",
    shortLabel: "사물",
    score: "92",
    angle: "카메라를 4° 낮춰",
    hint: "수직선을 곧게 맞춰보세요",
    helper: "피사체를 프레임의 70%로 잡고, 바닥선과 수직을 맞추면 안정적이에요.",
    image: 1,
  },
};

function CornerMark({ position }: { position: "tl" | "tr" | "bl" | "br" }) {
  return <View style={[styles.corner, styles[`corner_${position}`]]} />;
}

function GuideOverlay({ mode, visible }: { mode: SubjectMode; visible: boolean }) {
  if (!visible) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.gridVerticalLeft} />
      <View style={styles.gridVerticalRight} />
      <View style={styles.gridHorizontalTop} />
      <View style={styles.gridHorizontalBottom} />
      <View style={[styles.subjectOutline, mode === "person" ? styles.personOutline : styles.objectOutline]}>
        <CornerMark position="tl" />
        <CornerMark position="tr" />
        <CornerMark position="bl" />
        <CornerMark position="br" />
        <View style={styles.outlineDot} />
      </View>
      <View style={styles.crosshairHorizontal} />
      <View style={styles.crosshairVertical} />
      <View style={styles.crosshairDot} />
    </View>
  );
}

function FilterChip({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.filterChip, active && styles.filterChipActive]}
    >
      <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
    </Pressable>
  );
}

function DetectedOutline({
  mode,
  face,
  objectFrame,
  photoSize,
}: {
  mode: SubjectMode;
  face?: { frame: DetectionFrame; contours: Array<{ points: Array<{ x: number; y: number }> | null }> };
  objectFrame?: DetectionFrame;
  photoSize?: PhotoSize;
}) {
  if (!photoSize) return null;
  const frame = mode === "person" ? face?.frame : objectFrame;
  if (!frame) return null;
  const left = (frame.origin.x / photoSize.width) * 100;
  const top = (frame.origin.y / photoSize.height) * 100;
  const width = (frame.size.x / photoSize.width) * 100;
  const height = (frame.size.y / photoSize.height) * 100;
  const contourPoints = mode === "person" ? face?.contours.flatMap((contour) => contour.points ?? []) : [];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.detectedBox, { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }]} />
      {contourPoints?.map((point, index) => (
        <View
          key={`${point.x}-${point.y}-${index}`}
          style={[styles.contourPoint, { left: `${(point.x / photoSize.width) * 100}%`, top: `${(point.y / photoSize.height) * 100}%` }]}
        />
      ))}
      <View style={styles.detectedLabel}>
        <View style={styles.detectedLiveDot} />
        <Text style={styles.detectedLabelText}>{mode === "person" ? "기기 인식 · 얼굴 윤곽" : "기기 인식 · 피사체 영역"}</Text>
      </View>
    </View>
  );
}

function RealtimeOutline({ bounds, visible }: { bounds?: RealtimeBounds; visible: boolean }) {
  if (!visible || !bounds) return null;
  const left = `${bounds.left * 100}%`;
  const top = `${bounds.top * 100}%`;
  const width = `${(bounds.right - bounds.left) * 100}%`;
  const height = `${(bounds.bottom - bounds.top) * 100}%`;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
        <Polyline
          points={bounds.points.map((point) => `${point.x * 100},${point.y * 100}`).join(" ")}
          fill="none"
          stroke={COLORS.mint}
          strokeWidth={0.75}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
      <View style={[styles.realtimeAnchor, { left, top, width, height }]} />
      <View style={styles.realtimeLabel}>
        <View style={styles.detectedLiveDot} />
        <Text style={styles.realtimeLabelText}>LIVE · 기기 내 세그멘테이션</Text>
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<RealtimeCameraRef | null>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [mode, setMode] = useState<SubjectMode>("object");
  const [filter, setFilter] = useState<FilterKey>("natural");
  const [showGuides, setShowGuides] = useState(true);
  const [shotSaved, setShotSaved] = useState(false);
  const [tilt, setTilt] = useState(0);
  const [capturedUri, setCapturedUri] = useState<string>();
  const [photoSize, setPhotoSize] = useState<PhotoSize>();
  const [objectFrame, setObjectFrame] = useState<DetectionFrame>();
  const [realtimeBounds, setRealtimeBounds] = useState<RealtimeBounds>();
  const [detectionBusy, setDetectionBusy] = useState(false);
  const { faces } = useFacesInPhoto(capturedUri);
  const copy = SUBJECT_COPY[mode];
  const selectedFilter = FILTERS.find((item) => item.key === filter) ?? FILTERS[0];
  const cameraActive = Platform.OS !== "web" && cameraPermission?.granted === true;
  const angleText = mode === "object" && Math.abs(tilt) >= 2
    ? `수평을 ${tilt > 0 ? "왼쪽" : "오른쪽"}으로 ${Math.abs(tilt).toFixed(1)}°`
    : copy.angle;

  const handleCapture = async () => {
    if (shotSaved) {
      setShotSaved(false);
      setCapturedUri(undefined);
      setObjectFrame(undefined);
      setRealtimeBounds(undefined);
      return;
    }
    setShotSaved(true);
    if (!cameraActive || !cameraRef.current) return;
    try {
      setDetectionBusy(true);
      const photo = await cameraRef.current.takePicture();
      if (!photo?.uri) return;
      setCapturedUri(photo.uri);
      if (photo.width && photo.height) setPhotoSize({ width: photo.width, height: photo.height });
      if (mode === "object") {
        await loadDefaultModel({ detectorMode: "singleImage", shouldEnableClassification: true, shouldEnableMultipleObjects: true });
        const objects = await detectObjects("default", photo.uri);
        setObjectFrame(objects[0]?.frame);
      }
    } catch {
      // If a native model is not present in the current build, retain the rule-based guide.
    } finally {
      setDetectionBusy(false);
    }
  };

  useEffect(() => {
    setShotSaved(false);
    setRealtimeBounds(undefined);
  }, [mode, filter]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    DeviceMotion.setUpdateInterval(120);
    const subscription = DeviceMotion.addListener(({ rotation }) => {
      const nextTilt = rotation?.gamma ?? 0;
      setTilt(Math.max(-8, Math.min(8, nextTilt)));
    });
    return () => subscription.remove();
  }, []);

  const imageSource = useMemo(
    () => (mode === "person" ? require("../../assets/images/guide-person.jpg") : require("../../assets/images/guide-object.jpg")),
    [mode],
  );

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.safeArea, { paddingTop: Math.max(insets.top, 18) }]}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <View style={styles.brandDot} />
            </View>
            <View>
              <Text style={styles.wordmark}>FrameGuide</Text>
              <Text style={styles.wordmarkSub}>사진가의 눈을 빌려드려요</Text>
            </View>
          </View>
          <Pressable
            accessibilityLabel="가이드 표시 전환"
            accessibilityRole="button"
            onPress={() => setShowGuides((value) => !value)}
            style={[styles.guideToggle, showGuides && styles.guideToggleActive]}
          >
            <Ionicons name="scan-outline" size={16} color={showGuides ? COLORS.ink : COLORS.cream} />
            <Text style={[styles.guideToggleText, showGuides && styles.guideToggleTextActive]}>
              {showGuides ? "가이드 ON" : "가이드 OFF"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.modeRow}>
          <View>
            <Text style={styles.eyebrow}>SMART VIEWFINDER / 01</Text>
            <Text style={styles.title}>좋은 사진은{`\n`}찍기 전에 보입니다.</Text>
          </View>
          <View style={styles.modeSwitch}>
            {(["person", "object"] as SubjectMode[]).map((item) => (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === item }}
                onPress={() => setMode(item)}
                style={[styles.modeButton, mode === item && styles.modeButtonActive]}
              >
                <Ionicons
                  name={item === "person" ? "person-outline" : "cube-outline"}
                  size={14}
                  color={mode === item ? COLORS.ink : COLORS.muted}
                />
                <Text style={[styles.modeButtonText, mode === item && styles.modeButtonTextActive]}>
                  {item === "person" ? "인물" : "사물"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.previewShell}>
          <View style={styles.previewTopBar}>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>LIVE GUIDE</Text>
            </View>
            <Text style={styles.previewMeta}>{cameraActive ? "LIVE  ·  1x" : "4 : 3  ·  1x"}</Text>
            <Ionicons name="ellipsis-horizontal" size={20} color={COLORS.cream} />
          </View>
          {cameraActive ? (
            <RealtimeCamera
              ref={cameraRef}
              active={cameraActive}
              onBounds={(bounds) => setRealtimeBounds(bounds ?? undefined)}
            />
          ) : (
            <Image source={imageSource} style={[styles.previewImage, filter === "mono" && styles.monoImage]} resizeMode="cover" />
          )}
          <View style={[styles.previewTint, { backgroundColor: selectedFilter.tint }]} />
          <View style={styles.previewVignette} />
          <GuideOverlay mode={mode} visible={showGuides} />
          <RealtimeOutline bounds={realtimeBounds} visible={cameraActive && mode === "person" && showGuides} />
          <DetectedOutline mode={mode} face={faces[0]} objectFrame={objectFrame} photoSize={photoSize} />

          <View style={styles.scorePill}>
            <View style={styles.scoreRing}>
              <Text style={styles.score}>{copy.score}</Text>
            </View>
            <View>
              <Text style={styles.scoreKicker}>COMPOSITION</Text>
              <Text style={styles.scoreLabel}>아주 좋아요</Text>
            </View>
          </View>

          {!cameraActive && Platform.OS !== "web" ? (
            <Pressable
              accessibilityRole="button"
              onPress={requestCameraPermission}
              style={styles.cameraPrompt}
            >
              <Ionicons name="camera-outline" size={15} color={COLORS.ink} />
              <Text style={styles.cameraPromptText}>
                {cameraPermission?.canAskAgain === false ? "카메라 권한을 설정에서 켜주세요" : "카메라 켜기"}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.angleCard}>
            <View style={styles.angleIcon}>
              <Ionicons name="arrow-down-outline" size={18} color={COLORS.ink} />
            </View>
            <View style={styles.angleCopy}>
              <Text style={styles.angleKicker}>NEXT MOVE</Text>
              <Text style={styles.angleText}>{angleText}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={COLORS.ink} />
          </View>

          <View style={styles.previewBottomMeta}>
            <View style={styles.alignPill}>
              <Ionicons name="checkmark-circle" size={15} color={COLORS.mint} />
              <Text style={styles.alignText}>{copy.hint}</Text>
            </View>
            <Text style={styles.modeMeta}>{copy.label} · {capturedUri ? "기기 분석 완료" : "촬영 후 기기 분석"}</Text>
          </View>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.controlsContent}>
          <View style={styles.tipHeader}>
            <View style={styles.tipTitleRow}>
              <View style={styles.tipIcon}>
                <Ionicons name="sparkles-outline" size={16} color={COLORS.ink} />
              </View>
              <View>
                <Text style={styles.tipKicker}>PHOTOGRAPHER'S TIP</Text>
                <Text style={styles.tipTitle}>한 가지만 바꿔보세요</Text>
              </View>
            </View>
            <Text style={styles.tipCount}>01 / 03</Text>
          </View>
          <Text style={styles.tipBody}>{copy.helper}</Text>

          <View style={styles.statsRow}>
            <Stat value="70%" label="피사체 크기" />
            <View style={styles.statDivider} />
            <Stat value="+4°" label="권장 앵글" />
            <View style={styles.statDivider} />
            <Stat value="1/3" label="시선 위치" />
          </View>

          <View style={styles.filterSection}>
            <View style={styles.filterHeader}>
              <Text style={styles.sectionTitle}>필터</Text>
              <Text style={styles.sectionMeta}>촬영 전에 골라보세요</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {FILTERS.map((item) => (
                <FilterChip key={item.key} label={item.label} active={filter === item.key} onPress={() => setFilter(item.key)} />
              ))}
            </ScrollView>
          </View>

          <View style={styles.captureRow}>
            <Pressable
              accessibilityLabel="최근 사진"
              accessibilityRole="button"
              style={styles.secondaryAction}
              onPress={() => setShotSaved(false)}
            >
              <Ionicons name="images-outline" size={22} color={COLORS.cream} />
              <Text style={styles.secondaryActionText}>최근 사진</Text>
            </Pressable>
            <Pressable
              accessibilityLabel={shotSaved ? "다시 촬영" : "사진 촬영"}
              accessibilityRole="button"
              onPress={handleCapture}
              style={[styles.captureButton, shotSaved && styles.captureButtonSaved]}
            >
              <View style={styles.captureInner}>
                <Ionicons name={shotSaved ? "checkmark" : "camera"} size={26} color={COLORS.ink} />
              </View>
            </Pressable>
            <View style={styles.captureHintWrap}>
              <Text style={styles.captureHintKicker}>{shotSaved ? "SAVED" : "READY"}</Text>
              <Text style={styles.captureHint}>{detectionBusy ? "분석 중" : shotSaved ? "촬영 완료" : "눌러서 촬영"}</Text>
            </View>
          </View>

          {shotSaved ? (
            <View style={styles.savedCard}>
              <View style={styles.savedIcon}>
                <Ionicons name="checkmark" size={17} color={COLORS.ink} />
              </View>
              <View style={styles.savedCopy}>
                <Text style={styles.savedTitle}>좋은 구도로 저장했어요</Text>
                <Text style={styles.savedBody}>필터는 ‘{FILTERS.find((item) => item.key === filter)?.label}’로 적용됐어요.</Text>
              </View>
              <Ionicons name="arrow-forward" size={17} color={COLORS.ink} />
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.ink,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: 18,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  brandRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  brandMark: {
    alignItems: "center",
    borderColor: COLORS.mint,
    borderRadius: 8,
    borderWidth: 1.5,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  brandDot: {
    backgroundColor: COLORS.mint,
    borderRadius: 5,
    height: 8,
    width: 8,
  },
  wordmark: {
    color: COLORS.cream,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  wordmarkSub: {
    color: "#91A0AC",
    fontSize: 10,
    letterSpacing: 0.25,
    marginTop: 2,
  },
  guideToggle: {
    alignItems: "center",
    borderColor: "rgba(245,241,232,0.28)",
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  guideToggleActive: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.mint,
  },
  guideToggleText: {
    color: COLORS.cream,
    fontSize: 11,
    fontWeight: "700",
  },
  guideToggleTextActive: {
    color: COLORS.ink,
  },
  modeRow: {
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  eyebrow: {
    color: COLORS.mint,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.8,
    marginBottom: 7,
  },
  title: {
    color: COLORS.cream,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.8,
    lineHeight: 29,
  },
  modeSwitch: {
    backgroundColor: COLORS.inkSoft,
    borderRadius: 14,
    flexDirection: "row",
    padding: 3,
  },
  modeButton: {
    alignItems: "center",
    borderRadius: 11,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  modeButtonActive: {
    backgroundColor: COLORS.cream,
  },
  modeButtonText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "700",
  },
  modeButtonTextActive: {
    color: COLORS.ink,
  },
  previewShell: {
    backgroundColor: "#304A50",
    borderRadius: 24,
    height: 330,
    overflow: "hidden",
    position: "relative",
  },
  previewImage: {
    height: "100%",
    position: "absolute",
    width: "100%",
  },
  monoImage: {
    filter: "grayscale(1)",
  } as never,
  previewTint: {
    bottom: 0,
    left: 0,
    opacity: 0.85,
    position: "absolute",
    right: 0,
    top: 0,
  },
  previewVignette: {
    bottom: 0,
    backgroundColor: "rgba(4, 13, 20, 0.18)",
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  detectedBox: {
    borderColor: COLORS.mint,
    borderRadius: 18,
    borderWidth: 2,
    position: "absolute",
  },
  realtimeAnchor: {
    borderColor: COLORS.mint,
    borderRadius: 18,
    borderWidth: 1,
    opacity: 0.28,
    position: "absolute",
  },
  realtimeLabel: {
    alignItems: "center",
    backgroundColor: COLORS.mint,
    borderRadius: 13,
    flexDirection: "row",
    gap: 6,
    left: 15,
    paddingHorizontal: 9,
    paddingVertical: 6,
    position: "absolute",
    top: 102,
  },
  realtimeLabelText: {
    color: COLORS.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  contourPoint: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.ink,
    borderRadius: 3,
    borderWidth: 1,
    height: 6,
    marginLeft: -3,
    marginTop: -3,
    position: "absolute",
    width: 6,
  },
  detectedLabel: {
    alignItems: "center",
    backgroundColor: COLORS.mint,
    borderRadius: 13,
    flexDirection: "row",
    gap: 6,
    left: 15,
    paddingHorizontal: 9,
    paddingVertical: 6,
    position: "absolute",
    top: 102,
  },
  detectedLiveDot: {
    backgroundColor: COLORS.ink,
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  detectedLabelText: {
    color: COLORS.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  previewTopBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    left: 15,
    position: "absolute",
    right: 15,
    top: 15,
    zIndex: 3,
  },
  livePill: {
    alignItems: "center",
    backgroundColor: "rgba(13,27,42,0.62)",
    borderRadius: 15,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  liveDot: {
    backgroundColor: COLORS.coral,
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  liveText: {
    color: COLORS.cream,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  previewMeta: {
    color: "rgba(245,241,232,0.88)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  gridVerticalLeft: {
    borderRightColor: "rgba(245,241,232,0.26)",
    borderRightWidth: 1,
    bottom: 0,
    left: "33.33%",
    position: "absolute",
    top: 0,
  },
  gridVerticalRight: {
    borderRightColor: "rgba(245,241,232,0.26)",
    borderRightWidth: 1,
    bottom: 0,
    left: "66.66%",
    position: "absolute",
    top: 0,
  },
  gridHorizontalTop: {
    borderBottomColor: "rgba(245,241,232,0.26)",
    borderBottomWidth: 1,
    left: 0,
    position: "absolute",
    right: 0,
    top: "33.33%",
  },
  gridHorizontalBottom: {
    borderBottomColor: "rgba(245,241,232,0.26)",
    borderBottomWidth: 1,
    bottom: "33.33%",
    left: 0,
    position: "absolute",
    right: 0,
  },
  subjectOutline: {
    borderColor: COLORS.mint,
    borderWidth: 1.5,
    left: "50%",
    position: "absolute",
    top: "50%",
    transform: [{ translateX: -76 }, { translateY: -112 }],
    width: 152,
  },
  objectOutline: {
    borderRadius: 80,
    height: 210,
  },
  personOutline: {
    borderRadius: 76,
    height: 225,
  },
  corner: {
    borderColor: COLORS.mint,
    height: 12,
    position: "absolute",
    width: 12,
  },
  corner_tl: {
    borderBottomWidth: 0,
    borderRightWidth: 0,
    left: -2,
    top: -2,
  },
  corner_tr: {
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    right: -2,
    top: -2,
  },
  corner_bl: {
    borderRightWidth: 0,
    borderTopWidth: 0,
    bottom: -2,
    left: -2,
  },
  corner_br: {
    borderLeftWidth: 0,
    borderTopWidth: 0,
    bottom: -2,
    right: -2,
  },
  outlineDot: {
    backgroundColor: COLORS.mint,
    borderRadius: 4,
    height: 8,
    left: "50%",
    marginLeft: -4,
    marginTop: -4,
    position: "absolute",
    top: "50%",
    width: 8,
  },
  crosshairHorizontal: {
    backgroundColor: "rgba(159,230,209,0.7)",
    height: 1,
    left: "50%",
    marginLeft: -18,
    position: "absolute",
    top: "50%",
    width: 36,
  },
  crosshairVertical: {
    backgroundColor: "rgba(159,230,209,0.7)",
    height: 36,
    left: "50%",
    marginLeft: -0.5,
    marginTop: -18,
    position: "absolute",
    top: "50%",
    width: 1,
  },
  crosshairDot: {
    backgroundColor: COLORS.mint,
    borderRadius: 2,
    height: 4,
    left: "50%",
    marginLeft: -2,
    marginTop: -2,
    position: "absolute",
    top: "50%",
    width: 4,
  },
  scorePill: {
    alignItems: "center",
    backgroundColor: "rgba(13,27,42,0.76)",
    borderRadius: 18,
    flexDirection: "row",
    gap: 9,
    left: 15,
    paddingHorizontal: 8,
    paddingVertical: 8,
    position: "absolute",
    top: 54,
    zIndex: 3,
  },
  scoreRing: {
    alignItems: "center",
    backgroundColor: COLORS.mint,
    borderRadius: 18,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  score: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "900",
  },
  scoreKicker: {
    color: COLORS.mint,
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  scoreLabel: {
    color: COLORS.cream,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },
  cameraPrompt: {
    alignItems: "center",
    backgroundColor: COLORS.mint,
    borderRadius: 14,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    position: "absolute",
    right: 15,
    top: 54,
    zIndex: 4,
  },
  cameraPromptText: {
    color: COLORS.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  angleCard: {
    alignItems: "center",
    backgroundColor: COLORS.cream,
    borderRadius: 17,
    bottom: 68,
    flexDirection: "row",
    left: 15,
    paddingHorizontal: 9,
    paddingVertical: 9,
    position: "absolute",
    right: 15,
    zIndex: 3,
  },
  angleIcon: {
    alignItems: "center",
    backgroundColor: COLORS.coral,
    borderRadius: 12,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  angleCopy: {
    flex: 1,
    marginLeft: 10,
  },
  angleKicker: {
    color: "#7E6C65",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  angleText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 3,
  },
  previewBottomMeta: {
    alignItems: "flex-end",
    bottom: 15,
    flexDirection: "row",
    justifyContent: "space-between",
    left: 15,
    position: "absolute",
    right: 15,
    zIndex: 3,
  },
  alignPill: {
    alignItems: "center",
    backgroundColor: "rgba(13,27,42,0.74)",
    borderRadius: 13,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  alignText: {
    color: COLORS.cream,
    fontSize: 10,
    fontWeight: "700",
  },
  modeMeta: {
    color: "rgba(245,241,232,0.72)",
    fontSize: 10,
    fontWeight: "600",
  },
  controlsContent: {
    paddingBottom: 28,
    paddingTop: 18,
  },
  tipHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tipTitleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 9,
  },
  tipIcon: {
    alignItems: "center",
    backgroundColor: COLORS.mint,
    borderRadius: 11,
    height: 30,
    justifyContent: "center",
    width: 30,
  },
  tipKicker: {
    color: COLORS.mint,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  tipTitle: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 3,
  },
  tipCount: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: "700",
  },
  tipBody: {
    color: "#C0CBD0",
    fontSize: 12,
    lineHeight: 18,
    marginLeft: 39,
    marginTop: 8,
  },
  statsRow: {
    alignItems: "center",
    backgroundColor: COLORS.inkSoft,
    borderRadius: 15,
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: 15,
    paddingVertical: 13,
  },
  stat: {
    alignItems: "center",
    flex: 1,
  },
  statValue: {
    color: COLORS.cream,
    fontSize: 16,
    fontWeight: "900",
  },
  statLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: "600",
    marginTop: 3,
  },
  statDivider: {
    backgroundColor: "rgba(245,241,232,0.13)",
    height: 24,
    width: 1,
  },
  filterSection: {
    marginTop: 18,
  },
  filterHeader: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 9,
  },
  sectionTitle: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: "800",
  },
  sectionMeta: {
    color: COLORS.muted,
    fontSize: 10,
  },
  filterRow: {
    gap: 7,
  },
  filterChip: {
    borderColor: "rgba(245,241,232,0.22)",
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  filterChipActive: {
    backgroundColor: COLORS.coral,
    borderColor: COLORS.coral,
  },
  filterText: {
    color: "#B9C3C8",
    fontSize: 11,
    fontWeight: "700",
  },
  filterTextActive: {
    color: COLORS.ink,
  },
  captureRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 18,
  },
  secondaryAction: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    width: 96,
  },
  secondaryActionText: {
    color: COLORS.cream,
    fontSize: 11,
    fontWeight: "700",
  },
  captureButton: {
    alignItems: "center",
    borderColor: COLORS.cream,
    borderRadius: 35,
    borderWidth: 2,
    height: 68,
    justifyContent: "center",
    width: 68,
  },
  captureButtonSaved: {
    borderColor: COLORS.mint,
  },
  captureInner: {
    alignItems: "center",
    backgroundColor: COLORS.cream,
    borderRadius: 27,
    height: 54,
    justifyContent: "center",
    width: 54,
  },
  captureHintWrap: {
    alignItems: "flex-end",
    width: 96,
  },
  captureHintKicker: {
    color: COLORS.mint,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  captureHint: {
    color: COLORS.cream,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },
  savedCard: {
    alignItems: "center",
    backgroundColor: COLORS.mint,
    borderRadius: 16,
    flexDirection: "row",
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  savedIcon: {
    alignItems: "center",
    backgroundColor: "rgba(13,27,42,0.12)",
    borderRadius: 12,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  savedCopy: {
    flex: 1,
    marginLeft: 10,
  },
  savedTitle: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "900",
  },
  savedBody: {
    color: "rgba(13,27,42,0.68)",
    fontSize: 10,
    marginTop: 3,
  },
});
