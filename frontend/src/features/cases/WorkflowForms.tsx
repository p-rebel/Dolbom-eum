// 작업 30~34: 계획 확정·안내(시군구), 항목별 연계·제공 현황(시군구), 최초 모니터링(읍면동) 입력.
// 규칙: D-02 신청 상세, D-04 업무 기록 API·필드 검증, D-05 날짜 순서, expected-results 표시 값.
import { useRef, useState, type FormEvent } from 'react';
import { confirmPlan, recordDelivery, recordLinkage, recordMonitoring, recordMonitoringReview, recordNotice } from '../../api/cases';
import {
  CONDITION_LABEL,
  CONTACT_METHOD_LABEL,
  DELIVERY_STATUS_LABEL,
  LINKAGE_METHOD_LABEL,
  MEETING_OUTCOME_LABEL,
  NOTICE_METHOD_LABEL,
  REVIEW_DECISION_LABEL,
  orMissing,
} from '../../api/labels';
import type { CaseDetail, Condition, ContactMethod, DeliveryStatus, LinkageMethod, Monitoring, PlanItem, ReviewDecision } from '../../api/types';
import { useConfirm, type ConfirmRequest } from '../../components/ConfirmDialog';
import { FormMessage } from '../../components/Feedback';
import { RadioGroup, RequiredNotice, SelectField, TextAreaField } from '../../components/FormFields';
import { DateField } from '../../components/DateField';
import { TextField } from '../../components/TextField';
import { checkDate, minDate } from '../../dates';
import { useUnsavedChanges } from '../../router';
import type { SaveHandlers } from './CaseDetailPage';
import { useFieldErrors } from './fieldErrors';
import { interpretSaveError } from './saveErrors';

type Props = { detail: CaseDetail } & SaveHandlers;
type Errors = Record<string, string | undefined>;

const REASON_MAX = 200;
const DESTINATION_MAX = 80;
const REASON_REQUIRED: DeliveryStatus[] = ['NOT_STARTED', 'DECLINED'];
const DELIVERY_STATUSES = ['IN_USE', 'UNKNOWN', 'NOT_STARTED', 'DECLINED'] as const;

/**
 * 저장 폼 공통 처리: 화면 검사 → 첫 오류 칸으로 초점 → 저장 → 422는 해당 칸, 409·연결 실패는 최신 상세 재조회(D-02).
 * 서버 오류의 field 경로를 화면 칸 이름으로 바꾸려면 mapField를 넘긴다.
 */
function useSaveForm({ onSaved, onReload }: SaveHandlers) {
  // 칸 오류·폼 위 안내는 다른 입력 폼과 같은 규칙(fieldErrors.ts)을 쓴다.
  const { errors, setErrors, clearError, message, setMessage } = useFieldErrors<string>();
  const [saving, setSaving] = useState(false);
  // 저장하지 않고 끝난 이유(예: 저장된 값과 같음). 오류가 아니므로 정보 문구로 보여 준다.
  const [info, setInfo] = useState<string | null>(null);
  const confirmDialog = useConfirm();
  const refs = useRef<Record<string, HTMLElement | null>>({});
  // 칸마다 같은 콜백 ref를 재사용한다(렌더마다 새로 만들면 매번 떼었다 붙인다).
  const binders = useRef<Record<string, (element: HTMLElement | null) => void>>({});
  const bind = (field: string) =>
    (binders.current[field] ??= (element: HTMLElement | null) => {
      refs.current[field] = element;
    });

  async function submit(options: {
    errors: Errors;
    order: string[];
    send: () => Promise<CaseDetail>;
    success: string;
    mapField?: (name: string) => string | undefined;
    /** 되돌릴 수 없는 저장이면 저장 전에 값을 다시 보여 주고 확인한다(D-05 한 번 기록). */
    confirm?: ConfirmRequest;
    /** 저장된 값과 같으면 그 안내 문구. 저장하지 않아 버전과 처리 이력이 늘지 않는다. */
    unchanged?: string;
  }) {
    if (saving) return;
    setInfo(null);
    if (options.unchanged) {
      setErrors({});
      setMessage(null);
      setInfo(options.unchanged);
      return;
    }
    setErrors(options.errors);
    const first = options.order.find((field) => options.errors[field]);
    if (first) {
      setMessage('입력값을 확인해 주세요.', true);
      refs.current[first]?.focus();
      return;
    }
    if (options.confirm && !(await confirmDialog.ask(options.confirm))) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await options.send();
      setSaving(false);
      onSaved(saved, options.success);
    } catch (error) {
      setSaving(false);
      const result = interpretSaveError(error);
      const field = result.field ? (options.mapField?.(result.field.name) ?? result.field.root) : undefined;
      const placed = !!field && options.order.includes(field);
      if (placed) {
        setErrors({ [field]: result.field!.message });
        refs.current[field]?.focus();
      }
      // 다시 불러오는 경우 상단 알림에 같은 문구가 나오므로 폼 안에는 두지 않는다.
      // 칸에 연결하지 못한 서버 오류는 칸 오류와 무관하게 계속 보인다.
      if (result.reload) {
        setMessage(null);
        onReload(result.message);
      } else {
        setMessage(result.message, placed);
      }
    }
  }

  // 값을 고치면 ‘저장하지 않았습니다’ 안내도 지운다.
  const clear = (...fields: string[]) => {
    setInfo(null);
    clearError(...fields);
  };
  return { errors, message, info, saving, bind, clear, submit, dialog: confirmDialog.dialog };
}

