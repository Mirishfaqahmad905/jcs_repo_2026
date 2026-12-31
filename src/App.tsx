import React, { useState, useEffect, useCallback } from 'react';
import {
  Teacher,
  Program,
  AdmissionInfo,
  AboutInfo,
  ContactInfo,
  NotificationItem,
  GalleryItem,
  CollegeSettings,
  CarouselSlide,
  Announcement
} from './types';

import {
  fetchFaculty,
  fetchPrograms,
  fetchAdmissions,
  fetchAbout,
  fetchContact,
  fetchNotifications,
  fetchGallery,
  fetchSettings,
  fetchCarousel,
  fetchAnnouncements,
  checkAdminSession
} from './services/api';

import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { NotificationModal } from './components/NotificationModal';
import { TeacherModal } from './components/TeacherModal';
import { FloatingWhatsApp } from './components/ContactComponents';

import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { ProgramsPage } from './pages/ProgramsPage';
import { FacultyPage } from './pages/FacultyPage';
import { AdmissionsPage } from './pages/AdmissionsPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { NoticesPage } from './pages/NoticesPage';
import { GalleryPage } from './pages/GalleryPage';
import { ContactPage } from './pages/ContactPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboard } from './pages/AdminDashboard';

import {
  DEFAULT_FACULTY,
  DEFAULT_PROGRAMS,
  DEFAULT_ADMISSIONS,
  DEFAULT_ABOUT,
  DEFAULT_CONTACT,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_GALLERY,
  DEFAULT_CAROUSEL,
  DEFAULT_SETTINGS
} from './data/defaults';

const TAB_TO_PATH: Record<string, string> = {
  home: '/',
  about: '/about',
  programs: '/programs',
  faculty: '/faculty',
  admissions: '/admissions',
  announcements: '/announcements',
  notices: '/notices',
  gallery: '/gallery',
  contact: '/contact',
  admin_login: '/admin',
  admin_dashboard: '/admin',
};

function resolveTabFromPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '') || '/';
  switch (clean) {
    case '/about':
      return 'about';
    case '/programs':
      return 'programs';
    case '/faculty':
      return 'faculty';
    case '/admissions':
      return 'admissions';
    case '/announcements':
    case '/scholarships':
      return 'announcements';
    case '/notices':
    case '/posts':
      return 'notices';
    case '/gallery':
      return 'gallery';
    case '/contact':
      return 'contact';
    case '/admin':
    case '/admin/login':
      return 'admin_route';
    default:
      return 'home';
  }
}

