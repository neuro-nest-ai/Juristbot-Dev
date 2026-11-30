import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import Navbar from "../Navbar";
import Footer from "../page/footer";
import config from "../../components/config/config";
import ROBOT_IMG from "./roboatbg-preview.png";
import "./blog.css";

/* ---------- Inline icons (no extra packages needed) ---------- */
const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.8" />
    <path d="M8 12.5l2.5 2.5L16 9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const GavelIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14.5 3.5l6 6M12 6l6 6M9.5 8.5l6 6-3 3-6-6 3-3zM8 14l-5 5M3 21h10" />
  </svg>
);

const DocIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </svg>
);

const SwapIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />
  </svg>
);

const ScaleIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v18M7 21h10M12 6l7 2-3.5 6h7L19 8M12 6L5 8l3.5 6h-7L5 8" />
  </svg>
);

const SearchIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5M8.5 11h5M11 8.5v5" />
  </svg>
);

const SparkDots = () => (
  <div className="jr-spark">
    <span className="jr-spark-star">✦</span>
    <span className="jr-spark-dot" />
    <span className="jr-spark-dot" />
  </div>
);

/* ---------- helpers ---------- */

/* a category gets a fixed icon, so a post without a thumbnail still looks intentional */
/* the slugs come from blog_categories — add a line here when you add a category */
const CATEGORY_ICONS = {
  "judgement-analysis": <DocIcon />,
  "legal-tech-tools": <ScaleIcon />,
  "case-law-search": <SearchIcon />,
  "ai-vs-traditional-research": <SwapIcon />,
  "ai-legal-research": <GavelIcon />,
};

const iconFor = (slug) => CATEGORY_ICONS[slug] || <ScaleIcon />;

/* "2026-11-14" -> "November 2026" */
const monthYear = (value) => {
  if (!value) return "";
  const d = new Date(String(value).slice(0, 10));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
};

const readLabel = (minutes) => (minutes ? `${minutes} min read` : "");

/* "13 min read · November 2026" with the empty halves dropped */
const metaLine = (post) => [readLabel(post.read_minutes), monthYear(post.published_date)].filter(Boolean).join(" · ");

const categoryLabel = (post) => (post.category_name || post.category_slug || "").toUpperCase();

const PAGE_SIZE = 10;
const ALL = "all";

