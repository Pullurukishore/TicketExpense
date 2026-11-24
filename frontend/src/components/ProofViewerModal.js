'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import styles from './ProofViewerModal.module.css';
import {
  IconX,
  IconDownload,
  IconExternalLink,
  IconChevronLeft,
  IconChevronRight,
  IconRotateCw,
  IconZoomIn,
  IconZoomOut,
  IconFileText,
  IconPaperclip,
  IconEye,
  IconRefreshCw,
} from './icons';
import { resolveProofUrl, isPdfUrl } from '@/lib/proofUtils';

/**
 * World-class Proof Lightbox & Document Viewer
 * - Full React Portal rendering to document.body (escapes any layout/navbar stacking context)
 * - Complete mobile touch gestures: Pinch-to-zoom, touch panning, horizontal swipe, double-tap
 * - Auto-fits the viewport completely on both desktop and mobile
 * - 90° clockwise rotation with auto-fitting (no clipping on mobile screens)
 * - Sleek mobile floating toolbar & high-contrast, easy-to-tap close button
 * - Multi-proof carousel navigation with prev/next & bottom mini filmstrip
 * - Full PDF document viewer support
 * - Download with genuine file attachment name
 * - Keyboard shortcuts: Escape (close), Arrow keys (prev/next), + / - (zoom), R (rotate), 0 (reset)
 */
