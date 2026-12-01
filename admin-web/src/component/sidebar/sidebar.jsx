import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  LuLayoutDashboard,
  LuCrown,
  LuRocket,
  LuUsers,
  LuReceiptText,
  LuWallet,
  LuMessageCircleQuestion,
  LuShare2,
  LuFileText,
  LuFileCheck,
  LuHandHeart,
  LuHistory,
  LuLogOut,
  LuMoon,
  LuSun,
  LuMenu,
  LuX,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuCoins,
    LuBookOpen,
  LuClipboardCheck,
  LuScale,
} from "react-icons/lu";
import juristbotwhite from '../../assets/jbw.png';
import juristbotblack from '../../assets/jbb.png';
import logoIcon from '../../assets/logo-law.png';
import { useTheme } from "../theme/ThemeProvider";
import "./sidebar.css";

const NAV_GROUPS = [
  {
    title: "Overview",
    items: [{ key: "dashboard", to: "/dashboard", label: "Dashboard", icon: LuLayoutDashboard },
       { key: "subscription", to: "/Subscribtion", label: "Subscription", icon: LuCrown },
      { key: "trail-subscribtion", to: "/trail-subscribtion", label: "Trial plans", icon: LuRocket },
      { key: "drafts", to: "/drafts", label: "Draft pricing", icon: LuReceiptText },
      { key: "transaction", to: "/transaction", label: "Transactions", icon: LuWallet },
      { key: "billing-sync", to: "/billing-sync", label: "Billing sync", icon: LuCoins },
      { key: "playbook", to: "/playbook", label: "Playbooks", icon: LuBookOpen  },
      { key: "playbooks-to-approve", to: "/playbooks-to-approve", label: "Playbooks to approve", icon: LuClipboardCheck },
      { key: "legal-terms", to: "/legal-terms", label: "Legal terms", icon: LuScale  },
       { key: "advocatereview", to: "/advocatereview", label: "Advocate review", icon: LuClipboardCheck  },
       { key: "marketplace-admin", to: "/marketplace-admin", label: "Marketplace admin", icon: LuScale, children: [
         { key: "marketplace-overview", view: "overview", label: "Overview" },
         { key: "marketplace-review", view: "review", label: "Advocate review" },
         { key: "marketplace-posts", view: "posts", label: "Draft posts" },
         { key: "marketplace-workers", view: "workers", label: "Workers" },
         { key: "marketplace-transactions", view: "transactions", label: "Transactions" },
       ] },
      { key: "blogupload", to: "/blogupload", label: "Blog Upload", icon: LuFileText  },
  ]},
  {
    title: "People",
    items: [
      { key: "user-list", to: "/user-list", label: "User list", icon: LuUsers },
      { key: "referrals", to: "/referrals", label: "Referrals", icon: LuShare2 },
      { key: "myreferrals", to: "/myreferrals", label: "My referrals", icon: LuHandHeart },
    ],
  },
  {
    title: "Content",
    items: [
      { key: "documents", to: "/documents", label: "Documents", icon: LuFileText },
      { key: "documentsverify", to: "/documentsverify", label: "Verify documents", icon: LuFileCheck },
      { key: "quessionchat", to: "/quessionchat", label: "Q&A", icon: LuMessageCircleQuestion },
      { key: "chathistorylist", to: "/chathistorylist", label: "Chat history", icon: LuHistory },
      // { key: "setting", to: "/setting", label: "Feedback", icon: LuMessageSquareHeart },
    ],
  },
];

const safeGet = (key) => {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
};

