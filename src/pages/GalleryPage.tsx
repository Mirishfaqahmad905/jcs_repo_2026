import React, { useState, useEffect, useCallback } from 'react';
import { GalleryItem } from '../types';
import { Image, X, ZoomIn, ChevronLeft, ChevronRight } from 'lucide-react';

interface GalleryPageProps {
  gallery: GalleryItem[];
}

export const GalleryPage: React.FC<GalleryPageProps> = ({ gallery }) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const visibleGallery = React.useMemo(
    () =>
      [...gallery]
        .filter((g) => g.status !== 'hidden' && Boolean(g.imageUrl))
        .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999)),
    [gallery]
  );

  const handleClose = useCallback(() => setSelectedIndex(null), []);

  const handleNext = useCallback(() => {
    if (visibleGallery.length === 0) return;
    setSelectedIndex((prev) => (prev === null ? null : (prev + 1) % visibleGallery.length));
  }, [visibleGallery.length]);

  const handlePrev = useCallback(() => {
    if (visibleGallery.length === 0) return;
    setSelectedIndex((prev) =>
      prev === null ? null : (prev - 1 + visibleGallery.length) % visibleGallery.length
    );
  }, [visibleGallery.length]);

  useEffect(() => {
    if (selectedIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedIndex, handleClose, handleNext, handlePrev]);

  const selectedImage =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < visibleGallery.length
      ? visibleGallery[selectedIndex]
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 text-left">

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-indigo-800 text-white rounded-3xl p-8 sm:p-12 shadow-xl border-b-4 border-blue-600 space-y-4">
        <div className="flex items-center justify-start gap-3">
          <span className="bg-blue-500/30 text-blue-100 font-bold text-xs px-3 py-1 rounded-full border border-blue-400/30">
            Photo Gallery
          </span>
          {visibleGallery.length > 0 && (
            <span className="text-xs font-semibold text-blue-200">
              {visibleGallery.length} {visibleGallery.length === 1 ? 'photo' : 'photos'}
            </span>
          )}
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white">
          Campus Gallery
        </h1>
        <p className="text-blue-100 text-base sm:text-lg max-w-3xl opacity-90 leading-relaxed">
          Real campus highlights, group photos, and events from Jamal College of Sciences, Mayar.
        </p>
      </div>

      {/* Gallery Grid */}
      {visibleGallery.length === 0 ? (
        <div className="bg-slate-50 border border-slate-200 p-12 rounded-2xl text-center space-y-2">
          <Image className="w-12 h-12 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-slate-800 font-bold text-lg">No photos in gallery</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleGallery.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedIndex(idx)}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group text-left flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <div className="relative h-60 w-full bg-slate-900 overflow-hidden">
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="bg-blue-600 text-white p-3 rounded-full shadow-lg">
                    <ZoomIn className="w-6 h-6" aria-hidden="true" />
                  </span>
                </div>
                <span className="absolute bottom-3 left-3 bg-blue-900/95 text-white text-xs font-bold px-2.5 py-1 rounded-md shadow">
                  {item.category}
                </span>
                {item.source === 'facebook.com/JCSmayar' && (
                  <span className="absolute top-3 right-3 bg-slate-950/80 text-blue-200 text-[10px] font-bold px-2 py-0.5 rounded-full border border-white/15">
                    From Facebook
                  </span>
                )}
              </div>

              <div className="p-5 space-y-2 w-full">
                <h2 className="font-bold text-slate-900 text-lg group-hover:text-blue-900 transition-colors leading-snug">
                  {item.title}
                </h2>
                {item.description && (
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                )}
                <div className="pt-2 text-[11px] text-slate-500 font-medium">
                  Date: {item.date}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {selectedImage && selectedIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/92 backdrop-blur-md animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label={selectedImage.title}
          onClick={handleClose}
        >
          {visibleGallery.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                aria-label="Previous photo"
                className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-50 p-3 rounded-full bg-slate-800/85 hover:bg-blue-600 text-white transition-colors shadow-xl"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                aria-label="Next photo"
                className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-50 p-3 rounded-full bg-slate-800/85 hover:bg-blue-600 text-white transition-colors shadow-xl"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <div
            className="relative max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close image preview"
              className="absolute top-4 right-4 z-10 p-2 rounded-full bg-slate-950/80 hover:bg-blue-600 text-white transition-colors"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="max-h-[70vh] bg-black flex items-center justify-center">
              <img
                src={selectedImage.imageUrl}
                alt={selectedImage.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>

            <div className="p-6 bg-slate-900 text-white space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="bg-blue-600 text-white text-xs font-bold px-2.5 py-0.5 rounded">
                    {selectedImage.category}
                  </span>
                  {selectedImage.source === 'facebook.com/JCSmayar' && (
                    <span className="text-xs font-semibold text-blue-300">
                      From facebook.com/JCSmayar
                    </span>
                  )}
                </div>
                <span className="text-xs text-blue-300 font-semibold">
                  {selectedIndex + 1} / {visibleGallery.length} • {selectedImage.date}
                </span>
              </div>
              <h3 className="text-xl font-bold text-white">{selectedImage.title}</h3>
              {selectedImage.description && (
                <p className="text-sm text-slate-300 leading-relaxed">{selectedImage.description}</p>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
