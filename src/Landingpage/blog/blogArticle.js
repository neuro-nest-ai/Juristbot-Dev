import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import Navbar from "../Navbar";
import Footer from "../page/footer";
import config from "../../components/config/config";
import ROBOT_IMG from "./roboatbg-preview.png";
import "./blog.css";

/* ---------- Inline icons ---------- */
const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BackIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M19 12H5M11 18l-6-6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const UserIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const CalendarIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <path d="M16 2v4M8 2v4M3 10h18" />
  </svg>
);

const ClockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

const LinkIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" />
    <path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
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

const longDate = (value) => {
  if (!value) return "";
  const d = new Date(String(value).slice(0, 10));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
};

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/* a heading becomes an anchor id, so the contents list can jump to it */
const slugifyHeading = (text, i) =>
  (String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || `section-${i + 1}`);

/* The editor writes this HTML, but it still gets cleaned before it is rendered:
   scripts, event handlers and javascript: URLs are stripped. */
const cleanHtml = (html) => {
  const raw = String(html || "");
  if (!raw) return "";
  if (typeof window === "undefined" || !window.DOMParser) return raw.replace(/<\/?(script|style|iframe|object|embed)[^>]*>/gi, "");

  const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html");
  const root = doc.body.firstChild;
  if (!root) return "";

  root.querySelectorAll("script, style, iframe, object, embed, form, input, link, meta").forEach((n) => n.remove());
  root.querySelectorAll("*").forEach((el) => {
    [...el.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || "").trim();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      else if ((name === "href" || name === "src") && /^(javascript|data):/i.test(value)) el.removeAttribute(attr.name);
    });
    if (el.tagName === "A") {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  });
  return root.innerHTML;
};

/* ---------- section blocks ---------- */

