import React, { useState } from 'react';
import {
  Image,
  Plus,
  Trash2,
  Edit,
  ArrowUp,
  ArrowDown,
  Link2,
  Upload,
  RefreshCw,
  X,
  CheckCircle,
  AlertCircle,
  Save
} from 'lucide-react';
import { GalleryItem } from '../../types';
import {
  adminImportFacebookGallery,
  adminImportGalleryFromUrl,
  adminUploadGalleryPhoto,
  adminUpdateGalleryItem,
  adminDeleteGalleryItem,
  adminReorderGallery
} from '../../services/api';

interface GalleryManagerProps {
  gallery: GalleryItem[];
  onRefresh: () => void;
  onFeedback: (type: 'success' | 'error', msg: string) => void;
}

const CATEGORIES = ['Campus', 'Events', 'Facebook', 'Labs', 'Sports', 'Group Photo', 'Other'];

export const GalleryManager: React.FC<GalleryManagerProps> = ({
  gallery,
  onRefresh,
  onFeedback
}) => {
  const [importingFb, setImportingFb] = useState(false);
  const [fbBanner, setFbBanner] = useState<{
    ok: boolean;
    message: string;
    counts?: { imported: number; skipped: number; discovered: number; total: number };
  } | null>(null);

  // Import from URL modal
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [urlSubmitting, setUrlSubmitting] = useState(false);
  const [urlForm, setUrlForm] = useState({
    url: '',
    title: '',
    description: '',
    category: 'Campus',
    addToCarousel: true
  });

  // Upload file modal
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadSubmitting, setUploadSubmitting] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadForm, setUploadForm] = useState({
    title: '',
    description: '',
    category: 'Campus',
    addToCarousel: true
  });

  // Edit modal
  const [editingItem, setEditingItem] = useState<GalleryItem | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editForm, setEditForm] = useState<Partial<GalleryItem>>({});

  // Reorder state
  const [reordering, setReordering] = useState(false);

  // Delete confirm modal (avoids window.confirm)
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<GalleryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sortedGallery = [...gallery].sort((a, b) => {
    const ao = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : 9999;
    const bo = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : 9999;
    return ao - bo;
  });

  const handleImportFacebook = async () => {
    setImportingFb(true);
    setFbBanner(null);
    try {
      const res = await adminImportFacebookGallery();
      setFbBanner({
        ok: Boolean(res.success),
        message:
          res.message ||
          (res.success
            ? 'Facebook gallery sync completed.'
            : 'Facebook did not allow automatic import right now.'),
        counts: {
          imported: res.imported ?? 0,
          skipped: res.skipped ?? 0,
          discovered: res.discovered ?? 0,
          total: res.total ?? gallery.length
        }
      });
      if (res.success && (res.imported ?? 0) > 0) {
        onFeedback('success', res.message || `Imported ${res.imported} photo(s) from Facebook.`);
        onRefresh();
      } else if (!res.success) {
        onFeedback('error', res.message || 'Facebook import could not complete.');
      } else {
        onFeedback('success', res.message || 'No new Facebook photos to import.');
      }
    } finally {
      setImportingFb(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlForm.url.trim()) {
      onFeedback('error', 'Please paste a valid image URL.');
      return;
    }
    setUrlSubmitting(true);
    try {
      const res = await adminImportGalleryFromUrl({
        url: urlForm.url.trim(),
        title: urlForm.title.trim() || 'Jamal College of Sciences, Mayar',
        description: urlForm.description.trim(),
        category: urlForm.category,
        addToCarousel: urlForm.addToCarousel
      });
      if (res.success) {
        onFeedback('success', res.message || 'Photo imported to gallery.');
        setUrlModalOpen(false);
        setUrlForm({
          url: '',
          title: '',
          description: '',
          category: 'Campus',
          addToCarousel: true
        });
        onRefresh();
      } else {
        onFeedback('error', res.message || 'Could not import photo from URL.');
      }
    } finally {
      setUrlSubmitting(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      onFeedback('error', 'Please select a JPG, PNG, or WEBP image file.');
      return;
    }
    if (selectedFile.size > 8 * 1024 * 1024) {
      onFeedback('error', 'Image must be 8 MB or smaller.');
      return;
    }
    setUploadSubmitting(true);
    try {
      const res = await adminUploadGalleryPhoto(selectedFile, {
        title: uploadForm.title.trim() || 'Jamal College of Sciences, Mayar',
        description: uploadForm.description.trim(),
        category: uploadForm.category,
        addToCarousel: uploadForm.addToCarousel
      });
      if (res.success) {
        onFeedback('success', res.message || 'Photo uploaded to gallery.');
        setUploadModalOpen(false);
        setSelectedFile(null);
        setUploadForm({
          title: '',
          description: '',
          category: 'Campus',
          addToCarousel: true
        });
        onRefresh();
      } else {
        onFeedback('error', res.message || 'Photo upload failed.');
      }
    } finally {
      setUploadSubmitting(false);
    }
  };

  const handleOpenEdit = (item: GalleryItem) => {
    setEditingItem(item);
    setEditForm({
      title: item.title,
      description: item.description,
      imageUrl: item.imageUrl,
      category: item.category || 'Campus',
      status: item.status || 'active',
      date: item.date
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    if (!editForm.title?.trim() || !editForm.imageUrl?.trim()) {
      onFeedback('error', 'Title and image URL are required.');
      return;
    }
    setEditSubmitting(true);
    try {
      const res = await adminUpdateGalleryItem(editingItem.id, editForm);
      if (res.success) {
        onFeedback('success', 'Photo details updated.');
        setEditingItem(null);
        onRefresh();
      } else {
        onFeedback('error', res.message || 'Failed to update photo.');
      }
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= sortedGallery.length) return;
    const nextOrder = [...sortedGallery];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);

    setReordering(true);
    try {
      const res = await adminReorderGallery(nextOrder.map((i) => i.id));
      if (res.success) {
        onFeedback('success', 'Gallery order updated.');
        onRefresh();
      } else {
        onFeedback('error', res.message || 'Failed to save order.');
      }
    } finally {
      setReordering(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteItem) return;
    setDeleting(true);
    try {
      const res = await adminDeleteGalleryItem(confirmDeleteItem.id);
      if (res.success) {
        onFeedback('success', 'Photo removed from gallery and linked carousel slide.');
        setConfirmDeleteItem(null);
        onRefresh();
      } else {
        onFeedback('error', res.message || 'Failed to delete photo.');
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 text-left">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white">Photo Gallery</h1>
          <p className="text-slate-400 text-xs mt-1">
            Import photos from facebook.com/JCSmayar, paste image URLs, upload files, edit captions, reorder, or delete.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleImportFacebook}
            disabled={importingFb}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${importingFb ? 'animate-spin' : ''}`} />
            <span>{importingFb ? 'Importing...' : 'Import from Facebook page'}</span>
          </button>

          <button
            type="button"
            onClick={() => setUrlModalOpen(true)}
            className="bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow transition-colors"
          >
            <Link2 className="w-4 h-4 text-blue-300" />
            <span>Import photo from URL</span>
          </button>

          <button
            type="button"
            onClick={() => setUploadModalOpen(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Upload photo</span>
          </button>
        </div>
      </div>

      {/* Facebook Import Result Banner */}
      {fbBanner && (
        <div
          className={`rounded-2xl border p-4 text-xs flex items-start justify-between gap-3 ${
            fbBanner.ok
              ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-100'
              : 'bg-amber-950/60 border-amber-700/60 text-amber-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {fbBanner.ok ? (
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-bold">{fbBanner.message}</p>
              {fbBanner.counts && (
                <p className="text-[11px] opacity-90">
                  Discovered: {fbBanner.counts.discovered} • Imported: {fbBanner.counts.imported} • Skipped: {fbBanner.counts.skipped} • Total in gallery: {fbBanner.counts.total}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFbBanner(null)}
            className="p-1 hover:bg-white/10 rounded"
            aria-label="Dismiss import message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Gallery Grid */}
      {sortedGallery.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <Image className="w-10 h-10 text-slate-500 mx-auto" />
          <p className="text-slate-200 font-bold">No gallery photos yet</p>
          <p className="text-slate-400 text-xs">
            Use &ldquo;Import from Facebook page&rdquo;, &ldquo;Import photo from URL&rdquo;, or &ldquo;Upload photo&rdquo; above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedGallery.map((g, idx) => (
            <div
              key={g.id}
              className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden space-y-3 p-4 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="relative h-44 rounded-xl overflow-hidden bg-slate-950">
                  <img
                    src={g.imageUrl}
                    alt={g.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 bg-slate-950/80 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                    #{idx + 1}
                  </span>
                  {g.source === 'facebook.com/JCSmayar' && (
                    <span className="absolute top-2 right-2 bg-indigo-900/90 text-indigo-100 text-[10px] font-bold px-2 py-0.5 rounded">
                      Facebook
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="bg-slate-800 text-blue-300 font-bold px-2 py-0.5 rounded">
                    {g.category}
                  </span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded capitalize ${
                      g.status === 'active'
                        ? 'bg-emerald-950 text-emerald-300'
                        : 'bg-red-950 text-red-300'
                    }`}
                  >
                    {g.status}
                  </span>
                </div>

                <h4 className="font-bold text-blue-300 text-base leading-snug">{g.title}</h4>
                {g.description && (
                  <p className="text-xs text-slate-400 line-clamp-2">{g.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={reordering || idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  title="Move up"
                  aria-label={`Move ${g.title} earlier`}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={reordering || idx === sortedGallery.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  title="Move down"
                  aria-label={`Move ${g.title} later`}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenEdit(g)}
                  className="flex-1 bg-blue-900/60 hover:bg-blue-900 text-blue-200 font-bold py-1.5 rounded-lg text-xs inline-flex items-center justify-center gap-1"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteItem(g)}
                  className="flex-1 bg-red-950 hover:bg-red-900 text-red-300 font-bold py-1.5 rounded-lg text-xs inline-flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Import from URL Modal */}
      {urlModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setUrlModalOpen(false)}
        >
          <form
            onSubmit={handleUrlSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Import Photo from URL</h3>
              <button
                type="button"
                onClick={() => setUrlModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Image URL (HTTPS) *
                </label>
                <input
                  type="url"
                  required
                  value={urlForm.url}
                  onChange={(e) => setUrlForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="https://..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  The server validates the URL safely, checks the image file (max 8 MB), and copies it into college storage.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Caption / Title</label>
                <input
                  type="text"
                  value={urlForm.title}
                  onChange={(e) => setUrlForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g., Campus Event Photo"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={urlForm.description}
                  onChange={(e) => setUrlForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Category</label>
                  <select
                    value={urlForm.category}
                    onChange={(e) => setUrlForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={urlForm.addToCarousel}
                    onChange={(e) =>
                      setUrlForm((f) => ({ ...f, addToCarousel: e.target.checked }))
                    }
                    className="rounded border-slate-600 bg-slate-950 text-blue-600"
                  />
                  <span>Add to homepage carousel</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUrlModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={urlSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{urlSubmitting ? 'Importing...' : 'Import Photo'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Upload File Modal */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setUploadModalOpen(false)}
        >
          <form
            onSubmit={handleUploadSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Upload Photo</h3>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Image File (JPG, PNG, WEBP — max 8 MB) *
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-blue-600 file:text-white file:font-bold hover:file:bg-blue-700 bg-slate-950 border border-slate-700 rounded-xl p-1.5"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Caption / Title</label>
                <input
                  type="text"
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g., Jamal College of Sciences, Mayar"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={uploadForm.description}
                  onChange={(e) => setUploadForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Category</label>
                  <select
                    value={uploadForm.category}
                    onChange={(e) => setUploadForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uploadForm.addToCarousel}
                    onChange={(e) =>
                      setUploadForm((f) => ({ ...f, addToCarousel: e.target.checked }))
                    }
                    className="rounded border-slate-600 bg-slate-950 text-blue-600"
                  />
                  <span>Add to homepage carousel</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadSubmitting ? 'Uploading...' : 'Upload Photo'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setEditingItem(null)}
        >
          <form
            onSubmit={handleEditSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Edit Photo</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Caption / Title *</label>
                <input
                  type="text"
                  required
                  value={editForm.title || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editForm.description || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Image URL *</label>
                <input
                  type="text"
                  required
                  value={editForm.imageUrl || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, imageUrl: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Category</label>
                  <select
                    value={editForm.category || 'Campus'}
                    onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Status</label>
                  <select
                    value={editForm.status || 'active'}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        status: e.target.value === 'hidden' ? 'hidden' : 'active'
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="active">Active</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSubmitting}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{editSubmitting ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setConfirmDeleteItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-6 space-y-4 text-left shadow-2xl"
          >
            <h3 className="text-lg font-extrabold text-white">Delete Photo?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              This removes &ldquo;{confirmDeleteItem.title}&rdquo; from the Gallery and any linked homepage carousel slide.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