const Sidebar = ({ collapsed = false, onToggleCollapse = () => {} }) => {
  const [open, setOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const cancelRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();

  const allowedScreens = useMemo(() => {
    try {
      const raw = safeGet("screens");
      return raw ? JSON.parse(raw).map((s) => String(s).toLowerCase()) : [];
    } catch (e) {
      return [];
    }
  }, []);

  const username = safeGet("username") || "Admin";
  const role = safeGet("role") || "Administrator";
  const initials = username
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => allowedScreens.includes(i.key)),
  })).filter((g) => g.items.length > 0);

  // Top bar shows the section the page belongs to; each page keeps its own title
  const currentGroup =
    NAV_GROUPS.find((g) => g.items.some((i) => location.pathname.toLowerCase() === i.to.toLowerCase())) ||
    (location.pathname === "/commonhistory"
      ? { title: "Content" }
      : location.pathname.toLowerCase() === "/referralsview"
      ? { title: "People" }
      : null);

  // close the mobile drawer whenever the route changes
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Esc closes the drawer; lock page scroll while it is open
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  // logout confirmation: focus "Cancel", close on Esc
  useEffect(() => {
    if (!confirmLogout) return undefined;
    cancelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && setConfirmLogout(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmLogout]);

  const handleLogout = () => {
    setConfirmLogout(false);
    ["userId", "username", "role", "screens", "referral_code", "authToken"].forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch (e) {
        /* ignore */
      }
    });
    navigate("/");
  };


  return (
    <>
      {/* ---------- Top bar ---------- */}
      <header className="jb-topbar">
        <button
          type="button"
          className="jb-icon-btn jb-menu-btn"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
        >
          <LuMenu />
        </button>

        <Link to={groups[0]?.items[0]?.to || "/dashboard"} className="jb-topbar-logo" aria-label="Juristbot home">
          <img src={theme === "dark" ? juristbotwhite : juristbotblack} alt="Juristbot" className="jb-topbar-wordmark" />
        </Link>

        <div className="jb-topbar-title">
          <p className="jb-topbar-section">{currentGroup?.title || "Juristbot admin"}</p>
        </div>

        <div className="jb-topbar-actions">
          <button
            type="button"
            className="jb-theme-switch"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            <span className={`jb-theme-knob ${theme === "dark" ? "is-dark" : ""}`}>
              {theme === "dark" ? <LuMoon /> : <LuSun />}
            </span>
          </button>

        </div>
      </header>

      {/* ---------- Drawer backdrop (mobile / tablet) ---------- */}
      <div className={`jb-backdrop ${open ? "is-open" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />

      {/* ---------- Sidebar ---------- */}
      <aside
        className={`jb-sidebar ${open ? "is-open" : ""} ${collapsed ? "is-rail" : ""}`}
        aria-label="Main navigation"
      >
        <div className="jb-brand">
          <img src={juristbotwhite} alt="Juristbot" className="jb-brand-wordmark" />
          <img src={logoIcon} alt="Juristbot" className="jb-brand-icon" />
          <button
            type="button"
            className="jb-icon-btn jb-close-btn"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <LuX />
          </button>
        </div>

        <nav className="jb-nav">
          {groups.map((group) => (
            <div className="jb-nav-group" key={group.title}>
              <p className="jb-nav-title">{group.title}</p>
              <ul>
                {group.items.map(({ key, to, label, icon: Icon, children }) => {
                  const active = location.pathname.toLowerCase() === to.toLowerCase();
                  return (
                    <li key={key} className={children && active ? "jb-nav-parent" : undefined}>
                      <Link
                        to={to}
                        className={`jb-nav-link ${active ? "is-active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        title={collapsed ? label : undefined}
                      >
                        <Icon className="jb-nav-icon" aria-hidden="true" />
                        <span className="jb-nav-label">{label}</span>
                      </Link>
                      {children && active && <ul className="jb-nav-children">{children.map((child) => {
                        const childActive = new URLSearchParams(location.search).get("view") === child.view || (!location.search && child.view === "overview");
                        return <li key={child.key}><Link to={`${to}?view=${child.view}`} className={`jb-nav-child-link ${childActive ? "is-active" : ""}`}>{child.label}</Link></li>;
                      })}</ul>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {groups.length === 0 && (
            <p className="jb-nav-empty">No screens are assigned to your role yet. Ask a super admin to grant access.</p>
          )}
        </nav>

        <div className="jb-sidebar-foot">
          <button
            type="button"
            className="jb-nav-link jb-collapse-btn"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <LuPanelLeftOpen className="jb-nav-icon" /> : <LuPanelLeftClose className="jb-nav-icon" />}
            <span className="jb-nav-label">Collapse</span>
          </button>

          <div className="jb-profile">
            <span className="jb-avatar jb-avatar-lg">{initials}</span>
            <span className="jb-profile-meta">
              <strong>{username}</strong>
              <small>{role}</small>
            </span>
            <button type="button" className="jb-logout" onClick={() => setConfirmLogout(true)} aria-label="Log out" title="Log out">
              <LuLogOut />
            </button>
          </div>
        </div>
      </aside>

      {/* ---------- Logout confirmation ---------- */}
      {confirmLogout &&
        createPortal(
          <div className="jb-confirm-backdrop" onMouseDown={() => setConfirmLogout(false)}>
            <div
              className="jb-confirm"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="jb-confirm-title"
              aria-describedby="jb-confirm-desc"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <span className="jb-confirm-icon" aria-hidden="true">
                <LuLogOut />
              </span>
              <h2 id="jb-confirm-title" className="jb-confirm-title">
                Log out of Juristbot?
              </h2>
              <p id="jb-confirm-desc" className="jb-confirm-text">
                You'll need to sign in again to get back to the admin panel.
              </p>
              <div className="jb-confirm-actions">
                <button
                  type="button"
                  ref={cancelRef}
                  className="jb-confirm-btn jb-confirm-btn--ghost"
                  onClick={() => setConfirmLogout(false)}
                >
                  Cancel
                </button>
                <button type="button" className="jb-confirm-btn jb-confirm-btn--danger" onClick={handleLogout}>
                  Log out
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default Sidebar;