/** 작업 30. 시군구 회의 결과와 계획 확정(CONFIRM_PLAN). 확정할 서비스 목록은 바로 위 계획 내용으로 재확인한다(D-02). */
export function ConfirmPlanForm({ detail, ...handlers }: Props) {
  const [meetingOn, setMeetingOn] = useState('');
  const form = useSaveForm(handlers);
  const preparedOn = detail.plan?.preparedOn;
  useUnsavedChanges(meetingOn !== '');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void form.submit({
      errors: { meetingOn: checkDate(meetingOn, { required: '회의일을 입력해 주세요.', notBefore: { date: preparedOn, label: '수립일' } }) },
      order: ['meetingOn'],
      send: () => confirmPlan(detail.id, { version: detail.version, meetingOn, outcome: 'APPROVED' }),
      success: '회의 결과를 기록하고 계획을 확정했습니다.',
      confirm: {
        title: '계획을 확정할까요?',
        rows: [
          ['회의일', meetingOn],
          ['회의 결과', MEETING_OUTCOME_LABEL.APPROVED],
          ['확정할 서비스', `${detail.plan?.items.length ?? 0}개 · ${(detail.plan?.items ?? []).map((item) => orMissing(item.catalog.programName)).join(', ')}`],
        ],
        confirmLabel: '계획 확정',
        note: '확정한 뒤에는 초안을 고치거나 확정을 되돌릴 수 없습니다.',
      },
    });
  }

  return (
    <form className="form-stack record-form" onSubmit={handleSubmit} noValidate aria-label="계획 확정">
      <RequiredNotice />
      {form.message && <FormMessage tone="error">{form.message}</FormMessage>}
      {form.dialog}
      <p className="text-subtle">위에 저장된 서비스 {detail.plan?.items.length ?? 0}개를 회의 결과로 확정합니다.</p>
      <DateField
        id="meeting-on"
        label="회의일"
        hint={preparedOn ? `수립일(${preparedOn})과 같거나 이후 날짜` : undefined}
        min={minDate(preparedOn)}
        value={meetingOn}
        onChange={(value) => { setMeetingOn(value); form.clear('meetingOn'); }}
        error={form.errors.meetingOn}
        inputRef={form.bind('meetingOn')}
      />
      <dl className="info-list">
        <div>
          <dt>회의 결과</dt>
          <dd>{MEETING_OUTCOME_LABEL.APPROVED}</dd>
        </div>
      </dl>
      {/* 저장하지 않은 이유는 방금 누른 저장 버튼 바로 위에 알린다. */}
      {form.info && <FormMessage tone="info">{form.info}</FormMessage>}
      <div className="form-actions">
        <button type="submit" className="krds-btn xlarge primary" disabled={form.saving}>
          {form.saving ? '저장 중…' : '계획 확정'}
        </button>
      </div>
    </form>
  );
}

