import {createRoot} from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initDynamicSafeAreaInsets } from './utils/safeArea';

initDynamicSafeAreaInsets();

if (
  typeof window !== 'undefined' &&
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  window.self === window.top
) {
  try {
    const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);
    let updateReloadTriggered = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadControllerAtBoot || updateReloadTriggered) return;
      try {
        if (window.sessionStorage.getItem('orbe_sw_updated_once') === '1') {
          window.sessionStorage.removeItem('orbe_sw_updated_once');
          return;
        }
        window.sessionStorage.setItem('orbe_sw_updated_once', '1');
      } catch {
        // Ignore sessionStorage restrictions
      }
      updateReloadTriggered = true;
      window.location.reload();
    });

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        const checkUpdate = () => {
          registration.update().catch(() => {
            // Offline or restricted WebView: ignore silently
          });
        };
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkUpdate();
          }
        });
        window.setInterval(checkUpdate, 30 * 60 * 1000);
      },
      onNeedRefresh() {
        try {
          navigator.serviceWorker.ready
            .then((reg) => {
              reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
            })
            .catch(() => {});
        } catch {
          // Ignore
        }
      },
      onRegisterError: () => {
        // Silencia erros de registro SW em ambientes WebView restritos
      },
    });
  } catch {
    // Ignora caso WebView bloqueie Service Worker
  }
}

createRoot(document.getElementById('root')!).render(<App />);
