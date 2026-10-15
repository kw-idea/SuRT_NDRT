import { defineConfig } from 'vitest/config';
import pkg from './package.json';

export default defineConfig({
  // 상대 경로로 빌드 → GitHub Pages 하위 경로나 로컬 서버 어디서든 동작
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    environment: 'node',
  },
});
