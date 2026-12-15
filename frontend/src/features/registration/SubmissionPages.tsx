import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { StaffSearch } from '../../components/StaffSearch';
import { TextField } from '../../components/TextField';
import { CheckboxField } from '../../components/FormFields';
import {
  APPLICATION_TYPES, CARE_NEEDS, EVIDENCE_LABELS, EVIDENCE_SAMPLES, RELATIONSHIPS,
  SUBMISSION_PROGRESS_LABEL, acceptSubmission, documentUrl, evidenceUrl, getSubmission, getSubmissions, requestCorrection,
  type ApplicationForm, type InboxFilter, type Submission, type SubmissionAudience,
} from '../../api/registration';
import { EmptyBlock, ErrorBlock, FormMessage, LoadingBlock } from '../../components/Feedback';
import { Pagination } from '../../components/Pagination';
import { useApiData } from '../../hooks/useApiData';
import { PageHead } from '../../layout/PageHead';
import { useAuth } from '../../auth/AuthContext';
import { setFlash } from '../../flash';
import { Link, navigate } from '../../router';
import { DEMO_NOTICE } from '../../siteConfig';
import { DocumentViewer } from './DocumentViewer';
import { VerificationPanel } from './VerificationPanel';

const DATE_TIME = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
});
const INTAKE_TITLE = '온라인 신청 접수함';

export function SubmissionListPage({ audience }: { audience: SubmissionAudience }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<{ q: string; status: InboxFilter }>({ q: '', status: '' });
  const result = useApiData((signal) => getSubmissions(audience, page, signal, filter.q, filter.status), [audience, page, filter]);
  const title = audience === 'staff' ? INTAKE_TITLE : '내 신청 현황';
  const emptyMessage = filter.q || filter.status ? '조건에 맞는 신청이 없습니다.' : '관할에 제출된 모의 신청이 없습니다.';
  const path = audience === 'staff' ? '/intake' : '/my/applications';

  return (
    <div className="inner page registration-submissions">
      <PageHead parents={[{ label: '홈', to: '/' }]} title={title} />
      {audience === 'staff' && (
        <StaffSearch<InboxFilter> id="intake" value={filter} options={[
          { value: 'SUBMITTED', label: '담당자 확인 대기' },
          { value: 'CHANGES_REQUESTED', label: '보완 대기' },
          { value: 'ACCEPTED', label: '접수 완료 · 후속 처리 포함' },
        ]} onSearch={(next) => { setFilter(next); setPage(1); }} />
      )}
      {result.loading && <LoadingBlock label="모의 신청을 불러오는 중" />}
      {audience === 'staff' && !result.loading && !result.error && result.data && (
        <p role="status" className="result-summary">총 <strong className="result-count">{result.data.total}</strong>건</p>
      )}
      {result.error && <ErrorBlock message={result.error.message} onRetry={result.reload} />}
      {!result.loading && !result.error && result.data?.items.length === 0 && (
        <EmptyBlock message={audience === 'staff' ? emptyMessage : '제출한 모의 신청이 없습니다.'}>
          {audience === 'applicant' && <Link className="krds-btn medium primary" to="/apply/new">시연 신청 시작</Link>}
        </EmptyBlock>
      )}
      {!result.loading && !result.error && result.data && result.data.items.length > 0 && (
        <>
          <ul className="registration-submission-list">
            {result.data.items.map((item) => (
              <li key={item.id}>
                <Link to={path + '/' + item.id}>
                  <strong>{item.beneficiaryName}</strong>
                  <span>{item.submissionNumber}</span>
                </Link>
                <p>{APPLICATION_TYPES[item.applicationType]} · {item.region.name} · {DATE_TIME.format(new Date(item.submittedAt))}</p>
                <p>{item.revision}차 제출 · {SUBMISSION_PROGRESS_LABEL[item.progress]}</p>
              </li>
            ))}
          </ul>
          <Pagination page={result.data.page} pageSize={result.data.pageSize} total={result.data.total} onChange={setPage} label={title} />
        </>
      )}
    </div>
  );
}

