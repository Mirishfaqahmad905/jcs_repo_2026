import React from 'react';
import { Teacher } from '../types';
import { X, Award, Briefcase, MapPin, User, BookOpen, Calendar } from 'lucide-react';

interface TeacherModalProps {
  teacher: Teacher | null;
  onClose: () => void;
}

export const TeacherModal: React.FC<TeacherModalProps> = ({ teacher, onClose }) => {
  if (!teacher) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faculty-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (text-only, no photos or avatars) */}
        <div className="bg-gradient-to-br from-blue-950 via-blue-900 to-slate-900 p-6 sm:p-8 text-left text-white relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="pr-10 space-y-2">
            <p className="inline-flex items-center gap-1.5 text-amber-300 font-bold text-xs uppercase tracking-wider">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{(teacher.subject || '').trim() || (teacher.designation || '').trim()}</span>
            </p>
            <h2 id="faculty-modal-title" className="text-2xl sm:text-3xl font-extrabold text-white">
              {teacher.name}
            </h2>
            {(teacher.designation || '').trim() && (teacher.designation || '').trim() !== ((teacher.subject || '').trim() || (teacher.designation || '').trim()) && (
              <p className="text-blue-200 font-medium text-sm">
                {teacher.designation}
              </p>
            )}
          </div>
        </div>

        {/* Details */}
        <div className="p-6 sm:p-8 space-y-6 text-left">
          {(teacher.qualification?.trim() || teacher.experience?.trim() || teacher.age?.trim() || teacher.address?.trim()) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
              {teacher.qualification?.trim() && (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Award className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-slate-500">Qualification</p>
                    <p className="font-bold text-slate-900">{teacher.qualification}</p>
                  </div>
                </div>
              )}

              {teacher.experience?.trim() && (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Briefcase className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-slate-500">Experience</p>
                    <p className="font-bold text-slate-900">{teacher.experience}</p>
                  </div>
                </div>
              )}

              {teacher.age?.trim() && (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Calendar className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-slate-500">Age</p>
                    <p className="font-bold text-slate-900">{teacher.age} Years</p>
                  </div>
                </div>
              )}

              {teacher.address?.trim() && (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <MapPin className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-slate-500">Address</p>
                    <p className="font-bold text-slate-900">{teacher.address}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {teacher.biography?.trim() && (
            <div className="space-y-2">
              <h4 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
                <User className="w-5 h-5 text-blue-900" aria-hidden="true" />
                <span>Biography</span>
              </h4>
              <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-line">
                {teacher.biography}
              </p>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="w-full bg-slate-900 hover:bg-blue-900 text-white font-bold py-2.5 rounded-xl transition-colors text-sm"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
