import React from 'react';
import {
  Sparkles,
  BookOpen,
  Users,
  ShieldCheck,
  ChevronRight,
  CheckCircle2,
  Bell,
  Calendar,
  Compass,
  Megaphone,
  Award,
  Clock,
  GraduationCap
} from 'lucide-react';
import {
  Program,
  Teacher,
  NotificationItem,
  AdmissionInfo,
  AboutInfo,
  GalleryItem,
  CarouselSlide,
  ContactInfo,
  Announcement
} from '../types';
import { CollegeCarousel } from '../components/CollegeCarousel';
import { WhatsAppButton, PhoneButton } from '../components/ContactComponents';

interface HomePageProps {
  programs: Program[];
  teachers: Teacher[];
  notifications: NotificationItem[];
  admissions: AdmissionInfo | null;
  about: AboutInfo | null;
  gallery: GalleryItem[];
  carousel?: CarouselSlide[];
  announcements?: Announcement[];
  onOpenAnnouncement?: (id: string) => void;
  setActiveTab: (tab: string) => void;
  onTeacherSelect: (teacher: Teacher) => void;
  contact?: ContactInfo | null;
}

export const HomePage: React.FC<HomePageProps> = ({
  programs,
  teachers,
  notifications,
  admissions,
  about,
  gallery,
  carousel = [],
  announcements = [],
  onOpenAnnouncement,
  setActiveTab,
  onTeacherSelect,
  contact
}) => {
  const activeNotifications = notifications
    .filter((n) => n.status === 'active')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const featuredAnnouncements = announcements.filter(
    (a) => a.showOnHomepage && a.visible !== false && a.status === 'open' && a.isOpen !== false
  );

  const marqueeText = activeNotifications
    .map((n) => `${n.title}: ${n.message}`)
    .join('   •   ');

  // Merge active carousel slides first, then remaining active gallery photos (deduplicated)
  const mergedCarouselSlides = React.useMemo<CarouselSlide[]>(() => {
    const result: CarouselSlide[] = [];
    const seenUrls = new Set<string>();
    const seenFbIds = new Set<string>();
    const seenGalleryIds = new Set<string>();
    const seenGroupTitles = new Set<string>();

    const normalizeUrl = (u: string) => u.trim().toLowerCase();

    const activeSlides = [...carousel]
      .filter((s) => s.status !== 'hidden' && s.imageUrl)
      .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));

    for (const slide of activeSlides) {
      const urlKey = normalizeUrl(slide.imageUrl);
      seenUrls.add(urlKey);
      if (slide.facebookPhotoId) seenFbIds.add(slide.facebookPhotoId);
      if (slide.galleryId) seenGalleryIds.add(slide.galleryId);
      if (slide.title) seenGroupTitles.add(slide.title.trim().toLowerCase());
      result.push(slide);
    }

    const activeGallery = [...gallery]
      .filter((g) => g.status !== 'hidden' && g.imageUrl && g.addToCarousel !== false)
      .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));

    for (const item of activeGallery) {
      const urlKey = normalizeUrl(item.imageUrl);
      const titleKey = (item.title || '').trim().toLowerCase();
      if (seenGalleryIds.has(item.id)) continue;
      if (item.facebookPhotoId && seenFbIds.has(item.facebookPhotoId)) continue;
      if (seenUrls.has(urlKey)) continue;
      if (
        (item.id === 'gal-group-001' || titleKey === 'faculty & students group photo') &&
        seenGroupTitles.has('faculty & students group photo')
      ) {
        continue;
      }

      seenUrls.add(urlKey);
      seenGalleryIds.add(item.id);
      if (item.facebookPhotoId) seenFbIds.add(item.facebookPhotoId);
      if (titleKey) seenGroupTitles.add(titleKey);
      result.push({
        id: item.facebookPhotoId ? `slide-fb-${item.facebookPhotoId}` : `gal-slide-${item.id}`,
        title: item.title,
        subtitle: item.description || item.title,
        imageUrl: item.imageUrl,
        badge: item.source === 'facebook.com/JCSmayar' ? 'From Facebook' : item.category || 'Campus',
        status: 'active',
        order: result.length + 1,
        source: item.source,
        facebookPhotoId: item.facebookPhotoId,
        galleryId: item.id
      });
    }

    return result;
  }, [carousel, gallery]);

  const previewGallery = React.useMemo(
    () =>
      [...gallery]
        .filter((g) => g.status !== 'hidden' && Boolean(g.imageUrl))
        .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
        .slice(0, 8),
    [gallery]
  );

  return (
    <div className="space-y-16 pb-12">

      {/* Dynamic News / Ticker Bar */}
      {activeNotifications.length > 0 && (
        <div className="bg-blue-900 text-white font-bold py-2.5 px-4 shadow-sm border-b border-blue-800">
          <div className="max-w-7xl mx-auto flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('notices')}
              className="bg-blue-500/30 hover:bg-blue-500/50 text-blue-100 border border-blue-400/30 text-xs px-3 py-1 rounded-full shrink-0 flex items-center gap-1.5 font-bold transition-colors"
            >
              <Bell className="w-3.5 h-3.5 text-blue-300" aria-hidden="true" />
              <span>Notices</span>
            </button>
            <div className="overflow-hidden whitespace-nowrap text-sm flex-1">
              <div className="animate-marquee gap-12">
                <span>{marqueeText}</span>
                <span aria-hidden="true">{marqueeText}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative bg-gradient-to-r from-blue-900 via-indigo-900 to-indigo-800 text-white overflow-hidden py-16 sm:py-20 px-4 sm:px-6 lg:px-8 border-b-4 border-blue-600">
        <div className="relative max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">

          {/* Hero Left/Main Content */}
          <div className="lg:col-span-7 text-left space-y-6">
            <div className="inline-flex items-center gap-2 bg-blue-500/30 border border-blue-300/40 px-3.5 py-1.5 rounded-full text-blue-100 text-xs sm:text-sm font-bold">
              <Sparkles className="w-4 h-4 text-blue-300" aria-hidden="true" />
              <span>Jamal College of Sciences, Mayar, Dir Lower</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-tight tracking-tight">
              Intermediate Science & Computing Education in Mayar
            </h1>

            <p className="text-blue-100 text-base sm:text-lg opacity-90 leading-relaxed max-w-2xl">
              {about?.introduction ||
                'Jamal College of Sciences, Mayar offers intermediate programs in Pre-Medical, Pre-Engineering, and Computer Science in a disciplined academic setting.'}
            </p>

            {/* CTA Buttons */}
            <div className="pt-4 flex flex-wrap items-center gap-4 justify-start">
              <button
                type="button"
                onClick={() => setActiveTab('admissions')}
                className="bg-white text-blue-900 hover:bg-blue-50 font-extrabold px-6 py-3.5 rounded-xl shadow-lg hover:shadow-xl transition-all text-sm sm:text-base flex items-center gap-2"
              >
                <span>Admissions Info</span>
                <ChevronRight className="w-5 h-5 text-blue-900" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('programs')}
                className="bg-blue-800/60 hover:bg-blue-800 text-white border border-blue-400/30 font-bold px-6 py-3.5 rounded-xl transition-all text-sm sm:text-base flex items-center gap-2"
              >
                <span>Explore Programs</span>
                <BookOpen className="w-5 h-5 text-blue-200" aria-hidden="true" />
              </button>
            </div>

            {/* Quick Status */}
            {admissions?.status === 'open' && (
              <div className="pt-2 flex items-center gap-2 text-emerald-200 text-xs sm:text-sm font-semibold bg-emerald-900/40 border border-emerald-400/30 w-fit px-3.5 py-1.5 rounded-full">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Admissions open for Session 2026-2027</span>
              </div>
            )}
          </div>

          {/* Hero Right: Official Crest Logo Card */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative group w-full max-w-md">
              <div className="bg-white/10 backdrop-blur-md border border-white/20 p-8 sm:p-10 rounded-2xl shadow-2xl flex flex-col items-center text-center space-y-6">
                <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl bg-white p-3 shadow-md flex items-center justify-center">
                  <img
                    src="/logo.svg"
                    alt="Jamal College of Sciences, Mayar crest"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h2 className="text-2xl font-black text-white">Jamal College of Sciences</h2>
                  <p className="text-sm font-bold text-blue-200 mt-1">MAYAR, DIR LOWER</p>
                </div>
                <div className="w-full pt-3 border-t border-white/20 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-blue-100 font-semibold">
                  <span>Pre-Medical</span>
                  <span className="text-blue-300" aria-hidden="true">•</span>
                  <span>Pre-Engineering</span>
                  <span className="text-blue-300" aria-hidden="true">•</span>
                  <span>Computer Science</span>
                </div>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* Campus & Event Carousel (all carousel slides + remaining gallery photos) */}
      <CollegeCarousel slides={mergedCarouselSlides} />

      {/* Open Admissions & Scholarships Highlight (hidden completely when empty) */}
      {featuredAnnouncements.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 text-left">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 border-l-4 border-amber-500 pl-3 flex items-center gap-2">
                <Megaphone className="w-6 h-6 text-amber-600" aria-hidden="true" />
                <span>Open Announcements</span>
              </h2>
              <p className="text-slate-600 text-sm mt-1">
                Current admission and scholarship opportunities open for application
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('announcements')}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm flex items-center gap-2 self-start sm:self-auto"
            >
              <span>View All Announcements</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredAnnouncements.map((item) => {
              const isScholarship = item.type === 'scholarship';
              const daysLabel =
                typeof item.daysLeft === 'number' && item.daysLeft >= 0
                  ? item.daysLeft === 0
                    ? 'Last day today'
                    : item.daysLeft === 1
                      ? '1 day left'
                      : `${item.daysLeft} days left`
                  : null;

              return (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:border-blue-300 overflow-hidden flex flex-col justify-between text-left transition-all"
                >
                  <div>
                    {item.imageUrl && (
                      <div className="h-44 overflow-hidden bg-slate-100">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-6 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            isScholarship
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-blue-100 text-blue-900'
                          }`}
                        >
                          {isScholarship ? (
                            <Award className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isScholarship ? 'Scholarship' : 'Admission'}</span>
                        </span>
                        {daysLabel && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            <span>{daysLabel}</span>
                          </span>
                        )}
                      </div>

                      <h3 className="text-lg font-extrabold text-slate-900 leading-snug">
                        {item.title}
                      </h3>

                      {item.lastDate && (
                        <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                          <span>Last date: {item.lastDate}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenAnnouncement) {
                          onOpenAnnouncement(item.id);
                        } else {
                          setActiveTab('announcements');
                        }
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="w-full bg-blue-900 hover:bg-blue-800 text-white font-bold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Apply / View</span>
                      <ChevronRight className="w-4 h-4 text-blue-200" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Notices & Posts Section */}
      {activeNotifications.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 text-left">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 border-l-4 border-blue-600 pl-3">
                Notices & Posts
              </h2>
              <p className="text-slate-600 text-sm mt-1">
                Recent announcements from the college office
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('notices')}
              className="bg-blue-900 hover:bg-blue-800 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm flex items-center gap-2 self-start sm:self-auto"
            >
              <span>View All Notices</span>
              <ChevronRight className="w-4 h-4 text-blue-200" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {activeNotifications.slice(0, 4).map((notice) => (
              <article
                key={notice.id}
                className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:border-blue-300 transition-colors space-y-2 text-left"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-blue-800 inline-flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                    <span>{notice.priority === 'high' ? 'Important Notice' : 'Announcement'}</span>
                  </span>
                  {notice.date && (
                    <time dateTime={notice.date} className="inline-flex items-center gap-1 text-slate-500 font-semibold">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{notice.date}</span>
                    </time>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900">{notice.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{notice.message}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Academic Approach Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-left">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 border-l-4 border-blue-600 pl-3">
            Our Academic Focus
          </h2>
          <p className="text-slate-600 max-w-2xl text-sm sm:text-base mt-2">
            Structured intermediate coursework designed around steady study and clear concepts.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              title: 'Three Core Science Tracks',
              desc: 'Focused instruction across Pre-Medical, Pre-Engineering, and Computer Science intermediate programs.',
              icon: BookOpen,
              color: 'bg-indigo-100 text-indigo-700'
            },
            {
              title: 'Dedicated Faculty',
              desc: 'Subject-focused teachers supporting students across English, Physics, Mathematics, and Computer Science.',
              icon: Users,
              color: 'bg-blue-100 text-blue-700'
            },
            {
              title: 'Disciplined Campus Routine',
              desc: 'Regular classroom assessments, attendance tracking, and clear guidance for students and families.',
              icon: ShieldCheck,
              color: 'bg-emerald-100 text-emerald-700'
            }
          ].map((feat, idx) => (
            <div
              key={idx}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:border-blue-200 hover:bg-blue-50/40 transition-all space-y-3 text-left"
            >
              <div className={`w-10 h-10 rounded-lg ${feat.color} flex items-center justify-center`}>
                <feat.icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">{feat.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Programs Section (3 programs) */}
      <section className="bg-slate-50/80 py-16 border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-10 text-left">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 border-l-4 border-blue-600 pl-3">
                Academic Programs
              </h2>
              <p className="text-slate-600 text-sm mt-1">
                Three intermediate programs offered at Jamal College of Sciences, Mayar
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('programs')}
              className="bg-blue-900 hover:bg-blue-800 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm flex items-center gap-2 self-start md:self-auto"
            >
              <span>View Program Details</span>
              <ChevronRight className="w-4 h-4 text-blue-200" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {programs.slice(0, 3).map((prog) => (
              <div
                key={prog.id}
                className="bg-white p-6 rounded-2xl border border-slate-200 hover:border-blue-300 transition-all space-y-4 text-left flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <span className="inline-block bg-blue-100 text-blue-800 text-xs px-2.5 py-1 rounded font-bold">
                    {prog.duration}
                  </span>
                  <h3 className="text-xl font-bold text-slate-900">{prog.name}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {prog.description}
                  </p>
                  {prog.subjects && prog.subjects.length > 0 && (
                    <div className="pt-2 space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Key Subjects</p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {prog.subjects.slice(0, 3).join(', ')}
                      </p>
                    </div>
                  )}
                </div>
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 font-medium flex items-start gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{prog.eligibility}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Faculty Section (text-only cards, NO images/avatars/initials) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-10 text-left">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 border-l-4 border-blue-600 pl-3">
              Our Faculty
            </h2>
            <p className="text-slate-600 text-sm mt-1">
              Leadership and teaching staff at Jamal College of Sciences, Mayar
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('faculty')}
            className="bg-blue-900 hover:bg-blue-800 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm flex items-center gap-2 self-start md:self-auto"
          >
            <span>View Faculty Page</span>
            <ChevronRight className="w-4 h-4 text-blue-200" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {teachers.map((teacher) => {
            const hasExtras = Boolean(teacher.qualification?.trim() || teacher.experience?.trim() || teacher.biography?.trim());
            const subjectLabel = teacher.subject?.trim() || teacher.designation?.trim() || '';
            const designationLabel = teacher.designation?.trim() || '';
            const showDesignation = Boolean(designationLabel && designationLabel !== subjectLabel);
            return (
              <div
                key={teacher.id}
                onClick={() => {
                  if (hasExtras) onTeacherSelect(teacher);
                }}
                className={`bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:border-blue-300 transition-all text-left space-y-2 ${
                  hasExtras ? 'cursor-pointer' : ''
                }`}
              >
                <div className="h-1 w-10 rounded-full bg-blue-900" aria-hidden="true" />
                <h3 className="font-bold text-slate-900 text-lg">
                  {teacher.name}
                </h3>
                {subjectLabel && (
                  <p className="text-sm font-semibold text-blue-800 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>{subjectLabel}</span>
                  </p>
                )}
                {showDesignation && (
                  <p className="text-xs font-medium text-slate-500">{designationLabel}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Gallery Preview (up to 8 photos grid) */}
      {previewGallery.length > 0 && (
        <section className="bg-slate-900 text-white py-16 border-y border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-10 text-left">
              <div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white border-l-4 border-blue-500 pl-3">
                  Campus Life & Gallery
                </h2>
                <p className="text-slate-300 text-sm mt-1">
                  Real campus moments and highlights from Jamal College of Sciences, Mayar
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('gallery')}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-md self-start md:self-auto"
              >
                View Full Gallery ({gallery.filter((g) => g.status !== 'hidden' && g.imageUrl).length})
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {previewGallery.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab('gallery')}
                  className="rounded-2xl overflow-hidden bg-slate-800 border border-slate-700 hover:border-blue-500 shadow-lg group text-left flex flex-col transition-all focus:outline-none focus:ring-2 focus:ring-blue-400"
                >
                  <div className="h-48 w-full overflow-hidden bg-slate-950">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                  <div className="p-4 text-left space-y-1 flex-1">
                    <h3 className="font-bold text-blue-300 text-sm line-clamp-1">{item.title}</h3>
                    {item.description && (
                      <p className="text-xs text-slate-300 line-clamp-2">{item.description}</p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Call to Action Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-blue-950 rounded-2xl p-8 sm:p-12 text-white shadow-xl text-left flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8 border border-blue-800">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-block bg-blue-500/30 border border-blue-400/30 text-blue-100 text-xs font-bold px-3 py-1 rounded-full">
              Admissions Office
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white">
              Plan Your Studies at {contact?.collegeName || 'Jamal College of Sciences, Mayar'}
            </h2>
            <p className="text-blue-100 text-sm sm:text-base leading-relaxed opacity-90">
              Visit our campus office in Mayar or reach out using the contact details listed on this site for admission guidance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 shrink-0">
            <WhatsAppButton contact={contact || null} customText="WhatsApp Us" />
            <PhoneButton contact={contact || null} customText="Call" />
            <button
              type="button"
              onClick={() => setActiveTab('admissions')}
              className="bg-blue-800/80 hover:bg-blue-800 text-white font-bold px-5 py-3 rounded-xl border border-blue-400/30 transition-all text-sm"
            >
              Admissions Info
            </button>
          </div>
        </div>
      </section>

    </div>
  );
};