/* ---------- Card ---------- */
function ArticleCard({ post }) {
  return (
    <div className="jr-card">
      <div className={`jr-card-top${post.thumbnail_url ? " jr-card-top--img" : ""}`}>
        {post.thumbnail_url ? (
          <img className="jr-card-thumb" src={post.thumbnail_url} alt={post.thumbnail_alt || post.title} loading="lazy" />
        ) : (
          <div className="jr-card-icon">{iconFor(post.category_slug)}</div>
        )}
      </div>
      <div className="jr-card-body">
        <span className="jr-card-cat">{categoryLabel(post)}</span>
        <h4 className="jr-card-title">{post.title}</h4>
        <p className="jr-card-desc">{post.short_description}</p>
        <div className="jr-card-footer">
          <Link to={`/blog/${post.slug}`} className="jr-read-more">
            Read More <ArrowIcon />
          </Link>
          <span className="jr-card-read">{readLabel(post.read_minutes)}</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Component ---------- */
function Blogindex() {
  const [posts, setPosts] = useState([]);
  const [featured, setFeatured] = useState(null);
  const [categories, setCategories] = useState([]);
  const [activeCat, setActiveCat] = useState(ALL);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage, category) => {
    if (nextPage === 1) setLoading(true);
    else setLoadingMore(true);
    setError("");
    try {
      const res = await axios.get(`${config.apiBaseUrl}/blog/public/blogs`, {
        params: {
          page: nextPage,
          limit: PAGE_SIZE,
          ...(category && category !== ALL ? { category } : {}),
        },
      });
      const list = Array.isArray(res.data?.blogs) ? res.data.blogs : [];
      setPosts((prev) => (nextPage === 1 ? list : [...prev, ...list]));
      setTotal(Number(res.data?.total) || 0);
      setPage(nextPage);
      /* the newest post overall stays the featured one, whatever chip is picked */
      if (nextPage === 1 && (!category || category === ALL)) setFeatured(list[0] || null);
    } catch (err) {
      setError(err?.response?.data?.message || "We could not load the articles right now. Please try again.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  /* category chips */
  useEffect(() => {
    let alive = true;
    axios
      .get(`${config.apiBaseUrl}/blog/blog-categories`)
      .then((res) => {
        if (alive) setCategories(Array.isArray(res.data?.categories) ? res.data.categories : []);
      })
      .catch(() => {
        if (alive) setCategories([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    load(1, ALL);
  }, [load]);

  const pickCategory = (slug) => {
    if (slug === activeCat) return;
    setActiveCat(slug);
    setPosts([]);
    load(1, slug);
  };

  /* on All the featured post is already on top, so it is not repeated in the grid;
     inside a category it stays, otherwise a category holding only that post looks empty */
  const rest = activeCat === ALL ? posts.filter((p) => p.slug !== featured?.slug) : posts;
  const hasMore = posts.length > 0 && posts.length < total;
  const chips = [{ slug: ALL, name: "All" }, ...categories];

  return (
    <div className="jr-blog-container">
      <div className="container-fluid">
        <Navbar />
      </div>

      <div className="container-main-jr-blog">
        {/* HERO */}
        <section className="jr-blog-hero">
          <div className="jr-breadcrumb">
            <Link to="/">Home</Link>
            <span className="jr-bc-sep">›</span>
            <span className="jr-bc-active">Blogs</span>
          </div>

          <h1 className="jr-hero-title">
            JuristBot <span>Blogs</span>
          </h1>
          <h2 className="jr-hero-subtitle">Legal AI Insights for Indian Lawyers</h2>
          <p className="jr-hero-desc">
            Practical guides on AI legal research, judgment finding, case analysis and drafting — written for
            advocates, law firms and legal professionals across India.
          </p>

          <div className="jr-hero-badges">
            {["Built for Indian Laws", "Practical Guides", "Verified Legal Sources"].map((b) => (
              <span className="jr-badge" key={b}>
                <CheckIcon /> {b}
              </span>
            ))}
          </div>
        </section>

        {/* LATEST ARTICLES */}
        <section className="jr-section">
          <SparkDots />
          <h3 className="jr-section-title">
            <span>Latest</span> Articles
          </h3>

          {/* Featured — the newest post, it does not change with the chips */}
          {featured ? (
            <div className="jr-featured">
              <div className="jr-featured-content">
                <span className="jr-featured-tag">
                  {["FEATURED", categoryLabel(featured)].filter(Boolean).join(" · ")}
                </span>
                <h2 className="jr-featured-title">{featured.title}</h2>
                <p className="jr-featured-desc">{featured.short_description}</p>
                <div className="jr-featured-actions">
                  <Link to={`/blog/${featured.slug}`} className="jr-btn-yellow">
                    Read Article <ArrowIcon />
                  </Link>
                  <span className="jr-featured-meta">{metaLine(featured)}</span>
                </div>
              </div>
              <div className="jr-featured-img">
               
                  <div className="jr-robot-circle">
                    <img src={ROBOT_IMG} alt="JuristBot AI" />
                  </div>
               
              </div>
            </div>
          ) : loading ? (
            <div className="jr-featured jr-skel-featured" aria-hidden="true">
              <div className="jr-featured-content">
                <span className="jr-skel jr-skel-pill" />
                <span className="jr-skel jr-skel-line jr-skel-line--xl" />
                <span className="jr-skel jr-skel-line" />
                <span className="jr-skel jr-skel-line jr-skel-line--sm" />
              </div>
            </div>
          ) : null}

          {/* Category chips */}
          {categories.length > 0 && (
            <div className="jr-chips" role="tablist" aria-label="Article categories">
              {chips.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  role="tab"
                  aria-selected={activeCat === c.slug}
                  className={`jr-chip${activeCat === c.slug ? " jr-chip--on" : ""}`}
                  onClick={() => pickCategory(c.slug)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <>
              <div className="jr-cards-grid">
                {[0, 1, 2].map((i) => (
                  <div className="jr-card" key={i} aria-hidden="true">
                    <div className="jr-card-top jr-skel-block" />
                    <div className="jr-card-body">
                      <span className="jr-skel jr-skel-line jr-skel-line--sm" />
                      <span className="jr-skel jr-skel-line" />
                      <span className="jr-skel jr-skel-line" />
                      <span className="jr-skel jr-skel-line jr-skel-line--sm" />
                    </div>
                  </div>
                ))}
              </div>
              <p className="jr-sr-only">Loading articles…</p>
            </>
          ) : error ? (
            <div className="jr-state jr-state--error">
              <p>{error}</p>
              <button type="button" className="jr-btn-yellow jr-btn-reset" onClick={() => load(1, activeCat)}>
                Try Again
              </button>
            </div>
          ) : rest.length === 0 ? (
            <div className="jr-state">
              <h4>{activeCat === ALL ? "No articles published yet" : "Nothing in this category yet"}</h4>
              <p>
                {activeCat === ALL
                  ? "New guides on AI legal research and drafting are on the way. Do check back soon."
                  : "Pick another category, or browse everything with All."}
              </p>
              {activeCat !== ALL && (
                <button type="button" className="jr-btn-yellow jr-btn-reset" onClick={() => pickCategory(ALL)}>
                  Show All Articles
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="jr-cards-grid">
                {rest.map((post) => (
                  <ArticleCard post={post} key={post.id ?? post.slug} />
                ))}
              </div>

              {hasMore && (
                <div className="jr-load-more">
                  <button
                    type="button"
                    className="jr-btn-outline"
                    onClick={() => load(page + 1, activeCat)}
                    disabled={loadingMore}
                  >
                    {loadingMore ? "Loading…" : "Load More Articles"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* STATS */}
        <section className="jr-section">
          <SparkDots />
          <h3 className="jr-section-title">
            <span>Trusted</span> Legal AI Software in Action
          </h3>
          <div className="jr-stats-grid">
            {[
              { value: "150+", label: "Law Students Registered" },
              { value: "2,500+", label: "Lawyers Actively Using" },
              { value: "500+", label: "Legal Drafts Daily" },
              { value: "10,000+", label: "Legal Queries Answered" },
            ].map((s) => (
              <div className="jr-stat" key={s.label}>
                <h4>{s.value}</h4>
                <p>{s.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="jr-cta">
          <div className="jr-cta-content">
            <h2>
              Research smarter with <span>JuristBot AI</span>
            </h2>
            <p>AI legal research, judgment finding, case analysis and drafting in one platform built for Indian laws.</p>
            <Link to="/register" className="jr-btn-yellow">
              Start Your 7-Days Free Trial
            </Link>
          </div>
          <div className="jr-robot-circle jr-robot-sm">
            <img src={ROBOT_IMG} alt="JuristBot AI" />
          </div>
        </section>
      </div>

      <div className="">
        <Footer />
      </div>
    </div>
  );
}

export default Blogindex;