import React, { useState, useMemo, useEffect } from 'react';
import {
  Megaphone,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  ExternalLink,
  FileText,
  Award,
  GraduationCap,
  Upload,
  X,
  AlertCircle,
  Send,
  Banknote,
  Users,
  FileCheck2,
  Trash2
} from 'lucide-react';
import { Announcement, AnnouncementType, DocumentRequirement } from '../types';
import { formatBytes } from '../data/documentDefaults';
import { applyToAnnouncement, fileToBase64Payload } from '../services/api';

interface AnnouncementsPageProps {
  announcements: Announcement[];
  initialAnnouncementId?: string | null;
}

const ALLOWED_PROGRAMS = ['Pre-Medical', 'Pre-Engineering', 'Computer Science'] as const;
const MAX_STUDENT_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

function getDaysBadge(item: Announcement): string | null {
  if (item.isOpen === false || item.status === 'closed') return null;
  if (typeof item.daysLeft !== 'number') return null;
  if (item.daysLeft < 0) return null;
  if (item.daysLeft === 0) return 'Last day today';
  if (item.daysLeft === 1) return '1 day left';
  return `${item.daysLeft} days left`;
}

function getAcceptAttribute(types: DocumentRequirement['acceptedTypes']): string {
  const parts = new Set<string>();
  for (const t of types) {
    if (t === 'pdf') parts.add('.pdf,application/pdf');
    if (t === 'jpg' || t === 'jpeg') parts.add('.jpg,.jpeg,image/jpeg');
    if (t === 'png') parts.add('.png,image/png');
  }
  return Array.from(parts).join(',');
}

function validateClientFileForRequirement(file: File, req: DocumentRequirement): string | null {
  const lower = file.name.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx + 1) : '';
  const allowed = new Set(req.acceptedTypes.map((t) => t.toLowerCase()));
  const extOk =
    allowed.has(ext) ||
    (ext === 'jpg' && allowed.has('jpeg')) ||
    (ext === 'jpeg' && allowed.has('jpg'));

  if (!extOk) {
    return `${req.label} only accepts: ${req.acceptedTypes.map((t) => t.toUpperCase()).join(', ')}.`;
  }
  if (file.size <= 0) {
    return `Selected file for ${req.label} is empty.`;
  }
  const maxBytes = Math.min(10, Math.max(1, req.maxSizeMB || 5)) * 1024 * 1024;
  if (file.size > maxBytes) {
    return `${req.label} exceeds the ${req.maxSizeMB} MB limit (${formatBytes(file.size)} selected).`;
  }
  return null;
}

