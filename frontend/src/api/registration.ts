import { ApiError, apiRequest } from './client';
import type { NoticeMethod, Page } from './types';

export type ApplicationType = 'SELF' | 'FAMILY' | 'GUARDIAN';
export type Relationship = 'SPOUSE' | 'PARENT' | 'CHILD' | 'RELATIVE' | 'GUARDIAN' | 'OTHER';
export type CareNeed = 'HEALTH' | 'MEAL' | 'MOBILITY' | 'DAILY' | 'HOUSING';
export type Evidence = 'IDENTITY' | 'FAMILY_RELATION' | 'GUARDIANSHIP' | 'RESIDENCE';
export type EvidenceSample = 'BENEFICIARY_A' | 'ADDRESS_DIFFERENT' | 'ID_BLURRY';
export type DocumentKind = 'application' | 'privacy-consent';
export type SubmissionAudience = 'applicant' | 'staff';

export interface Person {
  name: string;
  address: string;
  mobile: string;
}
export interface Beneficiary extends Person {
  demoId: string;
  birthDate: string;
  sex: 'FEMALE' | 'MALE' | null;
  residence: string | null;
}
export interface RelatedPerson extends Person {
  relationship: Relationship;
}
export interface ApplicationForm {
  applicationType: ApplicationType;
  regionCode: string;
  beneficiary: Beneficiary;
  applicant: RelatedPerson | null;
  caregiver: RelatedPerson | null;
  noticeRecipient: 'BENEFICIARY' | 'APPLICANT';
  noticeMethod: NoticeMethod;
  careNeeds: CareNeed[];
  consents: { familyRecord: boolean | null; administrative: boolean; personal: boolean; sensitive: boolean; uniqueId: boolean };
  evidence: Evidence[];
  evidenceSample?: EvidenceSample | null;
  confirmed: true;
}

export type InkSignature = [number, number][][];
export type Signature = InkSignature | { typedName: string };
export interface SignedApplicationForm extends ApplicationForm {
  signatures: { applicant: Signature; privacyConsent: Signature | null };
}
export interface SubmissionRegion {
  code: string;
  districtCode: string;
  name: string;
}
export const SUBMISSION_PROGRESS_LABEL = {
  SUBMITTED: '제출 완료 · 담당자 확인 대기',
  CHANGES_REQUESTED: '보완 요청',
  RECEIVED: '시연 접수 완료',
  ASSESSMENT: '조사·판정 중',
  PLANNING: '지원계획 수립·안내',
  SERVICE_TRACKING: '서비스 연계·제공 중',
  MONITORING: '모니터링 진행 중',
  ASSESSMENT_COMPLETE: '판정 완료 · 지원 비해당',
} as const;
export interface SubmissionSummary {
  id: string;
  submissionNumber: string;
  submittedAt: string;
  beneficiaryName: string;
  applicationType: ApplicationType;
  region: SubmissionRegion;
  revision: number;
  status: 'SUBMITTED' | 'CHANGES_REQUESTED';
  progress: keyof typeof SUBMISSION_PROGRESS_LABEL;
  progressUpdatedAt: string;
  receivedOn: string | null;
}
export interface Submission extends SubmissionSummary {
  form: ApplicationForm;
  evidenceSource: 'SAMPLE' | 'UPLOAD' | null;
  correctionReason: string | null;
  latest: boolean;
  revisions: { revision: number; submittedAt: string }[];
  caseId?: string | null;
  acceptedRevision?: number | null;
}
export interface FormPreviews {
  application: string;
  privacyConsent: string;
}

export const VERIFICATION_FIELDS = {
  name: '성명', birthDate: '생년월일', demoId: '가상 식별자', address: '주소',
} as const;
export type VerificationField = keyof typeof VERIFICATION_FIELDS;
export type ComparisonStatus = 'MATCH' | 'DIFFERENT' | 'NEEDS_REVIEW';
export type Observations = Record<VerificationField, { value: string | null; confidence: number }>;

export interface ComparisonRow {
  field: VerificationField;
  submitted: string;
  scanned: string | null;
  reference: string | null;
  confidence: number;
  evidenceResult: ComparisonStatus;
  referenceResult: ComparisonStatus | null;
}

export interface ReviewInput {
  value: string | null;
  note: string;
}

interface ManualReview extends ReviewInput {
  result: ComparisonStatus;
  reviewer: string;
  reviewedAt: string;
}

export interface Verification {
  id: number;
  comparedAt: string;
  rows: ComparisonRow[];
  reviews: Partial<Record<VerificationField, ManualReview>>;
}

export const APPLICATION_TYPES: Record<ApplicationType, string> = {
  SELF: '본인 신청', FAMILY: '가족 대리 신청', GUARDIAN: '후견인 신청',
};
export const RELATIONSHIPS: Record<Relationship, string> = {
  SPOUSE: '배우자', PARENT: '부모', CHILD: '자녀', RELATIVE: '그 외의 친족', GUARDIAN: '후견인', OTHER: '기타',
};
export const CARE_NEEDS: Record<CareNeed, string> = {
  HEALTH: '건강·진료', MEAL: '식사', MOBILITY: '이동', DAILY: '일상생활', HOUSING: '주거',
};
export const EVIDENCE_LABELS: Record<Evidence, string> = {
  IDENTITY: '신청인 신분 확인', FAMILY_RELATION: '친족 관계 증빙',
  GUARDIANSHIP: '후견등기 증빙', RESIDENCE: '대상자 등본 확인',
};
export const EVIDENCE_SAMPLES: Record<EvidenceSample, string> = {
  BENEFICIARY_A: '가상 대상자 확인서',
  ADDRESS_DIFFERENT: '주소가 다른 가상 확인서',
  ID_BLURRY: '식별자가 흐릿한 가상 확인서',
};
export const EVIDENCE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const EVIDENCE_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const DOCUMENTS: Record<DocumentKind, string> = {
  application: '통합지원 신청서', 'privacy-consent': '개인정보 수집·이용 동의서',
};

