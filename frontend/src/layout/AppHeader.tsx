import { useEffect, useRef, type ReactNode } from 'react';
import { MOCK_API_ENABLED } from '../api/mockFlag';
import { Link } from '../router';
import { DEMO_NOTICE } from '../siteConfig';
import { SiteUtility } from './SiteUtility';

/**
 * 공통 상단(KRDS krds-header). 로그인 전후 모든 화면에 같은 위치로 둔다.
 * 공개 화면은 역할별 로그인 링크를, 업무 화면은 계정과 메뉴를 전달한다.
 */
export function AppHeader({ logoTo, account, menu }: { logoTo: string; account?: ReactNode; menu?: ReactNode }) {
  const headerRef = useRef<HTMLElement>(null);

  // KRDS 상단은 화면을 내려도 위에 붙어 있다(position: sticky). 따라다니는 상자·목차 이동이 상단 밑으로 가려지지 않게
  // 실제 높이를 --app-header-height로 알린다. 글자 크기 설정·줄바꿈으로 높이가 바뀌어 고정값으로 둘 수 없다(11/16).
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--app-header-height', `${Math.round(header.getBoundingClientRect().height)}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div id="krds-skip-link">
        <a href="#main">본문 바로가기</a>
      </div>
      <header id="krds-header" ref={headerRef}>
        <div className="demo-banner">
          <p className="inner"><strong>돌봄e음 시연</strong> <span>{DEMO_NOTICE}</span></p>
        </div>
        <div className="header-in">
          <div className="header-container">
            <div className="inner">
              <SiteUtility />
              <div className="header-branding">
                <div className="logo app-logo">
                  <Link to={logoTo}>돌봄e음</Link>
                </div>
                {MOCK_API_ENABLED && <span className="krds-badge bg-light-warning">목업 모드</span>}
                {account}
              </div>
            </div>
          </div>
          {menu}
        </div>
      </header>
    </>
  );
}
