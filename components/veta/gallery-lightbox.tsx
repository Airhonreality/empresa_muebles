'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface GalleryImage {
  url: string;
  alt: string;
  id: string;
}

interface GalleryOverlayProps {
  imagenes: GalleryImage[];
  initialIndex: number;
  onClose: () => void;
}

export function GalleryOverlay({ imagenes, initialIndex, onClose }: GalleryOverlayProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isZoomed, setIsZoomed] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  const current = imagenes[currentIndex];

  const goNext = useCallback(() => {
    setIsZoomed(false);
    setCurrentIndex((i) => (i + 1) % imagenes.length);
  }, [imagenes.length]);

  const goPrev = useCallback(() => {
    setIsZoomed(false);
    setCurrentIndex((i) => (i - 1 + imagenes.length) % imagenes.length);
  }, [imagenes.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [onClose, goNext, goPrev]);

  if (!current) return null;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Galería de imágenes"
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/80 backdrop-blur-sm"
    >
      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar galería"
        className="absolute top-4 right-4 z-50 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors duration-[var(--dur-quick)]"
      >
        <X className="h-6 w-6" />
      </button>

      {/* Previous arrow */}
      {imagenes.length > 1 && (
        <button
          type="button"
          onClick={goPrev}
          aria-label="Imagen anterior"
          className="absolute left-4 top-1/2 -translate-y-1/2 z-50 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors duration-[var(--dur-quick)]"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}

      {/* Main image */}
      <button
        type="button"
        onClick={() => setIsZoomed((z) => !z)}
        className={`
          max-w-[90vw] max-h-[85vh] cursor-zoom-out rounded-sm overflow-hidden
          transition-transform duration-[var(--dur-slow)] ease-[var(--ease-out)]
          ${isZoomed ? 'scale-150' : 'scale-100'}
        `}
        aria-label={isZoomed ? "Reducir imagen" : "Ampliar imagen"}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={current.url}
          alt={current.alt}
          className="max-w-full max-h-[85vh] object-contain"
        />
      </button>

      {/* Next arrow */}
      {imagenes.length > 1 && (
        <button
          type="button"
          onClick={goNext}
          aria-label="Imagen siguiente"
          className="absolute right-4 top-1/2 -translate-y-1/2 z-50 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors duration-[var(--dur-quick)]"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      )}

      {/* Counter */}
      {imagenes.length > 1 && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm text-white text-sm font-sans">
          {currentIndex + 1} / {imagenes.length}
        </div>
      )}
    </div>
  );
}

