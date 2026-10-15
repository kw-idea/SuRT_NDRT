import './style.css';
import { showSetup } from './ui/setup';

// 오프라인 실행: HTTPS(또는 localhost)에서만 동작
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

showSetup();
