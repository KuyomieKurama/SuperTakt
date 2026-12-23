import { createRoot } from 'react-dom/client';
import { RecoveryKeyDialog } from '../../../apps/web/src/features/settings/RecoveryKeyDialog';
import { ToastProvider } from '../../../apps/web/src/app/ToastContext';
import { setLanguage } from '../../../apps/web/src/lib/language';
import '../../../apps/web/src/styles/app.css';

// Invented example key; `?lang=en` shows the English wording.
if (new URLSearchParams(window.location.search).get('lang') === 'en') setLanguage('en');
createRoot(document.getElementById('root')!).render(
  <ToastProvider><RecoveryKeyDialog recoveryKey="BEISPIEL-AAAA-BBBB-CCCC-DDDD" onConfirmed={() => {}} onLater={() => {}} /></ToastProvider>,
);
