import { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import type { UILang } from '../types';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ uiLang }: { uiLang: UILang }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const label =
    uiLang === 'bn' ? 'অ্যাপ ইনস্টল' : uiLang === 'ar' ? 'تثبيت' : 'Install';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2.5 text-[11px] font-semibold text-[#0F5E4D] hover:bg-[#CCFBF1]"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2 text-[11px] font-medium text-[#334155] hover:border-[#0F5E4D]"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{label}</span>
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#DCE1E8] bg-white p-5 shadow-xl">
              <h3 className="font-display text-base font-semibold text-[#17202A]">
                {uiLang === 'bn'
                  ? 'iPhone / iPad-এ ইনস্টল করুন'
                  : 'Install on iPhone / iPad'}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#475569]">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#0F5E4D] py-2 text-xs font-semibold text-white hover:bg-[#0B473A]"
              >
                {uiLang === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator({ uiLang }: { uiLang: UILang }) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#D97706]/40 bg-[#FFFBEB] px-3 py-1.5 text-xs font-medium text-[#92400E] shadow-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>
        {uiLang === 'bn'
          ? 'অফলাইন মোড — লোকাল ডাটা থেকে কাজ চলছে'
          : uiLang === 'ar'
          ? 'وضع عدم الاتصال — يتم استخدام البيانات المحلية'
          : 'Offline mode — working from saved local papers'}
      </span>
    </div>
  );
}
