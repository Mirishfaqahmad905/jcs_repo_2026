import React, { useState } from 'react';
import { NotificationItem } from '../types';
import { Bell, Calendar, Search, AlertCircle } from 'lucide-react';

interface NoticesPageProps {
  notifications: NotificationItem[];
}

export const NoticesPage: React.FC<NoticesPageProps> = ({ notifications }) => {
  const [searchTerm, setSearchTerm] = useState('');

  const activeNotices = notifications
    .filter((n) => n.status === 'active')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const filteredNotices = activeNotices.filter((n) => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return true;
    return (
      n.title.toLowerCase().includes(query) ||
      n.message.toLowerCase().includes(query) ||
      (n.date || '').toLowerCase().includes(query)
    );
  });

  const getPriorityBadge = (priority: NotificationItem['priority']) => {
    if (priority === 'high') {
      return 'bg-red-100 text-red-800 border-red-200';
    }
    if (priority === 'medium') {
      return 'bg-amber-100 text-amber-800 border-amber-200';
    }
    return 'bg-blue-100 text-blue-800 border-blue-200';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 text-left">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-indigo-800 text-white rounded-3xl p-8 sm:p-12 shadow-xl border-b-4 border-blue-600 space-y-4">
        <div className="flex items-center justify-start gap-3">
          <span className="bg-blue-500/30 text-blue-100 font-bold text-xs px-3 py-1 rounded-full border border-blue-400/30 inline-flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span>College Announcements</span>
          </span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white">
          Notices & Posts
        </h1>
        <p className="text-blue-100 text-base sm:text-lg max-w-3xl opacity-90 leading-relaxed">
          Official notices, schedules, and announcements published by Jamal College of Sciences, Mayar.
        </p>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm max-w-xl">
        <label htmlFor="notices-search" className="sr-only">
          Search notices
        </label>
        <div className="relative w-full">
          <input
            id="notices-search"
            type="text"
            placeholder="Search notices by title, message, or date..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 pl-10 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
          />
          <Search className="w-5 h-5 text-slate-400 absolute left-3 top-3.5" aria-hidden="true" />
        </div>
      </div>

      {/* Notices List */}
      {filteredNotices.length === 0 ? (
        <div className="bg-slate-50 border border-slate-200 p-12 rounded-2xl text-center space-y-2">
          <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-slate-800 font-bold text-lg">No Notices Found</p>
          <p className="text-slate-500 text-sm">
            {searchTerm ? 'Try searching with a different keyword.' : 'There are no active notices at the moment.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredNotices.map((notice) => (
            <article
              key={notice.id}
              className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm hover:border-blue-300 transition-colors space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center text-xs font-bold px-2.5 py-0.5 rounded border capitalize ${getPriorityBadge(notice.priority)}`}
                >
                  {notice.priority === 'high' ? 'Important Notice' : `${notice.priority} Priority`}
                </span>
                {notice.date && (
                  <time
                    dateTime={notice.date}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500"
                  >
                    <Calendar className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    <span>{notice.date}</span>
                  </time>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                {notice.title}
              </h2>

              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {notice.message}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
