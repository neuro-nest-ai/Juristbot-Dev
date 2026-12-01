import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap/dist/js/bootstrap.bundle.min.js';
import 'react-toastify/dist/ReactToastify.css';
import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';
import './App.css';

/* Page styles are loaded up front, in the same order as before, because
   several screens share class names from each other's CSS files. */
import './component/style/dashboard.css';
import './component/sidebar/sidebar.css';
import './component/login/login.css';
import './component/login/otpverify.css';
import './component/forgetpassword/forget.css';
import './component/style/SubscriptionPlans.css';
import './component/pages/ConfirmationModal.css';
import './component/style/userlist.css';
import './component/pages/setting.css';
import './component/pages/QuestionChat.css';
import './component/pages/MyReferrals.css';
import './component/pages/adminChat.css';
import './component/blog/blogupload.css';
import './component/style/marketplace-admin.css';

/* Theme comes last so it wins over the legacy page styles */
import './styles/legacy-dark.css';
import './styles/theme.css';

import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './component/theme/ThemeProvider';
import Sidebar from './component/sidebar/sidebar';
import Login from './component/login/login';
import PrivateRoute from './component/privaterout';

/* Screens are code-split: each one downloads only when it is opened */
const Dashboard = lazy(() => import('./component/pages/Dashboard'));
const Signup = lazy(() => import('./component/login/signup'));
const Emailotp = lazy(() => import('./component/forgetpassword/EmailOtp'));
const Setpassword = lazy(() => import('./component/forgetpassword/Setpassword'));
const SubscriptionPlans = lazy(() => import('./component/pages/Subcribition'));
const Userlist = lazy(() => import('./component/pages/userlist'));
const Drafts = lazy(() => import('./component/pages/drafts'));
const Transaction = lazy(() => import('./component/pages/transaction'));
const Trailsub = lazy(() => import('./component/pages/trailsub'));
const Setting = lazy(() => import('./component/pages/setting'));
const Quesionchat = lazy(() => import('./component/pages/quesionchat'));
const Referrals = lazy(() => import('./component/pages/Referrals'));
const MyReferrals = lazy(() => import('./component/pages/Myreferrls'));
const MyReferralsview = lazy(() => import('./component/pages/Referralsview'));
const Documents = lazy(() => import('./component/pages/documents'));
const Documentsverify = lazy(() => import('./component/pages/documentverify'));
const ChatHistory = lazy(() => import('./component/pages/UserChatHistory'));
const BillingSync = lazy(() => import('./component/pages/BillingSync'));
const Playbook = lazy(() => import('./component/pages/playbook/playbookindex'));
const PlaybooksToApprove = lazy(() => import('./component/pages/playbook/playbookapprove'));
const LegalTerms = lazy(() => import('./component/pages/playbook/legalterms')); 
const Advocatereview = lazy(() => import('./component/pages/playbook/advocatereview'));
const Blogupload = lazy(() => import('./component/blog/blogupload'));
const MarketplaceAdmin = lazy(() => import('./component/pages/MarketplaceAdmin'));
const PageLoader = () => (
  <div className="page-loader" role="status" aria-live="polite">
    <span className="page-loader-dot" />
    <span className="page-loader-dot" />
    <span className="page-loader-dot" />
    <span className="visually-hidden">Loading…</span>
  </div>
);

const readCollapsed = () => {
  try {
    return localStorage.getItem('jb-sidebar') === 'rail';
  } catch (e) {
    return false;
  }
};

function MainLayout() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem('jb-sidebar', c ? 'full' : 'rail'); } catch (e) { /* ignore */ }
      return !c;
    });
  };

  return (
    <div className={`app-shell ${collapsed ? 'is-collapsed' : ''}`}>
      <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} />
      <main className="content" id="main-content">
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/dashboard" element={<PrivateRoute element={Dashboard} />} />
            <Route path="/Subscribtion" element={<PrivateRoute element={SubscriptionPlans} />} />
            <Route path="/drafts" element={<PrivateRoute element={Drafts} />} />
            <Route path="/user-list" element={<PrivateRoute element={Userlist} />} />
            <Route path="/transaction" element={<PrivateRoute element={Transaction} />} />
            <Route path="/trail-subscribtion" element={<PrivateRoute element={Trailsub} />} />
            <Route path="/setting" element={<PrivateRoute element={Setting} />} />
            <Route path="/quessionchat" element={<PrivateRoute element={Quesionchat} />} />
            <Route path="/referrals" element={<PrivateRoute element={Referrals} />} />
            <Route path="/referralsview" element={<PrivateRoute element={MyReferralsview} />} />
            <Route path="/myreferrals" element={<PrivateRoute element={MyReferrals} />} />
            <Route path="/documents" element={<PrivateRoute element={Documents} />} />
            <Route path="/documentsverify" element={<PrivateRoute element={Documentsverify} />} />
            <Route path="/chathistorylist" element={<PrivateRoute element={ChatHistory} />} />
            <Route path="/commonhistory" element={<ChatHistory />} />
            <Route path="/billing-sync" element={<PrivateRoute element={BillingSync} />} />
            <Route path="/playbook" element={<PrivateRoute element={Playbook} />} />
            <Route path="/playbooks-to-approve" element={<PrivateRoute element={PlaybooksToApprove} />} />
            <Route path="/legal-terms" element={<PrivateRoute element={LegalTerms} />} />
            <Route path="/advocatereview" element={<PrivateRoute element={Advocatereview} />} />
            <Route path="/blogupload" element={<PrivateRoute element={Blogupload} />} />
            <Route path="/marketplace-admin" element={<PrivateRoute element={MarketplaceAdmin} />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Login />} />
            <Route path="*" element={<MainLayout />} />
            <Route path="/Sendmailotp" element={<Emailotp />} />
            <Route path="/Setpassword" element={<Setpassword />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