/** 작업 31. 시군구 계획 안내 기록(RECORD_NOTICE). 안내대상·방식은 접수 때 정한 값을 그대로 쓴다(D-05). */
export function NoticeForm({ detail, ...handlers }: Props) {
  const [announcedOn, setAnnouncedOn] = useState('');
  const form = useSaveForm(handlers);
  const meetingOn = detail.plan?.confirmation?.meetingOn;
  useUnsavedChanges(announcedOn !== '');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void form.submit({
      errors: { announcedOn: checkDate(announcedOn, { required: '안내일을 입력해 주세요.', notBefore: { date: meetingOn, label: '회의일' } }) },
      order: ['announcedOn'],
      send: () => recordNotice(detail.id, { version: detail.version, announcedOn }),
      success: '계획 안내를 기록했습니다.',
      confirm: {
        title: '계획 안내를 기록할까요?',
        rows: [
          ['안내일', announcedOn],
          ['안내대상', detail.profile.noticeRecipientName],
          ['안내방식', NOTICE_METHOD_LABEL[detail.noticeMethod]],
        ],
        confirmLabel: '안내 기록 저장',
      },
    });
  }

  return (
    <form className="form-stack record-form" onSubmit={handleSubmit} noValidate aria-label="계획 안내 기록">
      <RequiredNotice />
      {form.message && <FormMessage tone="error">{form.message}</FormMessage>}
      {form.dialog}
      <dl className="info-list">
        <div>
          <dt>안내대상</dt>
          <dd>{detail.profile.noticeRecipientName}</dd>
        </div>
        <div>
          <dt>안내방식</dt>
          <dd>{NOTICE_METHOD_LABEL[detail.noticeMethod]}</dd>
        </div>
      </dl>
      <DateField
        id="announced-on"
        label="안내일"
        hint={meetingOn ? `회의일(${meetingOn})과 같거나 이후 날짜` : undefined}
        min={minDate(meetingOn)}
        value={announcedOn}
        onChange={(value) => { setAnnouncedOn(value); form.clear('announcedOn'); }}
        error={form.errors.announcedOn}
        inputRef={form.bind('announcedOn')}
      />
      {/* 저장하지 않은 이유는 방금 누른 저장 버튼 바로 위에 알린다. */}
      {form.info && <FormMessage tone="info">{form.info}</FormMessage>}
      <div className="form-actions">
        <button type="submit" className="krds-btn xlarge primary" disabled={form.saving}>
          {form.saving ? '저장 중…' : '안내 기록 저장'}
        </button>
      </div>
    </form>
  );
}

type ItemProps = Props & { item: PlanItem };

