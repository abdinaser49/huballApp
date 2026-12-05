import React, { useEffect, useRef, useState } from 'react';
import { BrowserCodeReader, BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { Camera, ImageUp, RefreshCw, X } from 'lucide-react';
import { t } from '../i18n/translations';
import type { Language } from '../types';

interface BarcodeScannerModalProps {
  lang: Language;
  onDetected: (code: string) => void;
  onClose: () => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  lang,
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectedRef = useRef(false);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);
  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const reader = new BrowserMultiFormatReader();

    async function startScanner() {
      setStarting(true);
      setCameraError('');
      detectedRef.current = false;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setCameraError(t(lang, 'cameraUnavailable'));
          setStarting(false);
        }
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) return;

      const onResult = (result: { getText: () => string } | undefined) => {
        if (cancelled || detectedRef.current || !result) return;
        const text = result.getText().trim();
        if (!text) return;
        detectedRef.current = true;
        try {
          controlsRef.current?.stop();
          BrowserCodeReader.releaseAllStreams();
        } catch {
          // ignore cleanup errors
        }
        onDetected(text);
      };

      try {
        const controls = selectedDeviceId
          ? await reader.decodeFromVideoDevice(selectedDeviceId, videoEl, (res) => onResult(res))
          : await reader.decodeFromConstraints(
              {
                video: {
                  facingMode: { ideal: 'environment' },
                },
              },
              videoEl,
              (res) => onResult(res)
            );

        if (cancelled) {
          controls.stop();
          BrowserCodeReader.releaseAllStreams();
          return;
        }
        controlsRef.current = controls;
        setStarting(false);

        try {
          const videoDevices = await BrowserCodeReader.listVideoInputDevices();
          if (!cancelled) {
            setDevices(videoDevices);
          }
        } catch {
          // ignore device enumeration errors
        }
      } catch {
        if (!cancelled) {
          setCameraError(t(lang, 'cameraUnavailable'));
          setStarting(false);
        }
      }
    }

    startScanner();

    return () => {
      cancelled = true;
      try {
        controlsRef.current?.stop();
        controlsRef.current = null;
        BrowserCodeReader.releaseAllStreams();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [selectedDeviceId, lang, onDetected]);

  function handleSwitchCamera() {
    if (devices.length < 2) return;
    const currentIdx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % devices.length;
    setSelectedDeviceId(devices[nextIdx]?.deviceId);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCameraError('');
    const objectUrl = URL.createObjectURL(file);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(objectUrl);
      const code = result.getText().trim();
      if (code) {
        onDetected(code);
      } else {
        setCameraError(t(lang, 'barcodeNotFoundInImage'));
      }
    } catch {
      setCameraError(t(lang, 'barcodeNotFoundInImage'));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-900">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'scanBarcodeTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'scanBarcodeHint')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            aria-label={t(lang, 'cancel')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-950 border border-slate-200 dark:border-slate-800">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="h-full w-full object-cover"
          />

          {!cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-3/4 h-1/2 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.38)]" />
            </div>
          )}

          {starting && !cameraError && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs font-medium text-white">
              {t(lang, 'loading')}
            </div>
          )}
        </div>

        {cameraError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {cameraError}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleImageUpload}
          className="hidden"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            {devices.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t(lang, 'switchCamera')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ImageUp className="w-3.5 h-3.5" />
              <span>{t(lang, 'scanFromImage')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            {t(lang, 'cancel')}
          </button>
        </div>
      </div>
    </div>
  );
};
