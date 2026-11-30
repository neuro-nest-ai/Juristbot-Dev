import React, { useState, useEffect, useRef, useCallback } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faPenToSquare, faTrash, faSun, faMoon, faClockRotateLeft, faBarsStaggered,
  faMagnifyingGlass, faXmark, faComment,
  faUser, faGraduationCap, faCreditCard,
  faWandMagicSparkles, faFolderOpen, faRightFromBracket, faChevronRight,
  faScaleBalanced, faCalendarDays, faArrowsRotate, faShieldHalved,
  faStore, faBookOpen, faChevronDown, faCircleCheck, faBriefcase, faLock, faBell,
  faFileSignature, faListUl
} from "@fortawesome/free-solid-svg-icons";
import "./navbar.css";
import { Link, useNavigate, useLocation } from "react-router-dom";
import axios from "axios";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import config from "../config/config";
import axiosInstance from "../config/apiconfig";
import { useAuth } from "../AuthContext";
import { usePlanData } from "../../hooks/usePlanData";
import dpdpData from "./dpdpData";
import logo from '../Assets/logojuristbot.svg'


const HISTORY_PAGE_SIZE = 20;
const SEARCH_FETCH_LIMIT = 200;
const HISTORY_REFRESH_MAX = 100; // server caps limit at 100

// Draft review badge — History list-la mattum (flag: /history/commonhistory → data[].flag)
function ReviewBadge({ flag }) {
  if (!flag) return null;
  const tip = flag.count > 1 ? `${flag.label} · ${flag.count} drafts` : flag.label;
  return (
    <span
      className={`review-badge review-${flag.status}`}
      title={tip}
      aria-label={flag.unseen ? `${tip} (new update)` : tip}
    >
      {flag.unseen && <span className="review-dot" />}
      {flag.short}
    </span>
  );
}

// ── eCourts sidebar links (shown when the URL starts with /ecourt) ──────────
const ECOURT_LINKS = [
  { to: "/ecourt", label: "eCourts Home", icon: faScaleBalanced, exact: true },
  { to: "/ecourt/search", label: "Case Search", icon: faMagnifyingGlass },
  { to: "/ecourt/causelist", label: "Cause List", icon: faCalendarDays },
  { to: "/ecourt/refresh", label: "Bulk Refresh", icon: faArrowsRotate },
  { to: "/ecourt/legal-check", label: "Legal Check", icon: faShieldHalved },
  { to: "/ecourt/my-cases", label: "My Cases", icon: faBriefcase },
];

// ── Marketplace sidebar links (shown when the URL starts with /marketplace) ─
const MARKETPLACE_LINKS = [
  { key: "marketplace", to: "/marketplace?view=home", label: "Marketplace", icon: faStore },
  { key: "requirement", to: "/marketplace?view=requirement", label: "Need A Legal Draft", icon: faFileSignature },
  { key: "posts", to: "/marketplace?view=posts", label: "My Posts", icon: faListUl },
];

// ── Citations sidebar links (shown when the URL starts with /citations) ─────
const CITATION_LINKS = [
  { key: "search", to: "/citations", label: "Search Judgments", icon: faMagnifyingGlass },
  { key: "verify", to: "/citations?mode=verify", label: "Verify Citation", icon: faCircleCheck },
];

const underPath = (pathname, root) => pathname === root || pathname.startsWith(`${root}/`);