export const AnnouncementsPage: React.FC<AnnouncementsPageProps> = ({
  announcements,
  initialAnnouncementId = null
}) => {
  const [filter, setFilter] = useState<'all' | AnnouncementType>('all');
  const [applyTarget, setApplyTarget] = useState<Announcement | null>(null);

  // Application form state
  const [studentName, setStudentName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [program, setProgram] = useState<string>(ALLOWED_PROGRAMS[0]);
  const [previousSchool, setPreviousSchool] = useState('');
  const [marksPercentage, setMarksPercentage] = useState('');
  const [message, setMessage] = useState('');

  // Dynamic document uploads state keyed by requirementId
  const [documentFiles, setDocumentFiles] = useState<Record<string, File>>({});
  const [documentPreviews, setDocumentPreviews] = useState<Record<string, string>>({});
  const [documentErrors, setDocumentErrors] = useState<Record<string, string>>({});
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // Fallback legacy photo state ONLY used when an announcement has 0 documentRequirements
  const [studentPhotoUrl, setStudentPhotoUrl] = useState('');
  const [studentPhotoFile, setStudentPhotoFile] = useState<File | null>(null);
  const [studentPhotoPreview, setStudentPhotoPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Open modal if deep-linked from homepage
  useEffect(() => {
    if (!initialAnnouncementId) return;
    const found = announcements.find(
      (a) => a.id === initialAnnouncementId && a.isOpen !== false && a.status === 'open' && a.useBuiltInForm
    );
    if (found) {
      setApplyTarget(found);
    }
  }, [initialAnnouncementId, announcements]);

  // Clean up object URLs on unmount/change
  useEffect(() => {
    return () => {
      if (studentPhotoPreview && studentPhotoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(studentPhotoPreview);
      }
      for (const preview of Object.values(documentPreviews)) {
        if (typeof preview === 'string' && preview.startsWith('blob:')) {
          URL.revokeObjectURL(preview);
        }
      }
    };
  }, [studentPhotoPreview, documentPreviews]);

  // Close modal on Escape
  useEffect(() => {
    if (!applyTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const filteredAnnouncements = useMemo(() => {
    if (filter === 'all') return announcements;
    return announcements.filter((a) => a.type === filter);
  }, [announcements, filter]);

  const counts = useMemo(() => {
    const admissions = announcements.filter((a) => a.type === 'admission').length;
    const scholarships = announcements.filter((a) => a.type === 'scholarship').length;
    return { all: announcements.length, admission: admissions, scholarship: scholarships };
  }, [announcements]);

  const clearAllDocumentSelections = () => {
    for (const preview of Object.values(documentPreviews)) {
      if (typeof preview === 'string' && preview.startsWith('blob:')) {
        URL.revokeObjectURL(preview);
      }
    }
    setDocumentFiles({});
    setDocumentPreviews({});
    setDocumentErrors({});
    setUploadProgress(0);
  };

  const resetForm = () => {
    setStudentName('');
    setFatherName('');
    setPhone('');
    setEmail('');
    setProgram(ALLOWED_PROGRAMS[0]);
    setPreviousSchool('');
    setMarksPercentage('');
    setMessage('');
    clearAllDocumentSelections();
    setStudentPhotoUrl('');
    setStudentPhotoFile(null);
    if (studentPhotoPreview && studentPhotoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(studentPhotoPreview);
    }
    setStudentPhotoPreview(null);
    setPhotoError(null);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleOpenModal = (announcement: Announcement) => {
    resetForm();
    setApplyTarget(announcement);
  };

  const handleCloseModal = () => {
    setApplyTarget(null);
    setFormError(null);
    setFormSuccess(null);
    setPhotoError(null);
    setUploadProgress(0);
  };

  const handleDocumentFileSelect = (req: DocumentRequirement, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validationError = validateClientFileForRequirement(file, req);
    if (validationError) {
      setDocumentErrors((prev) => ({ ...prev, [req.id]: validationError }));
      e.target.value = '';
      return;
    }

    setDocumentErrors((prev) => {
      const next = { ...prev };
      delete next[req.id];
      return next;
    });

    setDocumentFiles((prev) => ({ ...prev, [req.id]: file }));

    const isImg = file.type.startsWith('image/') || /\.(?:jpe?g|png)$/i.test(file.name);
    setDocumentPreviews((prev) => {
      if (prev[req.id] && prev[req.id].startsWith('blob:')) {
        URL.revokeObjectURL(prev[req.id]);
      }
      if (isImg) {
        return { ...prev, [req.id]: URL.createObjectURL(file) };
      }
      const next = { ...prev };
      delete next[req.id];
      return next;
    });
    e.target.value = '';
  };

  const handleRemoveDocumentFile = (reqId: string) => {
    setDocumentFiles((prev) => {
      const next = { ...prev };
      delete next[reqId];
      return next;
    });
    setDocumentPreviews((prev) => {
      if (prev[reqId] && prev[reqId].startsWith('blob:')) {
        URL.revokeObjectURL(prev[reqId]);
      }
      const next = { ...prev };
      delete next[reqId];
      return next;
    });
    setDocumentErrors((prev) => {
      const next = { ...prev };
      delete next[reqId];
      return next;
    });
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setPhotoError('Please choose a PNG, JPG, or WEBP image.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_STUDENT_PHOTO_BYTES) {
      setPhotoError('Student photo must be 2 MB or smaller.');
      e.target.value = '';
      return;
    }

    if (studentPhotoPreview && studentPhotoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(studentPhotoPreview);
    }
    setStudentPhotoFile(file);
    setStudentPhotoPreview(URL.createObjectURL(file));
    setStudentPhotoUrl('');
  };

  const handleClearPhoto = () => {
    if (studentPhotoPreview && studentPhotoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(studentPhotoPreview);
    }
    setStudentPhotoFile(null);
    setStudentPhotoPreview(null);
    setStudentPhotoUrl('');
    setPhotoError(null);
  };

  const targetRequirements: DocumentRequirement[] = useMemo(() => {
    if (!applyTarget || !Array.isArray(applyTarget.documentRequirements)) return [];
    return [...applyTarget.documentRequirements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [applyTarget]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget) return;
    setFormError(null);
    setFormSuccess(null);

    if (!studentName.trim() || !fatherName.trim() || !phone.trim() || !previousSchool.trim()) {
      setFormError('Please fill in all required student information fields.');
      return;
    }

    const marksNum = Number(marksPercentage);
    if (marksPercentage.trim() === '' || Number.isNaN(marksNum) || marksNum < 0 || marksNum > 100) {
      setFormError('Please enter a valid marks percentage between 0 and 100.');
      return;
    }

    // Validate required document uploads client-side
    const missingMust: string[] = [];
    const nextDocErrors: Record<string, string> = {};
    for (const req of targetRequirements) {
      const selected = documentFiles[req.id];
      if (req.required && !selected) {
        missingMust.push(req.label);
        nextDocErrors[req.id] = `${req.label} is required before submitting.`;
      } else if (selected) {
        const err = validateClientFileForRequirement(selected, req);
        if (err) {
          nextDocErrors[req.id] = err;
        }
      }
    }
    if (Object.keys(nextDocErrors).length > 0) {
      setDocumentErrors(nextDocErrors);
      setFormError(
        missingMust.length > 0
          ? `Please upload all required (Must) documents: ${missingMust.join(', ')}.`
          : 'Please fix the highlighted document upload error(s) before submitting.'
      );
      return;
    }

    setSubmitting(true);
    setUploadProgress(Object.keys(documentFiles).length > 0 ? 5 : 0);
    try {
      let studentPhoto:
        | { filename: string; contentType: string; dataBase64: string }
        | undefined;
      if (targetRequirements.length === 0 && studentPhotoFile) {
        studentPhoto = await fileToBase64Payload(studentPhotoFile);
      }

      const res = await applyToAnnouncement(
        applyTarget.id,
        {
          studentName: studentName.trim(),
          fatherName: fatherName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          program,
          previousSchool: previousSchool.trim(),
          marksPercentage: marksNum,
          message: message.trim() || undefined,
          studentPhotoUrl:
            targetRequirements.length === 0 && !studentPhoto && studentPhotoUrl.trim()
              ? studentPhotoUrl.trim()
              : undefined,
          studentPhoto
        },
        documentFiles,
        (pct) => setUploadProgress(pct)
      );

      if (res.success) {
        setFormSuccess(
          res.message ||
            'Your application and documents have been submitted successfully. The college office will review them soon.'
        );
        setStudentName('');
        setFatherName('');
        setPhone('');
        setEmail('');
        setPreviousSchool('');
        setMarksPercentage('');
        setMessage('');
        clearAllDocumentSelections();
        handleClearPhoto();
      } else {
        setFormError(res.message || 'Could not submit your application. Please try again.');
      }
    } catch {
      setFormError('Could not read the selected file or reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-10 pb-16">
      {/* Header Banner */}
      <section className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-900 text-white py-14 px-4 sm:px-6 lg:px-8 border-b-4 border-amber-500">
        <div className="max-w-7xl mx-auto text-left space-y-3">
          <div className="inline-flex items-center gap-2 bg-blue-500/30 border border-blue-300/30 px-3.5 py-1 rounded-full text-blue-100 text-xs font-bold">
            <Megaphone className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>Official College Announcements</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
            Admissions & Scholarship Announcements
          </h1>
          <p className="text-blue-100 text-sm sm:text-base max-w-2xl leading-relaxed opacity-90">
            View current admission schedules, scholarship opportunities, eligibility requirements, and apply directly with required documents when applications are open.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 pb-4">
          {[
            { id: 'all', label: `All (${counts.all})` },
            { id: 'admission', label: `Admissions (${counts.admission})` },
            { id: 'scholarship', label: `Scholarships (${counts.scholarship})` }
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as 'all' | AnnouncementType)}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  active
                    ? 'bg-blue-900 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-300 hover:text-blue-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Empty State */}
        {filteredAnnouncements.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3 shadow-sm">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-blue-800 flex items-center justify-center">
              <Megaphone className="w-7 h-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              No announcements right now, please check back.
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Official admission and scholarship announcements will appear here as soon as they are published by Jamal College of Sciences, Mayar.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8">
            {filteredAnnouncements.map((item) => {
              const isOpen = item.isOpen !== false && item.status === 'open';
              const daysLabel = getDaysBadge(item);
              const isScholarship = item.type === 'scholarship';
              const itemDocs = Array.isArray(item.documentRequirements)
                ? [...item.documentRequirements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                : [];

              return (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 text-left"
                >
                  {/* Optional Announcement Image */}
                  {item.imageUrl && (
                    <div className="lg:col-span-4 bg-slate-100 min-h-[220px] max-h-[380px] lg:max-h-none overflow-hidden">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  {/* Details */}
                  <div className={`${item.imageUrl ? 'lg:col-span-8' : 'lg:col-span-12'} p-6 sm:p-8 flex flex-col justify-between gap-6`}>
                    <div className="space-y-4">
                      {/* Badges Row */}
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            isScholarship
                              ? 'bg-amber-100 text-amber-900 border border-amber-200'
                              : 'bg-blue-100 text-blue-900 border border-blue-200'
                          }`}
                        >
                          {isScholarship ? (
                            <Award className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isScholarship ? 'Scholarship' : 'Admission'}</span>
                        </span>

                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            isOpen
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-200 text-slate-700 border border-slate-300'
                          }`}
                        >
                          {isOpen ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isOpen ? 'Open' : 'Closed'}</span>
                        </span>

                        {daysLabel && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{daysLabel}</span>
                          </span>
                        )}
                      </div>

                      <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
                        {item.title}
                      </h2>

                      {/* Key Dates & Fee/Amount Strip */}
                      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        {item.startDate && (
                          <div className="flex items-center gap-1.5 font-semibold">
                            <Calendar className="w-4 h-4 text-blue-700" aria-hidden="true" />
                            <span className="text-slate-500">Opens:</span>
                            <span>{item.startDate}</span>
                          </div>
                        )}
                        {item.lastDate && (
                          <div className="flex items-center gap-1.5 font-semibold">
                            <Clock className="w-4 h-4 text-rose-600" aria-hidden="true" />
                            <span className="text-slate-500">Deadline:</span>
                            <span>{item.lastDate}</span>
                          </div>
                        )}
                        {item.amount && (
                          <div className="flex items-center gap-1.5 font-semibold">
                            <Banknote className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                            <span className="text-slate-500">
                              {isScholarship ? 'Award:' : 'Fee:'}
                            </span>
                            <span>{item.amount}</span>
                          </div>
                        )}
                      </div>

                      {/* Full Multi-line Description */}
                      <div className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                        {item.description}
                      </div>

                      {/* Eligibility & Required Documents */}
                      {(item.eligibility || item.requiredDocuments || itemDocs.length > 0) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                          {item.eligibility && (
                            <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-4 space-y-1.5">
                              <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Eligibility</span>
                              </h3>
                              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                                {item.eligibility}
                              </p>
                            </div>
                          )}

                          {(item.requiredDocuments || itemDocs.length > 0) && (
                            <div className="bg-amber-50/60 border border-amber-100 rounded-xl p-4 space-y-2">
                              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Required Documents</span>
                              </h3>
                              {itemDocs.length > 0 && (
                                <ul className="space-y-1 text-xs text-slate-800">
                                  {itemDocs.map((doc) => (
                                    <li key={doc.id} className="flex items-center justify-between gap-2">
                                      <span className="font-semibold">{doc.label}</span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          doc.required
                                            ? 'bg-rose-100 text-rose-800'
                                            : 'bg-slate-200 text-slate-700'
                                        }`}
                                      >
                                        {doc.required ? 'Must' : 'Optional'}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {item.requiredDocuments && (
                                <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed pt-1 border-t border-amber-200/70">
                                  {item.requiredDocuments}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action Area */}
                    <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100">
                      {!isOpen ? (
                        <button
                          type="button"
                          disabled
                          className="px-5 py-2.5 rounded-xl bg-slate-200 text-slate-500 font-bold text-sm cursor-not-allowed flex items-center gap-2"
                        >
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Applications Closed</span>
                        </button>
                      ) : (
                        <>
                          {item.useBuiltInForm && (
                            <button
                              type="button"
                              onClick={() => handleOpenModal(item)}
                              className="px-6 py-3 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-bold text-sm shadow-sm transition-all flex items-center gap-2"
                            >
                              <Send className="w-4 h-4" aria-hidden="true" />
                              <span>Apply Now</span>
                            </button>
                          )}

                          {item.applyLink && (
                            <a
                              href={item.applyLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-5 py-3 rounded-xl font-bold text-sm transition-all flex items-center gap-2 ${
                                item.useBuiltInForm
                                  ? 'bg-white border border-blue-200 text-blue-900 hover:bg-blue-50'
                                  : 'bg-blue-900 hover:bg-blue-800 text-white shadow-sm'
                              }`}
                            >
                              <span>{item.useBuiltInForm ? 'External Application Link' : 'Apply Online'}</span>
                              <ExternalLink className="w-4 h-4" aria-hidden="true" />
                            </a>
                          )}

                          {!item.useBuiltInForm && !item.applyLink && (
                            <span className="text-xs font-semibold text-slate-600">
                              Please visit the college office to submit your application before the deadline.
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Accessible Built-in Application Form Modal */}
      {applyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="apply-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) handleCloseModal();
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto my-auto text-left">
            {/* Modal Header */}
            <div className="sticky top-0 bg-blue-950 text-white px-6 py-4 flex items-start justify-between gap-4 border-b border-blue-800 z-10">
              <div className="space-y-0.5">
                <p className="text-[11px] uppercase tracking-wider font-bold text-amber-300">
                  {applyTarget.type === 'scholarship' ? 'Scholarship Application' : 'Admission Application'}
                </p>
                <h2 id="apply-modal-title" className="text-lg sm:text-xl font-extrabold leading-tight">
                  {applyTarget.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                disabled={submitting}
                aria-label="Close application form"
                className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-blue-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {formSuccess && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-2 text-sm">
                    <p className="font-bold">{formSuccess}</p>
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {!formSuccess && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="app-student-name" className="block text-xs font-bold text-slate-700 mb-1">
                        Student Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="app-student-name"
                        type="text"
                        required
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder="Full name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="app-father-name" className="block text-xs font-bold text-slate-700 mb-1">
                        Father Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="app-father-name"
                        type="text"
                        required
                        value={fatherName}
                        onChange={(e) => setFatherName(e.target.value)}
                        placeholder="Father's full name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="app-phone" className="block text-xs font-bold text-slate-700 mb-1">
                        Phone / WhatsApp <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="app-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. 0300-0000000"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="app-email" className="block text-xs font-bold text-slate-700 mb-1">
                        Email (Optional)
                      </label>
                      <input
                        id="app-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="app-program" className="block text-xs font-bold text-slate-700 mb-1">
                        Program <span className="text-rose-600">*</span>
                      </label>
                      <select
                        id="app-program"
                        required
                        value={program}
                        onChange={(e) => setProgram(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {ALLOWED_PROGRAMS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="app-marks" className="block text-xs font-bold text-slate-700 mb-1">
                        Marks Percentage (%) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="app-marks"
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        required
                        value={marksPercentage}
                        onChange={(e) => setMarksPercentage(e.target.value)}
                        placeholder="e.g. 85.5"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="app-school" className="block text-xs font-bold text-slate-700 mb-1">
                      Previous School <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="app-school"
                      type="text"
                      required
                      value={previousSchool}
                      onChange={(e) => setPreviousSchool(e.target.value)}
                      placeholder="Name of your previous school"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {/* Dynamic Required / Optional Document Uploads */}
                  {targetRequirements.length > 0 ? (
                    <div className="space-y-3 border-t border-slate-200 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                          <FileCheck2 className="w-4 h-4 text-blue-800" aria-hidden="true" />
                          <span>Documents Upload</span>
                        </h3>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {targetRequirements.filter((r) => r.required).length} required ·{' '}
                          {targetRequirements.filter((r) => !r.required).length} optional
                        </span>
                      </div>

                      <div className="space-y-3">
                        {targetRequirements.map((req) => {
                          const selectedFile = documentFiles[req.id];
                          const previewUrl = documentPreviews[req.id];
                          const fieldErr = documentErrors[req.id];
                          const formatsText = req.acceptedTypes.map((t) => t.toUpperCase()).join(', ');

                          return (
                            <div
                              key={req.id}
                              className={`rounded-xl border p-4 space-y-2.5 ${
                                fieldErr
                                  ? 'bg-rose-50/70 border-rose-300'
                                  : selectedFile
                                    ? 'bg-emerald-50/50 border-emerald-300'
                                    : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5 flex-1 min-w-[200px]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-bold text-slate-900">
                                      {req.label}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                        req.required
                                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                          : 'bg-slate-200 text-slate-700'
                                      }`}
                                    >
                                      {req.required ? 'Must' : 'Optional'}
                                    </span>
                                  </div>
                                  {req.helpText && (
                                    <p className="text-xs text-slate-600">{req.helpText}</p>
                                  )}
                                  <p className="text-[11px] text-slate-500 font-medium">
                                    Accepted: {formatsText} · Max {req.maxSizeMB} MB
                                  </p>
                                </div>

                                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shrink-0">
                                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{selectedFile ? 'Replace File' : 'Choose File'}</span>
                                  <input
                                    type="file"
                                    accept={getAcceptAttribute(req.acceptedTypes)}
                                    disabled={submitting}
                                    onChange={(e) => handleDocumentFileSelect(req, e)}
                                    className="sr-only"
                                  />
                                </label>
                              </div>

                              {selectedFile && (
                                <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-2.5">
                                  <div className="flex items-center gap-3 min-w-0">
                                    {previewUrl ? (
                                      <img
                                        src={previewUrl}
                                        alt={`${req.label} preview`}
                                        className="w-11 h-11 rounded object-cover border border-slate-200 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-11 h-11 rounded bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                                        <FileText className="w-5 h-5" aria-hidden="true" />
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-slate-900 truncate">
                                        {selectedFile.name}
                                      </p>
                                      <p className="text-[11px] text-emerald-700 font-semibold">
                                        {formatBytes(selectedFile.size)} ·{' '}
                                        {submitting ? `Uploading (${uploadProgress}%)` : 'Ready to upload'}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDocumentFile(req.id)}
                                    disabled={submitting}
                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0"
                                    aria-label={`Remove ${req.label}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              )}

                              {fieldErr && (
                                <p className="text-xs font-semibold text-rose-700 flex items-center gap-1">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>{fieldErr}</span>
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-800">Student Photo (Optional)</p>
                          <p className="text-[11px] text-slate-500">
                            Upload PNG, JPG, or WEBP (max 2 MB) or paste an image URL below.
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer">
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Upload Photo</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handlePhotoFileChange}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      {photoError && (
                        <p className="text-xs font-semibold text-rose-700">{photoError}</p>
                      )}

                      {(studentPhotoPreview || studentPhotoUrl.trim()) && (
                        <div className="flex items-center gap-3">
                          <img
                            src={studentPhotoPreview || studentPhotoUrl.trim()}
                            alt="Student photo preview"
                            className="w-16 h-16 rounded-xl object-cover border border-slate-300 bg-white"
                          />
                          <button
                            type="button"
                            onClick={handleClearPhoto}
                            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline"
                          >
                            Remove photo
                          </button>
                        </div>
                      )}

                      {!studentPhotoFile && (
                        <input
                          type="url"
                          value={studentPhotoUrl}
                          onChange={(e) => setStudentPhotoUrl(e.target.value)}
                          placeholder="Or paste https:// photo URL (optional)"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      )}
                    </div>
                  )}

                  {submitting && uploadProgress > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold text-blue-900">
                        <span>Uploading documents securely...</span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-blue-700 h-2 transition-all duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="app-message" className="block text-xs font-bold text-slate-700 mb-1">
                      Message (Optional)
                    </label>
                    <textarea
                      id="app-message"
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Any additional information you would like to share"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      disabled={submitting}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-6 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold text-sm shadow-sm flex items-center gap-2"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{submitting ? 'Submitting...' : 'Submit Application'}</span>
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
