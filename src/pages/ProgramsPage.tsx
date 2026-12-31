import React, { useState } from 'react';
import { Program } from '../types';
import { Search, Clock, CheckCircle2, BookOpen, Users } from 'lucide-react';

interface ProgramsPageProps {
  programs: Program[];
  setActiveTab: (tab: string) => void;
}

export const ProgramsPage: React.FC<ProgramsPageProps> = ({ programs, setActiveTab }) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredPrograms = programs.filter((p) => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return true;
    const subjectsMatch = Array.isArray(p.subjects)
      ? p.subjects.some((s) => s.toLowerCase().includes(query))
      : false;
    return (
      p.name.toLowerCase().includes(query) ||
      p.description.toLowerCase().includes(query) ||
      (p.whoIsItFor || '').toLowerCase().includes(query) ||
      subjectsMatch
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 text-left">

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-indigo-800 text-white rounded-3xl p-8 sm:p-12 shadow-xl border-b-4 border-blue-600 space-y-4">
        <div className="flex items-center justify-start gap-3">
          <span className="bg-blue-500/30 text-blue-100 font-bold text-xs px-3 py-1 rounded-full border border-blue-400/30">
            Intermediate Programs
          </span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white">
          Academic Programs
        </h1>
        <p className="text-blue-100 text-base sm:text-lg max-w-3xl opacity-90 leading-relaxed">
          Jamal College of Sciences, Mayar offers three intermediate programs: Pre-Medical, Pre-Engineering, and Computer Science.
        </p>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm max-w-xl">
        <label htmlFor="programs-search" className="sr-only">
          Search programs or subjects
        </label>
        <div className="relative w-full">
          <input
            id="programs-search"
            type="text"
            placeholder="Search programs or subjects..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 pl-10 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
          />
          <Search className="w-5 h-5 text-slate-400 absolute left-3 top-3.5" aria-hidden="true" />
        </div>
      </div>

      {/* Programs Grid */}
      {filteredPrograms.length === 0 ? (
        <div className="bg-blue-50 border border-blue-200 p-8 rounded-2xl text-center space-y-2">
          <p className="text-slate-800 font-bold text-lg">No Program Found</p>
          <p className="text-slate-600 text-sm">Please try searching with a different term.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {filteredPrograms.map((prog) => (
            <article
              key={prog.id}
              className="bg-white p-7 rounded-2xl border border-slate-200 shadow-sm hover:border-blue-300 hover:shadow-md transition-all space-y-5 flex flex-col justify-between"
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    {prog.name}
                  </h2>
                  <span className="bg-blue-100 text-blue-800 font-bold text-xs px-2.5 py-1 rounded-md flex items-center gap-1 shrink-0">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{prog.duration}</span>
                  </span>
                </div>

                <p className="text-slate-700 text-sm leading-relaxed">
                  {prog.description}
                </p>

                {prog.subjects && prog.subjects.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                      <span>Subjects Covered</span>
                    </h3>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5 text-sm text-slate-800">
                      {prog.subjects.map((subject, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" aria-hidden="true" />
                          <span>{subject}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {prog.whoIsItFor && (
                  <div className="bg-blue-50/70 p-4 rounded-xl border border-blue-100 space-y-1">
                    <h3 className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      <span>Who It Is For</span>
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {prog.whoIsItFor}
                    </p>
                  </div>
                )}

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1">
                  <p className="text-xs font-bold text-slate-500">Eligibility:</p>
                  <p className="text-sm font-semibold text-slate-900">{prog.eligibility}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  <span>Active Program</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('admissions');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="bg-blue-900 hover:bg-blue-800 text-white font-bold px-4 py-2 rounded-xl text-xs shadow transition-all"
                >
                  Admission Info
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

    </div>
  );
};