const NEXT_STEP: Record<Submission['progress'], string> = {
  SUBMITTED: '담당자가 서류를 확인하고 있습니다. 보완 요청이 오면 이 화면에서 신청서를 수정할 수 있습니다.',
  CHANGES_REQUESTED: '아래 사유를 확인하고 최신 제출본에서 ‘보완 신청서 작성’을 눌러 다시 제출하세요. 신청번호는 유지됩니다.',
  RECEIVED: '접수가 끝났습니다. 다음 단계는 읍면동 담당자의 사전조사입니다.',
  ASSESSMENT: '사전조사가 끝났습니다. 시군구 담당자가 판정 결과를 기록하면 다음 단계가 표시됩니다.',
  PLANNING: '지원계획 수립 대상입니다. 담당자가 서비스와 제공 계획을 정한 뒤 안내하는 단계입니다.',
  SERVICE_TRACKING: '지원계획 안내가 끝났습니다. 담당자가 서비스 연계와 이용 여부를 확인합니다.',
  MONITORING: '담당자가 서비스 이용 상황과 돌봄 필요의 변화를 확인합니다. 추가로 제출할 서류는 없습니다.',
  ASSESSMENT_COMPLETE: '이번 시연에서는 지원계획 수립 대상에 해당하지 않아 절차가 끝났습니다. 실제 지원 여부는 주소지 읍면동 행정복지센터에 문의하세요.',
};

function SubmittedValues({ form }: { form: ApplicationForm }) {
  return (
    <section className="registration-submitted-values" aria-labelledby="submitted-values-heading">
      <h2 id="submitted-values-heading">신청 정보</h2>
      <dl>
        <div><dt>대상자</dt><dd>{form.beneficiary.name}</dd></div>
        <div><dt>가상 식별자</dt><dd>{form.beneficiary.demoId}</dd></div>
        <div><dt>생년월일</dt><dd>{form.beneficiary.birthDate}</dd></div>
        <div><dt>주소</dt><dd>{form.beneficiary.address}</dd></div>
        {form.beneficiary.residence && <div><dt>실거주지</dt><dd>{form.beneficiary.residence}</dd></div>}
        <div><dt>연락처</dt><dd>{form.beneficiary.mobile}</dd></div>
        {form.applicant && <div><dt>대리 신청인</dt><dd>{form.applicant.name} · {RELATIONSHIPS[form.applicant.relationship]}</dd></div>}
        {form.caregiver && <div><dt>별도 보호자</dt><dd>{form.caregiver.name} · {RELATIONSHIPS[form.caregiver.relationship]}</dd></div>}
        <div><dt>필요한 돌봄</dt><dd>{form.careNeeds.map((need) => CARE_NEEDS[need]).join(', ')}</dd></div>
        <div><dt>가상 증빙</dt><dd>{form.evidence.map((kind) => EVIDENCE_LABELS[kind]).join(', ') || '별도 증빙 없음'}</dd></div>
      </dl>
    </section>
  );
}

function CorrectionForm({ submission, onSaved, onConflict }: {
  submission: Submission; onSaved: (value: Submission) => void; onConflict: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !reason.trim()) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(await requestCorrection(submission.id, submission.revision, reason.trim()));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        onConflict(cause.message);
      } else {
        setError(cause instanceof ApiError ? cause.message : '보완 요청을 저장하지 못했습니다.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="registration-form-section" onSubmit={save}>
      <TextField id="correction-reason" label="보완 요청 사유" value={reason} maxLength={500} required disabled={saving}
        onChange={(event) => setReason(event.target.value)} />
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <button type="submit" className="krds-btn medium primary" disabled={saving || !reason.trim()}>보완 요청</button>
    </form>
  );
}