/** 작업 32. 항목별 연계 기록(RECORD_LINKAGE). 부서·공단 의뢰는 수신처 필수, 제공기관 의뢰는 기관명이 있는 행만(D-04·D-05). */
export function LinkageForm({ detail, item, ...handlers }: ItemProps) {
  const [linkedOn, setLinkedOn] = useState('');
  const [method, setMethod] = useState<LinkageMethod | ''>('');
  const [destination, setDestination] = useState('');
  const form = useSaveForm(handlers);
  const announcedOn = detail.plan?.notice?.announcedOn;
  const provider = item.catalog.providerName?.trim() ? item.catalog.providerName : null;
  const methods = (['DEPARTMENT_REFERRAL', 'PROVIDER_REFERRAL', 'PERSON_GUIDANCE'] as const).filter(
    (value) => value !== 'PROVIDER_REFERRAL' || provider,
  );
  useUnsavedChanges(linkedOn !== '' || method !== '' || destination !== '');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = destination.trim();
    void form.submit({
      errors: {
        linkedOn: checkDate(linkedOn, { required: '연계일을 입력해 주세요.', notBefore: { date: announcedOn, label: '안내일' } }),
        method: method ? undefined : '연계 방식을 선택해 주세요.',
        destinationLabel:
          method === 'DEPARTMENT_REFERRAL' && label === ''
            ? '수신처를 입력해 주세요.'
            : label.length > DESTINATION_MAX
              ? `수신처는 ${DESTINATION_MAX}자 이내로 입력해 주세요.`
              : undefined,
      },
      order: ['linkedOn', 'method', 'destinationLabel'],
      send: () =>
        recordLinkage(detail.id, item.id, {
          version: detail.version,
          linkedOn,
          method: method as LinkageMethod,
          destinationLabel: method === 'DEPARTMENT_REFERRAL' ? label : null,
        }),
      success: `${orMissing(item.catalog.programName)} 연계를 기록했습니다.`,
      confirm: {
        title: '연계를 기록할까요?',
        rows: [
          ['서비스', orMissing(item.catalog.programName)],
          ['연계일', linkedOn],
          ['연계 방식', method ? LINKAGE_METHOD_LABEL[method] : ''],
          ...(method === 'DEPARTMENT_REFERRAL' ? [['수신처', label] as [string, string]] : []),
          ...(method === 'PROVIDER_REFERRAL' && provider ? [['의뢰처', provider] as [string, string]] : []),
        ],
        confirmLabel: '연계 저장',
        note: '서비스마다 연계는 한 번만 기록하며, 저장한 뒤에는 수정할 수 없습니다. 제공 현황은 최초 모니터링 전까지 고칠 수 있습니다.',
      },
    });
  }

  return (
    <form className="form-stack record-form" onSubmit={handleSubmit} noValidate aria-label={`연계 기록: ${orMissing(item.catalog.programName)}`}>
      <RequiredNotice />
      {form.message && <FormMessage tone="error">{form.message}</FormMessage>}
      {form.dialog}
      <DateField
        id={`linked-on-${item.id}`}
        label="연계일"
        hint={announcedOn ? `안내일(${announcedOn})과 같거나 이후 날짜` : undefined}
        min={minDate(announcedOn)}
        value={linkedOn}
        onChange={(value) => { setLinkedOn(value); form.clear('linkedOn'); }}
        error={form.errors.linkedOn}
        inputRef={form.bind('linkedOn')}
      />
      <RadioGroup
        name={`linkage-method-${item.id}`}
        legend="연계 방식"
        value={method}
        options={methods.map((value) => ({ value, label: LINKAGE_METHOD_LABEL[value] }))}
        onChange={(value) => { setMethod(value); form.clear('method', 'destinationLabel'); }}
        error={form.errors.method}
        firstInputRef={form.bind('method')}
      />
      {method === 'DEPARTMENT_REFERRAL' && (
        <TextField
          id={`destination-${item.id}`}
          label="수신처"
          hint={`담당 부서 또는 공단을 가상 수신처로 입력(${DESTINATION_MAX}자 이내)`}
          maxLength={DESTINATION_MAX}
          value={destination}
          onChange={(event) => { setDestination(event.target.value); form.clear('destinationLabel'); }}
          error={form.errors.destinationLabel}
          inputRef={form.bind('destinationLabel')}
        />
      )}
      {method === 'PROVIDER_REFERRAL' && provider && (
        <dl className="info-list">
          <div>
            <dt>의뢰처</dt>
            <dd>{provider}</dd>
          </div>
        </dl>
      )}
      {method === 'PERSON_GUIDANCE' && (
        <dl className="info-list">
          <div>
            <dt>후보 제공기관</dt>
            <dd>{orMissing(provider)}</dd>
          </div>
        </dl>
      )}
      {/* 저장하지 않은 이유는 방금 누른 저장 버튼 바로 위에 알린다. */}
      {form.info && <FormMessage tone="info">{form.info}</FormMessage>}
      <div className="form-actions">
        <button type="submit" className="krds-btn xlarge primary" disabled={form.saving}>
          {form.saving ? '저장 중…' : '연계 저장'}
        </button>
      </div>
    </form>
  );
}

