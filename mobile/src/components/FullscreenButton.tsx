'use client';

import { useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { iconButton } from './ui/kit';
import { useI18n } from '../lib/i18n';

interface FullscreenDoc extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenEl extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

let autoFullscreenAttempted = false;

function isCurrentlyFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

async function enterFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined' || isCurrentlyFullscreen()) return true;
  const root = document.documentElement as FullscreenEl;
  try {
    if (root.requestFullscreen) {
      await root.requestFullscreen();
      return true;
    }
    if (root.webkitRequestFullscreen) {
      await root.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Browsers block requestFullscreen without a user gesture unless in kiosk/PWA mode
  }
  return isCurrentlyFullscreen();
}

export function FullscreenButton() {
  const { t } = useI18n();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const syncState = () => setIsFullscreen(isCurrentlyFullscreen());
    syncState();
    document.addEventListener('fullscreenchange', syncState);
    document.addEventListener('webkitfullscreenchange', syncState);

    let detachGesture: (() => void) | undefined;

    if (!autoFullscreenAttempted && !isCurrentlyFullscreen()) {
      // Try immediately on load (succeeds in kiosk/installed PWA), otherwise arm first tap/click
      void enterFullscreen().then((entered) => {
        if (entered) {
          autoFullscreenAttempted = true;
          return;
        }

        const onFirstGesture = (ev: Event) => {
          const target = ev.target as HTMLElement | null;
          if (target?.closest('[data-fullscreen-toggle="true"]')) {
            autoFullscreenAttempted = true;
            cleanup();
            return;
          }
          autoFullscreenAttempted = true;
          cleanup();
          void enterFullscreen();
        };

        const cleanup = () => {
          window.removeEventListener('pointerdown', onFirstGesture, true);
          window.removeEventListener('keydown', onFirstGesture, true);
        };

        window.addEventListener('pointerdown', onFirstGesture, true);
        window.addEventListener('keydown', onFirstGesture, true);
        detachGesture = cleanup;
      });
    }

    return () => {
      detachGesture?.();
      document.removeEventListener('fullscreenchange', syncState);
      document.removeEventListener('webkitfullscreenchange', syncState);
    };
  }, []);

  const toggleFullscreen = async () => {
    autoFullscreenAttempted = true;
    const doc = document as FullscreenDoc;
    try {
      if (isCurrentlyFullscreen()) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else {
        await enterFullscreen();
      }
    } catch {
      // Ignore browser permission denials
    }
  };

  return (
    <button
      type="button"
      data-fullscreen-toggle="true"
      onClick={() => void toggleFullscreen()}
      title={t(isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen')}
      aria-label={t(isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen')}
      aria-pressed={isFullscreen}
      className={`${iconButton} !hidden sm:!inline-flex`}
    >
      {isFullscreen ? (
        <Minimize2 className="w-4 h-4 text-brand-800" />
      ) : (
        <Maximize2 className="w-4 h-4" />
      )}
    </button>
  );
}