export type DraftFields = Pick<ApplicationForm, 'applicationType' | 'regionCode' | 'beneficiary' |
  'applicant' | 'caregiver' | 'noticeRecipient' | 'noticeMethod' | 'careNeeds'>;
export interface SavedDraft {
  token: string;
  fields: DraftFields;
  savedAt: string;
}

export function draftApi(revision?: Submission) {
  const path = '/application-drafts/' + (revision ? encodeURIComponent(revision.id) : 'new');
  const url = (token?: string) => {
    const params = new URLSearchParams();
    if (revision) params.set('revision', String(revision.revision));
    if (token) params.set('token', token);
    return (params.size ? path + '?' + params : path) as `/${string}`;
  };
  return {
    get: (signal: AbortSignal) => apiRequest<SavedDraft | null>(url(), { signal }),
    save: (fields: DraftFields, token?: string) => apiRequest<SavedDraft>(url(), { method: 'PUT', body: { fields, token } }),
    remove: (token: string) => apiRequest<void>(url(token), { method: 'DELETE' }),
  };
}

export function getRegions(signal: AbortSignal) {
  return apiRequest<SubmissionRegion[]>('/application-regions', { signal });
}
export function getApplicantProfile(signal: AbortSignal) {
  return apiRequest<{ region: SubmissionRegion; beneficiary: Beneficiary } | null>('/applicant-profile', { signal });
}

export function previewForms(form: SignedApplicationForm) {
  return apiRequest<FormPreviews>('/applications/preview', { method: 'POST', body: form });
}
function readPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new ApiError(422, 'VALIDATION_ERROR', '가상 증빙 사진을 다시 선택해 주세요.', 'evidencePhoto'));
    reader.readAsDataURL(file);
  });
}

export async function submitApplication(
  form: SignedApplicationForm, key: string, photo: File | null,
  revision?: { id: string; revision: number; retainEvidence: boolean }, draftToken?: string,
) {
  const endpoint = revision ? `/applications/${encodeURIComponent(revision.id)}/revisions` as const : '/applications';
  const evidencePhoto = photo ? await readPhoto(photo) : undefined;
  const body = revision
    ? { ...form, revision: revision.revision, retainEvidence: revision.retainEvidence, evidencePhoto }
    : { ...form, evidencePhoto };
  return apiRequest<Submission>(endpoint, {
    method: 'POST', body: { ...body, draftToken },
    headers: { 'Idempotency-Key': key },
  });
}
export type InboxFilter = 'SUBMITTED' | 'CHANGES_REQUESTED' | 'ACCEPTED' | '';
export function getSubmissions(audience: SubmissionAudience, page: number, signal: AbortSignal, q = '', status: InboxFilter = '') {
  const params = new URLSearchParams({ page: String(page) });
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  const endpoint = audience === 'staff' ? '/intake' : '/applications';
  return apiRequest<Page<SubmissionSummary>>(endpoint + '?' + params as `/${string}`, { signal });
}
export function getSubmission(audience: SubmissionAudience, id: string, signal: AbortSignal, revision?: number) {
  const endpoint = audience === 'staff' ? '/intake/' : '/applications/';
  return apiRequest<Submission>(endpoint + encodeURIComponent(id) + revisionQuery(revision) as `/${string}`, { signal });
}
export function requestCorrection(id: string, revision: number, reason: string) {
  return apiRequest<Submission>(`/intake/${encodeURIComponent(id)}/corrections`, {
    method: 'POST', body: { revision, reason },
  });
}
export function acceptSubmission(id: string, revision: number) {
  return apiRequest<{ caseId: string; receiptNumber: string }>(`/intake/${encodeURIComponent(id)}/accept`, {
    method: 'POST', body: { revision, evidenceChecked: true },
  });
}

const revisionQuery = (revision?: number) => revision ? `?revision=${revision}` : '';

export function documentUrl(id: string, kind: DocumentKind, revision: number) {
  return '/api/v1/applications/' + encodeURIComponent(id) + '/documents/' + kind + revisionQuery(revision);
}

export function evidenceUrl(id: string, revision: number) {
  return '/api/v1/applications/' + encodeURIComponent(id) + '/evidence' + revisionQuery(revision);
}

export function getVerification(id: string, revision: number, signal: AbortSignal) {
  return apiRequest<Verification | null>(`/intake/${encodeURIComponent(id)}/verification${revisionQuery(revision)}`, { signal });
}

export function recordVerification(id: string, revision: number, readings: Observations) {
  return apiRequest<Verification>(`/intake/${encodeURIComponent(id)}/verification${revisionQuery(revision)}`, { method: 'POST', body: readings });
}

export function saveVerificationReview(id: string, attempt: number, field: VerificationField, review: ReviewInput) {
  return apiRequest<Verification>(`/intake/${encodeURIComponent(id)}/verification/${attempt}/review`, {
    method: 'PUT', body: { field, ...review },
  });
}
