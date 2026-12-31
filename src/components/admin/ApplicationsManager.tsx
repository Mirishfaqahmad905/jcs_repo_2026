import React, { useState, useMemo } from 'react';
import {
  FileText,
  Search,
  Eye,
  Trash2,
  X,
  Phone,
  Mail,
  GraduationCap,
  School,
  Calendar
} from 'lucide-react';
import {
  Announcement,
  AnnouncementApplication,
  AnnouncementApplicationStatus
} from '../../types';
import {
  adminUpdateApplicationStatus,
  adminDeleteApplication
} from '../../services/api';

interface ApplicationsManagerProps {
  applications: AnnouncementApplication[];
  announcements: Announcement[];
  onRefresh: () => void;
  showFeedback: (type: 'success' | 'error', msg: string) => void;
}

const STATUS_OPTIONS: AnnouncementApplicationStatus[] = [
  'new',
  'reviewed',
  'accepted',
  'rejected'
];

const STATUS_STYLES: Record<AnnouncementApplicationStatus, string> = {
  new: 'bg-amber-950 text-amber-300 border-amber-500/40',
  reviewed: 'bg-blue-950 text-blue-300 border-blue-500/40',
  accepted: 'bg-emerald-950 text-emerald-300 border-emerald-500/40',
  rejected: 'bg-rose-950 text-rose-300 border-rose-500/40'
};

