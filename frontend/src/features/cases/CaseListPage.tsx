import { useState } from 'react';
import { listCases } from '../../api/cases';
import { STATUS_LABEL, STATUS_ORDER } from '../../api/labels';
import type { CaseStatus } from '../../api/types';
import { useAccount } from '../../auth/AuthContext';
import { EmptyBlock, ErrorBlock, LoadingBlock, StatusBadge } from '../../components/Feedback';
import { StaffSearch } from '../../components/StaffSearch';
import { Pagination } from '../../components/Pagination';
import { useApiData } from '../../hooks/useApiData';
import { PageHead } from '../../layout/PageHead';
import { Link, navigate } from '../../router';

const PAGE_SIZE = 20;

/** UI-02 신청 목록. 관할 내 신청을 접수일 최신순으로 보여준다. */
export function CaseListPage() {
  const account = useAccount();
  const [filter, setFilter] = useState<{ q: string; status: CaseStatus | '' }>({ q: '', status: '' });
  const { status, q } = filter;
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApiData(
    (signal) => listCases({ ...filter, page, pageSize: PAGE_SIZE }, signal),
    [filter, page],
  );

  return (
    <div className="inner page">
      <PageHead
        title="신청 목록"
        actions={
          account.role === 'TOWN' && (
            <Link to="/cases/new" className="krds-btn medium primary">
              새 접수
            </Link>
          )
        }
      />

      <StaffSearch<CaseStatus> id="case" value={filter}
        options={STATUS_ORDER.map((value) => ({ value, label: STATUS_LABEL[value] }))}
        onSearch={(next) => { setFilter(next); setPage(1); }} />

      <section className="page-section" aria-labelledby="case-list-title">
        <h2 id="case-list-title" className="sr-only">
          신청 건
        </h2>
        {/* KRDS 신청목록 패턴: 결과 수는 조건 영역 밖, 목록 바로 위에 둔다. */}
        {data && !loading && !error && (
          <p className="result-summary" role="status">
            {status ? `진행 상태 ‘${STATUS_LABEL[status]}’ · ` : ''}총 <strong className="result-count">{data.total}</strong>건
          </p>
        )}
        {loading && <LoadingBlock label="신청 목록을 불러오는 중입니다." />}
        {error && <ErrorBlock message={error.message} onRetry={reload} />}
        {data && !loading && !error && data.items.length === 0 && (
          <EmptyBlock message={status || q ? '조건에 맞는 신청이 없습니다.' : '관할에 접수된 신청이 없습니다.'}>
            {!q && !status && account.role === 'TOWN' && (
              <Link to="/cases/new" className="krds-btn medium secondary">새 접수</Link>
            )}
          </EmptyBlock>
        )}
        {data && !loading && !error && data.items.length > 0 && (
          <>
            <div className="krds-table-wrap mob-scroll">
              <table className="tbl col data">
                <caption>관할 신청 목록. 접수번호, {'가상 대상자'}, 접수일, 진행 상태로 구성되어 있습니다.</caption>
                <thead>
                  <tr>
                    <th scope="col">접수번호</th>
                    <th scope="col">가상 대상자</th>
                    <th scope="col">접수일</th>
                    <th scope="col">진행 상태</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id} className="row-link" onClick={() => navigate(`/cases/${item.id}`)}>
                      <th scope="row">
                        <Link to={`/cases/${item.id}`} onClick={(event) => event.stopPropagation()}>
                          {item.receiptNumber}
                        </Link>
                      </th>
                      <td>{item.beneficiaryName}</td>
                      <td>{item.receivedOn}</td>
                      <td>
                        <StatusBadge status={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} label="신청 목록" />
          </>
        )}
      </section>
    </div>
  );
}