/** 작업 33. 항목별 제공 현황(RECORD_DELIVERY). 모니터링 전까지 갱신할 수 있다. 미개시·이용 거부는 사유 필수(D-04). */
export function DeliveryForm({ detail, item, ...handlers }: ItemProps) {
  const saved = item.delivery;
  const [observedOn, setObservedOn] = useState(saved?.observedOn ?? '');
  const [status, setStatus] = useState<DeliveryStatus | ''>(saved?.status ?? '');
  const [reason, setReason] = useState(saved?.reason ?? '');
  const form = useSaveForm(handlers);
  const linkedOn = item.linkage?.linkedOn;
  const reasonRequired = status !== '' && REASON_REQUIRED.includes(status);
  useUnsavedChanges(
    observedOn !== (saved?.observedOn ?? '') || status !== (saved?.status ?? '') || reason !== (saved?.reason ?? ''),
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reason.trim();
    const same = !!saved && observedOn === saved.observedOn && status === saved.status && text === (saved.reason ?? '');
    void form.submit({
      unchanged: same ? '저장된 제공 현황과 같아 저장하지 않았습니다. 바꿀 값을 고친 뒤 저장해 주세요.' : undefined,
      errors: {
        observedOn: checkDate(observedOn, { required: '확인일을 입력해 주세요.', notBefore: { date: linkedOn, label: '연계일' } }),
        status: status ? undefined : '제공 상태를 선택해 주세요.',
        reason: reasonRequired && text === '' ? '미개시·이용 거부는 사유를 입력해 주세요.' : undefined,
      },
      order: ['observedOn', 'status', 'reason'],
      send: () =>
        recordDelivery(detail.id, item.id, {
          version: detail.version,
          observedOn,
          status: status as DeliveryStatus,
          reason: text === '' ? null : text,
        }),
      success: `${orMissing(item.catalog.programName)} 제공 현황을 저장했습니다.`,
    });
  }

  return (
    <form className="form-stack record-form" onSubmit={handleSubmit} noValidate aria-label={`제공 현황: ${orMissing(item.catalog.programName)}`}>
      {/* 선택 칸이 있어 ‘모든 항목은 필수’ 안내를 두지 않는다. 선택 칸에는 (선택)을 붙인다. */}
      {form.message && <FormMessage tone="error">{form.message}</FormMessage>}
      {form.dialog}
      <DateField
        id={`observed-on-${item.id}`}
        label="확인일"
        hint={linkedOn ? `연계일(${linkedOn})과 같거나 이후 날짜` : undefined}
        min={minDate(linkedOn)}
        value={observedOn}
        onChange={(value) => { setObservedOn(value); form.clear('observedOn'); }}
        error={form.errors.observedOn}
        inputRef={form.bind('observedOn')}
      />
      <RadioGroup
        name={`delivery-status-${item.id}`}
        legend="제공 상태"
        value={status}
        options={DELIVERY_STATUSES.map((value) => ({ value, label: DELIVERY_STATUS_LABEL[value] }))}
        onChange={(value) => { setStatus(value); form.clear('status', 'reason'); }}
        error={form.errors.status}
        firstInputRef={form.bind('status')}
      />
      <TextAreaField
        id={`delivery-reason-${item.id}`}
        label="사유"
        optional={!reasonRequired}
        hint={reasonRequired ? '미개시·이용 거부는 사유가 필요합니다.' : undefined}
        maxLength={REASON_MAX}
        value={reason}
        onChange={(event) => { setReason(event.target.value); form.clear('reason'); }}
        error={form.errors.reason}
        textareaRef={form.bind('reason')}
      />
      {/* 저장하지 않은 이유는 방금 누른 저장 버튼 바로 위에 알린다. */}
      {form.info && <FormMessage tone="info">{form.info}</FormMessage>}
      <div className="form-actions">
        <button type="submit" className="krds-btn xlarge primary" disabled={form.saving}>
          {form.saving ? '저장 중…' : '제공 현황 저장'}
        </button>
      </div>
    </form>
  );
}

type ObservationInput = { status: DeliveryStatus | ''; reason: string };

/**
 * 읍면동 모니터링. 제공 현황 또는 직전 모니터링을 기준으로 새로 확인한 항목을 기록한다.
 * ‘후속 검토 필요’를 고르면 바로 아래에 사유 입력란을 필수로 표시한다(D-02).
 */
