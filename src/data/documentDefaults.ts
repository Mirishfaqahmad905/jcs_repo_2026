import type {
  AcceptedDocumentType,
  AnnouncementType,
  DocumentRequirement
} from '../types.js';

export const ALL_ACCEPTED_DOCUMENT_TYPES: AcceptedDocumentType[] = [
  'pdf',
  'jpg',
  'jpeg',
  'png'
];

export const IMAGE_DOCUMENT_TYPES: AcceptedDocumentType[] = ['jpg', 'jpeg', 'png'];
export const PDF_AND_IMAGE_TYPES: AcceptedDocumentType[] = ['pdf', 'jpg', 'jpeg', 'png'];

export const ADMISSION_DEFAULT_DOCUMENTS: DocumentRequirement[] = [
  {
    id: 'student-photo',
    label: 'Student Photo',
    required: true,
    acceptedTypes: ['jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Recent passport-size colour photograph on a plain background.',
    order: 0
  },
  {
    id: 'cnic-bform',
    label: 'CNIC/B-Form',
    required: true,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Clear scan or photo of Student CNIC or NADRA Form-B.',
    order: 1
  },
  {
    id: 'ssc-dmc',
    label: 'SSC DMC',
    required: true,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Matriculation (SSC) Detailed Marks Certificate.',
    order: 2
  },
  {
    id: 'ssc-certificate',
    label: 'SSC Certificate',
    required: false,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Matriculation original or provisional certificate (if issued).',
    order: 3
  },
  {
    id: 'domicile',
    label: 'Domicile',
    required: false,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'District Domicile certificate (optional).',
    order: 4
  },
  {
    id: 'character-certificate',
    label: 'Character Certificate',
    required: false,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Character certificate from previous school.',
    order: 5
  },
  {
    id: 'father-cnic',
    label: 'Father CNIC',
    required: false,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Clear scan or photo of Father / Guardian CNIC.',
    order: 6
  }
];

export const SCHOLARSHIP_DEFAULT_DOCUMENTS: DocumentRequirement[] = [
  {
    id: 'student-photo',
    label: 'Student Photo',
    required: true,
    acceptedTypes: ['jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Recent passport-size colour photograph.',
    order: 0
  },
  {
    id: 'cnic-bform',
    label: 'CNIC/B-Form',
    required: true,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Clear copy of Student CNIC or NADRA Form-B.',
    order: 1
  },
  {
    id: 'previous-result-card',
    label: 'Previous Result Card/DMC',
    required: true,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Latest examination Result Card / Detailed Marks Certificate.',
    order: 2
  },
  {
    id: 'income-certificate',
    label: 'Income Certificate',
    required: true,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Official Father / Guardian monthly income certificate or salary slip.',
    order: 3
  },
  {
    id: 'father-cnic',
    label: 'Father CNIC',
    required: true,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Clear scan or photo of Father / Guardian CNIC.',
    order: 4
  },
  {
    id: 'domicile',
    label: 'Domicile',
    required: false,
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'District Domicile certificate (optional).',
    order: 5
  }
];

export interface DocumentPreset {
  key: string;
  label: string;
  acceptedTypes: AcceptedDocumentType[];
  maxSizeMB: number;
  helpText: string;
  defaultRequired: boolean;
}

export const DOCUMENT_PRESETS: DocumentPreset[] = [
  {
    key: 'cnic-bform',
    label: 'CNIC/B-Form',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Clear scan or photo of Student CNIC or NADRA Form-B.',
    defaultRequired: true
  },
  {
    key: 'student-photo',
    label: 'Student Photo',
    acceptedTypes: ['jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Recent passport-size colour photograph.',
    defaultRequired: true
  },
  {
    key: 'ssc-dmc',
    label: 'SSC DMC',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Matriculation (SSC) Detailed Marks Certificate.',
    defaultRequired: true
  },
  {
    key: 'ssc-certificate',
    label: 'SSC Certificate',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Matriculation Provisional / Original Certificate.',
    defaultRequired: false
  },
  {
    key: 'fsc-dmc',
    label: 'FSc DMC',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Intermediate (HSSC / FSc) Detailed Marks Certificate.',
    defaultRequired: true
  },
  {
    key: 'domicile',
    label: 'Domicile',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'District Domicile certificate.',
    defaultRequired: false
  },
  {
    key: 'character-certificate',
    label: 'Character Certificate',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Character certificate from previous institution.',
    defaultRequired: false
  },
  {
    key: 'father-cnic',
    label: 'Father CNIC',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Father / Guardian CNIC copy.',
    defaultRequired: false
  },
  {
    key: 'income-certificate',
    label: 'Income Certificate',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Father / Guardian monthly income certificate or salary slip.',
    defaultRequired: true
  },
  {
    key: 'previous-result-card',
    label: 'Previous Result Card',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: 'Latest official examination result card.',
    defaultRequired: true
  },
  {
    key: 'custom-document',
    label: 'Custom document',
    acceptedTypes: ['pdf', 'jpg', 'jpeg', 'png'],
    maxSizeMB: 5,
    helpText: '',
    defaultRequired: false
  }
];

export function getDefaultDocumentRequirements(type: AnnouncementType): DocumentRequirement[] {
  const source =
    type === 'scholarship' ? SCHOLARSHIP_DEFAULT_DOCUMENTS : ADMISSION_DEFAULT_DOCUMENTS;
  return source.map((doc) => ({
    ...doc,
    acceptedTypes: [...doc.acceptedTypes]
  }));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
