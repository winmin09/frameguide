# FrameGuide

사진을 잘 찍기 어려운 사람에게 사진가식 구도와 기기 내 실시간 피사체 가이드를 제공하는 모바일 앱입니다.

## 현재 구현

- 인물·사물 모드와 사진가식 3분할 구도 가이드
- 기기 기울기 기반 수평·각도 안내
- 흑백·따뜻하게·차갑게·자연스럽게 프리뷰 필터
- 촬영 후 ML Kit 얼굴 윤곽·사물 바운딩박스 분석
- VisionCamera 5 프리뷰·사진 촬영·실시간 프레임 출력
- Fast TFLite + Resizer 기반 온디바이스 사람 전경 세그멘테이션
- 웹에서는 카메라 없이 레퍼런스 이미지 데모로 폴백
- 이미지가 외부 AI 서버로 전송되지 않음

## 개발

```bash
pnpm install
pnpm check
pnpm test
```

실제 카메라와 TFLite 프레임 처리는 Expo Go가 아니라 Development Build에서 실행해야 합니다.

```bash
npx expo prebuild
npx expo run:ios
# 또는
npx expo run:android
```

iOS에서는 Xcode와 CocoaPods, Android에서는 Android SDK와 에뮬레이터 또는 USB 디바이스가 필요합니다. 카메라 권한을 허용하면 인물 모드에서 실시간 세그멘테이션 bounds가 민트색 외곽선으로 표시됩니다. 사물 모드는 현재 촬영 후 ML Kit 바운딩박스를 사용하며, 범용 사물 세그멘테이션 모델은 별도 검증 대상으로 남아 있습니다.

Android 네이티브 빌드는 Fast TFLite와 GPU resizer 호환을 위해 API 26(Android 8.0) 이상을 대상으로 합니다.

자세한 설계와 플랫폼 경계는 [`architecture.md`](./architecture.md)와 [`requirements.md`](./requirements.md)를 참고하세요.