export default function ProofViewerModal({
  isOpen,
  onClose,
  proofs = [],
  initialIndex = 0,
  title = '',
  subtitle = '',
  onViewDetails = null,
}) {
  const [mounted, setMounted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const stageRef = useRef(null);
  const touchStateRef = useRef({
    touching: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    initialDist: 0,
    initialZoom: 1,
    isPinch: false,
    lastTapTime: 0,
    dragStartX: 0,
    dragStartY: 0,
  });

  // Client-side mount check for createPortal SSR safety
  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // Lock body scroll and prevent background rubber-banding when modal is active
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    const originalTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.touchAction = originalTouchAction;
    };
  }, [isOpen]);

  // Sync initial index
  useEffect(() => {
    if (isOpen) {
      const validIndex = Math.max(0, Math.min(initialIndex, proofs.length - 1));
      setCurrentIndex(validIndex);
      resetView();
    }
  }, [isOpen, initialIndex, proofs.length]);

  // Reset zoom, pan, and rotation when switching receipts
  const resetView = useCallback(() => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setIsLoading(true);
    setHasError(false);
  }, []);

  useEffect(() => {
    resetView();
  }, [currentIndex, resetView]);

  // Normalize proofs into list of standard objects
  const normalizedProofs = React.useMemo(() => {
    if (!Array.isArray(proofs) || proofs.length === 0) return [];
    return proofs.map((p, idx) => {
      if (typeof p === 'string') {
        const full = resolveProofUrl(p);
        const isPdf = isPdfUrl(p);
        const cleanName = p.split('/').pop()?.split('?')[0] || `Proof #${idx + 1}`;
        return {
          id: `proof-${idx}`,
          rawUrl: p,
          url: full,
          fileName: cleanName,
          label: isPdf ? 'PDF Bill' : `Proof #${idx + 1}`,
          category: null,
          isPdf,
        };
      }
      return {
        ...p,
        url: resolveProofUrl(p.url || p.rawUrl),
        isPdf: p.isPdf !== undefined ? p.isPdf : isPdfUrl(p.url || p.rawUrl),
        fileName: p.fileName || p.name || `Proof #${idx + 1}`,
      };
    });
  }, [proofs]);

  const currentProof = normalizedProofs[currentIndex] || null;
  const totalProofs = normalizedProofs.length;

  const goToPrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  }, [currentIndex]);

  const goToNext = useCallback(() => {
    if (currentIndex < totalProofs - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentIndex, totalProofs]);

  const handleZoomIn = () => {
    setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
  };

  const handleZoomOut = () => {
    setZoom((z) => {
      const next = Math.max(0.5, +(z - 0.25).toFixed(2));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleRotate = () => {
    setRotation((r) => (r + 90) % 360);
    setPan({ x: 0, y: 0 });
  };

  const handleDoubleClick = () => {
    if (zoom > 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      setZoom(2);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft') {
        goToPrev();
      } else if (e.key === 'ArrowRight') {
        goToNext();
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        handleZoomOut();
      } else if (e.key === '0') {
        resetView();
      } else if (e.key === 'r' || e.key === 'R') {
        handleRotate();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, goToPrev, goToNext, resetView]);

  // Wheel zoom
  const handleWheel = (e) => {
    if (currentProof?.isPdf) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      setZoom((z) => Math.min(4, +(z + 0.2).toFixed(2)));
    } else {
      setZoom((z) => {
        const next = Math.max(0.5, +(z - 0.2).toFixed(2));
        if (next <= 1) setPan({ x: 0, y: 0 });
        return next;
      });
    }
  };

  // Mouse Drag pan handling
  const handleMouseDown = (e) => {
    if (zoom <= 1 || currentProof?.isPdf) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e) => {
    if (!isDragging || zoom <= 1) return;
    setPan({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch gesture handling: Pinch-to-zoom, Drag pan, Horizontal swipe to navigate, Double tap
  const handleTouchStart = (e) => {
    if (currentProof?.isPdf) return;

    if (e.touches.length === 2) {
      // Two-finger pinch to zoom start
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchStateRef.current = {
        touching: true,
        startX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        startY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        lastX: 0,
        lastY: 0,
        initialDist: dist,
        initialZoom: zoom,
        isPinch: true,
        lastTapTime: 0,
        dragStartX: 0,
        dragStartY: 0,
      };
    } else if (e.touches.length === 1) {
      const now = Date.now();
      const touch = e.touches[0];
      const prevTapTime = touchStateRef.current.lastTapTime || 0;

      // Double-tap to zoom or reset view
      if (now - prevTapTime < 320) {
        handleDoubleClick();
        touchStateRef.current.lastTapTime = 0;
        return;
      }

      touchStateRef.current = {
        touching: true,
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        initialDist: 0,
        initialZoom: zoom,
        isPinch: false,
        lastTapTime: now,
        dragStartX: touch.clientX - pan.x,
        dragStartY: touch.clientY - pan.y,
      };
    }
  };

  const handleTouchMove = (e) => {
    if (currentProof?.isPdf || !touchStateRef.current.touching) return;

    if (e.touches.length === 2 && touchStateRef.current.isPinch) {
      // Pinching
      if (e.cancelable) e.preventDefault();
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (touchStateRef.current.initialDist > 0) {
        const factor = dist / touchStateRef.current.initialDist;
        const newZoom = Math.min(4, Math.max(0.5, +(touchStateRef.current.initialZoom * factor).toFixed(2)));
        setZoom(newZoom);
        if (newZoom <= 1) {
          setPan({ x: 0, y: 0 });
        }
      }
    } else if (e.touches.length === 1 && !touchStateRef.current.isPinch) {
      const touch = e.touches[0];
      touchStateRef.current.lastX = touch.clientX;
      touchStateRef.current.lastY = touch.clientY;

      // If zoomed in: Pan image
      if (zoom > 1) {
        if (e.cancelable) e.preventDefault();
        setPan({
          x: touch.clientX - touchStateRef.current.dragStartX,
          y: touch.clientY - touchStateRef.current.dragStartY,
        });
      }
    }
  };

  const handleTouchEnd = () => {
    if (currentProof?.isPdf || !touchStateRef.current.touching) return;

    // Detect horizontal swipe when not zoomed
    if (zoom <= 1 && !touchStateRef.current.isPinch) {
      const deltaX = touchStateRef.current.lastX - touchStateRef.current.startX;
      const deltaY = touchStateRef.current.lastY - touchStateRef.current.startY;

      // Minimum swipe distance of 38px and predominantly horizontal
      if (Math.abs(deltaX) > 38 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
        if (deltaX < 0) {
          goToNext();
        } else {
          goToPrev();
        }
      }
    }

    touchStateRef.current.touching = false;
    touchStateRef.current.isPinch = false;
  };

  // Download receipt proof
  const handleDownload = async () => {
    if (!currentProof?.url) return;
    try {
      const response = await fetch(currentProof.url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = currentProof.fileName || `receipt-proof-${currentIndex + 1}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      // Fallback
      window.open(currentProof.url, '_blank');
    }
  };

  if (!isOpen || !currentProof || !mounted) return null;

  const isRotatedSideways = rotation === 90 || rotation === 270;

  const modalContent = (
    <div
      className={styles.viewerBackdrop}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {/* ==================== HEADER BAR ==================== */}
      <div className={styles.viewerHeader} onClick={(e) => e.stopPropagation()}>
        <div className={styles.headerLeft}>
          <div className={styles.headerIconBadge}>
            {currentProof.isPdf ? <IconFileText size={18} /> : <IconPaperclip size={18} />}
          </div>
          <div className={styles.headerMeta}>
            <div className={styles.headerTitleRow}>
              <span className={styles.headerTitle} title={currentProof.fileName}>
                {title || currentProof.label || currentProof.fileName}
              </span>
              {totalProofs > 1 && (
                <span className={styles.headerCounterPill}>
                  {currentIndex + 1}/{totalProofs}
                </span>
              )}
              {currentProof.category && (
                <span className={styles.headerCatTag}>
                  {currentProof.category}
                </span>
              )}
            </div>
            {(subtitle || currentProof.fileName) && (
              <span className={styles.headerSub} title={subtitle || currentProof.fileName}>
                {subtitle ? `${subtitle} • ${currentProof.fileName}` : currentProof.fileName}
              </span>
            )}
          </div>
        </div>

        {/* Carousel controls if more than 1 proof (Desktop only; on mobile, controlled in bottom toolbar/swipe) */}
        {totalProofs > 1 && (
          <div className={styles.headerCenter}>
            <button
              type="button"
              className={styles.navStepBtn}
              onClick={goToPrev}
              disabled={currentIndex === 0}
              title="Previous proof (Left Arrow)"
            >
              <IconChevronLeft size={16} />
            </button>
            <span className={styles.counterBadge}>
              {currentIndex + 1} / {totalProofs}
            </span>
            <button
              type="button"
              className={styles.navStepBtn}
              onClick={goToNext}
              disabled={currentIndex === totalProofs - 1}
              title="Next proof (Right Arrow)"
            >
              <IconChevronRight size={16} />
            </button>
          </div>
        )}

        {/* Right Tools */}
        <div className={styles.headerRight}>
          {/* Desktop Zoom & Rotate Tool Group */}
          {!currentProof.isPdf && (
            <div className={`${styles.toolGroup} ${styles.hideMobileTools}`}>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={handleZoomOut}
                disabled={zoom <= 0.5}
                title="Zoom Out (-)"
              >
                <IconZoomOut size={15} />
              </button>

              <span
                className={styles.zoomLabel}
                onClick={resetView}
                title="Reset zoom & rotation (0)"
              >
                {Math.round(zoom * 100)}%
              </span>

              <button
                type="button"
                className={styles.toolBtn}
                onClick={handleZoomIn}
                disabled={zoom >= 4}
                title="Zoom In (+)"
              >
                <IconZoomIn size={15} />
              </button>

              <div className={styles.headerDivider} />

              <button
                type="button"
                className={styles.toolBtn}
                onClick={handleRotate}
                title="Rotate 90° Clockwise (R)"
              >
                <IconRotateCw size={15} />
              </button>
            </div>
          )}

          {/* Quick Rotate button for mobile headers */}
          {!currentProof.isPdf && (
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.mobileQuickRotateBtn}`}
              onClick={handleRotate}
              title="Rotate 90° Clockwise"
              aria-label="Rotate image"
            >
              <IconRotateCw size={17} />
            </button>
          )}

          <div className={`${styles.headerDivider} ${styles.hideMobileTools}`} />

          <button
            type="button"
            className={`${styles.toolBtn} ${styles.hideMobileTools}`}
            onClick={handleDownload}
            title="Download file to computer"
          >
            <IconDownload size={15} />
          </button>

          <a
            href={currentProof.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.toolBtn} ${styles.hideMobileTools}`}
            title="Open original file in new browser tab"
          >
            <IconExternalLink size={15} />
          </a>

          {onViewDetails && (
            <button
              type="button"
              className={styles.actionBtnPrimary}
              onClick={() => {
                onClose();
                onViewDetails();
              }}
              title="View full expense claim details"
            >
              <IconEye size={14} />
              <span className={styles.btnLabelDesktop}>Inspect Claim</span>
            </button>
          )}

          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            title="Close viewer (ESC)"
            aria-label="Close viewer"
          >
            <IconX size={20} />
          </button>
        </div>
      </div>

      {/* ==================== MAIN VIEWPORT STAGE ==================== */}
      <div
        ref={stageRef}
        className={styles.viewerStage}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Floating navigation arrows (Desktop only) */}
        {totalProofs > 1 && (
          <button
            type="button"
            className={`${styles.stageNavArrow} ${styles.stageNavPrev}`}
            onClick={(e) => {
              e.stopPropagation();
              goToPrev();
            }}
            disabled={currentIndex === 0}
            title="Previous proof (Left Arrow)"
          >
            <IconChevronLeft size={24} />
          </button>
        )}

        {totalProofs > 1 && (
          <button
            type="button"
            className={`${styles.stageNavArrow} ${styles.stageNavNext}`}
            onClick={(e) => {
              e.stopPropagation();
              goToNext();
            }}
            disabled={currentIndex === totalProofs - 1}
            title="Next proof (Right Arrow)"
          >
            <IconChevronRight size={24} />
          </button>
        )}

        {/* Content Box */}
        <div className={styles.stageCanvas} onClick={(e) => e.stopPropagation()}>
          {currentProof.isPdf ? (
            /* PDF Document Viewer */
            <div className={styles.pdfContainer}>
              <div className={styles.pdfBanner}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, minWidth: 0 }}>
                  <IconFileText size={18} color="#ef4444" style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {currentProof.fileName}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className={styles.actionBtnPrimary}
                    onClick={handleDownload}
                    style={{ height: 28, fontSize: 11, padding: '0 8px' }}
                  >
                    <IconDownload size={12} /> <span className={styles.btnLabelDesktop}>Download</span>
                  </button>
                  <a
                    href={currentProof.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.toolBtn}
                    style={{ height: 28, fontSize: 11, padding: '0 8px', background: 'rgba(255,255,255,0.1)' }}
                  >
                    <IconExternalLink size={12} /> Open
                  </a>
                </div>
              </div>
              <iframe
                src={currentProof.url}
                title={currentProof.label}
                className={styles.pdfFrame}
              />
            </div>
          ) : (
            /* Responsive Image Viewer */
            <div
              className={`${styles.imageWrapper} ${zoom > 1 ? styles.draggable : ''} ${
                isDragging ? styles.dragging : ''
              }`}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
              }}
              onDoubleClick={handleDoubleClick}
            >
              {isLoading && (
                <div className={styles.loadingBox}>
                  <div className={styles.loadingSpinner} />
                  <span>Loading receipt image...</span>
                </div>
              )}

              {hasError ? (
                <div className={styles.errorBox}>
                  <div className={styles.errorIcon}>⚠️</div>
                  <div className={styles.errorTitle}>Failed to Load Receipt Proof</div>
                  <div className={styles.errorSub}>
                    The image file may have been moved or cannot be reached at:
                    <br />
                    <code style={{ fontSize: 11, color: '#e2e8f0', wordBreak: 'break-all' }}>
                      {currentProof.url}
                    </code>
                  </div>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                    <button
                      type="button"
                      className={styles.actionBtnPrimary}
                      onClick={() => {
                        setHasError(false);
                        setIsLoading(true);
                      }}
                    >
                      <IconRefreshCw size={14} /> Retry Load
                    </button>
                    <a
                      href={currentProof.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.toolBtn}
                      style={{ background: 'rgba(255,255,255,0.1)' }}
                    >
                      <IconExternalLink size={14} /> Open Link
                    </a>
                  </div>
                </div>
              ) : (
                <img
                  src={currentProof.url}
                  alt={currentProof.label || 'Receipt Proof'}
                  className={`${styles.proofImage} ${isRotatedSideways ? styles.proofImageRotated : ''}`}
                  style={{ display: isLoading ? 'none' : 'block' }}
                  onLoad={() => setIsLoading(false)}
                  onError={() => {
                    setIsLoading(false);
                    setHasError(true);
                  }}
                  draggable={false}
                  title="Double-tap to toggle zoom • Swipe to switch • Pinch to zoom"
                />
              )}
            </div>
          )}
        </div>

        {/* Keyboard hints footer (Desktop) */}
        <div className={styles.keyboardHint}>
          <span><span className={styles.kbd}>ESC</span> Close</span>
          {totalProofs > 1 && <span><span className={styles.kbd}>◀</span> <span className={styles.kbd}>▶</span> Switch</span>}
          {!currentProof.isPdf && (
            <>
              <span><span className={styles.kbd}>+</span> <span className={styles.kbd}>-</span> Zoom</span>
              <span><span className={styles.kbd}>R</span> Rotate</span>
              <span><span className={styles.kbd}>2x Click</span> Fit/Zoom</span>
            </>
          )}
        </div>

        {/* ==================== MOBILE FLOATING TOOLBAR ==================== */}
        <div className={styles.mobileFloatingToolbar} onClick={(e) => e.stopPropagation()}>
          {totalProofs > 1 && (
            <button
              type="button"
              className={styles.mobileToolBtn}
              onClick={goToPrev}
              disabled={currentIndex === 0}
              aria-label="Previous receipt"
            >
              <IconChevronLeft size={16} />
            </button>
          )}

          {!currentProof.isPdf && (
            <>
              <button
                type="button"
                className={styles.mobileToolBtn}
                onClick={handleZoomOut}
                disabled={zoom <= 0.5}
                aria-label="Zoom out"
              >
                <IconZoomOut size={16} />
              </button>

              <button
                type="button"
                className={styles.mobileZoomPill}
                onClick={resetView}
                title="Reset zoom & rotation"
              >
                {Math.round(zoom * 100)}%
              </button>

              <button
                type="button"
                className={styles.mobileToolBtn}
                onClick={handleZoomIn}
                disabled={zoom >= 4}
                aria-label="Zoom in"
              >
                <IconZoomIn size={16} />
              </button>

              <button
                type="button"
                className={styles.mobileToolBtn}
                onClick={handleRotate}
                title="Rotate 90° Clockwise"
                aria-label="Rotate image"
              >
                <IconRotateCw size={16} />
              </button>
            </>
          )}

          <button
            type="button"
            className={styles.mobileToolBtn}
            onClick={handleDownload}
            title="Download receipt"
            aria-label="Download receipt"
          >
            <IconDownload size={16} />
          </button>

          <a
            href={currentProof.url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.mobileToolBtn}
            title="Open in new tab"
            aria-label="Open in new tab"
          >
            <IconExternalLink size={16} />
          </a>

          {totalProofs > 1 && (
            <button
              type="button"
              className={styles.mobileToolBtn}
              onClick={goToNext}
              disabled={currentIndex === totalProofs - 1}
              aria-label="Next receipt"
            >
              <IconChevronRight size={16} />
            </button>
          )}
        </div>
      </div>

      {/* ==================== BOTTOM THUMBNAIL FILMSTRIP ==================== */}
      {totalProofs > 1 && (
        <div className={styles.viewerFilmstrip} onClick={(e) => e.stopPropagation()}>
          {normalizedProofs.map((p, idx) => {
            const isActive = idx === currentIndex;
            return (
              <button
                key={p.id || idx}
                type="button"
                className={`${styles.thumbCard} ${isActive ? styles.thumbCardActive : ''}`}
                onClick={() => setCurrentIndex(idx)}
                title={`${p.label || `Proof #${idx + 1}`} (${idx + 1} of ${totalProofs})`}
              >
                <span className={styles.thumbIndexBadge}>{idx + 1}</span>
                {p.isPdf ? (
                  <div className={styles.thumbPdf}>
                    <IconFileText size={16} />
                    <span>PDF</span>
                  </div>
                ) : (
                  <img src={p.url} alt={p.label} className={styles.thumbImg} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
}