export const ApplicationsManager: React.FC<ApplicationsManagerProps> = ({
  applications,
  announcements,
  onRefresh,
  showFeedback
}) => {
  const [search, setSearch] = useState('');
  const [announcementFilter, setAnnouncementFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | AnnouncementApplicationStatus>('');
  const [selectedApp, setSelectedApp] = useState<AnnouncementApplication | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AnnouncementApplication | null>(null);

  const announcementChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of announcements) {
      map.set(a.id, a.title);
    }
    for (const app of applications) {
      if (!map.has(app.announcementId)) {
        map.set(app.announcementId, app.announcementTitle || app.announcementId);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [announcements, applications]);

  const filteredApplications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((app) => {
      if (announcementFilter && app.announcementId !== announcementFilter) return false;
      if (statusFilter && app.status !== statusFilter) return false;
      if (q) {
        const hay = [
          app.studentName,
          app.fatherName,
          app.phone,
          app.email,
          app.program,
          app.previousSchool,
          app.announcementTitle
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, announcementFilter, statusFilter, search]);

  const handleStatusChange = async (id: string, status: AnnouncementApplicationStatus) => {
    const res = await adminUpdateApplicationStatus(id, status);
    if (res?.success) {
      showFeedback('success', `Application marked as ${status}.`);
      if (selectedApp && selectedApp.id === id) {
        setSelectedApp({ ...selectedApp, status });
      }
      onRefresh();
    } else {
      showFeedback('error', res?.message || 'Failed to update status.');
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    const res = await adminDeleteApplication(confirmDelete.id);
    if (res?.success) {
      showFeedback('success', 'Application deleted.');
      if (selectedApp?.id === confirmDelete.id) setSelectedApp(null);
      setConfirmDelete(null);
      onRefresh();
    } else {
      showFeedback('error', res?.message || 'Failed to delete application.');
    }
  };

  return (
    <div className="space-y-6 text-left">
      <div>
        <h1 className="text-3xl font-extrabold text-white">Applications</h1>
        <p className="text-slate-400 text-xs mt-1">
          Review student applications submitted through admission and scholarship announcements.
        </p>
      </div>

      {/* Filters Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, school..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          value={announcementFilter}
          onChange={(e) => setAnnouncementFilter(e.target.value)}
          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="">All announcements</option>
          {announcementChoices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as '' | AnnouncementApplicationStatus)}
          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st.charAt(0).toUpperCase() + st.slice(1)}
            </option>
          ))}
        </select>
      </div>

      {filteredApplications.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 text-blue-400 flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-white">No applications found</h2>
          <p className="text-xs text-slate-400">
            {applications.length === 0
              ? 'Applications submitted via open announcements will appear here.'
              : 'Try adjusting your search or filter options.'}
          </p>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-950 text-blue-300 border-b border-slate-800">
                  <th className="p-3.5">Student</th>
                  <th className="p-3.5">Phone / WhatsApp</th>
                  <th className="p-3.5">Program</th>
                  <th className="p-3.5">Announcement</th>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-800/50">
                    <td className="p-3.5">
                      <p className="font-bold text-white">{app.studentName}</p>
                      <p className="text-[11px] text-slate-400">S/O {app.fatherName}</p>
                    </td>
                    <td className="p-3.5 text-slate-200 font-semibold whitespace-nowrap">{app.phone}</td>
                    <td className="p-3.5 text-blue-300 font-semibold whitespace-nowrap">{app.program}</td>
                    <td className="p-3.5 text-slate-300 max-w-[200px] truncate" title={app.announcementTitle}>
                      {app.announcementTitle}
                    </td>
                    <td className="p-3.5 text-slate-400 whitespace-nowrap">
                      {app.createdAt ? app.createdAt.slice(0, 10) : '—'}
                    </td>
                    <td className="p-3.5">
                      <select
                        value={app.status}
                        onChange={(e) =>
                          handleStatusChange(app.id, e.target.value as AnnouncementApplicationStatus)
                        }
                        aria-label={`Status for ${app.studentName}`}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border bg-slate-950 ${STATUS_STYLES[app.status] || STATUS_STYLES.new}`}
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st} className="bg-slate-950 text-white">
                            {st.charAt(0).toUpperCase() + st.slice(1)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedApp(app)}
                          className="p-2 bg-blue-900/60 hover:bg-blue-900 text-blue-200 rounded-lg"
                          title="View details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(app)}
                          className="p-2 bg-red-950 hover:bg-red-900 text-red-300 rounded-lg"
                          title="Delete application"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View Application Details Modal */}
      {selectedApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedApp(null);
          }}
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto text-left">
            <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold text-blue-400 uppercase tracking-wider">
                  Application Details
                </p>
                <h2 id="app-detail-title" className="text-lg font-extrabold text-white">
                  {selectedApp.studentName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Close details modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                {selectedApp.studentPhotoUrl && (
                  <img
                    src={selectedApp.studentPhotoUrl}
                    alt={`${selectedApp.studentName} photo`}
                    className="w-28 h-28 rounded-xl object-cover border border-slate-700 bg-slate-950 shrink-0"
                  />
                )}
                <div className="space-y-1.5 text-sm">
                  <p className="text-white font-bold">{selectedApp.studentName}</p>
                  <p className="text-slate-300 text-xs">Father Name: {selectedApp.fatherName}</p>
                  <p className="text-slate-300 text-xs flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-400" /> {selectedApp.phone}
                  </p>
                  {selectedApp.email && (
                    <p className="text-slate-300 text-xs flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-blue-400" /> {selectedApp.email}
                    </p>
                  )}
                  <p className="text-slate-400 text-xs flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    Submitted: {selectedApp.createdAt ? new Date(selectedApp.createdAt).toLocaleString() : '—'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-950 border border-slate-800 rounded-xl p-4">
                <div>
                  <p className="text-slate-400 font-bold mb-0.5">Announcement</p>
                  <p className="text-white font-semibold">{selectedApp.announcementTitle}</p>
                </div>
                <div>
                  <p className="text-slate-400 font-bold mb-0.5 flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-blue-400" /> Program
                  </p>
                  <p className="text-blue-300 font-bold">{selectedApp.program}</p>
                </div>
                <div>
                  <p className="text-slate-400 font-bold mb-0.5 flex items-center gap-1">
                    <School className="w-3.5 h-3.5 text-amber-400" /> Previous School
                  </p>
                  <p className="text-white">{selectedApp.previousSchool}</p>
                </div>
                <div>
                  <p className="text-slate-400 font-bold mb-0.5">Marks Percentage</p>
                  <p className="text-emerald-300 font-extrabold">
                    {String(selectedApp.marksPercentage).endsWith('%')
                      ? selectedApp.marksPercentage
                      : `${selectedApp.marksPercentage}%`}
                  </p>
                </div>
              </div>

              {selectedApp.message && (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Message</p>
                  <p className="text-sm text-slate-200 whitespace-pre-line">{selectedApp.message}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-400">Status:</label>
                  <select
                    value={selectedApp.status}
                    onChange={(e) =>
                      handleStatusChange(
                        selectedApp.id,
                        e.target.value as AnnouncementApplicationStatus
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border bg-slate-950 ${STATUS_STYLES[selectedApp.status] || STATUS_STYLES.new}`}
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st} className="bg-slate-950 text-white">
                        {st.charAt(0).toUpperCase() + st.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(selectedApp)}
                    className="px-3.5 py-2 rounded-xl bg-red-950 hover:bg-red-900 text-red-300 text-xs font-bold"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-md w-full space-y-4 text-left shadow-2xl">
            <h3 className="text-lg font-extrabold text-white">Delete Application?</h3>
            <p className="text-sm text-slate-300">
              Permanently delete the application from{' '}
              <span className="font-bold text-white">{confirmDelete.studentName}</span>?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
