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
  XCircle,
  ArrowUp,
  ArrowDown,
  FileCheck2,
  RotateCcw
} from 'lucide-react';
import {
  AcceptedDocumentType,
  Announcement,
  AnnouncementType,
  AnnouncementStatus,
  DocumentRequirement
} from '../../types';
import {
  ALL_ACCEPTED_DOCUMENT_TYPES,
  DOCUMENT_PRESETS,
  getDefaultDocumentRequirements
} from '../../data/documentDefaults';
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

function createEmptyForm(type: AnnouncementType = 'admission'): Partial<Announcement> {
  return {
    title: '',
    type,
    description: '',
    imageUrl: '',
    startDate: '',
    lastDate: '',
    eligibility: '',
    requiredDocuments: '',
    documentRequirements: getDefaultDocumentRequirements(type),
    amount: '',
    applyLink: '',
    useBuiltInForm: true,
    status: 'open',
    visible: true,
    showOnHomepage: true,
    order: 0
  };
}

function makeUniqueDocId(base: string, existing: DocumentRequirement[]): string {
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44) || 'custom-doc';
  const used = new Set(existing.map((d) => d.id));
  if (!used.has(clean)) return clean;
  let n = 2;
  while (used.has(`${clean}-${n}`)) n += 1;
  return `${clean}-${n}`;
}

