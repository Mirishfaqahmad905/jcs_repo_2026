import React, { useState } from 'react';
import {
  Plus,
  Edit,
  Trash2,
  Megaphone,
  Award,
  GraduationCap,
  Upload,
  X,
  Save,
  Eye,
  EyeOff,
  Home,
  Calendar,
  ExternalLink,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { Announcement, AnnouncementType, AnnouncementStatus } from '../../types';
import {
  adminCreateAnnouncement,
  adminUpdateAnnouncement,
  adminDeleteAnnouncement,
  adminUploadAnnouncementImage
} from '../../services/api';

interface AnnouncementsManagerProps {
  announcements: Announcement[];
  onRefresh: () => void;
  showFeedback: (type: 'success' | 'error', msg: string) => void;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

function createEmptyForm(): Partial<Announcement> {
  return {
    title: '',
    type: 'admission',
    description: '',
    imageUrl: '',
    startDate: '',
    lastDate: '',
    eligibility: '',
    requiredDocuments: '',
    amount: '',
    applyLink: '',
    useBuiltInForm: true,
    status: 'open',
    visible: true,
    showOnHomepage: true,
    order: 0
  };
}

export const AnnouncementsManager: React.FC<AnnouncementsManagerProps> = ({
  announcements,
  onRefresh,
  showFeedback
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Announcement | null>(null);
  const [form, setForm] = useState<Partial<Announcement>>(createEmptyForm());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(createEmptyForm());
    setModalOpen(true);
  };

  const openEditModal = (item: Announcement) => {
    setEditingItem(item);
    setForm({
      title: item.title,
      type: item.type,
      description: item.description,
      imageUrl: item.imageUrl || '',
      startDate: item.startDate || '',
      lastDate: item.lastDate || '',
      eligibility: item.eligibility || '',
      requiredDocuments: item.requiredDocuments || '',
      amount: item.amount || '',
      applyLink: item.applyLink || '',
      useBuiltInForm: item.useBuiltInForm !== false,
      status: item.status,
      visible: item.visible !== false,
      showOnHomepage: Boolean(item.showOnHomepage),
      order: typeof item.order === 'number' ? item.order : 0
    });
    setModalOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      showFeedback('error', 'Please select a PNG, JPG, or WEBP image.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      showFeedback('error', 'Announcement image must be 4 MB or smaller.');
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const res = await adminUploadAnnouncementImage(file);
      if (res.success && res.url) {
        setForm((prev) => ({ ...prev, imageUrl: res.url }));
        showFeedback('success', 'Image uploaded successfully.');
      } else {
        showFeedback('error', res.message || 'Image upload failed. You can paste an image URL instead.');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim() || !form.description?.trim()) {
      showFeedback('error', 'Title and description are required.');
      return;
    }
    if (form.startDate && form.lastDate && form.lastDate < form.startDate) {
      showFeedback('error', 'Last date cannot be earlier than start date.');
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<Announcement> = {
        ...form,
        title: form.title.trim(),
        description: form.description.trim(),
        imageUrl: form.imageUrl?.trim() || '',
        startDate: form.startDate?.trim() || '',
        lastDate: form.lastDate?.trim() || '',
        eligibility: form.eligibility?.trim() || '',
        requiredDocuments: form.requiredDocuments?.trim() || '',
        amount: form.amount?.trim() || '',
        applyLink: form.applyLink?.trim() || '',
        order: Number(form.order) || 0
      };

      const res = editingItem
        ? await adminUpdateAnnouncement(editingItem.id, payload)
        : await adminCreateAnnouncement(payload);

      if (res?.success) {
        showFeedback('success', editingItem ? 'Announcement updated.' : 'Announcement created.');
        setModalOpen(false);
        setEditingItem(null);
        onRefresh();
      } else {
        showFeedback('error', res?.message || res?.error || 'Could not save announcement.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (
    item: Announcement,
    patch: Partial<Pick<Announcement, 'status' | 'visible' | 'showOnHomepage'>>
  ) => {
    const res = await adminUpdateAnnouncement(item.id, patch);
    if (res?.success) {
      showFeedback('success', 'Announcement updated.');
      onRefresh();
    } else {
      showFeedback('error', res?.message || 'Could not update announcement.');
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    const res = await adminDeleteAnnouncement(confirmDelete.id);
    if (res?.success) {
      showFeedback('success', 'Announcement deleted.');
      setConfirmDelete(null);
      onRefresh();
    } else {
      showFeedback('error', res?.message || 'Could not delete announcement.');
    }
  };

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white">Announcements</h1>
          <p className="text-slate-400 text-xs mt-1">
            Publish and customise admissions and scholarship announcements. Nothing is published until you add one.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow"
        >
          <Plus className="w-4 h-4" />
          <span>New Announcement</span>
        </button>
      </div>

      {announcements.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 text-blue-400 flex items-center justify-center mx-auto">
            <Megaphone className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-white">No announcements yet</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Click &ldquo;New Announcement&rdquo; to publish an admission or scholarship announcement with full details, dates, image, and optional built-in application form.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {announcements.map((item) => {
            const isScholarship = item.type === 'scholarship';
            const isOpen = item.status === 'open';
            const isVisible = item.visible !== false;

            return (
              <div
                key={item.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row gap-5 justify-between"
              >
                <div className="flex flex-col sm:flex-row gap-4 flex-1 min-w-0">
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full sm:w-28 h-28 object-cover rounded-xl border border-slate-700 shrink-0 bg-slate-950"
                    />
                  )}
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          isScholarship
                            ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                            : 'bg-blue-950 text-blue-300 border border-blue-500/40'
                        }`}
                      >
                        {isScholarship ? <Award className="w-3 h-3" /> : <GraduationCap className="w-3 h-3" />}
                        <span>{isScholarship ? 'Scholarship' : 'Admission'}</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => handleQuickToggle(item, { status: isOpen ? 'closed' : 'open' })}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          isOpen
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-800 text-slate-300 border border-slate-600'
                        }`}
                        title="Toggle open/closed"
                      >
                        {isOpen ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        <span>{isOpen ? 'Open' : 'Closed'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickToggle(item, { visible: !isVisible })}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          isVisible
                            ? 'bg-sky-950 text-sky-300 border border-sky-500/40'
                            : 'bg-rose-950 text-rose-300 border border-rose-500/40'
                        }`}
                        title="Toggle visibility on public site"
                      >
                        {isVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        <span>{isVisible ? 'Visible' : 'Hidden'}</span>
                      </button>

                      {item.showOnHomepage && (
                        <button
                          type="button"
                          onClick={() => handleQuickToggle(item, { showOnHomepage: false })}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-500/40"
                          title="Remove from homepage highlight"
                        >
                          <Home className="w-3 h-3" />
                          <span>Homepage</span>
                        </button>
                      )}

                      <span className="text-[11px] text-slate-500 font-semibold">
                        Order: {item.order ?? 0}
                      </span>
                    </div>

                    <h3 className="text-lg font-extrabold text-white truncate">{item.title}</h3>
                    <p className="text-xs text-slate-400 line-clamp-2 whitespace-pre-line">{item.description}</p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                      {item.startDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-blue-400" /> Start: {item.startDate}
                        </span>
                      )}
                      {item.lastDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-rose-400" /> Deadline: {item.lastDate}
                        </span>
                      )}
                      {item.amount && <span>Amount/Fee: {item.amount}</span>}
                      <span>Built-in form: {item.useBuiltInForm ? 'Yes' : 'No'}</span>
                      {item.applyLink && (
                        <a
                          href={item.applyLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                        >
                          External link <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex md:flex-col items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="px-3 py-2 bg-blue-900/70 hover:bg-blue-800 text-blue-200 rounded-lg text-xs font-bold flex items-center gap-1.5"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(item)}
                    className="px-3 py-2 bg-red-950 hover:bg-red-900 text-red-300 rounded-lg text-xs font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-ann-modal-title"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl my-auto text-left">
            <div className="sticky top-0 bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between z-10">
              <h2 id="admin-ann-modal-title" className="text-xl font-extrabold text-white">
                {editingItem ? 'Edit Announcement' : 'Create New Announcement'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-blue-300 mb-1">
                    Title <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title || ''}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Admissions Open — Session 2026"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">Type</label>
                  <select
                    value={form.type || 'admission'}
                    onChange={(e) => setForm({ ...form, type: e.target.value as AnnouncementType })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                  >
                    <option value="admission">Admission</option>
                    <option value="scholarship">Scholarship</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-blue-300 mb-1">
                  Description (plain text with line breaks) <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={5}
                  required
                  value={form.description || ''}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Write complete announcement details here..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm"
                />
              </div>

              {/* Picture Upload + URL */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-blue-300">Announcement Picture (Optional)</p>
                    <p className="text-[11px] text-slate-400">
                      Upload PNG, JPG, or WEBP (max 4 MB) to Vercel Blob, or paste an https:// image URL.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploading}
                      onChange={handleImageFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                <input
                  type="url"
                  value={form.imageUrl || ''}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  placeholder="https://example.com/banner.jpg"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-white text-xs"
                />

                {form.imageUrl && (
                  <div className="flex items-center gap-3">
                    <img
                      src={form.imageUrl}
                      alt="Announcement preview"
                      className="h-20 w-32 rounded-lg object-cover border border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, imageUrl: '' })}
                      className="text-xs font-bold text-rose-400 hover:underline"
                    >
                      Remove image
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={form.startDate || ''}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">Last Date (Deadline)</label>
                  <input
                    type="date"
                    value={form.lastDate || ''}
                    onChange={(e) => setForm({ ...form, lastDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">
                    Amount / Fee Text (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.amount || ''}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    placeholder="e.g. Tuition waiver or fee note"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">Eligibility</label>
                  <textarea
                    rows={3}
                    value={form.eligibility || ''}
                    onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
                    placeholder="Who is eligible to apply?"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">Required Documents</label>
                  <textarea
                    rows={3}
                    value={form.requiredDocuments || ''}
                    onChange={(e) => setForm({ ...form, requiredDocuments: e.target.value })}
                    placeholder="List required documents (one per line)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-blue-300 mb-1">
                    External Apply Link (Optional)
                  </label>
                  <input
                    type="url"
                    value={form.applyLink || ''}
                    onChange={(e) => setForm({ ...form, applyLink: e.target.value })}
                    placeholder="https://forms.example.com/..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-blue-300 mb-1">Priority / Order</label>
                  <input
                    type="number"
                    min={-999}
                    max={9999}
                    value={form.order ?? 0}
                    onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-950 border border-slate-800 rounded-xl p-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">Status</label>
                  <select
                    value={form.status || 'open'}
                    onChange={(e) => setForm({ ...form, status: e.target.value as AnnouncementStatus })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-bold"
                  >
                    <option value="open">Open</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={form.useBuiltInForm !== false}
                    onChange={(e) => setForm({ ...form, useBuiltInForm: e.target.checked })}
                    className="rounded accent-blue-500 w-4 h-4"
                  />
                  <span>Use built-in form</span>
                </label>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={form.visible !== false}
                    onChange={(e) => setForm({ ...form, visible: e.target.checked })}
                    className="rounded accent-blue-500 w-4 h-4"
                  />
                  <span>Visible publicly</span>
                </label>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={Boolean(form.showOnHomepage)}
                    onChange={(e) => setForm({ ...form, showOnHomepage: e.target.checked })}
                    className="rounded accent-blue-500 w-4 h-4"
                  />
                  <span>Show on homepage</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : editingItem ? 'Update Announcement' : 'Publish Announcement'}</span>
                </button>
              </div>
            </form>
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
            <h3 className="text-lg font-extrabold text-white">Delete Announcement?</h3>
            <p className="text-sm text-slate-300">
              Are you sure you want to permanently delete{' '}
              <span className="font-bold text-white">&ldquo;{confirmDelete.title}&rdquo;</span>?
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