export function MonitoringForm({ detail, ...handlers }: Props) {
  const items = detail.plan?.items ?? [];
  const [monitoredOn, setMonitoredOn] = useState('');
  const [method, setMethod] = useState<ContactMethod | ''>('');
  const [condition, setCondition] = useState<Condition | ''>('');
  const [review, setReview] = useState<'no' | 'yes' | ''>('');
  const [reviewReason, setReviewReason] = useState('');
  const [observations, setObservations] = useState<Record<string, ObservationInput>>({});
  const form = useSaveForm(handlers);
  const title = detail.monitoring ? `${detail.monitoring.sequence + 1}차 모니터링` : '최초 모니터링';
  const previous = new Map(detail.monitoring?.observations.map((entry) => [entry.itemId, entry]));
  const lastObserved = minDate(detail.monitoring?.monitoredOn, ...items.map((item) => item.delivery?.observedOn));
  const previousDateLabel = detail.monitoring ? '직전 모니터링 기록일' : '마지막 제공 확인일';
  useUnsavedChanges(
    monitoredOn !== '' || method !== '' || condition !== '' || review !== '' || reviewReason !== '' ||
      Object.values(observations).some((value) => value.status !== ''),
  );

  const observation = (itemId: string) => observations[itemId] ?? { status: '', reason: '' };
  const setObservation = (itemId: string, next: Partial<ObservationInput>) => {
    setObservations((current) => ({ ...current, [itemId]: { ...(current[itemId] ?? { status: '', reason: '' }), ...next } }));
    form.clear(`obs:${itemId}`);
  };

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sent = items
      .filter((item) => observation(item.id).status !== '')
      .map((item) => ({ itemId: item.id, status: observation(item.id).status as DeliveryStatus, reason: observation(item.id).reason.trim() }));
    const errors: Errors = {
      monitoredOn: checkDate(monitoredOn, {
        required: '모니터링 기록일을 입력해 주세요.',
        notBefore: { date: lastObserved, label: previousDateLabel },
      }),
      method: method ? undefined : '확인 방법을 선택해 주세요.',
      condition: condition ? undefined : '상태 변화를 선택해 주세요.',
      reviewNeeded: review ? undefined : '후속 검토 여부를 선택해 주세요.',
      reviewReason:
        review === 'yes' && reviewReason.trim() === '' ? '후속 검토 사유를 입력해 주세요.' : undefined,
    };
    for (const entry of sent) {
      if (REASON_REQUIRED.includes(entry.status) && entry.reason === '') {
        errors[`obs:${entry.itemId}`] = '미개시·이용 거부는 사유를 입력해 주세요.';
      }
    }
    void form.submit({
      errors,
      // 화면 순서대로: 기록일·방법·상태 변화 → 서비스별 확인 → 후속 검토(D-02:67 첫 오류 칸으로 이동)
      order: ['monitoredOn', 'method', 'condition', ...items.map((item) => `obs:${item.id}`), 'reviewNeeded', 'reviewReason'],
      send: () =>
        recordMonitoring(detail.id, {
          version: detail.version,
          monitoredOn,
          method: method as ContactMethod,
          condition: condition as Condition,
          reviewNeeded: review === 'yes',
          reviewReason: review === 'yes' ? reviewReason.trim() : null,
          observations: sent.map((entry) => ({ ...entry, reason: entry.reason === '' ? null : entry.reason })),
        }),
      success: `${title}을 기록했습니다.`,
      confirm: {
        title: `${title}을 기록할까요?`,
        rows: [
          ['기록일', monitoredOn],
          ['확인 방법', method ? CONTACT_METHOD_LABEL[method] : ''],
          ['상태 변화', condition ? CONDITION_LABEL[condition] : ''],
          ['새로 확인한 항목', sent.length ? `${sent.length}개` : (detail.monitoring ? '없음(직전 관찰 유지)' : '없음(기존 제공 현황 유지)')],
          ['후속 검토', review === 'yes' ? `필요 · ${reviewReason.trim()}` : '불필요'],
        ],
        confirmLabel: `${title} 저장`,
        note: '이번 관찰은 새 기록으로 추가됩니다.',
      },
      // 서버의 observations.0.reason은 보낸 배열의 순번이므로 해당 항목 칸으로 바꾼다.
      mapField: (name) => {
        const match = /^observations\.(\d+)/.exec(name);
        const entry = match ? sent[Number(match[1])] : undefined;
        return entry ? `obs:${entry.itemId}` : undefined;
      },
    });
  }

  return (
    <form className="form-stack record-form" onSubmit={handleSubmit} noValidate aria-label={`${title} 기록`}>
      {/* 선택 칸이 있어 ‘모든 항목은 필수’ 안내를 두지 않는다. 선택 칸에는 (선택)을 붙인다. */}
      {form.message && <FormMessage tone="error">{form.message}</FormMessage>}
      {form.dialog}
      <DateField
        id="monitored-on"
        label="모니터링 기록일"
        hint={lastObserved ? `${previousDateLabel}(${lastObserved})과 같거나 이후 날짜` : undefined}
        min={minDate(lastObserved)}
        value={monitoredOn}
        onChange={(value) => { setMonitoredOn(value); form.clear('monitoredOn'); }}
        error={form.errors.monitoredOn}
        inputRef={form.bind('monitoredOn')}
      />
      <RadioGroup
        name="monitoring-method"
        legend="확인 방법"
        value={method}
        options={(['VISIT', 'PHONE'] as const).map((value) => ({ value, label: CONTACT_METHOD_LABEL[value] }))}
        onChange={(value) => { setMethod(value); form.clear('method'); }}
        error={form.errors.method}
        firstInputRef={form.bind('method')}
      />
      <RadioGroup
        name="monitoring-condition"
        legend="상태 변화"
        value={condition}
        options={(['UNCHANGED', 'IMPROVED', 'WORSENED'] as const).map((value) => ({ value, label: CONDITION_LABEL[value] }))}
        onChange={(value) => { setCondition(value); form.clear('condition'); }}
        error={form.errors.condition}
        firstInputRef={form.bind('condition')}
      />

      <div className="form-group">
        <h4 className="sub-title">서비스별 확인</h4>
        <p className="text-subtle">새로 확인한 항목만 선택하세요. 나머지는 아래에 표시된 상태와 사유를 유지합니다.</p>
        <ol className="plan-item-list">
          {items.map((item) => {
            const value = observation(item.id);
            const last = previous.get(item.id);
            const baseline = last ?? item.delivery;
            const needReason = value.status !== '' && REASON_REQUIRED.includes(value.status);
            return (
              <li key={item.id} className="form-stack">
                <div>
                  <p className="plan-item-title">{orMissing(item.catalog.programName)}</p>
                  <p className="text-subtle">
                    {last ? '직전 모니터링' : '기존 제공 현황'} · {baseline ? DELIVERY_STATUS_LABEL[baseline.status] : '기록 전'}
                    {baseline?.reason ? ` · ${baseline.reason}` : ''}
                  </p>
                </div>
                <SelectField
                  id={`observation-${item.id}`}
                  label="모니터링 확인"
                  optional
                  emptyOption={baseline ? `기존 상태 유지 · ${DELIVERY_STATUS_LABEL[baseline.status]}` : '기존 상태 유지'}
                  value={value.status}
                  options={DELIVERY_STATUSES.map((status) => ({ value: status, label: DELIVERY_STATUS_LABEL[status] }))}
                  onChange={(event) => setObservation(item.id, { status: event.target.value as DeliveryStatus | '' })}
                  error={value.status === '' || !needReason ? form.errors[`obs:${item.id}`] : undefined}
                  selectRef={value.status === '' || !needReason ? form.bind(`obs:${item.id}`) : undefined}
                />
                {value.status !== '' && (
                  <TextAreaField
                    id={`observation-reason-${item.id}`}
                    label="확인 사유"
                    optional={!needReason}
                    maxLength={REASON_MAX}
                    value={value.reason}
                    onChange={(event) => setObservation(item.id, { reason: event.target.value })}
                    error={needReason ? form.errors[`obs:${item.id}`] : undefined}
                    textareaRef={needReason ? form.bind(`obs:${item.id}`) : undefined}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <RadioGroup
        name="monitoring-review"
        legend="후속 검토"
        value={review}
        options={[
          { value: 'no' as const, label: '후속 검토 불필요' },
          { value: 'yes' as const, label: '후속 검토 필요' },
        ]}
        onChange={(value) => { setReview(value); form.clear('reviewNeeded', 'reviewReason'); }}
        error={form.errors.reviewNeeded}
        firstInputRef={form.bind('reviewNeeded')}
      />
      {review === 'yes' && (
        <TextAreaField
          id="review-reason"
          label="후속 검토 사유"
          maxLength={REASON_MAX}
          value={reviewReason}
          onChange={(event) => { setReviewReason(event.target.value); form.clear('reviewReason'); }}
          error={form.errors.reviewReason}
          textareaRef={form.bind('reviewReason')}
        />
      )}
      {/* 저장하지 않은 이유는 방금 누른 저장 버튼 바로 위에 알린다. */}
      {form.info && <FormMessage tone="info">{form.info}</FormMessage>}
      <div className="form-actions">
        <button type="submit" className="krds-btn xlarge primary" disabled={form.saving}>
          {form.saving ? '저장 중…' : `${title} 저장`}
        </button>
      </div>
    </form>
  );
}

export function MonitoringReviewForm({ detail, monitoring, ...handlers }: Props & { monitoring: Monitoring }) {
  const [reviewedOn, setReviewedOn] = useState('');
  const [decision, setDecision] = useState<ReviewDecision | ''>('');
  const [reason, setReason] = useState('');
  const form = useSaveForm(handlers);
  const prefix = `monitoring-review-${monitoring.sequence}`;
  useUnsavedChanges(Boolean(reviewedOn || decision || reason));

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void form.submit({
      errors: {
        reviewedOn: checkDate(reviewedOn, {
          required: '검토일을 입력해 주세요.',
          notBefore: { date: monitoring.monitoredOn, label: '모니터링 기록일' },
        }),
        decision: decision ? undefined : '검토 결과를 선택해 주세요.',
        reason: reason.trim() ? undefined : '검토 의견을 입력해 주세요.',
      },
      order: ['reviewedOn', 'decision', 'reason'],
      send: () => recordMonitoringReview(detail.id, monitoring.sequence, {
        version: detail.version, reviewedOn, decision: decision as ReviewDecision, reason: reason.trim(),
      }),
      success: `${monitoring.sequence}차 모니터링의 후속 검토를 저장했습니다.`,
      confirm: {
        title: '후속 검토 결과를 저장할까요?',
        rows: [
          ['검토일', reviewedOn], ['검토 결과', decision ? REVIEW_DECISION_LABEL[decision] : ''],
          ['검토 의견', reason.trim()],
        ],
        confirmLabel: '후속 검토 저장',
      },
    });
  }

  return (
    <form className="form-stack record-form" onSubmit={save} noValidate aria-label={`${monitoring.sequence}차 후속 검토 기록`}>
      {form.message && <FormMessage tone="error">{form.message}</FormMessage>}
      {form.dialog}
      <DateField id={prefix + '-date'} label="검토일" value={reviewedOn} min={minDate(monitoring.monitoredOn)}
        onChange={(value) => { setReviewedOn(value); form.clear('reviewedOn'); }}
        inputRef={form.bind('reviewedOn')} error={form.errors.reviewedOn} />
      <SelectField id={prefix + '-decision'} label="검토 결과" value={decision} emptyOption="선택"
        options={(Object.keys(REVIEW_DECISION_LABEL) as ReviewDecision[]).map(
          (value) => ({ value, label: REVIEW_DECISION_LABEL[value] }),
        )}
        onChange={(event) => { setDecision(event.target.value as ReviewDecision | ''); form.clear('decision'); }}
        selectRef={form.bind('decision')} error={form.errors.decision} />
      <TextAreaField id={prefix + '-reason'} label="검토 의견" value={reason} maxLength={REASON_MAX}
        onChange={(event) => { setReason(event.target.value); form.clear('reason'); }}
        textareaRef={form.bind('reason')} error={form.errors.reason} />
      <div className="form-actions">
        <button type="submit" className="krds-btn large primary" disabled={form.saving}>후속 검토 저장</button>
      </div>
    </form>
  );
}
