# FrameGuide 아키텍처 & 디자인

## 디자인 탐색
- 스튜디오 리더 (0.26): 아이보리와 딥 네이비, 정밀한 선과 안내 중심의 카메라 스튜디오.
- 선셋 뷰파인더 (0.32): 코랄과 브라운, 사진을 찍는 즐거움을 강조하는 감성적 인터페이스.
- 프로즌 포커스 (0.42): 딥 블루·청록, 촬영 중 정렬 정보를 선명하게 인지하는 미래형 인터페이스.

## 선택 방향
프로즌 포커스의 높은 대비를 기반으로 하되, 차가운 기술감만 남지 않도록 따뜻한 아이보리 카드와 코랄 액센트를 섞는다. 사진가의 뷰파인더처럼 화면은 집중되고, 설명은 짧고 행동 지향적이어야 한다.

## Design Movement
Editorial camera utility: 포토그래퍼의 뷰파인더와 편집 매거진의 정보 계층을 결합한 정밀한 촬영 도구.

## Core Principles
1. 한눈에 읽히는 오버레이: 외곽선·3분할선·상태 점수를 한 화면 안에서 설명한다.
2. 한 번에 하나의 수정: “조금 오른쪽으로”처럼 지금 할 행동을 하나만 강조한다.
3. 신뢰감 있는 여백: 컨트롤은 촘촘하게 놓되, 프리뷰는 시원하게 남긴다.
4. 사진가의 언어를 초보자의 행동으로 번역한다.

## Color Philosophy
딥 네이비(#0D1B2A)는 뷰파인더의 몰입과 신뢰를, 크림(#F5F1E8)은 촬영 전후의 따뜻한 종이 질감을, 민트(#9FE6D1)는 정렬 완료 상태를, 코랄(#FF8D70)은 촬영·주의 액션을 담당한다.

## Layout Paradigm
상단은 브랜드와 현재 촬영 모드, 중앙은 세로형 프리뷰, 하단은 판단 카드와 조작 영역으로 분리한다. 중앙 프리뷰는 화면을 지배하지만, 점수와 다음 행동은 프리뷰를 가리지 않는 플로팅 칩으로 둔다.

## Signature Elements
- 피사체 외곽선을 연속 민트 라인과 코너 마커로 표현한다.
- 3분할 가이드는 얇은 라인과 교차점 도트로 표현한다.
- “사진가의 팁” 카드는 작은 라벨과 짧은 행동 문장으로 구성한다.

## Interaction Philosophy
탭은 즉시 상태를 바꾸고, 필터·피사체 모드·가이드 표시 여부가 화면에서 즉시 확인되어야 한다. 촬영은 버튼을 누르면 짧은 성공 피드백과 결과 미리보기로 이어진다.

## Animation
프리뷰 가이드 라인은 미세한 호흡 애니메이션처럼 opacity가 변한다. 촬영 버튼은 눌림 시 scale 0.94로 줄었다가 돌아오며, 성공 상태는 민트 링과 짧은 체크 아이콘으로 전달한다. 복잡한 전환은 피한다.

## Typography System
기본 시스템 산세리프를 사용한다. 큰 숫자와 상태는 굵은 폰트, 설명과 라벨은 중간 굵기와 넓은 자간으로 구분한다.

## Brand Essence
사진을 못 찍는 사람에게 사진가의 눈을 빌려주는 촬영 가이드. 성격은 정확한, 다정한, 실용적인.

## Brand Voice
- “지금은 조금 오른쪽으로.”
- “눈을 상단 1/3선에 맞추면 훨씬 안정적이에요.”

## Wordmark & Logo
네 모서리 프레임 안에 작은 민트 점을 둔 조준 마크. FrameGuide 워드마크의 F와 G 사이에 프레임 코너를 끼운다.

## Signature Brand Color
Guide Mint #9FE6D1.

## Runtime
Expo Router + React Native + TypeScript. 네이티브 촬영 화면은 `react-native-vision-camera` 5의 `Camera`로 프리뷰와 사진 파일 촬영을 처리하고, `useFrameOutput`으로 실시간 프레임을 받는다. `react-native-vision-camera-resizer`가 프레임을 256×256 RGB 텐서로 변환하고 `react-native-fast-tflite`가 로컬 `selfie-segmentation.tflite`를 iOS CoreML 또는 Android CPU 경로로 실행한다. 웹에서는 네이티브 모듈을 로드하지 않고 기존 레퍼런스 이미지 데모를 사용한다. 외부 AI 서버로 이미지를 전송하지 않는다.

## On-device recognition boundary
`@infinitered/react-native-mlkit-face-detection`의 `FaceDetectionProvider`를 루트에 연결하고, 촬영된 로컬 이미지에 대해 얼굴 프레임과 contour points를 받아 `DetectedOutline`에서 민트 점·박스로 표시한다. 사물 모드에서는 `@infinitered/react-native-mlkit-object-detection` 기본 모델을 로드해 첫 피사체 바운딩박스를 표시한다. 실시간 native 경로의 `components/realtime-camera.native.tsx`는 세그멘테이션 mask의 threshold boundary를 다운샘플링해 정규화된 bounds로 JS UI에 전달하고, 촬영 ref를 통해 같은 프리뷰에서 사진 파일을 만든다. 현재 모델은 사람 전경용이므로 사물 모드의 범용 실루엣은 ML Kit 촬영 후 바운딩박스 폴백으로 남긴다. 외곽선 결과는 동일한 화면 좌표계로 전달하고, 구도 점수는 눈 위치·피사체 점유율·수직선·여백 규칙을 로컬에서 계산한다. 웹 프리뷰와 권한 거부 상태에서는 기존 데모 가이드가 안전한 폴백으로 남는다. 실제 프레임 카메라와 모델은 Expo Go가 아닌 iOS/Android Development Build에서 검증한다.