function TextBlock({ section, anchor }) {
  const html = useMemo(() => cleanHtml(section.content), [section.content]);
  return (
    <section className="jra-block jra-block--text">
      {section.heading ? (
        <h2 className="jra-h2" id={anchor}>
          {section.heading}
        </h2>
      ) : null}
      <div className="jra-prose" dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}

function ImageBlock({ section }) {
  if (!section.image_url) return null;
  return (
    <figure className="jra-block jra-figure">
      {section.heading ? <h2 className="jra-h2">{section.heading}</h2> : null}
      <img src={section.image_url} alt={section.caption || section.heading || ""} loading="lazy" />
      {section.caption ? <figcaption>{section.caption}</figcaption> : null}
    </figure>
  );
}

function TableBlock({ section }) {
  const rows = Array.isArray(section.table_data) ? section.table_data : [];
  if (!rows.length) return null;
  const hasHeader = Boolean(section.has_header_row);
  const head = hasHeader ? rows[0] : null;
  const body = hasHeader ? rows.slice(1) : rows;

  return (
    <section className="jra-block">
      {section.heading ? <h2 className="jra-h2">{section.heading}</h2> : null}
      <div className="jra-table-wrap">
        <table className="jra-table">
          {head ? (
            <thead>
              <tr>
                {head.map((cell, c) => (
                  <th key={c}>{cell}</th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {body.map((row, r) => (
              <tr key={r}>
                {(Array.isArray(row) ? row : []).map((cell, c) => (
                  <td key={c}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {section.caption ? <p className="jra-caption">{section.caption}</p> : null}
    </section>
  );
}

function LinkBlock({ section }) {
  if (!section.link_url) return null;
  return (
    <section className="jra-block">
      {section.heading ? <h2 className="jra-h2">{section.heading}</h2> : null}
      <a className="jra-linkcard" href={section.link_url} target="_blank" rel="noopener noreferrer">
        {section.link_image ? (
          <span className="jra-linkcard-img">
            <img src={section.link_image} alt="" loading="lazy" />
          </span>
        ) : null}
        <span className="jra-linkcard-body">
          <span className="jra-linkcard-host">
            <LinkIcon /> {hostOf(section.link_url)}
          </span>
          <span className="jra-linkcard-title">{section.link_title || section.link_url}</span>
          {section.link_description ? <span className="jra-linkcard-desc">{section.link_description}</span> : null}
        </span>
      </a>
    </section>
  );
}

function Block({ section, anchor }) {
  if (section.type === "text") return <TextBlock section={section} anchor={anchor} />;
  if (section.type === "image") return <ImageBlock section={section} />;
  if (section.type === "table") return <TableBlock section={section} />;
  if (section.type === "link") return <LinkBlock section={section} />;
  return null;
}

/* ---------- Component ---------- */
function BlogArticle() {
  const { slug } = useParams();
  const [blog, setBlog] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotFound(false);
    setBlog(null);
    setRelated([]);
    try {
      const res = await axios.get(`${config.apiBaseUrl}/blog/public/blogs/${encodeURIComponent(slug)}`);
      const post = res.data?.blog;
      if (!post) {
        setNotFound(true);
        return;
      }
      setBlog(post);

      /* more from the same category, this post dropped from the list */
      try {
        const more = await axios.get(`${config.apiBaseUrl}/blog/public/blogs`, {
          params: { category: post.category_slug || undefined, limit: 4 },
        });
        const list = Array.isArray(more.data?.blogs) ? more.data.blogs : [];
        setRelated(list.filter((r) => r.slug !== post.slug).slice(0, 3));
      } catch {
        setRelated([]);
      }
    } catch (err) {
      if (err?.response?.status === 404) setNotFound(true);
      else setError(err?.response?.data?.message || "We could not load this article right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    load();
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [load]);

  /* page title + meta description, so a shared link reads properly */
  useEffect(() => {
    if (!blog) return;
    const previousTitle = document.title;
    document.title = blog.meta_title || `${blog.title} | JuristBot`;

    let tag = document.querySelector('meta[name="description"]');
    let created = false;
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute("name", "description");
      document.head.appendChild(tag);
      created = true;
    }
    const previousDesc = tag.getAttribute("content");
    tag.setAttribute("content", blog.meta_description || blog.short_description || "");

    return () => {
      document.title = previousTitle;
      if (created) tag.remove();
      else if (previousDesc !== null) tag.setAttribute("content", previousDesc);
    };
  }, [blog]);

  const sections = useMemo(
    () => (Array.isArray(blog?.sections) ? [...blog.sections].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)) : []),
    [blog]
  );

  /* contents list from the headings of the text blocks */
  const toc = useMemo(
    () =>
      sections
        .map((s, i) => ({ id: slugifyHeading(s.heading, i), heading: s.heading, type: s.type }))
        .filter((s) => s.type === "text" && s.heading),
    [sections]
  );

  const refLinks = Array.isArray(blog?.reference_links) ? blog.reference_links : [];

  return (
    <div className="jr-blog-container jra-container">
      <div className="container-fluid">
        <Navbar />
      </div>

      <div className="container-main-jr-blog">
        {loading ? (
          <div className="jra-head" aria-hidden="true">
            <span className="jr-skel jr-skel-pill" />
            <span className="jr-skel jr-skel-line jr-skel-line--xl" />
            <span className="jr-skel jr-skel-line jr-skel-line--xl" />
            <span className="jr-skel jr-skel-line jr-skel-line--sm" />
            <span className="jr-skel jr-skel-block jra-skel-hero" />
          </div>
        ) : notFound ? (
          <div className="jr-state">
            <h4>This article is not available</h4>
            <p>It may have been moved or taken down. All our other guides are still on the blog.</p>
            <Link to="/blog" className="jr-btn-yellow jr-btn-reset">
              <BackIcon /> Back to Blogs
            </Link>
          </div>
        ) : error ? (
          <div className="jr-state jr-state--error">
            <p>{error}</p>
            <button type="button" className="jr-btn-yellow jr-btn-reset" onClick={load}>
              Try Again
            </button>
          </div>
        ) : (
          <>
            {/* HEAD */}
            <header className="jra-head">
              <div className="jr-breadcrumb">
                <Link to="/">Home</Link>
                <span className="jr-bc-sep">›</span>
                <Link to="/blog">Blogs</Link>
                <span className="jr-bc-sep">›</span>
                <span className="jr-bc-active">{blog.title}</span>
              </div>

              {blog.category_name || blog.category_slug ? (
                <span className="jra-cat">{(blog.category_name || blog.category_slug).toUpperCase()}</span>
              ) : null}

              <h1 className="jra-title">{blog.title}</h1>
              {blog.short_description ? <p className="jra-lead">{blog.short_description}</p> : null}

              <div className="jra-meta">
                {blog.author ? (
                  <span className="jra-meta-item">
                    <UserIcon />
                    <span>
                      {blog.author}
                      {blog.author_designation ? <em> · {blog.author_designation}</em> : null}
                    </span>
                  </span>
                ) : null}
                {blog.published_date ? (
                  <span className="jra-meta-item">
                    <CalendarIcon /> {longDate(blog.published_date)}
                  </span>
                ) : null}
                {blog.read_minutes ? (
                  <span className="jra-meta-item">
                    <ClockIcon /> {blog.read_minutes} min read
                  </span>
                ) : null}
              </div>
            </header>

            {/* BODY */}
            <div className={`jra-layout${toc.length > 1 ? "" : " jra-layout--full"}`}>
              {toc.length > 1 ? (
                <aside className="jra-toc">
                  <div className="jra-toc-inner">
                    <h5>On this page</h5>
                    <ol>
                      {toc.map((t) => (
                        <li key={t.id}>
                          <a href={`#${t.id}`}>{t.heading}</a>
                        </li>
                      ))}
                    </ol>
                  </div>
                </aside>
              ) : null}

              <article className="jra-article">
                {sections.length ? (
                  sections.map((s, i) => (
                    <Block section={s} anchor={slugifyHeading(s.heading, i)} key={s.id ?? `${s.type}-${i}`} />
                  ))
                ) : (
                  <p className="jra-prose">This article has no content yet.</p>
                )}

                {refLinks.length > 0 && (
                  <section className="jra-refs">
                    <h2 className="jra-h2">References</h2>
                    <ol>
                      {refLinks.map((r, i) => (
                        <li key={`${r.url}-${i}`}>
                          <a href={r.url} target="_blank" rel="noopener noreferrer">
                            {r.title || r.url}
                          </a>
                          {r.title ? <span className="jra-refs-host"> — {hostOf(r.url)}</span> : null}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                <div className="jra-foot">
                  <Link to="/blog" className="jr-btn-outline">
                    <BackIcon /> All Articles
                  </Link>
                </div>
              </article>
            </div>

            {/* RELATED */}
            {related.length > 0 && (
              <section className="jr-section jra-related">
                <SparkDots />
                <h3 className="jr-section-title">
                  <span>Related</span> Reading
                </h3>
                <div className="jr-cards-grid">
                  {related.map((post) => (
                    <div className="jr-card" key={post.id ?? post.slug}>
                      <div className="jr-card-body">
                        <span className="jr-card-cat">{(post.category_name || post.category_slug || "").toUpperCase()}</span>
                        <h4 className="jr-card-title">{post.title}</h4>
                        <p className="jr-card-desc">{post.short_description}</p>
                        <div className="jr-card-footer">
                          <Link to={`/blog/${post.slug}`} className="jr-read-more">
                            Read More <ArrowIcon />
                          </Link>
                          <span className="jr-card-read">{post.read_minutes ? `${post.read_minutes} min read` : ""}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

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

export default BlogArticle;