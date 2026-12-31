import React from 'react';
import { CollegeLogo } from './CollegeLogo';
import { Shield } from 'lucide-react';
import { ContactInfo, Program } from '../types';
import { FooterContact, SocialLinks } from './ContactComponents';

interface FooterProps {
  setActiveTab: (tab: string) => void;
  onAdminClick: () => void;
  contact?: ContactInfo | null;
  programs?: Program[];
}

export const Footer: React.FC<FooterProps> = ({ setActiveTab, onAdminClick, contact, programs }) => {
  const displayedPrograms =
    programs && programs.length > 0
      ? programs.map((p) => p.name)
      : ['Pre-Medical', 'Pre-Engineering', 'Computer Science'];

  return (
    <footer className="bg-slate-900 text-slate-300 border-t border-slate-800 pt-12 pb-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 pb-12 border-b border-slate-800">

          {/* Column 1: College Branding */}
          <div className="space-y-4">
            <CollegeLogo size="lg" />
            <p className="text-slate-400 text-sm leading-relaxed mt-3">
              {contact?.collegeName || 'Jamal College of Sciences, Mayar'} offers intermediate programs in Pre-Medical, Pre-Engineering, and Computer Science in Mayar, Dir Lower.
            </p>
            <div className="pt-2">
              <p className="text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">Follow Us</p>
              <SocialLinks contact={contact || null} showLabels={true} />
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="space-y-3">
            <h3 className="text-blue-300 font-bold text-lg border-b border-slate-800 pb-2">
              Quick Links
            </h3>
            <ul className="space-y-2 text-sm">
              {[
                { id: 'home', title: 'Home' },
                { id: 'about', title: 'About Us' },
                { id: 'programs', title: 'Academic Programs' },
                { id: 'faculty', title: 'Faculty' },
                { id: 'admissions', title: 'Admissions' },
                { id: 'announcements', title: 'Announcements' },
                { id: 'notices', title: 'Notices & Posts' },
                { id: 'gallery', title: 'Photo Gallery' },
                { id: 'contact', title: 'Contact Us' },
              ].map((link) => (
                <li key={link.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab(link.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="hover:text-blue-300 transition-colors flex items-center gap-1.5 text-left w-full"
                  >
                    <span className="text-blue-500 font-bold">›</span>
                    <span>{link.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Academic Programs */}
          <div className="space-y-3">
            <h3 className="text-blue-300 font-bold text-lg border-b border-slate-800 pb-2">
              Academic Programs
            </h3>
            <ul className="space-y-2 text-sm text-slate-300">
              {displayedPrograms.map((name) => (
                <li key={name} className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('programs');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="hover:text-blue-300 transition-colors text-left"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Contact Information */}
          <div className="space-y-3">
            <h3 className="text-blue-300 font-bold text-lg border-b border-slate-800 pb-2">
              Contact
            </h3>
            <FooterContact contact={contact || null} />
          </div>

        </div>

        {/* Bottom Bar */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-4">
          <p className="font-semibold text-center sm:text-left">
            © 2026 {contact?.collegeName || 'Jamal College of Sciences, Mayar'}. All Rights Reserved.
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onAdminClick}
              className="text-slate-400 hover:text-blue-300 text-xs flex items-center gap-1 transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-blue-400" />
              Admin Portal
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