function Navbar() {
  const { user } = useAuth();
  const [visible, setVisible] = useState(false);
  const { planData, planLoading } = usePlanData();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scenarios, setScenarios] = useState([]);
  const is_course_active = planData?.user_active?.is_course_active;
  const username = user?.username || "Guest";
  const Role = user?.role || "Guest";
  const navigate = useNavigate();
  const location = useLocation();
  const menuRef = useRef();
  const navref = useRef();
  const oldchat = user?.oldchat;

  const [theme, setTheme] = useState(() => localStorage.getItem("app-theme") || "dark");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("app-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const handleLogoutClick = () => setMenuOpen(!menuOpen);

  const handleClickOutside = (event) => {
    if (menuRef.current && !menuRef.current.contains(event.target)) {
      setMenuOpen(false);
    }
    // Hamburger click-a "outside" nu edukka koodaadhu — illa na close aagi udane thirumba open aagum
    if (event.target.closest?.(".mobile-nav-btn")) return;
    if (navref.current && !navref.current.contains(event.target)) {
      setVisible(false);
    }
  };

  useEffect(() => {
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const [deleteModal, setDeleteModal] = useState({ open: false, id: null });

  const openDeleteModal = (id) => setDeleteModal({ open: true, id });
  const closeDeleteModal = () => setDeleteModal({ open: false, id: null });

  const confirmDelete = () => {
    if (deleteModal.id) {
      deletescnario(deleteModal.id);
    }
    closeDeleteModal();
  };

  // ── History pagination (server-side limit/skip) ───────────────────────────
  const [scenariosLoading, setScenariosLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [historySkip, setHistorySkip] = useState(0);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);

  // Bell: unseen advocate decisions across ALL chats (not just loaded pages)
  const [reviewBell, setReviewBell] = useState({ unseen_chats: 0, first_unseen_session_id: null });

  // Ippo ethana chat load aagirukku → silent refresh same count-a thirumba edukkum ("View more" pages pogaadhu)
  const loadedCountRef = useRef(0);
  useEffect(() => {
    loadedCountRef.current = scenarios.length;
  }, [scenarios.length]);

  // silent = background refresh (skeleton kaatadhu) — seen call apram / tab focus-la
  const fetchScenarios = useCallback(async (skip = 0, append = false, opts = {}) => {
    const { silent = false, limit = HISTORY_PAGE_SIZE } = opts;
    const id = user?.id;
    if (!id) {
      setScenariosLoading(false);
      return;
    }

    if (append) {
      setLoadingMore(true);
    } else if (!silent) {
      setScenariosLoading(true);
    }

    try {
      const response = await axiosInstance.get(
        `/history/commonhistory/${id}?limit=${limit}&skip=${skip}`
      );
      const payload = response.data;
      const data = Array.isArray(payload) ? payload : payload?.data || [];
      const hasMore = Array.isArray(payload) ? false : !!payload?.hasMore;

      setScenarios((prev) => {
        if (append) return [...prev, ...data];
        // Typing animation running-aa irundha andha item-a vidaadha
        const typing = prev.filter((s) => s.isNew && !data.some((d) => d.session_id === s.session_id));
        return [...typing, ...data];
      });
      setHasMoreHistory(hasMore);
      setHistorySkip(skip + data.length);

      if (!Array.isArray(payload)) {
        setReviewBell({
          unseen_chats: payload?.unseen_chats || 0,
          first_unseen_session_id: payload?.first_unseen_session_id || null,
        });
      }
    } catch (err) {
      if (err.response && err.response.status === 404) {
        console.log("Scenarios not found for this user");
        if (!append) {
          setScenarios([]);
        }
        setHasMoreHistory(false);
      }
    } finally {
      setScenariosLoading(false);
      setLoadingMore(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchScenarios(0, false);
  }, [fetchScenarios]);

  // Badge / dot update panna: load aana ella chat-um refetch (skeleton illama)
  const refreshHistory = useCallback(() => {
    const limit = Math.min(Math.max(loadedCountRef.current, HISTORY_PAGE_SIZE), HISTORY_REFRESH_MAX);
    fetchScenarios(0, false, { silent: true, limit });
  }, [fetchScenarios]);

  // Chat page "seen" call apram: window.dispatchEvent(new Event("reviews:changed"))
  // Tab-ku thirumba vandha (advocate andha neram approve pannirukalaam) → refresh
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshHistory();
    };
    window.addEventListener("reviews:changed", refreshHistory);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("reviews:changed", refreshHistory);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshHistory]);

  const handleViewMoreHistory = () => {
    if (loadingMore) return;
    fetchScenarios(historySkip, true);
  };

  // ── New chat title-a letter-by-letter type panna ──
  useEffect(() => {
    const handleScenarioCreated = (e) => {
      const { session_id, title } = e.detail || {};
      if (!session_id) return;

      const fullTitle = title || "New chat";

      // Empty title-oda item-a top la add pannu
      setScenarios((prev) => {
        if (prev.some((s) => s.session_id === session_id)) return prev;
        return [{ session_id, title: "", isNew: true }, ...prev];
      });

      let i = 0;
      const typeSpeed = 45;
      const typer = setInterval(() => {
        i += 1;
        const partial = fullTitle.slice(0, i);
        setScenarios((prev) =>
          prev.map((s) =>
            s.session_id === session_id ? { ...s, title: partial } : s
          )
        );
        if (i >= fullTitle.length) {
          clearInterval(typer);
          setScenarios((prev) =>
            prev.map((s) =>
              s.session_id === session_id ? { ...s, isNew: false } : s
            )
          );
        }
      }, typeSpeed);
    };

    window.addEventListener("scenario:created", handleScenarioCreated);
    return () => window.removeEventListener("scenario:created", handleScenarioCreated);
  }, []);

  const deleteHistory = async (id, endpoint) => {
    try {
      const response = await axiosInstance.delete(`/history/${endpoint}/${id}`);
      if (response.status === 200) {
        setScenarios((prev) => prev.filter((s) => s.session_id !== id));
        setSearchList((prev) => prev.filter((s) => s.session_id !== id));
        fetchScenarios(0, false);
        if (location.pathname === `/C/${id}`) {
          navigate("/chat");
        }
      }
    } catch (err) {
      console.error("Error deleting history:", err);
      toast.error("An error occurred while deleting the history");
    }
  };

  const deletescnario = (id) => deleteHistory(id, "commonhistorydelete");

  const handleLogout = async () => {
    try {
      const id = user?.id;
      if (id) {
        await axios.post(`${config.apiBaseUrl}/auth/logout`, { id });
      }
      localStorage.clear();
      window.location.href = "/login";
    } catch (error) {
      console.error("Error during logout:", error.message);
      alert("Failed to logout. Please try again.");
    }
  };

  const generateUUID = () => {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0,
        v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  };

  const startScenarioChat = () => {
    const newId = generateUUID();
    localStorage.setItem("session_id", newId);
    setVisible(false);
    navigate("/chat", { state: { newChat: true, ts: Date.now() } });
  };

  // ── History search popup ──────────────────────────────────────────────────
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchList, setSearchList] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef(null);
  const searchListRef = useRef(null);

  const openSearch = async () => {
    setVisible(false);
    setSearchOpen(true);
    setSearchTerm("");
    setActiveIndex(0);
    setSearchList(scenarios); // already load aana list-a udane kaattu

    const id = user?.id;
    if (!id) return;

    setSearchLoading(true);
    try {
      const res = await axiosInstance.get(
        `/history/commonhistory/${id}?limit=${SEARCH_FETCH_LIMIT}&skip=0`
      );
      const payload = res.data;
      const data = Array.isArray(payload) ? payload : payload?.data || [];
      setSearchList(data);
    } catch (err) {
      console.log("Search history fetch failed");
    } finally {
      setSearchLoading(false);
    }
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchTerm("");
    setActiveIndex(0);
  };

  const filteredSearch = searchList.filter((s) =>
    (s.title || "").toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  const goToChat = (session_id) => {
    closeSearch();
    setVisible(false);
    navigate(`/C/${session_id}`);
  };

  // Esc close + auto focus
  useEffect(() => {
    if (!searchOpen) return;

    const onKey = (e) => {
      if (e.key === "Escape") closeSearch();
    };
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => searchInputRef.current?.focus(), 50);

    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
  }, [searchOpen]);

  // Keyboard-la move panna active item-a scroll pannu
  useEffect(() => {
    if (!searchOpen || !searchListRef.current) return;
    const el = searchListRef.current.querySelector(".chat-search-item.active");
    if (el) el.scrollIntoView({ block: "nearest" });
  }, [activeIndex, searchOpen]);

  const handleSearchKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filteredSearch.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = filteredSearch[activeIndex];
      if (item) goToChat(item.session_id);
    }
  };
  // ──────────────────────────────────────────────────────────────────────────

  const isProfessional = Role === "lawyer" || Role === "Advocate";

  const hasMembership = planData?.user_active?.membership === 1;

  const profilePath = planLoading
    ? null
    : hasMembership && isProfessional
      ? "/listingprofile"
      : "/profile";

  // ── Unified sidebar ──
  const onEcourtPage = underPath(location.pathname, "/ecourt");
  const [ecourtOpen, setEcourtOpen] = useState(true);

  // e-Courts click: eCourts page-la irundha list open/close; vera page-la irundha /ecourt ku pogum
  const handleEcourtClick = () => {
    if (onEcourtPage) {
      setEcourtOpen((o) => !o);
    } else {
      // sidebar open-aave irukkattum → mobile-la sub-links theriyum
      setEcourtOpen(true);
      navigate("/ecourt");
    }
  };

  const isEcourtLinkActive = (link) => {
    if (link.exact) return location.pathname === link.to || location.pathname === `${link.to}/`;
    if (link.to === "/ecourt/search") {
      // case detail / order pages are reached from search → keep "Case Search" highlighted
      return location.pathname.startsWith("/ecourt/search") || location.pathname.startsWith("/ecourt/case/");
    }
    return location.pathname.startsWith(link.to);
  };

  // Marketplace: same open/close behaviour as e-Courts
  const onMarketplacePage = underPath(location.pathname, "/marketplace");
  const [marketOpen, setMarketOpen] = useState(true);
  // Marketplace page ?view=... -a /marketplace/requirement, /marketplace/posts mathiri path-ku replace pannum
  // → path-um query-um rendum paathu active link decide pannrom
  const marketViewParam = new URLSearchParams(location.search).get("view");
  const marketPath = location.pathname.toLowerCase();
  const marketView = underPath(marketPath, "/marketplace/requirement")
    ? "requirement"
    : underPath(marketPath, "/marketplace/posts") || underPath(marketPath, "/marketplace/wallet")
      ? "posts"
      : ["requirement", "posts"].includes(marketViewParam)
        ? marketViewParam
        : "marketplace";

  const handleMarketplaceClick = () => {
    if (onMarketplacePage) {
      setMarketOpen((o) => !o);
    } else {
      // sidebar open-aave irukkattum → mobile-la sub-links theriyum
      setMarketOpen(true);
      navigate("/marketplace?view=home");
    }
  };

  // Matha /marketplace/... pages (workspace, quotes, notifications...) → "Marketplace" highlighted
  const isMarketLinkActive = (link) => onMarketplacePage && link.key === marketView;

  // Citations: same open/close behaviour as e-Courts
  const onCitationsPage = underPath(location.pathname, "/citations");
  const [citeOpen, setCiteOpen] = useState(true);
  const citeMode = new URLSearchParams(location.search).get("mode") === "verify" ? "verify" : "search";

  const handleCitationsClick = () => {
    if (onCitationsPage) {
      setCiteOpen((o) => !o);
    } else {
      // sidebar open-aave irukkattum → mobile-la sub-links theriyum
      setCiteOpen(true);
      navigate("/citations");
    }
  };

  // Judgment pages (/citations/doc/...) are opened from search → keep "Search Judgments" highlighted
  const isCitationLinkActive = (link) => onCitationsPage && link.key === citeMode;

  // ── DPDP (collapsible section) + History (collapsible section) ─────────────
  const [dpdpOpen, setDpdpOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [selectedSector, setSelectedSector] = useState(null);

  const handleSectorClick = (sectorKey) => {
    setSelectedSector(sectorKey);
  };

  const handleBackToSectors = () => { setSelectedSector(null); };


  const handleDocClick = (sectorKey, docName) => {
    const sector = dpdpData[sectorKey];
    const prompt = `Draft a DPDP Act compliant "${docName}" for the ${sector.label} sector.`;

    const newId = generateUUID();
    localStorage.setItem("session_id", newId);
    setVisible(false);
    navigate("/chat", { state: { dpdpPrompt: prompt, ts: Date.now() } });
  };
  // ────────────────────────────────────────────────────────────────────────────

  const formatHistoryDate = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d)) return "";

    const now = new Date();
    const diffMs = now - d;

    if (diffMs < 60 * 60 * 1000) return "Past hour";

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayDiff = Math.round((startOfToday - startOfDate) / 86400000);

    if (dayDiff <= 0) return "Today";
    if (dayDiff === 1) return "Yesterday";
    if (dayDiff < 7) return `${dayDiff} days ago`;
    if (dayDiff < 30) return `${Math.floor(dayDiff / 7)} weeks ago`;

    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };

  return (
    <>
      <ToastContainer />
      <div className="top-nav">
        <FontAwesomeIcon icon={faBarsStaggered} className="mobile-nav-btn" onClick={() => setVisible((prev) => !prev)} />
        <img src={logo} alt="logo" className="top-logo" />
        <div className="profile">
          <div className="profile">
            <label className="qx-theme-switch">
              <input type="checkbox" checked={theme === "light"} onChange={toggleTheme} />
              <span className="qx-theme-slider qx-theme-round">
                <FontAwesomeIcon icon={faSun} className="sun-icon" />
                <FontAwesomeIcon icon={faMoon} className="moon-icon" />
              </span>
            </label>
          </div>
          <div className="qx-menu-wrap" ref={menuRef}>
            <div
              className={`profileimage ${menuOpen ? "is-open" : ""}`}
              onClick={handleLogoutClick}
            >
              <h6 className="firstletterchar">{username ? username.charAt(0).toUpperCase() : "G"}</h6>
            </div>

            {menuOpen && (
              <div className="qx-menu" onClick={() => setMenuOpen(false)}>
                {/* User header */}
                <div className="qx-menu-head">
                  <div className="qx-menu-avatar">{username.charAt(0).toUpperCase()}</div>
                  <div className="qx-menu-user">
                    <span className="qx-menu-name">{username}</span>
                    <span className="qx-menu-role">{Role}</span>
                  </div>
                </div>

                <div className="qx-menu-group">
                  <Link to={profilePath || "/profile"} className="qx-menu-item">
                    <span className="qx-menu-icon"><FontAwesomeIcon icon={faUser} /></span>
                    <span className="qx-menu-label">Profile</span>
                    <FontAwesomeIcon icon={faChevronRight} className="qx-menu-arrow" />
                  </Link>

                  {["Advocate", "Judge", "Company", "lawyer", "Student"].includes(Role) &&
                    is_course_active === 1 && (
                      <Link to="/mycourse" className="qx-menu-item">
                        <span className="qx-menu-icon"><FontAwesomeIcon icon={faGraduationCap} /></span>
                        <span className="qx-menu-label">Courses</span>
                        <FontAwesomeIcon icon={faChevronRight} className="qx-menu-arrow" />
                      </Link>
                    )}

                  <Link to="/payment-history" className="qx-menu-item">
                    <span className="qx-menu-icon"><FontAwesomeIcon icon={faCreditCard} /></span>
                    <span className="qx-menu-label">Manage Payment</span>
                    <FontAwesomeIcon icon={faChevronRight} className="qx-menu-arrow" />
                  </Link>

                  <Link to="/demo-feature" className="qx-menu-item">
                    <span className="qx-menu-icon"><FontAwesomeIcon icon={faWandMagicSparkles} /></span>
                    <span className="qx-menu-label">Demo Feature</span>
                    <FontAwesomeIcon icon={faChevronRight} className="qx-menu-arrow" />
                  </Link>

                  <Link to="/documents" className="qx-menu-item">
                    <span className="qx-menu-icon"><FontAwesomeIcon icon={faFolderOpen} /></span>
                    <span className="qx-menu-label">Documents</span>
                    <span className="qx-menu-badge">New</span>
                  </Link>
                </div>

                <div className="qx-menu-divider" />

                <button type="button" className="qx-menu-item qx-menu-logout" onClick={handleLogout}>
                  <span className="qx-menu-icon"><FontAwesomeIcon icon={faRightFromBracket} /></span>
                  <span className="qx-menu-label">Log out</span>
                </button>
              </div>
            )}
          </div>
        </div>

      </div>
      <div className="">
        {/* Mobile: sidebar open aana pinnadi dark backdrop (tap panna close) */}
        {visible && <div className="nav-backdrop" onClick={() => setVisible(false)} />}
        <nav ref={navref} className={visible ? "navbars open" : "navbars"}>
          {/* ── UNIFIED SIDEBAR (all pages) ── */}
          <div className="nav-top">
            <div className="nav-fixed-top">
              <div className="newchat-row">
                <button type="button" className="newchatbtn" onClick={startScenarioChat}>
                  New chat
                  <FontAwesomeIcon icon={faPenToSquare} />
                </button>
                <button
                  type="button"
                  className="history-search-btn"
                  title="Search chats"
                  aria-label="Search chats"
                  onClick={openSearch}
                >
                  <FontAwesomeIcon icon={faMagnifyingGlass} />
                </button>
              </div>
            </div>

            <div className="scrollable unified-scroll">
              <div className="module-nav">
                {/* e-Courts */}
                <button
                  type="button"
                  className={`module-nav-item ${onEcourtPage ? "active" : ""}`}
                  onClick={handleEcourtClick}
                  aria-expanded={onEcourtPage && ecourtOpen}
                >
                  <FontAwesomeIcon icon={faScaleBalanced} className="module-nav-icon" />
                  <span>e-Courts</span>
                  <FontAwesomeIcon
                    icon={faChevronDown}
                    className={`module-nav-caret ${onEcourtPage && ecourtOpen ? "open" : ""}`}
                  />
                </button>

                {onEcourtPage && ecourtOpen && (
                  <div className="ecourt-nav-panel">
                    {ECOURT_LINKS.map((link) => (
                      <Link
                        key={link.to}
                        to={link.to}
                        className={`ecourt-nav-item ${isEcourtLinkActive(link) ? "active" : ""}`}
                        onClick={() => setVisible(false)}
                      >
                        <FontAwesomeIcon icon={link.icon} className="ecourt-nav-icon" />
                        <span>{link.label}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {/* Marketplace */}
                <button
                  type="button"
                  className={`module-nav-item ${onMarketplacePage ? "active" : ""}`}
                  onClick={handleMarketplaceClick}
                  aria-expanded={onMarketplacePage && marketOpen}
                >
                  <FontAwesomeIcon icon={faStore} className="module-nav-icon" />
                  <span>Marketplace</span>
                  <FontAwesomeIcon
                    icon={faChevronDown}
                    className={`module-nav-caret ${onMarketplacePage && marketOpen ? "open" : ""}`}
                  />
                </button>

                {onMarketplacePage && marketOpen && (
                  <div className="ecourt-nav-panel">
                    {MARKETPLACE_LINKS.map((link) => (
                      <Link
                        key={link.key}
                        to={link.to}
                        className={`ecourt-nav-item ${isMarketLinkActive(link) ? "active" : ""}`}
                        onClick={() => setVisible(false)}
                      >
                        <FontAwesomeIcon icon={link.icon} className="ecourt-nav-icon" />
                        <span>{link.label}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {/* Citations */}
                <button
                  type="button"
                  className={`module-nav-item ${onCitationsPage ? "active" : ""}`}
                  onClick={handleCitationsClick}
                  aria-expanded={onCitationsPage && citeOpen}
                >
                  <FontAwesomeIcon icon={faBookOpen} className="module-nav-icon" />
                  <span>Citations</span>
                  <FontAwesomeIcon
                    icon={faChevronDown}
                    className={`module-nav-caret ${onCitationsPage && citeOpen ? "open" : ""}`}
                  />
                </button>

                {onCitationsPage && citeOpen && (
                  <div className="ecourt-nav-panel">
                    {CITATION_LINKS.map((link) => (
                      <Link
                        key={link.key}
                        to={link.to}
                        className={`ecourt-nav-item ${isCitationLinkActive(link) ? "active" : ""}`}
                        onClick={() => setVisible(false)}
                      >
                        <FontAwesomeIcon icon={link.icon} className="ecourt-nav-icon" />
                        <span>{link.label}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {/* DPDP (collapsible) */}
                <button
                  type="button"
                  className="module-nav-item"
                  onClick={() => setDpdpOpen((o) => !o)}
                  aria-expanded={dpdpOpen}
                >
                  <FontAwesomeIcon icon={faLock} className="module-nav-icon" />
                  <span>DPDP</span>
                  <FontAwesomeIcon
                    icon={faChevronDown}
                    className={`module-nav-caret ${dpdpOpen ? "open" : ""}`}
                  />
                </button>

                {dpdpOpen && (
                  <div className="ecourt-nav-panel dpdp-panel">
                    {selectedSector === null ? (
                      Object.entries(dpdpData).map(([key, sector]) => (
                        <div
                          key={key}
                          className="dpdp-sector-item"
                          onClick={() => handleSectorClick(key)}
                        >
                          {sector.label}
                        </div>
                      ))
                    ) : (
                      <>
                        <div className="dpdp-back-row" onClick={handleBackToSectors}>
                          ← {dpdpData[selectedSector].label}
                        </div>
                        {dpdpData[selectedSector].docs.map((doc, i) => (
                          <div
                            key={i}
                            className="dpdp-doc-item-nav"
                            onClick={() => handleDocClick(selectedSector, doc)}
                          >
                            {doc}
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {/* History (collapsible) */}
                <button
                  type="button"
                  className="module-nav-item"
                  onClick={() => setHistoryOpen((o) => !o)}
                  aria-expanded={historyOpen}
                >
                  <FontAwesomeIcon icon={faClockRotateLeft} className="module-nav-icon" />
                  <span>History</span>
                  <FontAwesomeIcon
                    icon={faChevronDown}
                    className={`module-nav-caret ${historyOpen ? "open" : ""}`}
                  />
                </button>
              </div>

              {historyOpen && (
                <div className="history-section">
                  {scenariosLoading ? (
                    <div className="history-loading-state">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="history-skeleton-item" />
                      ))}
                    </div>
                  ) : scenarios.length === 0 ? (
                    <div className="history-empty-state history-empty-compact">
                      <div className="history-empty-icon-wrap">
                        <FontAwesomeIcon icon={faClockRotateLeft} className="history-empty-icon" />
                      </div>
                      <p className="history-empty-text">No history found</p>
                      <span className="history-empty-subtext">
                        Your recent conversations will show up here
                      </span>
                    </div>
                  ) : (
                    <>
                      {reviewBell.unseen_chats > 0 && reviewBell.first_unseen_session_id && (
                        <button
                          type="button"
                          className="review-bell"
                          onClick={() => goToChat(reviewBell.first_unseen_session_id)}
                        >
                          <FontAwesomeIcon icon={faBell} className="review-bell-icon" />
                          <span className="review-bell-text">
                            {reviewBell.unseen_chats} draft review update{reviewBell.unseen_chats > 1 ? "s" : ""} from an advocate
                          </span>
                        </button>
                      )}

                      {scenarios.map((scenario) => (
                        <Link
                          className={`linkings ${location.pathname === `/C/${scenario.session_id}` ? "active-history-item" : ""}${scenario.isNew ? " history-item-new" : ""}`}
                          to={`/C/${scenario.session_id}`}
                          key={scenario.session_id}
                          onClick={() => setVisible(false)}
                        >
                          <p className="texthistory1"> {scenario.title}  {scenario.isNew && <span className="typing-cursor">|</span>}</p>
                          <ReviewBadge flag={scenario.flag} />
                          <span className="trashicon">
                            <FontAwesomeIcon
                              onClick={(e) => {
                                e.preventDefault();
                                openDeleteModal(scenario.session_id);
                              }}
                              icon={faTrash}
                            />
                          </span>
                        </Link>
                      ))}

                      {hasMoreHistory && (
                        <button
                          type="button"
                          className="view-more-history-btn"
                          onClick={handleViewMoreHistory}
                          disabled={loadingMore}
                        >
                          {loadingMore ? "Loading..." : "View more"}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="profile-section">
            {oldchat === 1 ? (
              <div className="split-button-container">
                <Link className="split-btn split-btn-left" to="/chathistory">
                  <span className="textupgrade">Old History</span>
                </Link>
                <div className="split-divider"></div>
                <Link className="split-btn split-btn-right" to="/Subscription">
                  <span className="textupgrade">Upgrade Plan</span>
                </Link>
              </div>
            ) : (
              <div className="split-button-container">
                <Link className="split-btn split-btn-full" to="/Subscription">
                  <span className="textupgrade">Upgrade Plan</span>
                </Link>
              </div>
            )}
          </div>
        </nav>
      </div>

      {/* ── SEARCH POPUP ── */}
      {searchOpen && (
        <div className="chat-search-overlay" onClick={closeSearch}>
          <div className="chat-search-box" onClick={(e) => e.stopPropagation()}>
            <div className="chat-search-head">
              <FontAwesomeIcon icon={faMagnifyingGlass} className="chat-search-head-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="chat-search-input"
                placeholder="Search chats"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
              />
              <FontAwesomeIcon
                icon={faXmark}
                className="chat-search-close"
                onClick={closeSearch}
              />
            </div>

            <div className="chat-search-list" ref={searchListRef}>
              {searchLoading && filteredSearch.length === 0 ? (
                <div className="chat-search-empty">Loading chats...</div>
              ) : filteredSearch.length === 0 ? (
                <div className="chat-search-empty">
                  No chats match "{searchTerm.trim()}"
                </div>
              ) : (
                filteredSearch.map((item, i) => (
                  <div
                    key={item.session_id}
                    className={`chat-search-item ${i === activeIndex ? "active" : ""}`}
                    onMouseEnter={() => setActiveIndex(i)}
                    onClick={() => goToChat(item.session_id)}
                  >
                    <FontAwesomeIcon icon={faComment} className="chat-search-item-icon" />
                    <span className="chat-search-item-title">{item.title || "New chat"}</span>
                    {i === activeIndex ? (
                      <span className="chat-search-enter">Enter</span>
                    ) : (
                      <span className="chat-search-date">{formatHistoryDate(item.Date)}</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {deleteModal.open && (
        <div className="edit-modal-overlay" onClick={closeDeleteModal}>
          <div className="delete-modal-box" onClick={(e) => e.stopPropagation()}>
            <h6 className="delete-modal-title">Delete this chat?</h6>
            <p className="delete-modal-text">
              This will permanently remove this conversation. This action cannot be undone.
            </p>
            <div className="edit-modal-actions">
              <button className="edit-modal-cancel" onClick={closeDeleteModal}>
                Cancel
              </button>
              <button className="delete-modal-confirm" onClick={confirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
export default Navbar;