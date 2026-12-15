import { useState } from 'react';
import { SelectField } from './FormFields';
import { TextField } from './TextField';

type Filter<T extends string> = { q: string; status: T | '' };

export function StaffSearch<T extends string>({ id, options, value, onSearch }: {
  id: 'case' | 'intake';
  options: { value: T; label: string }[];
  value: Filter<T>;
  onSearch: (filter: Filter<T>) => void;
}) {
  const [draft, setDraft] = useState(value);
  const label = id === 'case' ? '접수번호 또는 대상자명' : '신청번호 또는 대상자명';

  return (
    <form role="search" aria-label={label} className="search-panel filter-row" onSubmit={(event) => {
      event.preventDefault();
      onSearch({ ...draft, q: draft.q.trim() });
    }}>
      <TextField id={id + '-query'} type="search" fieldSize="medium" label={label}
        value={draft.q} maxLength={80} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
      <SelectField id={id + '-status'} label="진행 상태" fieldSize="medium" emptyOption="전체"
        options={options} value={draft.status}
        onChange={(event) => setDraft({ ...draft, status: event.target.value as T | '' })} />
      <button type="submit" className="krds-btn medium secondary">조회</button>
      <button type="button" className="krds-btn medium tertiary" onClick={() => {
        const empty = { q: '', status: '' as const };
        setDraft(empty);
        onSearch(empty);
      }}>조건 초기화</button>
    </form>
  );
}
