import { defineConfig } from 'vite';
import { statSync } from 'node:fs';

// 建置時先量好每個檔案的大小，下載進度才會是真的（伺服器壓縮後回報的大小不準）
const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'selfie_multiclass_256x256.tflite', 'blaze_face_short_range.tflite'];
const sizes = Object.fromEntries(files.map((f) => [f, statSync(`public/mediapipe/${f}`).size]));

export default defineConfig({
  base: './',
  define: { __MODEL_SIZES__: JSON.stringify(sizes) },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
