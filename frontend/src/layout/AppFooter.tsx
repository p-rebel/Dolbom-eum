import { Link } from '../router';
import { DEMO_NOTICE } from '../siteConfig';

export function AppFooter() {
  return (
    <footer id="krds-footer" className="app-footer">
      <div className="inner">
        <div className="f-cnt">
          <div className="f-info">
            <p className="app-footer-name">돌봄e음 · 청년공공AX서포터즈 시연</p>
            <p className="info-addr">{DEMO_NOTICE}</p>
          </div>
        </div>
        <div className="f-btm">
          <div className="f-btm-text">
            <div className="f-menu">
              <Link to="/login/staff">담당자 시연 로그인</Link>
            </div>
            <p className="f-copy">© 2026 돌봄e음 팀</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
