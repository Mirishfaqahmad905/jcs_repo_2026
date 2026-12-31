import React, { useState } from 'react';
import { ContactInfo } from '../types';
import { MapPin, Phone, Mail, Clock, Send, CheckCircle2, MessageSquare, AlertCircle } from 'lucide-react';
import { WhatsAppButton, EmailButton, PhoneButton, SocialLinks, getTelUrl, getMailtoUrl, getWhatsAppUrl } from '../components/ContactComponents';
import { submitContactMessage } from '../services/api';

interface ContactPageProps {
  contact: ContactInfo | null;
}

export const ContactPage: React.FC<ContactPageProps> = ({ contact }) => {
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    subject: '',
    message: ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmittedMessage(null);

    if (!formData.name.trim() || (!formData.phone.trim() && !formData.email.trim()) || !formData.message.trim()) {
      setErrorMessage('Please enter your name, phone or email, and message.');
      return;
    }

    setSubmitting(true);
    const res = await submitContactMessage({
      name: formData.name,
      phone: formData.phone,
      email: formData.email,
      subject: formData.subject || 'General Inquiry',
      message: formData.message
    });
    setSubmitting(false);

    if (res.success) {
      setSubmittedMessage(
        res.message || 'Your message has been received. Our administration team will review it shortly.'
      );
      setFormData({ name: '', phone: '', email: '', subject: '', message: '' });
    } else {
      setErrorMessage(res.message || 'Unable to send your message right now. Please try again later.');
    }
  };

  const addrObj = contact?.address;
  const phoneObj = contact?.phone;
  const emailObj = contact?.email;
  const waObj = contact?.whatsapp;
  const mapObj = contact?.map;

  const showAddr = addrObj?.enabled !== false && Boolean(addrObj?.text);
  const showPhone = phoneObj?.enabled !== false && Boolean(phoneObj?.number);
  const phoneNum = phoneObj?.number || '';

  const showEmail = emailObj?.enabled !== false && Boolean(emailObj?.address);
  const emailAddr = emailObj?.address || '';

  const showWa = waObj?.enabled !== false && Boolean(waObj?.number);
  const waNum = waObj?.number || '';

  const mapUrl = mapObj?.googleMapsUrl || '';
  const showMap = mapObj?.enabled !== false && Boolean(mapUrl);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12 text-left">

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-950 text-white rounded-3xl p-8 sm:p-12 shadow-xl border-b-4 border-blue-600 space-y-4">
        <div className="flex items-center justify-start gap-3">
          <span className="bg-blue-500/30 text-blue-100 font-bold text-xs px-3 py-1 rounded-full border border-blue-400/30">
            Get in Touch
          </span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white">
          Contact Us
        </h1>
        <p className="text-blue-100 text-base sm:text-lg max-w-3xl opacity-90 leading-relaxed">
          Have questions about admissions or programs at {contact?.collegeName || 'Jamal College of Science, Mayar'}? Visit the campus, reach out using the contact details below, or send an inquiry.
        </p>

        {/* Quick Contact Buttons Row */}
        <div className="pt-2 flex flex-wrap gap-3">
          <WhatsAppButton contact={contact} customText="Quick WhatsApp Chat" />
          <EmailButton contact={contact} customText="Send Email" />
          <PhoneButton contact={contact} customText="Call Campus" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* Contact Information Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3">
              College Information
            </h2>

            <div className="space-y-5 text-slate-700 text-sm">
              {showAddr && (
                <div className="flex items-start justify-start gap-3">
                  <div className="p-2.5 bg-red-100 text-red-600 rounded-lg shrink-0">
                    <MapPin className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Campus Address</h3>
                    <p className="text-slate-600 mt-0.5">{addrObj?.text}</p>
                  </div>
                </div>
              )}

              {showPhone && (
                <div className="flex items-start justify-start gap-3">
                  <div className="p-2.5 bg-blue-100 text-blue-600 rounded-lg shrink-0">
                    <Phone className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Phone Number</h3>
                    <a href={getTelUrl(phoneNum)} className="text-blue-700 font-semibold hover:underline mt-0.5 block">
                      {phoneObj?.displayText || phoneNum}
                    </a>
                  </div>
                </div>
              )}

              {showEmail && (
                <div className="flex items-start justify-start gap-3">
                  <div className="p-2.5 bg-blue-100 text-blue-600 rounded-lg shrink-0">
                    <Mail className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Official Email</h3>
                    <a href={getMailtoUrl(emailAddr, emailObj?.defaultSubject, emailObj?.defaultMessage)} className="text-blue-700 font-semibold hover:underline mt-0.5 block">
                      {emailObj?.displayText || emailAddr}
                    </a>
                  </div>
                </div>
              )}

              {showWa && (
                <div className="flex items-start justify-start gap-3">
                  <div className="p-2.5 bg-emerald-100 text-emerald-600 rounded-lg shrink-0">
                    <MessageSquare className="w-5 h-5 fill-current" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">WhatsApp Number</h3>
                    <a
                      href={getWhatsAppUrl(waNum, waObj?.message)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 font-semibold hover:underline mt-0.5 block"
                    >
                      {waObj?.displayNumber || waNum}
                    </a>
                  </div>
                </div>
              )}

              {contact?.officeHours && (
                <div className="flex items-start justify-start gap-3">
                  <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-lg shrink-0">
                    <Clock className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Office Hours</h3>
                    <p className="text-slate-600 mt-0.5">{contact.officeHours}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Social Media Links */}
            <div className="pt-4 border-t border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm mb-3">Follow Us on Social Media</h3>
              <SocialLinks contact={contact} showLabels={true} />
            </div>
          </div>

          {/* Map Preview Banner */}
          {showMap && (
            <div className="bg-blue-950 text-white p-6 rounded-2xl border border-blue-800 shadow-md space-y-3">
              <h2 className="font-bold text-lg text-white">Campus Location</h2>
              <p className="text-xs text-blue-100 opacity-90">
                {contact?.collegeName || 'Jamal College of Science'} is situated in Mayar, Dir Lower, Khyber Pakhtunkhwa.
              </p>
              <a
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-white text-blue-900 hover:bg-blue-50 font-bold px-4 py-2.5 rounded-xl text-xs transition-colors shadow"
              >
                <MapPin className="w-4 h-4 text-blue-900" aria-hidden="true" />
                <span>Open Location in Google Maps</span>
              </a>
            </div>
          )}
        </div>

        {/* Message / Inquiry Form Column */}
        <div className="lg:col-span-7">
          <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <h2 className="text-2xl font-bold text-slate-900 border-l-4 border-blue-600 pl-3">
              Send an Online Inquiry
            </h2>

            {submittedMessage && (
              <div className="bg-emerald-50 border border-emerald-200 p-6 rounded-2xl flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-emerald-950">Inquiry Submitted</h3>
                  <p className="text-sm text-emerald-900">{submittedMessage}</p>
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="bg-red-50 border border-red-200 p-4 rounded-xl flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-sm font-semibold text-red-800">{errorMessage}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
                  placeholder="Enter your full name"
                />
              </div>

              <div>
                <label htmlFor="contact-phone" className="block text-xs font-bold text-slate-700 mb-1">
                  Phone / WhatsApp Number *
                </label>
                <input
                  id="contact-phone"
                  type="tel"
                  required
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
                  placeholder="+92 3XX XXXXXXX"
                />
              </div>

              <div>
                <label htmlFor="contact-email" className="block text-xs font-bold text-slate-700 mb-1">
                  Email Address (optional)
                </label>
                <input
                  id="contact-email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
                  placeholder="name@example.com"
                />
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs font-bold text-slate-700 mb-1">
                  Subject
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
                  placeholder="e.g. Admission inquiry, program details"
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-bold text-slate-700 mb-1">
                  Message *
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm font-medium"
                  placeholder="Write your message or inquiry details here"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-3.5 px-6 rounded-xl shadow-md transition-all text-sm flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4 text-blue-200" aria-hidden="true" />
                <span>{submitting ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          </div>
        </div>

      </div>

    </div>
  );
};