export default function App() {
  const [activeTab, setActiveTabState] = useState<string>(() => {
    if (typeof window === 'undefined') return 'home';
    const resolved = resolveTabFromPath(window.location.pathname);
    return resolved === 'admin_route' ? 'admin_login' : resolved;
  });
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(false);

  // Dynamic College Data State (seeded with bundled defaults so pages never appear empty)
  const [teachers, setTeachers] = useState<Teacher[]>(DEFAULT_FACULTY);
  const [programs, setPrograms] = useState<Program[]>(DEFAULT_PROGRAMS);
  const [admissions, setAdmissions] = useState<AdmissionInfo | null>(DEFAULT_ADMISSIONS);
  const [about, setAbout] = useState<AboutInfo | null>(DEFAULT_ABOUT);
  const [contact, setContact] = useState<ContactInfo | null>(DEFAULT_CONTACT);
  const [notifications, setNotifications] = useState<NotificationItem[]>(DEFAULT_NOTIFICATIONS);
  const [gallery, setGallery] = useState<GalleryItem[]>(DEFAULT_GALLERY);
  const [carousel, setCarousel] = useState<CarouselSlide[]>(DEFAULT_CAROUSEL);
  const [settings, setSettings] = useState<CollegeSettings | null>(DEFAULT_SETTINGS);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<string | null>(null);

  // Global Selected Teacher Modal
  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const navigateTo = useCallback((tab: string, replace = false) => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_TO_PATH[tab] || '/';
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState({ tab }, '', targetPath);
        } else {
          window.history.pushState({ tab }, '', targetPath);
        }
      }
    }
  }, []);

  // Load public data from REST API (helpers fall back to bundled defaults on error/empty)
  const loadPublicData = useCallback(async () => {
    try {
      const [facData, progData, admData, abtData, conData, notData, galData, carData, setData, annData] = await Promise.all([
        fetchFaculty(),
        fetchPrograms(),
        fetchAdmissions(),
        fetchAbout(),
        fetchContact(),
        fetchNotifications(),
        fetchGallery(),
        fetchCarousel(),
        fetchSettings(),
        fetchAnnouncements()
      ]);

      setTeachers(facData);
      setPrograms(progData);
      setAdmissions(admData);
      setAbout(abtData);
      setContact(conData);
      setNotifications(notData);
      setGallery(galData);
      setCarousel(carData);
      setSettings(setData);
      setAnnouncements(annData);
    } catch {
      // Keep bundled default state
    } finally {
      setLoading(false);
    }
  }, []);

  // Check admin session & load public data on mount
  useEffect(() => {
    const verifyAuth = async () => {
      const authRes = await checkAdminSession();
      const authenticated = Boolean(authRes?.success);
      setIsAdminLoggedIn(authenticated);

      if (typeof window !== 'undefined') {
        const resolved = resolveTabFromPath(window.location.pathname);
        if (resolved === 'admin_route') {
          setActiveTabState(authenticated ? 'admin_dashboard' : 'admin_login');
        }
      }
    };

    verifyAuth();
    loadPublicData();
  }, [loadPublicData]);

  // Keep browser Back/Forward navigation working
  useEffect(() => {
    const handlePopState = () => {
      const resolved = resolveTabFromPath(window.location.pathname);
      if (resolved === 'admin_route') {
        setActiveTabState(isAdminLoggedIn ? 'admin_dashboard' : 'admin_login');
      } else {
        setActiveTabState(resolved);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isAdminLoggedIn]);

  const handleAdminNavClick = () => {
    if (isAdminLoggedIn) {
      navigateTo('admin_dashboard');
    } else {
      navigateTo('admin_login');
    }
  };

  // If in admin dashboard mode
  if (activeTab === 'admin_dashboard' && isAdminLoggedIn) {
    return (
      <AdminDashboard
        onLogout={() => {
          setIsAdminLoggedIn(false);
          navigateTo('home');
          loadPublicData();
        }}
        onViewPublicSite={() => {
          navigateTo('home');
          loadPublicData();
        }}
      />
    );
  }

  // If in admin login mode
  if (activeTab === 'admin_login') {
    return (
      <AdminLoginPage
        onLoginSuccess={() => {
          setIsAdminLoggedIn(true);
          navigateTo('admin_dashboard', true);
        }}
        onBackToSite={() => navigateTo('home')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans flex flex-col justify-between selection:bg-amber-400 selection:text-slate-950">
      <div>
        {/* Sticky Header Navbar */}
        <Navbar
          activeTab={activeTab}
          setActiveTab={navigateTo}
          isAdminLoggedIn={isAdminLoggedIn}
          onAdminClick={handleAdminNavClick}
          contact={contact}
        />

        {/* Dynamic Notification Modal Popup */}
        <NotificationModal notifications={notifications} settings={settings} />

        {/* Page Routing */}
        <main>
          {loading ? (
            <div className="py-24 text-center space-y-4">
              <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-slate-700 font-bold text-base">Loading Jamal College of Sciences portal...</p>
            </div>
          ) : (
            <>
              {activeTab === 'home' && (
                <HomePage
                  programs={programs}
                  teachers={teachers}
                  notifications={notifications}
                  admissions={admissions}
                  about={about}
                  gallery={gallery}
                  carousel={carousel}
                  announcements={announcements}
                  onOpenAnnouncement={(id) => {
                    setSelectedAnnouncementId(id);
                    navigateTo('announcements');
                  }}
                  setActiveTab={navigateTo}
                  onTeacherSelect={(t) => setSelectedTeacher(t)}
                  contact={contact}
                />
              )}

              {activeTab === 'about' && <AboutPage about={about} />}

              {activeTab === 'programs' && (
                <ProgramsPage programs={programs} setActiveTab={navigateTo} />
              )}

              {activeTab === 'faculty' && <FacultyPage teachers={teachers} />}

              {activeTab === 'admissions' && (
                <AdmissionsPage admissions={admissions} contact={contact} programs={programs} />
              )}

              {activeTab === 'announcements' && (
                <AnnouncementsPage
                  announcements={announcements}
                  initialAnnouncementId={selectedAnnouncementId}
                />
              )}

              {activeTab === 'notices' && <NoticesPage notifications={notifications} />}

              {activeTab === 'gallery' && <GalleryPage gallery={gallery} />}

              {activeTab === 'contact' && <ContactPage contact={contact} />}
            </>
          )}
        </main>
      </div>

      {/* Global Floating WhatsApp Widget */}
      <FloatingWhatsApp contact={contact} />

      {/* Global Teacher Modal */}
      <TeacherModal teacher={selectedTeacher} onClose={() => setSelectedTeacher(null)} />

      {/* Footer */}
      <Footer
        setActiveTab={navigateTo}
        onAdminClick={handleAdminNavClick}
        contact={contact}
        programs={programs}
      />
    </div>
  );
}
