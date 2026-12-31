import React from 'react';
import { Teacher } from '../types';
import { BookOpen, Award, Briefcase, Eye } from 'lucide-react';

interface TeacherCardProps {
  teacher: Teacher;
  onSelect: (teacher: Teacher) => void;
}

export const TeacherCard: React.FC<TeacherCardProps> = ({ teacher, onSelect }) => {
  const subjectLabel = (teacher.subject || '').trim() || (teacher.designation || '').trim();
  const designationLabel = (teacher.designation || '').trim();
  const showRole = Boolean(designationLabel && designationLabel !== subjectLabel);
  const hasExtras = Boolean(teacher.qualification?.trim() || teacher.experience?.trim() || teacher.biography?.trim());

  return (
    <div className="bg-white rounded-2xl shadow-sm hover:shadow-md transition-all duration-300 overflow-hidden border border-slate-200 hover:border-blue-300 flex flex-col justify-between">
      <div className="p-6 text-left space-y-3">
        <div className="h-1 w-12 rounded-full bg-blue-900" aria-hidden="true" />

        <div className="space-y-1.5">
          <h3 className="text-xl font-bold text-slate-900 leading-snug">
            {teacher.name}
          </h3>
          {subjectLabel && (
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800">
              <BookOpen className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              <span>{subjectLabel}</span>
            </div>
          )}
          {showRole && (
            <p className="text-xs font-medium text-slate-500">
              {designationLabel}
            </p>
          )}
        </div>

        {(teacher.qualification?.trim() || teacher.experience?.trim()) && (
          <div className="pt-2 space-y-1.5 text-xs text-slate-600 border-t border-slate-100">
            {teacher.qualification?.trim() && (
              <div className="flex items-center gap-2">
                <Award className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                <span>{teacher.qualification}</span>
              </div>
            )}
            {teacher.experience?.trim() && (
              <div className="flex items-center gap-2">
                <Briefcase className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                <span>{teacher.experience}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {hasExtras && (
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onSelect(teacher)}
            className="w-full bg-blue-900 hover:bg-blue-800 text-white font-bold py-2 px-4 rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-sm"
          >
            <Eye className="w-3.5 h-3.5 text-blue-200" aria-hidden="true" />
            View Details
          </button>
        </div>
      )}
    </div>
  );
};