function AcceptForm({ submission, onConflict }: { submission: Submission; onConflict: (message: string) => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !confirmed) return;
    setSaving(true);
    setError(null);
    try {
      const { caseId, receiptNumber } = await acceptSubmission(submission.id, submission.revision);
      setFlash(`${receiptNumber} 시연 접수를 완료했습니다.`);
      navigate('/cases/' + caseId);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        onConflict(cause.message);
      } else {
        setError(cause instanceof ApiError ? cause.message : '시연 접수를 저장하지 못했습니다.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="registration-form-section" onSubmit={accept} aria-labelledby="accept-heading">
      <h2 id="accept-heading">시연 접수</h2>
      <p>이 제출본을 {submission.submissionNumber} 업무 사례에 연결합니다.</p>
      <CheckboxField id="accept-evidence" label="제출 서류와 필요한 가상 증빙을 확인했습니다"
        checked={confirmed} onChange={setConfirmed} disabled={saving} />
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <button type="submit" className="krds-btn medium primary" disabled={!confirmed || saving}>
        {saving ? '접수 중…' : '시연 접수 처리'}
      </button>
    </form>
  );
}

function SubmissionComplete({ submission }: { submission: Submission }) {
  return (
    <section className="comp-wrap" aria-labelledby="comp-title">
      <h2 id="comp-title" className="comp-msg-wrap">
        <span className="comp-msg-icon" aria-hidden="true" />
        가상 신청서를 <span className="point">제출</span>했습니다.
      </h2>
      <p className="comp-msg-sub">담당자 확인을 기다리고 있습니다. 내 신청 현황에서 같은 번호로 진행 상황을 확인할 수 있습니다.</p>
      <p className="comp-msg-sub">{DEMO_NOTICE}</p>
      <ul className="comp-info-box">
        <li><div className="key">시연 신청번호</div><div className="value">{submission.submissionNumber}</div></li>
        <li><div className="key">대상자</div><div className="value">{submission.beneficiaryName}</div></li>
        <li><div className="key">신청 유형</div><div className="value">{APPLICATION_TYPES[submission.applicationType]}</div></li>
        <li><div className="key">접수처</div><div className="value">가상 통합돌봄 접수처 · {submission.region.name}</div></li>
        <li><div className="key">제출 시각</div><div className="value">{DATE_TIME.format(new Date(submission.submittedAt))}</div></li>
      </ul>
      <div className="comp-btn-wrap">
        <Link className="krds-btn xlarge tertiary" to="/apply/new">다시 신청하기</Link>
        <Link className="krds-btn xlarge primary" to="/my/applications">내 신청 현황 보기</Link>
      </div>
      <dl className="comp-link-box">
        <dt>
          <p className="tit">이런 서비스는 어떠세요?</p>
          <p className="txt">돌봄 신청과 함께 확인하면 좋은 안내입니다.</p>
        </dt>
        <dd>
          <Link to="/apply" className="krds-btn medium text">돌봄 신청 안내 <i className="svg-icon ico-angle right" aria-hidden="true" /></Link>
          <Link to="/" className="krds-btn medium text">통합돌봄 한눈에 보기 <i className="svg-icon ico-angle right" aria-hidden="true" /></Link>
          <a href="https://www.mohw.go.kr/menu.es?mid=a60200000000" className="krds-btn medium text" target="_blank" rel="noreferrer" title="새 창 열기">
            보건복지부 통합돌봄 이용안내 <i className="svg-icon ico-angle right" aria-hidden="true" />
          </a>
        </dd>
      </dl>
    </section>
  );
}

export function SubmissionDetailPage({ id, audience }: { id: string; audience: SubmissionAudience }) {
  const [selectedRevision, setSelectedRevision] = useState<number | undefined>(() => {
    const revision = Number(new URLSearchParams(window.location.search).get('revision'));
    return Number.isSafeInteger(revision) && revision > 0 ? revision : undefined;
  });
  const [actionError, setActionError] = useState<string | null>(null);
  const { state } = useAuth();
  const result = useApiData(
    (signal) => getSubmission(audience, id, signal, selectedRevision), [audience, id, selectedRevision],
  );
  const staff = audience === 'staff';
  const listPath = staff ? '/intake' : '/my/applications';
  const listTitle = staff ? INTAKE_TITLE : '내 신청 현황';
  const submission = result.data;
  // 제출 직후 한 번만 완료 안내를 보이고 주소에서 done=1을 지운다. 새로고침·뒤로가기·즐겨찾기로 다시 열면 ‘신청 상세’다.
  const [justSubmitted] = useState(() => !staff && new URLSearchParams(window.location.search).get('done') === '1');
  useEffect(() => {
    if (justSubmitted) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [justSubmitted]);
  const showCompletion = justSubmitted && submission?.latest && submission.progress === 'SUBMITTED';
  const canReview = staff && !result.loading && submission?.latest && submission.progress === 'SUBMITTED';
  const canAccept = canReview && state.status === 'authenticated' && state.account.role === 'TOWN';

  function refreshAfterConflict(message: string) {
    setActionError(message);
    setSelectedRevision(undefined);
    result.reload();
  }

  return (
    <div className="inner page registration-submissions">
      <PageHead parents={[{ label: listTitle, to: listPath }]} title={staff ? '온라인 신청 상세' : showCompletion ? '시연 신청 제출 완료' : '신청 상세'} />
      {result.loading && <LoadingBlock label="제출 서류를 불러오는 중" />}
      {result.error && <ErrorBlock message={result.error.message} onRetry={result.reload} />}
      {actionError && <FormMessage tone="error">{actionError}</FormMessage>}
      {submission && !result.error && showCompletion && <SubmissionComplete submission={submission} />}
      {submission && !result.error && (
        <>
          {/* 방금 제출했으면 접수번호·접수처·시각은 위 완료 안내에 있으므로 서류만 이어서 보인다. */}
          {showCompletion ? <h2 className="registration-submitted-docs">제출한 서류</h2> : (
          <section className="registration-receipt" aria-label="모의 제출 정보">
            <div><p>시연 신청번호</p><strong>{submission.submissionNumber}</strong></div>
            <div><p>수신처</p><strong>가상 통합돌봄 접수처 · {submission.region.name}</strong></div>
            <div><p>제출 시각</p><strong>{DATE_TIME.format(new Date(submission.submittedAt))}</strong></div>
          </section>
          )}
          {!showCompletion && (
            <section className="registration-form-section" aria-labelledby="submission-progress">
              <h2 id="submission-progress">현재 진행 상황</h2>
              <p><strong>{SUBMISSION_PROGRESS_LABEL[submission.progress]}</strong></p>
              {!staff && <p className="registration-next-step">{NEXT_STEP[submission.progress]}</p>}
              {submission.receivedOn && <p>시연 접수일 {submission.receivedOn}</p>}
              <p>최근 처리 {DATE_TIME.format(new Date(submission.progressUpdatedAt))}</p>
              {staff && submission.caseId && (
                <Link className="krds-btn medium secondary" to={'/cases/' + submission.caseId}>
                  업무 사례 보기 · {submission.acceptedRevision}차 접수
                </Link>
              )}
            </section>
          )}
          <div className="registration-form-section">
            <div className="form-group">
              <div className="form-tit"><label htmlFor="submission-revision">제출본</label></div>
              <div className="form-conts">
                <select id="submission-revision" className="krds-form-select medium"
                  value={submission.revision} disabled={result.loading}
                  onChange={(event) => {
                    const selected = Number(event.target.value);
                    setSelectedRevision(selected === submission.revisions[0].revision ? undefined : selected);
                  }}>
                  {submission.revisions.map((entry, index) => <option key={entry.revision} value={entry.revision}>
                    {entry.revision}차 제출본{index === 0 ? ' (최신)' : ''} · {DATE_TIME.format(new Date(entry.submittedAt))}
                  </option>)}
                </select>
              </div>
            </div>
            {submission.correctionReason && (
              <p>{submission.latest ? '보완 요청 사유' : '당시 보완 요청 사유'} · {submission.correctionReason}</p>
            )}
            {!staff && submission.status === 'CHANGES_REQUESTED' && (
              <Link className="krds-btn medium primary" to={listPath + '/' + id + '/revise'}>보완 신청서 작성</Link>
            )}
            {canReview && (
              <CorrectionForm key={submission.revision} submission={submission} onConflict={refreshAfterConflict}
                onSaved={(updated) => { setActionError(null); result.setData(updated); }} />
            )}
          </div>
          {staff && (submission.evidenceSource
            ? <VerificationPanel key={submission.revision} id={submission.id} revision={submission.revision}
                latest={submission.latest && !submission.caseId} sample={submission.form.evidenceSample ?? null} />
            : <p className="registration-verification-empty">첨부된 OCR 대조용 가상 증빙이 없습니다.</p>)}
          {!staff && submission.evidenceSource && (
            <p className="registration-verification-empty">제출한 가상 증빙 ·{' '}
              <a className="registration-text-link" href={evidenceUrl(submission.id, submission.revision)} target="_blank" rel="noreferrer">
                {submission.form.evidenceSample ? EVIDENCE_SAMPLES[submission.form.evidenceSample] : '첨부한 가상 증빙 사진'} (새 창)
              </a>
            </p>
          )}
          <div className={'registration-detail' + (staff ? ' registration-detail-staff' : '')}>
            <DocumentViewer key={submission.revision} urls={{
              application: documentUrl(submission.id, 'application', submission.revision),
              'privacy-consent': documentUrl(submission.id, 'privacy-consent', submission.revision),
            }} />
            <SubmittedValues form={submission.form} />
          </div>
          {canAccept && <AcceptForm key={submission.revision} submission={submission} onConflict={refreshAfterConflict} />}
          <div className="registration-actions">
            <Link className="krds-btn medium secondary" to={listPath}>{listTitle}으로</Link>
          </div>
        </>
      )}
    </div>
  );
}
