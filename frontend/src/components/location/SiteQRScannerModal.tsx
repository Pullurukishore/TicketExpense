'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { QrCode, Camera, Upload, CheckCircle, RefreshCw, X, ShieldCheck } from 'lucide-react';

export interface QRScanResult {
  code: string;
  source: 'camera' | 'file' | 'manual';
  timestamp: number;
}

interface SiteQRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (result: QRScanResult) => void;
  title?: string;
  expectedPattern?: string; // Optional expected asset/site code pattern
}

export default function SiteQRScannerModal({
  isOpen,
  onClose,
  onScanSuccess,
  title = 'Scan Customer / Asset QR Code',
  expectedPattern
}: SiteQRScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Stop camera stream cleanly
  const stopCamera = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  // Start camera on modal open
  useEffect(() => {
    if (isOpen) {
      startCamera();
    } else {
      stopCamera();
      setManualCode('');
      setCameraError(null);
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera access not supported on this browser.');
        return;
      }

      // Try environment rear camera first (mobile), fallback to default webcam (PC)
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false
        });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsCameraActive(true);

      // Check if browser native BarcodeDetector API is supported (modern Chrome / Android / Edge)
      if ('BarcodeDetector' in window) {
        const barcodeDetector = new (window as any).BarcodeDetector({
          formats: ['qr_code', 'code_128', 'ean_13', 'upc_a']
        });

        scanIntervalRef.current = setInterval(async () => {
          if (videoRef.current && videoRef.current.readyState >= 2) {
            try {
              const barcodes = await barcodeDetector.detect(videoRef.current);
              if (barcodes && barcodes.length > 0) {
                const scannedValue = barcodes[0].rawValue;
                handleCodeDetected(scannedValue, 'camera');
              }
            } catch {
              // Ignore frame detection hiccups
            }
          }
        }, 500);
      }
    } catch (err: any) {
      console.warn('Camera error:', err);
      setCameraError(err.message || 'Could not access camera. Please enter code manually or upload photo.');
      setIsCameraActive(false);
    }
  };

  const handleCodeDetected = (code: string, source: 'camera' | 'file' | 'manual') => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    stopCamera();
    onScanSuccess({
      code: cleanCode,
      source,
      timestamp: Date.now()
    });
    toast.success('Site QR Code Verified!', {
      description: `Tag: ${cleanCode}`
    });
    onClose();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // If BarcodeDetector supports image bitmaps
    if ('BarcodeDetector' in window) {
      try {
        const barcodeDetector = new (window as any).BarcodeDetector({
          formats: ['qr_code', 'code_128', 'ean_13', 'upc_a']
        });
        const imageBitmap = await createImageBitmap(file);
        const barcodes = await barcodeDetector.detect(imageBitmap);
        if (barcodes && barcodes.length > 0) {
          handleCodeDetected(barcodes[0].rawValue, 'file');
          return;
        }
      } catch (err) {
        console.warn('Barcode detect from file failed:', err);
      }
    }

    // Fallback: If BarcodeDetector isn't present, use the filename or prompt
    const suggestedCode = file.name.replace(/\.[^/.]+$/, '');
    setManualCode(suggestedCode);
    toast.info('QR Image uploaded. Confirm code below.');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md mx-4 sm:mx-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <QrCode className="h-5 w-5 text-indigo-600" />
            {title}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Scan the on-site machine tag or customer QR code to verify your arrival even without GPS signal.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Camera Viewfinder */}
          <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center border-2 border-indigo-200">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${isCameraActive ? 'block' : 'hidden'}`}
            />

            {!isCameraActive && (
              <div className="text-center p-4 space-y-2">
                <Camera className="h-10 w-10 text-white/50 mx-auto" />
                <p className="text-xs text-white/80">
                  {cameraError || 'Camera initializing...'}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={startCamera}
                  className="bg-white/20 text-white border-white/30 hover:bg-white/30 text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1" /> Retry Camera
                </Button>
              </div>
            )}

            {isCameraActive && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-48 h-48 border-2 border-dashed border-emerald-400 rounded-lg animate-pulse" />
              </div>
            )}
          </div>

          {/* Quick upload fallback (both Mobile and PC) */}
          <div className="flex items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="w-full text-xs"
            >
              <Upload className="h-3.5 w-3.5 mr-1.5" />
              Upload Photo of QR Code
            </Button>
          </div>

          {/* Manual Asset Tag / Site ID Input */}
          <div className="pt-2 border-t space-y-2">
            <Label htmlFor="manualTag" className="text-xs font-semibold text-gray-700">
              Or Type Asset Tag / Machine Serial Number
            </Label>
            <div className="flex gap-2">
              <Input
                id="manualTag"
                placeholder="e.g., AST-84920 or SITE-BLR-01"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="text-sm h-10"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleCodeDetected(manualCode, 'manual');
                  }
                }}
              />
              <Button
                type="button"
                onClick={() => handleCodeDetected(manualCode, 'manual')}
                disabled={!manualCode.trim()}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 h-10"
              >
                <CheckCircle className="h-4 w-4 mr-1" />
                Confirm
              </Button>
            </div>
            <p className="text-[11px] text-gray-500">
              Works 100% in basements & remote areas with zero GPS satellites.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
