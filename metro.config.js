const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Fast TFLite 모델은 JS 번들에 포함되는 정적 asset으로 취급해야 합니다.
config.resolver.assetExts = [...config.resolver.assetExts, "tflite"];

module.exports = withNativeWind(config, {
  input: "./global.css",
});
