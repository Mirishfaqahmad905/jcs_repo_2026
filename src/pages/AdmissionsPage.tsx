import React, { useState } from 'react';
import { AdmissionInfo, ContactInfo, Program } from '../types';
import { Sparkles, CheckCircle, FileText, Calendar, BookOpen, Send, CheckCircle2, AlertCircle } from 'lucide-react';
import { WhatsAppButton, PhoneButton, EmailButton } from '../components/ContactComponents';
import { submitAdmissionInquiry } from '../services/api';

interface AdmissionsPageProps {
  admissions: AdmissionInfo | null;
  contact?: ContactInfo | null;
  programs?: Program[];
}

export const AdmissionsPage: React.FC<AdmissionsPageProps> = ({ admissions, contact, programs = [] }) => {
  const availablePrograms =
    programs.length > 0
      ? programs.map((p) => p.name)
      : admissions?.availablePrograms && admissions.availablePrograms.length > 0
        ? admissions.availablePrograms
        : ['Pre-Medical', 'Pre-Engineering', 'Computer Science'];

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    program: availablePrograms[0] || 'Pre-Medical',
    message: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmittedMessage(null);

    if (!formData.name.trim() || (!formData.phone.trim() && !formData.email.trim()) || !formData.message.trim()) {
      setErrorMessage('Please fill in your name, phone or email, and message.');
      return;
    }

    setSubmitting(true);
    const res = await submitAdmissionInquiry({
      name: formData.name,
      phone: formData.phone,
      email: formData.email,
      program: formData.program,
      subject: `Admission Inquiry - ${formData.program}`,
      message: formData.message
    });
    setSubmitting(false);

    if (res.success) {
      setSubmittedMessage(
        res.message || 'Your admission inquiry has been submitted. The college office will review it shortly.'
      );
      setFormData({
        name: '',
        phone: '',
        email: '',
        program: availablePrograms[0] || 'Pre-Medical',
        message: ''
      });
    } else {
      setErrorMessage(res.message || 'Unable to submit your inquiry right now.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12 text-left">

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-950 text-white rounded-3xl p-8 sm:p-12 shadow-xl border-b-4 border-blue-600 space-y-4">
        <div className="flex items-center justify-start gap-3">
          <span
            className={`font-bold text-xs px-3 py-1 rounded-full ${
              admissions?.status === 'open' ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
            }`}
          >
            {admissions?.status === 'open' ? 'Admissions Open' : 'Admissions Currently Closed'}
          </span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white">
          Admissions Guidelines
        </h1>
        <p className="text-blue-100 text-base sm:text-lg max-w-3xl opacity-90 leading-relaxed">
          Steps, required documents, important dates, and inquiry details for {contact?.collegeName || 'Jamal College of Science, Mayar'}.
        </p>
      </div>

      {/* Main Announcement Box */}
      {admissions?.announcement && (
        <div className="bg-blue-50 border border-blue-200 p-6 rounded-2xl shadow-sm space-y-2">
          <h2 className="text-lg font-bold text-blue-900 flex items-center justify-start gap-2">
            <Sparkles className="w-5 h-5 text-blue-600" aria-hidden="true" />
            <span>Admission Notice</span>
          </h2>
          <p className="text-slate-800 text-sm sm:text-base leading-relaxed">
            {admissions.announcement}
          </p>
        </div>
      )}

      {/* Available Programs */}
      <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3 flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-blue-900" aria-hidden="true" />
          <span>Programs Available for Admission</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {availablePrograms.map((name) => (
            <div
              key={name}
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 font-bold text-slate-900 text-center"
            >
              {name}
            </div>
          ))}
        </div>
        {admissions?.eligibilityInfo && (
          <p className="text-sm text-slate-600 leading-relaxed pt-1">
            {admissions.eligibilityInfo}
          </p>
        )}
      </div>

      {/* Grid for Instructions & Required Documents */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3 flex items-center gap-2">
            <FileText className="w-6 h-6 text-blue-900" aria-hidden="true" />
            <span>Admission Steps</span>
          </h2>
          <div className="text-slate-700 text-sm leading-relaxed whitespace-pre-line space-y-2">
            {admissions?.instructions || 'Obtain the admission form from the college office in Mayar.'}
          </div>
        </div>

        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3 flex items-center gap-2">
            <CheckCircle className="w-6 h-6 text-emerald-600" aria-hidden="true" />
            <span>Required Documents</span>
          </h2>
          <ul className="space-y-3 text-sm text-slate-700">
            {admissions?.requiredDocuments.map((doc, i) => (
              <li key={i} className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1.5" aria-hidden="true" />
                <span className="leading-relaxed">{doc}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Important Dates Table */}
      {admissions?.importantDates && admissions.importantDates.length > 0 && (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3 flex items-center gap-2">
            <Calendar className="w-6 h-6 text-blue-600" aria-hidden="true" />
            <span>Important Dates & Schedule</span>
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="bg-blue-900 text-white">
                  <th className="p-3.5 rounded-l-xl">Event / Stage</th>
                  <th className="p-3.5 rounded-r-xl">Date / Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {admissions.importantDates.map((item, idx) => (
                  <tr key={idx} className="hover:bg-blue-50/30">
                    <td className="p-3.5 font-bold text-slate-800">{item.event}</td>
                    <td className="p-3.5 text-blue-900 font-bold">{item.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admission Inquiry Form */}
      <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3">
            Admission Inquiry Form
          </h2>
          <p className="text-sm text-slate-600">
            Send a question about admission steps, eligibility, or documents. The college office will review your inquiry.
          </p>
        </div>

        {submittedMessage && (
          <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-xl flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm font-semibold text-emerald-900">{submittedMessage}</p>
          </div>
        )}

        {errorMessage && (
          <div className="bg-red-50 border border-red-200 p-4 rounded-xl flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm font-semibold text-red-800">{errorMessage}</p>
          </div>
        )}

        <form onSubmit={handleInquirySubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="adm-name" className="block text-xs font-bold text-slate-700 mb-1">
              Student / Guardian Name *
            </label>
            <input
              id="adm-name"
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm"
              placeholder="Enter full name"
            />
          </div>

          <div>
            <label htmlFor="adm-phone" className="block text-xs font-bold text-slate-700 mb-1">
              Phone / WhatsApp Number *
            </label>
            <input
              id="adm-phone"
              type="tel"
              required
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm"
              placeholder="+92 3XX XXXXXXX"
            />
          </div>

          <div>
            <label htmlFor="adm-email" className="block text-xs font-bold text-slate-700 mb-1">
              Email Address (optional)
            </label>
            <input
              id="adm-email"
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm"
              placeholder="name@example.com"
            />
          </div>

          <div>
            <label htmlFor="adm-program" className="block text-xs font-bold text-slate-700 mb-1">
              Program of Interest
            </label>
            <select
              id="adm-program"
              value={formData.program}
              onChange={(e) => setFormData({ ...formData, program: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
            >
              {availablePrograms.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="adm-message" className="block text-xs font-bold text-slate-700 mb-1">
              Message / Question *
            </label>
            <textarea
              id="adm-message"
              rows={3}
              required
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm"
              placeholder="Write your admission question here..."
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-3 px-6 rounded-xl shadow transition-all text-sm inline-flex items-center gap-2"
            >
              <Send className="w-4 h-4 text-blue-200" aria-hidden="true" />
              <span>{submitting ? 'Submitting...' : 'Submit Admission Inquiry'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Helpline Contact Card */}
      <div className="bg-blue-950 text-white p-8 sm:p-10 rounded-2xl shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 border border-blue-800">
        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-bold text-white">
            Need Help with Admissions?
          </h2>
          <p className="text-xs sm:text-sm text-blue-100 opacity-90">
            Contact the college office via WhatsApp, phone, or email during office hours.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <WhatsAppButton contact={contact || null} customText="WhatsApp Helpline" />
          <PhoneButton contact={contact || null} customText="Call Helpline" />
          <EmailButton contact={contact || null} customText="Email Helpline" />
        </div>
      </div>

    </div>
  );
};