export const AnnouncementsManager: React.FC<AnnouncementsManagerProps> = ({
  announcements,
  onRefresh,
  showFeedback
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Announcement | null>(null);
  const [form, setForm] = useState<Partial<Announcement>>(createEmptyForm());
  const [docsEdited, setDocsEdited] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string>(DOCUMENT_PRESETS[0].key);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(createEmptyForm('admission'));
    setDocsEdited(false);
    setSelectedPreset(DOCUMENT_PRESETS[0].key);
    setModalOpen(true);
  };

  const openEditModal = (item: Announcement) => {
    setEditingItem(item);
    const resolvedDocs = Array.isArray(item.documentRequirements)
      ? item.documentRequirements.map((d, idx) => ({
          ...d,
          acceptedTypes: [...d.acceptedTypes],
          order: typeof d.order === 'number' ? d.order : idx
        }))
      : getDefaultDocumentRequirements(item.type);

    setForm({
      title: item.title,
      type: item.type,
      description: item.description,
      imageUrl: item.imageUrl || '',
      startDate: item.startDate || '',
      lastDate: item.lastDate || '',
      eligibility: item.eligibility || '',
      requiredDocuments: item.requiredDocuments || '',
      documentRequirements: resolvedDocs,
      amount: item.amount || '',
      applyLink: item.applyLink || '',
      useBuiltInForm: item.useBuiltInForm !== false,
      status: item.status,
      visible: item.visible !== false,
      showOnHomepage: Boolean(item.showOnHomepage),
      order: typeof item.order === 'number' ? item.order : 0
    });
    setDocsEdited(true);
    setSelectedPreset(DOCUMENT_PRESETS[0].key);
    setModalOpen(true);
  };

  const handleTypeChange = (nextType: AnnouncementType) => {
    setForm((prev) => ({
      ...prev,
      type: nextType,
      ...(!editingItem && !docsEdited
        ? { documentRequirements: getDefaultDocumentRequirements(nextType) }
        : {})
    }));
  };

  const updateDocRequirements = (updater: (docs: DocumentRequirement[]) => DocumentRequirement[]) => {
    setDocsEdited(true);
    setForm((prev) => {
      const current = Array.isArray(prev.documentRequirements) ? prev.documentRequirements : [];
      const next = updater(current).map((doc, idx) => ({ ...doc, order: idx }));
      return { ...prev, documentRequirements: next };
    });
  };

  const handleAddPresetDocument = () => {
    const preset = DOCUMENT_PRESETS.find((p) => p.key === selectedPreset) || DOCUMENT_PRESETS[0];
    updateDocRequirements((docs) => {
      const label = preset.key === 'custom-document' ? 'Additional Document' : preset.label;
      const id = makeUniqueDocId(preset.key, docs);
      return [
        ...docs,
        {
          id,
          label,
          required: preset.defaultRequired,
          acceptedTypes: [...preset.acceptedTypes],
          maxSizeMB: preset.maxSizeMB,
          helpText: preset.helpText,
          order: docs.length
        }
      ];
    });
  };

  const handleResetDefaultsForType = () => {
    const currentType: AnnouncementType = form.type === 'scholarship' ? 'scholarship' : 'admission';
    setForm((prev) => ({
      ...prev,
      documentRequirements: getDefaultDocumentRequirements(currentType)
    }));
    setDocsEdited(false);
  };

  const handleToggleAcceptedType = (docId: string, ext: AcceptedDocumentType) => {
    updateDocRequirements((docs) =>
      docs.map((doc) => {
        if (doc.id !== docId) return doc;
        const has = doc.acceptedTypes.includes(ext);
        if (has && doc.acceptedTypes.length === 1) {
          showFeedback('error', 'Each document must accept at least one file type.');
          return doc;
        }
        const nextTypes = has
          ? doc.acceptedTypes.filter((t) => t !== ext)
          : [...doc.acceptedTypes, ext];
        return { ...doc, acceptedTypes: nextTypes };
      })
    );
  };

  const handleMoveDoc = (index: number, direction: -1 | 1) => {
    updateDocRequirements((docs) => {
      const target = index + direction;
      if (target < 0 || target >= docs.length) return docs;
      const copy = [...docs];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemoveDoc = (docId: string) => {
    updateDocRequirements((docs) => docs.filter((d) => d.id !== docId));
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

    const docReqs = Array.isArray(form.documentRequirements) ? form.documentRequirements : [];
    for (let i = 0; i < docReqs.length; i += 1) {
      if (!docReqs[i].label.trim() || docReqs[i].label.trim().length < 2) {
        showFeedback('error', `Document requirement #${i + 1} needs a label of at least 2 characters.`);
        return;
      }
      if (!docReqs[i].acceptedTypes || docReqs[i].acceptedTypes.length === 0) {
        showFeedback('error', `Document "${docReqs[i].label}" must accept at least one file type.`);
        return;
      }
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
        documentRequirements: docReqs.map((d, idx) => ({
          ...d,
          label: d.label.trim(),
          helpText: d.helpText?.trim() || '',
          maxSizeMB: Math.min(10, Math.max(1, Number(d.maxSizeMB) || 5)),
          order: idx
        })),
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

  const currentDocRequirements = Array.isArray(form.documentRequirements)
    ? form.documentRequirements
    : [];

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white">Announcements</h1>
          <p className="text-slate-400 text-xs mt-1">
            Publish and customise admissions and scholarship announcements with configurable document uploads.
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
            Click &ldquo;New Announcement&rdquo; to publish an admission or scholarship announcement with full details, dates, image, and customisable document upload fields.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {announcements.map((item) => {
            const isScholarship = item.type === 'scholarship';
            const isOpen = item.status === 'open';
            const isVisible = item.visible !== false;
            const docsList = Array.isArray(item.documentRequirements) ? item.documentRequirements : [];
            const mustCount = docsList.filter((d) => d.required).length;
            const optionalCount = docsList.length - mustCount;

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
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <FileCheck2 className="w-3 h-3" />
                        Documents: {mustCount} must / {optionalCount} optional
                      </span>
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
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl my-auto text-left">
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
                    onChange={(e) => handleTypeChange(e.target.value as AnnouncementType)}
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
                  rows={4}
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
                  <label className="block text-xs font-bold text-blue-300 mb-1">
                    Document Instructions / Notes (Optional text)
                  </label>
                  <textarea
                    rows={3}
                    value={form.requiredDocuments || ''}
                    onChange={(e) => setForm({ ...form, requiredDocuments: e.target.value })}
                    placeholder="Any additional notes about document submission"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white text-sm"
                  />
                </div>
              </div>

              {/* Document Upload Fields Configurator */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-emerald-400" />
                      <span>Customisable Document Upload Fields</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Configure which documents students upload in the built-in application form. Edit, reorder, mark Must/Optional, or remove any field.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleResetDefaultsForType}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Load {form.type === 'scholarship' ? 'Scholarship' : 'Admission'} Defaults</span>
                  </button>
                </div>

                {/* Preset Adder Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedPreset}
                    onChange={(e) => setSelectedPreset(e.target.value)}
                    aria-label="Choose document preset"
                    className="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs"
                  >
                    {DOCUMENT_PRESETS.map((preset) => (
                      <option key={preset.key} value={preset.key}>
                        {preset.label} ({preset.defaultRequired ? 'Must' : 'Optional'})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddPresetDocument}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Document Field</span>
                  </button>
                </div>

                {currentDocRequirements.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">
                    No document upload fields configured (students will submit the form without required documents).
                  </p>
                ) : (
                  <div className="space-y-3">
                    {currentDocRequirements.map((doc, idx) => (
                      <div
                        key={doc.id}
                        className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-400 px-2 py-0.5 rounded bg-slate-800">
                              #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleMoveDoc(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                              title="Move up"
                              aria-label={`Move ${doc.label} up`}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveDoc(idx, 1)}
                              disabled={idx === currentDocRequirements.length - 1}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                              title="Move down"
                              aria-label={`Move ${doc.label} down`}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateDocRequirements((docs) =>
                                  docs.map((d) => (d.id === doc.id ? { ...d, required: !d.required } : d))
                                )
                              }
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                doc.required
                                  ? 'bg-rose-950 text-rose-300 border-rose-500/40'
                                  : 'bg-slate-800 text-slate-300 border-slate-600'
                              }`}
                            >
                              {doc.required ? 'Must (Required)' : 'Optional'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDoc(doc.id)}
                              className="p-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-red-300"
                              title="Remove document requirement"
                              aria-label={`Remove ${doc.label}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] font-bold text-slate-400 mb-1">
                              Document Label
                            </label>
                            <input
                              type="text"
                              value={doc.label}
                              onChange={(e) =>
                                updateDocRequirements((docs) =>
                                  docs.map((d) =>
                                    d.id === doc.id ? { ...d, label: e.target.value } : d
                                  )
                                )
                              }
                              placeholder="Document name"
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs"
                            />
                          </div>

                          <div className="sm:col-span-5">
                            <label className="block text-[11px] font-bold text-slate-400 mb-1">
                              Allowed File Types
                            </label>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {ALL_ACCEPTED_DOCUMENT_TYPES.map((ext) => {
                                const checked = doc.acceptedTypes.includes(ext);
                                return (
                                  <label
                                    key={ext}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold cursor-pointer border ${
                                      checked
                                        ? 'bg-blue-950 border-blue-500/50 text-blue-200'
                                        : 'bg-slate-950 border-slate-700 text-slate-400'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleToggleAcceptedType(doc.id, ext)}
                                      className="accent-blue-500"
                                    />
                                    <span>{ext.toUpperCase()}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-400 mb-1">
                              Max Size (MB)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              step={1}
                              value={doc.maxSizeMB}
                              onChange={(e) => {
                                const num = Math.min(10, Math.max(1, Number(e.target.value) || 5));
                                updateDocRequirements((docs) =>
                                  docs.map((d) =>
                                    d.id === doc.id ? { ...d, maxSizeMB: num } : d
                                  )
                                );
                              }}
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-400 mb-1">
                            Help Text for Students (Optional)
                          </label>
                          <input
                            type="text"
                            value={doc.helpText}
                            onChange={(e) =>
                              updateDocRequirements((docs) =>
                                docs.map((d) =>
                                  d.id === doc.id ? { ...d, helpText: e.target.value } : d
                                )
                              )
                            }
                            placeholder="Short instruction shown under upload field"
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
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
