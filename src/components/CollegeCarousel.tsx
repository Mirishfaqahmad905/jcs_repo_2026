import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Sparkles,
  Maximize2,
  X,
  GraduationCap
} from 'lucide-react';
import { CarouselSlide } from '../types';

interface CollegeCarouselProps {
  slides: CarouselSlide[];
}

export const CollegeCarousel: React.FC<CollegeCarouselProps> = ({ slides }) => {
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isPausedInteraction, setIsPausedInteraction] = useState<boolean>(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const touchStartX = useRef<number | null>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeSlides = useMemo(
    () => (slides && slides.length > 0 ? slides.filter((s) => s.status !== 'hidden') : []),
    [slides]
  );

  const safeIndex = activeSlides.length > 0 ? currentIndex % activeSlides.length : 0;

  useEffect(() => {
    if (currentIndex >= activeSlides.length && activeSlides.length > 0) {
      setCurrentIndex(0);
    }
  }, [activeSlides.length, currentIndex]);

  const handleNext = useCallback(() => {
    if (activeSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
  }, [activeSlides.length]);

  const handlePrev = useCallback(() => {
    if (activeSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + activeSlides.length) % activeSlides.length);
  }, [activeSlides.length]);

  const handleLightboxNext = useCallback(() => {
    if (activeSlides.length === 0) return;
    setLightboxIndex((prev) => {
      if (prev === null) return null;
      const next = (prev + 1) % activeSlides.length;
      setCurrentIndex(next);
      return next;
    });
  }, [activeSlides.length]);

  const handleLightboxPrev = useCallback(() => {
    if (activeSlides.length === 0) return;
    setLightboxIndex((prev) => {
      if (prev === null) return null;
      const next = (prev - 1 + activeSlides.length) % activeSlides.length;
      setCurrentIndex(next);
      return next;
    });
  }, [activeSlides.length]);

  // Auto-rotate timer (paused on hover, touch, focus, or when lightbox is open)
  useEffect(() => {
    if (activeSlides.length <= 1) return;
    if (!isPlaying || isPausedInteraction || lightboxIndex !== null) return;

    timerRef.current = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
    }, 5000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPlaying, isPausedInteraction, lightboxIndex, activeSlides.length]);

  // Keyboard handling inside lightbox
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleLightboxNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleLightboxPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, handleLightboxNext, handleLightboxPrev]);

  // Keep active thumbnail visible when auto-rotating
  useEffect(() => {
    const el = thumbRefs.current[safeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [safeIndex]);

  if (activeSlides.length === 0) {
    return null;
  }

  // Compute smart windowed dots for large galleries
  const maxDots = 12;
  let visibleDotIndices: number[];
  if (activeSlides.length <= maxDots) {
    visibleDotIndices = activeSlides.map((_, idx) => idx);
  } else {
    const windowSize = 9;
    let start = Math.max(0, safeIndex - Math.floor(windowSize / 2));
    let end = start + windowSize;
    if (end > activeSlides.length) {
      end = activeSlides.length;
      start = Math.max(0, end - windowSize);
    }
    visibleDotIndices = [];
    for (let i = start; i < end; i++) visibleDotIndices.push(i);
  }

  const lightboxSlide = lightboxIndex !== null ? activeSlides[lightboxIndex] : null;

  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (lightboxIndex !== null) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrev();
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsPausedInteraction(true);
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    if (startX !== null && endX !== null) {
      const delta = endX - startX;
      if (delta > 50) handlePrev();
      else if (delta < -50) handleNext();
    }
    touchStartX.current = null;
    setIsPausedInteraction(false);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 my-6 sm:my-10">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 font-extrabold text-xs">
            <GraduationCap className="w-4 h-4 text-amber-500" aria-hidden="true" />
            <span>Jamal College Highlights</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Campus Photos & Highlights
          </h2>
        </div>

        {/* Carousel Play/Pause & Slide Count */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
            {safeIndex + 1} / {activeSlides.length}
          </span>
          {activeSlides.length > 1 && (
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="p-2 rounded-full bg-slate-800 text-white hover:bg-slate-700 transition-all text-xs flex items-center justify-center shadow"
              title={isPlaying ? 'Pause Auto-Play' : 'Start Auto-Play'}
              aria-label={isPlaying ? 'Pause auto-rotating carousel' : 'Start auto-rotating carousel'}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            </button>
          )}
        </div>
      </div>

      {/* Main Animated Carousel Container */}
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Jamal College of Sciences, Mayar photo carousel"
        tabIndex={0}
        onKeyDown={handleContainerKeyDown}
        onMouseEnter={() => setIsPausedInteraction(true)}
        onMouseLeave={() => setIsPausedInteraction(false)}
        onFocus={() => setIsPausedInteraction(true)}
        onBlur={() => setIsPausedInteraction(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-800 bg-slate-950 group h-[360px] sm:h-[460px] md:h-[540px] focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        {activeSlides.map((slide, idx) => (
          <div
            key={slide.id}
            aria-hidden={idx !== safeIndex}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              idx === safeIndex ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            <img
              src={slide.imageUrl}
              alt={slide.title}
              loading={idx === 0 ? 'eager' : 'lazy'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/65 via-transparent to-slate-950/25" />

            {/* Slide Caption Overlay */}
            <div className="absolute bottom-0 right-0 left-0 p-5 sm:p-9 pb-12 sm:pb-12 z-20 text-left text-white space-y-2.5">
              {(slide.badge || slide.source === 'facebook.com/JCSmayar') && (
                <div className="inline-flex items-center gap-1.5 bg-blue-600/90 backdrop-blur-md text-white text-xs font-black px-3 py-1 rounded-full border border-blue-400/40 shadow">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  <span>
                    {slide.badge || 'From Facebook'}
                  </span>
                </div>
              )}

              <h3 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-amber-300 drop-shadow-md leading-snug">
                {slide.title}
              </h3>

              {slide.subtitle && slide.subtitle !== slide.title && (
                <p className="text-xs sm:text-sm md:text-base text-slate-200 font-medium max-w-3xl leading-relaxed line-clamp-2">
                  {slide.subtitle}
                </p>
              )}

              <div className="pt-1 flex items-center justify-start gap-3">
                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className="bg-white/20 hover:bg-white/30 backdrop-blur-md text-white text-xs font-bold px-4 py-2 rounded-xl border border-white/30 flex items-center gap-2 transition-all shadow"
                >
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>View Fullscreen</span>
                </button>
              </div>
            </div>
          </div>
        ))}

        {/* Manual Left & Right Navigation Arrows */}
        {activeSlides.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-slate-950/60 hover:bg-blue-600 text-white backdrop-blur-md border border-white/20 flex items-center justify-center transition-all shadow-lg active:scale-95"
              title="Previous slide"
              aria-label="Previous slide"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-slate-950/60 hover:bg-blue-600 text-white backdrop-blur-md border border-white/20 flex items-center justify-center transition-all shadow-lg active:scale-95"
              title="Next slide"
              aria-label="Next slide"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}

        {/* Smart Bottom Dot Indicators */}
        {activeSlides.length > 1 && (
          <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 bg-slate-950/65 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 max-w-[90%]">
            {visibleDotIndices.map((idx) => (
              <button
                key={activeSlides[idx].id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                aria-current={idx === safeIndex ? 'true' : undefined}
                className={`h-2 rounded-full transition-all shrink-0 ${
                  idx === safeIndex
                    ? 'w-7 bg-amber-400 shadow-sm'
                    : 'w-2 bg-white/40 hover:bg-white/75'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Horizontal Scrollable Thumbnail Strip */}
      {activeSlides.length > 1 && (
        <div className="mt-4 flex items-center gap-3 overflow-x-auto pb-2">
          {activeSlides.map((slide, idx) => (
            <button
              key={slide.id}
              ref={(el) => {
                thumbRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              aria-label={`View slide ${idx + 1}: ${slide.title}`}
              className={`shrink-0 relative rounded-2xl overflow-hidden border-2 transition-all ${
                idx === safeIndex
                  ? 'border-blue-600 ring-2 ring-blue-500/40 scale-105 shadow-md opacity-100'
                  : 'border-slate-300 opacity-65 hover:opacity-100 hover:border-slate-400'
              } w-24 sm:w-32 h-16 sm:h-20 bg-slate-900`}
            >
              <img
                src={slide.imageUrl}
                alt={slide.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-1 right-1 bg-slate-950/80 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                #{idx + 1}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightboxSlide && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxSlide.title}
          onClick={() => setLightboxIndex(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="Close fullscreen preview"
            className="absolute top-4 right-4 sm:top-6 sm:right-6 p-3 bg-slate-800 hover:bg-blue-600 text-white rounded-full transition-all z-50 shadow-2xl"
          >
            <X className="w-6 h-6" />
          </button>

          {activeSlides.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLightboxPrev();
                }}
                aria-label="Previous photo"
                className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 p-3 bg-slate-800/80 hover:bg-blue-600 text-white rounded-full transition-all z-50 shadow-xl"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLightboxNext();
                }}
                aria-label="Next photo"
                className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 p-3 bg-slate-800/80 hover:bg-blue-600 text-white rounded-full transition-all z-50 shadow-xl"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <div
            className="relative max-w-5xl w-full max-h-[90vh] flex flex-col items-center justify-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxSlide.imageUrl}
              alt={lightboxSlide.title}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[75vh] object-contain rounded-2xl shadow-2xl border border-slate-800"
            />
            <div className="text-center max-w-3xl px-4 space-y-1">
              <p className="text-xs font-bold text-blue-300">
                {lightboxIndex + 1} / {activeSlides.length}
                {lightboxSlide.source === 'facebook.com/JCSmayar' ? ' • From Facebook' : ''}
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-white">{lightboxSlide.title}</h3>
              {lightboxSlide.subtitle && lightboxSlide.subtitle !== lightboxSlide.title && (
                <p className="text-xs sm:text-sm text-slate-300">{lightboxSlide.subtitle}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
