'use client';

import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Monitor, Share, MoreVertical, X, CheckCircle2 } from 'lucide-react';
import ModalShell from './ui/ModalShell';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let globalListenerAttached = false;
const promptSubscribers = new Set<(prompt: BeforeInstallPromptEvent | null) => void>();
const installedSubscribers = new Set<() => void>();

function notifyPromptSubscribers() {
  promptSubscribers.forEach((cb) => cb(sharedDeferredPrompt));
}

function ensureGlobalPwaListeners() {
  if (typeof window === 'undefined' || globalListenerAttached) return;
  globalListenerAttached = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptSubscribers();
  });

  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null;
    notifyPromptSubscribers();
    installedSubscribers.forEach((cb) => cb());
  });
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true
  );
}

interface PwaInstallButtonProps {
  clubName: string;
  variant: 'pill' | 'drawer';
  darkMode?: boolean;
  onAfterClose?: () => void;
}

export default function PwaInstallButton({
  clubName,
  variant,
  darkMode = false,
  onAfterClose,
}: PwaInstallButtonProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => sharedDeferredPrompt
  );
  const [isStandalone, setIsStandalone] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (checkIsStandalone()) {
      setIsStandalone(true);
      return;
    }

    ensureGlobalPwaListeners();
    setDeferredPrompt(sharedDeferredPrompt);

    const onPromptChange = (next: BeforeInstallPromptEvent | null) => setDeferredPrompt(next);
    const onInstalled = () => setIsStandalone(true);
    promptSubscribers.add(onPromptChange);
    installedSubscribers.add(onInstalled);

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) setIsStandalone(true);
    };
    mq?.addEventListener?.('change', onDisplayChange);

    return () => {
      promptSubscribers.delete(onPromptChange);
      installedSubscribers.delete(onInstalled);
      mq?.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  if (isStandalone) return null;

  const closeGuide = () => {
    setGuideOpen(false);
    onAfterClose?.();
  };

  const handleClick = async () => {
    const activePrompt = sharedDeferredPrompt || deferredPrompt;
    if (activePrompt) {
      try {
        await activePrompt.prompt();
        const choice = await activePrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          sharedDeferredPrompt = null;
          notifyPromptSubscribers();
          onAfterClose?.();
          return;
        }
      } catch {
        /* show install guide fallback if native prompt is unavailable or dismissed */
      }
    }
    setGuideOpen(true);
  };

  const displayName = clubName || 'ClubSync';

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full py-2.5 px-3 rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/25 border border-emerald-500/30 cursor-pointer flex items-center justify-center gap-1.5 font-bold transition"
          title={`Install ${displayName} App`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{deferredPrompt ? 'Install App (Ready)' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition cursor-pointer whitespace-nowrap shrink-0"
          title={`Download / Install ${displayName} App`}
          aria-label={`Install ${displayName} App`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install</span>
          <span className="hidden sm:inline">App</span>
        </button>
      )}

      <ModalShell
        open={guideOpen}
        onClose={closeGuide}
        zIndexClass="z-[80]"
        maxWidthClass="max-w-sm"
        ariaLabel={`Install ${displayName} App`}
      >
        <div
          className={`rounded-2xl border overflow-hidden shadow-2xl ${
            darkMode
              ? 'bg-slate-900 text-slate-100 border-white/10'
              : 'bg-white text-slate-900 border-slate-200'
          }`}
        >
          <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-white/10">
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-sm font-bold">Install {displayName} App</span>
            </div>
            <button
              type="button"
              onClick={closeGuide}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close install guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-3 text-xs">
            <p className={darkMode ? 'text-slate-300' : 'text-slate-600'}>
              Add <strong>{displayName}</strong> to your home screen or desktop for instant full-screen launch—available before and after sign-in.
            </p>

            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                darkMode ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>iPhone / iPad (Safari)</span>
              </div>
              <p className={darkMode ? 'text-slate-300' : 'text-slate-600'}>
                Tap the <Share className="w-3 h-3 inline mx-0.5 text-emerald-500" /> <strong>Share</strong> button at the bottom bar, then choose <strong>Add to Home Screen</strong>.
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                darkMode ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>Android (Chrome)</span>
              </div>
              <p className={darkMode ? 'text-slate-300' : 'text-slate-600'}>
                Tap <MoreVertical className="w-3 h-3 inline mx-0.5 text-sky-500" /> <strong>Menu</strong> at the top-right, then select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                darkMode ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span>Desktop (Chrome / Edge)</span>
              </div>
              <p className={darkMode ? 'text-slate-300' : 'text-slate-600'}>
                Click the <strong>Install</strong> icon on the right side of the browser address bar, or open browser menu → <strong>Install {displayName}</strong>.
              </p>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={closeGuide}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Got It</span>
              </button>
            </div>
          </div>
        </div>
      </ModalShell>
    </>
  );
}
