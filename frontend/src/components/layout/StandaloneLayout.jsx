import { Outlet } from 'react-router-dom';
import Footer from './Footer.jsx';

function StandaloneLayout() {
  return (
    <div className="standalone-layout">
      <div className="standalone-main">
        <Outlet />
      </div>
      <Footer />
    </div>
  );
}

export default StandaloneLayout;
