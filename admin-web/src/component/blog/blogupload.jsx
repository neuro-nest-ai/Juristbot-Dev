import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  LuPlus,
  LuSearch,
  LuCalendar,
  LuClock,
  LuTrash2,
  LuPencil,
  LuChevronUp,
  LuChevronDown,
  LuGripVertical,
  LuType,
  LuImage,
  LuTable,
  LuLink,
  LuUpload,
  LuExternalLink,
  LuCheck,
  LuSave,
  LuSend,
  LuLoaderCircle,
  LuArrowLeft,
  LuCircleAlert,
  LuInbox,
  LuBold,
  LuItalic,
  LuUnderline,
  LuList,
  LuListOrdered,
  LuRefreshCw,
  LuChevronsDownUp,
  LuChevronsUpDown,
} from "react-icons/lu";
import axiosInstance from "../config/config";
import "./blogupload.css";

/* ------------------------------------------------------------------
   API — Node service, same axiosInstance as the rest of the admin.
   Routes come from blogRoutes.js.
   ------------------------------------------------------------------ */
const API = {
  list: "/blog/blogs",
  create: "/blog/uploadblog",
  one: (idOrSlug) => `/blog/blogs/${encodeURIComponent(idOrSlug)}`,
  update: (id) => `/blog/blogs/${id}`,
  status: (id) => `/blog/blogs/${id}/status`,
  remove: (id) => `/blog/blogs/${id}`,
  categories: "/blog/blog-categories",
  image: "/blog/blog-image",
};

/* send a file to S3 through the Node route and get the public URL back */
const uploadImage = async (file, folder) => {
  const form = new FormData();
  form.append("image", file);
  if (folder) form.append("folder", folder);
  /* Content-Type is cleared so the browser adds the multipart boundary itself */
  const res = await axiosInstance.post(API.image, form, { headers: { "Content-Type": undefined } });
  return res.data?.url || res.data?.key || "";
};

const errorText = (err, fallback = "Something went wrong.") => {
  const d = err?.response?.data;
  if (typeof d?.message === "string") return d.message;
  if (Array.isArray(d?.errors) && d.errors.length) return d.errors[0];
  if (typeof d === "string" && d.length < 300) return d;
  if (!err?.response && err?.message) return err.message;
  return fallback;
};

/* ---------------- helpers ---------------- */
const STATUS_LABELS = { draft: "Draft", scheduled: "Scheduled", published: "Published" };
const BLOCKS = [
  { type: "text", label: "Text", icon: LuType },
  { type: "image", label: "Image", icon: LuImage },
  { type: "table", label: "Table", icon: LuTable },
  { type: "link", label: "Link", icon: LuLink },
];
const SITE = "juristbot.ai/blog/";

const uid = () => `b${Date.now()}${Math.random().toString(36).slice(2, 7)}`;

const slugify = (text) =>
  String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);

const formatDate = (value) => {
  if (!value) return "–";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
};

/** "2026-11-18" + "11:30" -> "2026-11-18 11:30:00" */
const joinDateTime = (date, time) => (date ? `${date} ${time || "00:00"}:00` : null);
const splitDateTime = (value) => {
  if (!value) return { date: "", time: "" };
  const s = String(value).replace("T", " ");
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
};

const emptyBlog = () => ({
  id: null,
  title: "",
  slug: "",
  short_description: "",
  author: "",
  author_designation: "",
  category: "",
  published_date: "",
  thumbnail_url: "",
  thumbnail_alt: "",
  status: "draft",
  publish_date: "",
  publish_time: "",
  meta_title: "",
  meta_description: "",
});

const newSection = (type) => {
  const base = { key: uid(), id: null, type, heading: "" };
  if (type === "text") return { ...base, content: "" };
  if (type === "image") return { ...base, image_url: "", caption: "", source: "url" };
  if (type === "table")
    return {
      ...base,
      has_header_row: true,
      table_data: [
        ["Column 1", "Column 2"],
        ["", ""],
      ],
      caption: "",
    };
  return { ...base, link_url: "", link_title: "", link_description: "", link_image: "" };
};

/** server row -> editor state */
const toEditorSection = (s) => ({
  key: uid(),
  id: s.id ?? null,
  type: s.type,
  heading: s.heading || "",
  content: s.content || "",
  image_url: s.image_url || "",
  caption: s.caption || "",
  source: "url",
  has_header_row: s.has_header_row !== false,
  table_data: Array.isArray(s.table_data) && s.table_data.length ? s.table_data : [["", ""]],
  link_url: s.link_url || "",
  link_title: s.link_title || "",
  link_description: s.link_description || "",
  link_image: s.link_image || "",
});

/* ================================================================
   Rich text — no extra packages, execCommand on a contentEditable
   ================================================================ */
const RichText = ({ value, onChange, placeholder }) => {
  const ref = useRef(null);
  const [block, setBlock] = useState("p");

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== (value || "")) ref.current.innerHTML = value || "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cmd = (name, arg) => {
    ref.current?.focus();
    document.execCommand(name, false, arg);
    onChange(ref.current?.innerHTML || "");
  };

  return (
    <div className="bu-rt">
      <div className="bu-rt-bar">
        <select
          className="bu-rt-block"
          value={block}
          onChange={(e) => {
            setBlock(e.target.value);
            cmd("formatBlock", e.target.value === "p" ? "<p>" : `<${e.target.value}>`);
          }}
          aria-label="Text style"
        >
          <option value="p">Paragraph</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="blockquote">Quote</option>
        </select>
        <span className="bu-rt-sep" />
        <button type="button" onClick={() => cmd("bold")} aria-label="Bold" title="Bold">
          <LuBold />
        </button>
        <button type="button" onClick={() => cmd("italic")} aria-label="Italic" title="Italic">
          <LuItalic />
        </button>
        <button type="button" onClick={() => cmd("underline")} aria-label="Underline" title="Underline">
          <LuUnderline />
        </button>
        <span className="bu-rt-sep" />
        <button type="button" onClick={() => cmd("insertUnorderedList")} aria-label="Bullet list" title="Bullet list">
          <LuList />
        </button>
        <button type="button" onClick={() => cmd("insertOrderedList")} aria-label="Numbered list" title="Numbered list">
          <LuListOrdered />
        </button>
        <button
          type="button"
          onClick={() => {
            const url = window.prompt("Link URL");
            if (url) cmd("createLink", url);
          }}
          aria-label="Add link"
          title="Add link"
        >
          <LuLink />
        </button>
      </div>
      <div
        ref={ref}
        className="bu-rt-area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Content editor"
        data-placeholder={placeholder || "Write the section…"}
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        onBlur={(e) => onChange(e.currentTarget.innerHTML)}
      />
    </div>
  );
};

/* ================================================================
   Table block editor
   ================================================================ */
const TableEditor = ({ section, patch }) => {
  const rows = section.table_data.length ? section.table_data : [["", ""]];
  const cols = Math.max(1, ...rows.map((r) => r.length));

  const setCell = (r, c, v) => {
    const next = rows.map((row) => [...row]);
    while (next[r].length < cols) next[r].push("");
    next[r][c] = v;
    patch({ table_data: next });
  };
  const addRow = () => patch({ table_data: [...rows.map((r) => [...r]), Array(cols).fill("")] });
  const addCol = () => patch({ table_data: rows.map((r) => [...r, ""]) });
  const removeRow = (r) => rows.length > 1 && patch({ table_data: rows.filter((_, i) => i !== r) });
  const removeCol = (c) => cols > 1 && patch({ table_data: rows.map((r) => r.filter((_, i) => i !== c)) });

  const importCsv = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result || "")
        .split(/\r?\n/)
        .filter((l) => l.trim());
      if (!lines.length) return toast.error("That CSV is empty.");
      // quoted fields are kept together
      const parsed = lines.map((line) => {
        const out = [];
        let cur = "";
        let quoted = false;
        for (let i = 0; i < line.length; i += 1) {
          const ch = line[i];
          if (ch === '"') {
            if (quoted && line[i + 1] === '"') {
              cur += '"';
              i += 1;
            } else quoted = !quoted;
          } else if (ch === "," && !quoted) {
            out.push(cur.trim());
            cur = "";
          } else cur += ch;
        }
        out.push(cur.trim());
        return out;
      });
      const width = Math.max(...parsed.map((r) => r.length));
      patch({ table_data: parsed.map((r) => [...r, ...Array(width - r.length).fill("")]) });
      toast.success(`${parsed.length} rows read from the CSV.`);
    };
    reader.readAsText(file);
  };

  return (
    <>
      <div className="bu-table-bar">
        <span className="bu-label">Table Editor</span>
        <label className="bu-switch">
          Header Row
          <input
            type="checkbox"
            checked={section.has_header_row}
            onChange={(e) => patch({ has_header_row: e.target.checked })}
          />
          <span className="bu-switch-track" aria-hidden="true" />
        </label>
        <button type="button" className="bu-chip-btn" onClick={addRow}>
          <LuPlus /> Row
        </button>
        <button type="button" className="bu-chip-btn" onClick={addCol}>
          <LuPlus /> Column
        </button>
        <label className="bu-chip-btn bu-file-btn">
          <LuUpload /> Import CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              importCsv(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      <div className="bu-table-wrap">
        <table className="bu-grid">
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={r === 0 && section.has_header_row ? "is-head" : ""}>
                {Array.from({ length: cols }).map((_, c) => (
                  <td key={c}>
                    <input
                      value={row[c] ?? ""}
                      onChange={(e) => setCell(r, c, e.target.value)}
                      aria-label={`Row ${r + 1} column ${c + 1}`}
                      placeholder={r === 0 && section.has_header_row ? `Column ${c + 1}` : ""}
                    />
                    {r === 0 && cols > 1 && (
                      <button type="button" className="bu-grid-x bu-grid-x--col" onClick={() => removeCol(c)} aria-label={`Remove column ${c + 1}`}>
                        <LuTrash2 />
                      </button>
                    )}
                  </td>
                ))}
                <td className="bu-grid-end">
                  {rows.length > 1 && (
                    <button type="button" className="bu-grid-x" onClick={() => removeRow(r)} aria-label={`Remove row ${r + 1}`}>
                      <LuTrash2 />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <label className="bu-field">
        <span>Table Caption</span>
        <input value={section.caption} onChange={(e) => patch({ caption: e.target.value })} placeholder="What the table shows" />
      </label>
    </>
  );
};

/* ================================================================
   One content block
   ================================================================ */
const SectionCard = ({ section, index, total, patch, remove, move, onDragStart, onDragOver, onDrop }) => {
  const [open, setOpen] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  /* local preview first, then swap in the S3 URL when it comes back */
  const pickImage = async (file) => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    patch({ image_url: preview });
    setUploading(true);
    try {
      const url = await uploadImage(file, "images");
      patch({ image_url: url });
      toast.success("Image uploaded.");
    } catch (err) {
      patch({ image_url: "" });
      toast.error(errorText(err, "Could not upload the image."));
    } finally {
      URL.revokeObjectURL(preview);
      setUploading(false);
    }
  };
  const meta = BLOCKS.find((b) => b.type === section.type);

  return (
    <div
      className={`bu-sec${dragging ? " is-dragging" : ""}`}
      draggable={dragging}
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={(e) => {
        setDragging(false);
        onDrop(e, index);
      }}
      onDragEnd={() => setDragging(false)}
    >
      <div className="bu-sec-head">
        <span
          className="bu-drag"
          onMouseDown={() => setDragging(true)}
          onMouseUp={() => setDragging(false)}
          title="Drag to reorder"
          aria-hidden="true"
        >
          <LuGripVertical />
        </span>
        <span className={`bu-type bu-type--${section.type}`}>{meta?.label}</span>
        <span className="bu-sec-n">
          Section {index + 1}
          {section.heading ? ` · ${section.heading}` : ""}
        </span>
        <div className="bu-sec-tools">
          <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">
            <LuChevronUp />
          </button>
          <button type="button" onClick={() => move(index, 1)} disabled={index === total - 1} aria-label="Move down">
            <LuChevronDown />
          </button>
          <button type="button" className="bu-danger" onClick={() => remove(index)} aria-label="Delete section">
            <LuTrash2 />
          </button>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-label={open ? "Collapse" : "Expand"}>
            {open ? <LuChevronsDownUp /> : <LuChevronsUpDown />}
          </button>
        </div>
      </div>

      {open && (
        <div className="bu-sec-body">
          <label className="bu-field">
            <span>Section Heading</span>
            <input value={section.heading} onChange={(e) => patch({ heading: e.target.value })} placeholder="Introduction" />
          </label>

          {section.type === "text" && (
            <label className="bu-field">
              <span>Content Editor</span>
              <RichText value={section.content} onChange={(content) => patch({ content })} />
            </label>
          )}

          {section.type === "image" && (
            <div className="bu-image-row">
              <div className="bu-image-preview">
                {section.image_url ? (
                  <img src={section.image_url} alt={section.heading || "Section"} />
                ) : (
                  <span className="bu-muted">No image yet</span>
                )}
              </div>
              <div className="bu-image-fields">
                <div className="bu-src-head">
                  <span className="bu-label">Image Source</span>
                  <div className="bu-seg">
                    <button
                      type="button"
                      className={section.source !== "upload" ? "is-on" : ""}
                      onClick={() => patch({ source: "url" })}
                    >
                      URL
                    </button>
                    <button
                      type="button"
                      className={section.source === "upload" ? "is-on" : ""}
                      onClick={() => patch({ source: "upload" })}
                    >
                      Upload
                    </button>
                  </div>
                </div>
                {section.source === "upload" ? (
                  <label className={`bu-drop bu-drop--sm${uploading ? " is-busy" : ""}`}>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        pickImage(file);
                        e.target.value = "";
                      }}
                    />
                    {uploading ? (
                      <>
                        <LuLoaderCircle className="bu-spin" />
                        <span>Uploading…</span>
                      </>
                    ) : section.image_url ? (
                      <>
                        <img className="bu-drop-img" src={section.image_url} alt={section.caption || "Uploaded image"} />
                        <small>Click to replace</small>
                      </>
                    ) : (
                      <>
                        <LuUpload />
                        <span>Choose an image</span>
                        <small>PNG, JPG, WEBP, GIF · max 5 MB · 336 x 240 px</small>
                      </>
                    )}
                  </label>
                ) : (
                  <input
                    value={section.image_url}
                    onChange={(e) => patch({ image_url: e.target.value })}
                    placeholder="https://"
                    aria-label="Image URL"
                  />
                )}
                <label className="bu-field">
                  <span>Caption</span>
                  <input value={section.caption} onChange={(e) => patch({ caption: e.target.value })} placeholder="What the image shows" />
                </label>
              </div>
            </div>
          )}

          {section.type === "table" && <TableEditor section={section} patch={patch} />}

          {section.type === "link" && (
            <>
              <label className="bu-field">
                <span>Link URL</span>
                <div className="bu-row-inline">
                  <input
                    value={section.link_url}
                    onChange={(e) => patch({ link_url: e.target.value })}
                    placeholder="https://www.sci.gov.in"
                    aria-label="Link URL"
                  />
                  <button
                    type="button"
                    className="bu-btn bu-btn--ghost"
                    onClick={() =>
                      toast.info("Add the title and description below — automatic preview needs a backend endpoint.")
                    }
                  >
                    <LuRefreshCw /> Fetch Preview
                  </button>
                </div>
              </label>
              <div className="bu-link-card">
                <div className="bu-link-thumb">
                  {section.link_image ? <img src={section.link_image} alt="" /> : <LuLink />}
                </div>
                <div className="bu-link-text">
                  <input
                    className="bu-link-title"
                    value={section.link_title}
                    onChange={(e) => patch({ link_title: e.target.value })}
                    placeholder="Judgements | Supreme Court of India"
                    aria-label="Link title"
                  />
                  <textarea
                    rows={2}
                    value={section.link_description}
                    onChange={(e) => patch({ link_description: e.target.value })}
                    placeholder="Search and download judgements and orders delivered by the Supreme Court of India"
                    aria-label="Link description"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

/* ================================================================
   Editor
   ================================================================ */
const Editor = ({ blogId, categories, onDone, onBack }) => {
  const [thumbBusy, setThumbBusy] = useState(false);
  const [blog, setBlog] = useState(emptyBlog());
  const [sections, setSections] = useState([newSection("text")]);
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(Boolean(blogId));
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [slugTouched, setSlugTouched] = useState(Boolean(blogId));
  const dragFrom = useRef(null);

  useEffect(() => {
    if (!blogId) return undefined;
    let alive = true;
    setLoading(true);
    axiosInstance
      .get(API.one(blogId))
      .then((res) => {
        if (!alive) return;
        const b = res.data?.blog;
        if (!b) throw new Error("Blog not found.");
        const pub = splitDateTime(b.publish_at);
        setBlog({
          id: b.id,
          title: b.title || "",
          slug: b.slug || "",
          short_description: b.short_description || "",
          author: b.author || "",
          author_designation: b.author_designation || "",
          category: b.category_slug || "",
          published_date: (b.published_date || "").toString().slice(0, 10),
          thumbnail_url: b.thumbnail_url || "",
          thumbnail_alt: b.thumbnail_alt || "",
          status: b.status || "draft",
          publish_date: pub.date,
          publish_time: pub.time,
          meta_title: b.meta_title || "",
          meta_description: b.meta_description || "",
        });
        setSections((b.sections || []).length ? b.sections.map(toEditorSection) : [newSection("text")]);
        setLinks((b.reference_links || []).map((l) => ({ key: uid(), title: l.title || "", url: l.url || "" })));
      })
      .catch((err) => alive && setError(errorText(err, "Could not load this blog.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [blogId]);

  const set = (patch) => setBlog((b) => ({ ...b, ...patch }));
  const patchSection = (i, patch) => setSections((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const removeSection = (i) => setSections((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : list));
  const moveSection = (i, dir) =>
    setSections((list) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const onDragStart = (e, i) => {
    dragFrom.current = i;
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };
  const onDrop = (e, to) => {
    e.preventDefault();
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null || from === to) return;
    setSections((list) => {
      const next = [...list];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const titleSlug = useMemo(() => (slugTouched ? blog.slug : slugify(blog.title)), [blog.slug, blog.title, slugTouched]);

  const buildBody = (status) => ({
    title: blog.title.trim(),
    slug: slugify(titleSlug),
    short_description: blog.short_description.trim(),
    author: blog.author.trim(),
    author_designation: blog.author_designation.trim(),
    category: blog.category,
    published_date: blog.published_date || null,
    thumbnail_url: blog.thumbnail_url.trim(),
    thumbnail_alt: blog.thumbnail_alt.trim(),
    status,
    publish_at: status === "scheduled" ? joinDateTime(blog.publish_date, blog.publish_time) : null,
    meta_title: blog.meta_title.trim(),
    meta_description: blog.meta_description.trim(),
    reference_links: links.filter((l) => l.url.trim()).map((l, i) => ({ title: l.title.trim(), url: l.url.trim(), position: i })),
    sections: sections.map((s, i) => {
      const base = { id: s.id, position: i, type: s.type, heading: s.heading.trim() };
      if (s.type === "text") return { ...base, content: s.content };
      if (s.type === "image") return { ...base, image_url: s.image_url.trim(), caption: s.caption.trim() };
      if (s.type === "table")
        return { ...base, has_header_row: s.has_header_row, table_data: s.table_data, caption: s.caption.trim() };
      return {
        ...base,
        link_url: s.link_url.trim(),
        link_title: s.link_title.trim(),
        link_description: s.link_description.trim(),
        link_image: s.link_image.trim(),
      };
    }),
  });

  const save = async (status) => {
    if (!blog.title.trim()) {
      setError("Give the blog a title.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (status === "scheduled" && !blog.publish_date) {
      setError("A scheduled blog needs a publish date and time.");
      return;
    }
    const bad = sections.findIndex(
      (s) => (s.type === "image" && !s.image_url.trim()) || (s.type === "link" && !s.link_url.trim())
    );
    if (bad > -1) {
      setError(`Section ${bad + 1}: add the ${sections[bad].type === "image" ? "image URL" : "link URL"} or remove the block.`);
      return;
    }

    setSaving(status);
    setError("");
    try {
      const body = buildBody(status);
      const res = blog.id
        ? await axiosInstance.put(API.update(blog.id), body)
        : await axiosInstance.post(API.create, body);
      const id = res.data?.id ?? blog.id;
      toast.success(
        status === "draft" ? "Saved as draft." : status === "scheduled" ? "Scheduled." : "Published — it is live now."
      );
      set({ id, slug: res.data?.slug || body.slug, status });
      setSlugTouched(true);
      onDone(status);
    } catch (err) {
      setError(errorText(err, "Could not save the blog."));
    } finally {
      setSaving("");
    }
  };

  if (loading)
    return (
      <div className="bu-loading">
        <LuLoaderCircle className="bu-spin" /> Loading the blog…
      </div>
    );

  const titleLeft = `${blog.title.length}/100`;
  const descLeft = `${blog.short_description.length}/160`;

  return (
    <>
      <header className="bu-row bu-page-head">
        <div>
          <button type="button" className="bu-btn bu-btn--ghost bu-btn--sm" onClick={onBack}>
            <LuArrowLeft /> All blogs
          </button>
          <h1>{blog.id ? "Edit Blog" : "Add New Blogs"}</h1>
          <p>
            Compose a new insight for the JuristBot Blog. Add images, links and tables as content blocks, then publish or
            schedule.
          </p>
        </div>
      </header>

      {error && (
        <p className="bu-row bu-error">
          <LuCircleAlert /> {error}
        </p>
      )}

      <div className="bu-grid-2">
        {/* ---------------- left: the article ---------------- */}
        <div className="bu-col">
          <section className="bu-card bu-row">
            <div className="bu-card-head">
              <h2>Compose New Insight</h2>
              <p>Basic details shown on the blog listing and article header.</p>
            </div>
            <div className="bu-card-body">
              <label className="bu-field">
                <span>
                  Blog Title <b className="bu-req">*</b>
                  <em className="bu-count">{titleLeft}</em>
                </span>
                <input
                  value={blog.title}
                  maxLength={100}
                  onChange={(e) => set({ title: e.target.value })}
                  placeholder="AI-Powered Judgement Analysis"
                />
              </label>

              <label className="bu-field">
                <span>
                  Short Description
                  <em className="bu-count">{descLeft}</em>
                </span>
                <textarea
                  rows={3}
                  maxLength={160}
                  value={blog.short_description}
                  onChange={(e) => set({ short_description: e.target.value })}
                  placeholder="Learn how to analyse a judgement with AI."
                />
              </label>

              <div className="bu-two">
                <label className="bu-field">
                  <span>Author</span>
                  <input value={blog.author} onChange={(e) => set({ author: e.target.value })} placeholder="Siva" />
                </label>
                <label className="bu-field">
                  <span>Author Designation</span>
                  <input
                    value={blog.author_designation}
                    onChange={(e) => set({ author_designation: e.target.value })}
                    placeholder="Legal Writer"
                  />
                </label>
                <label className="bu-field">
                  <span>Category</span>
                  <select value={blog.category} onChange={(e) => set({ category: e.target.value })}>
                    <option value="">Choose a category</option>
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="bu-field">
                  <span>Published Date</span>
                  <input type="date" value={blog.published_date} onChange={(e) => set({ published_date: e.target.value })} />
                </label>
              </div>
            </div>
          </section>

          <section className="bu-card bu-row">
            <div className="bu-card-head">
              <h2>Blog Content Sections</h2>
              <p>Build the article with text, image, table and link blocks. Drag the handle to reorder.</p>
            </div>
            <div className="bu-card-body">
              <div className="bu-sections">
                {sections.map((s, i) => (
                  <SectionCard
                    key={s.key}
                    section={s}
                    index={i}
                    total={sections.length}
                    patch={(p) => patchSection(i, p)}
                    remove={removeSection}
                    move={moveSection}
                    onDragStart={onDragStart}
                    onDragOver={onDragOver}
                    onDrop={onDrop}
                  />
                ))}
              </div>

              <div className="bu-addblock">
                <b>Add a content block</b>
                <span>Choose a block type to append a new section</span>
                <div className="bu-addblock-btns">
                  {BLOCKS.map((b) => {
                    const Icon = b.icon;
                    return (
                      <button
                        key={b.type}
                        type="button"
                        className="bu-block-btn"
                        onClick={() => setSections((list) => [...list, newSection(b.type)])}
                      >
                        <Icon />
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bu-save-row">
                <button type="button" className="bu-btn bu-btn--ghost" onClick={() => save("draft")} disabled={!!saving}>
                  {saving === "draft" ? <LuLoaderCircle className="bu-spin" /> : <LuSave />} Save As Draft
                </button>
                <button
                  type="button"
                  className="bu-btn bu-btn--primary"
                  onClick={() => save(blog.status === "scheduled" ? "scheduled" : "published")}
                  disabled={!!saving}
                >
                  {saving && saving !== "draft" ? <LuLoaderCircle className="bu-spin" /> : <LuSend />}
                  {blog.status === "scheduled" ? "Schedule Blog" : "Publish Blog"}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* ---------------- right rail ---------------- */}
        <aside className="bu-col">
          <section className="bu-card bu-row">
            <div className="bu-card-head">
              <h2>Blog Thumbnail</h2>
              <p>Shown on the blog list and social shares</p>
            </div>
            <div className="bu-card-body">
              <label className={`bu-drop${thumbBusy ? " is-busy" : ""}`}>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={thumbBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const preview = URL.createObjectURL(file);
                    set({ thumbnail_url: preview });
                    setThumbBusy(true);
                    try {
                      const url = await uploadImage(file, "thumbnails");
                      set({ thumbnail_url: url });
                      toast.success("Thumbnail uploaded.");
                    } catch (err) {
                      set({ thumbnail_url: "" });
                      toast.error(errorText(err, "Could not upload the thumbnail."));
                    } finally {
                      URL.revokeObjectURL(preview);
                      setThumbBusy(false);
                    }
                  }}
                />
                {thumbBusy ? (
                  <>
                    <LuLoaderCircle className="bu-spin" />
                    <span>Uploading…</span>
                  </>
                ) : blog.thumbnail_url ? (
                  <img className="bu-drop-img" src={blog.thumbnail_url} alt={blog.thumbnail_alt || "Thumbnail"} />
                ) : (
                  <>
                    <LuUpload />
                    <span>
                      Drag &amp; drop your image here <br /> or <b>browse files</b>
                    </span>
                    <small>PNG, JPG, WEBP · max 5 MB · 336 x 240 px</small>
                  </>
                )}
              </label>

              <div className="bu-or">OR PASTE A URL</div>
              <input
                value={blog.thumbnail_url}
                onChange={(e) => set({ thumbnail_url: e.target.value })}
                placeholder="https://example.com"
                aria-label="Thumbnail URL"
              />

              <label className="bu-field bu-mt">
                <span>Alt Text</span>
                <input
                  value={blog.thumbnail_alt}
                  onChange={(e) => set({ thumbnail_alt: e.target.value })}
                  placeholder="Beside a laptop…"
                />
                <small className="bu-hint">Used by screen readers and search engines</small>
              </label>
            </div>
          </section>

          <section className="bu-card bu-row">
            <div className="bu-card-head">
              <h2>Publishing</h2>
              <p>Status, schedule and visibility</p>
            </div>
            <div className="bu-card-body">
              <label className="bu-field">
                <span>Status</span>
                <select value={blog.status} onChange={(e) => set({ status: e.target.value })}>
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                </select>
              </label>
              {blog.status === "scheduled" && (
                <div className="bu-two">
                  <label className="bu-field">
                    <span>
                      <LuCalendar /> Publish Date
                    </span>
                    <input type="date" value={blog.publish_date} onChange={(e) => set({ publish_date: e.target.value })} />
                  </label>
                  <label className="bu-field">
                    <span>
                      <LuClock /> Time
                    </span>
                    <input type="time" value={blog.publish_time} onChange={(e) => set({ publish_time: e.target.value })} />
                  </label>
                </div>
              )}
            </div>
          </section>

          <section className="bu-card bu-row">
            <div className="bu-card-head">
              <h2>SEO &amp; Links</h2>
              <p>URL, meta data and reference links</p>
            </div>
            <div className="bu-card-body">
              <label className="bu-field">
                <span>
                  URL Slug <b className="bu-req">*</b>
                </span>
                <div className="bu-slug">
                  <span>{SITE}</span>
                  <input
                    value={titleSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      set({ slug: e.target.value });
                    }}
                    onBlur={(e) => set({ slug: slugify(e.target.value) })}
                    placeholder="ai-judgement-analysis"
                  />
                </div>
              </label>

              <label className="bu-field">
                <span>Meta Title</span>
                <input value={blog.meta_title} onChange={(e) => set({ meta_title: e.target.value })} placeholder="AI Judgement Ana…" />
              </label>

              <label className="bu-field">
                <span>Meta Description</span>
                <textarea
                  rows={3}
                  value={blog.meta_description}
                  onChange={(e) => set({ meta_description: e.target.value })}
                  placeholder="How AI reads and summarises court judgements"
                />
              </label>

              <div className="bu-field">
                <span>Reference Links</span>
                <ul className="bu-links">
                  {links.map((l, i) => (
                    <li key={l.key}>
                      <LuLink className="bu-link-ic" />
                      <div>
                        <input
                          value={l.title}
                          onChange={(e) => setLinks((list) => list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                          placeholder="Supreme Court-Judgements"
                          aria-label="Reference link title"
                        />
                        <input
                          className="bu-links-url"
                          value={l.url}
                          onChange={(e) => setLinks((list) => list.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                          placeholder="https://sci.gov.in/judgements"
                          aria-label="Reference link URL"
                        />
                      </div>
                      {l.url && (
                        <a href={l.url} target="_blank" rel="noreferrer" aria-label="Open link">
                          <LuExternalLink />
                        </a>
                      )}
                      <button
                        type="button"
                        className="bu-danger"
                        onClick={() => setLinks((list) => list.filter((_, j) => j !== i))}
                        aria-label="Remove link"
                      >
                        <LuTrash2 />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="bu-link-add"
                  onClick={() => setLinks((list) => [...list, { key: uid(), title: "", url: "" }])}
                >
                  <LuPlus /> Add Reference Link
                </button>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
};

/* ================================================================
   List — My Blogs + Drafts
   ================================================================ */
const BlogList = ({ categories, onOpen, onCreate }) => {
  const [tab, setTab] = useState("published");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("last_edited");
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axiosInstance.get(API.list, {
        params: {
          tab: tab === "mine" ? "" : tab,
          category: category || undefined,
          search: search.trim() || undefined,
          sort,
          limit: 50,
        },
      });
      setRows(res.data?.blogs || []);
      setCounts(res.data?.counts || {});
    } catch (err) {
      setError(errorText(err, "Could not load the blogs."));
    } finally {
      setLoading(false);
    }
  }, [tab, category, search, sort]);

  useEffect(() => {
    const t = setTimeout(load, search ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const remove = async (row) => {
    if (!window.confirm(`Delete "${row.title}"? Users will no longer see it.`)) return;
    setBusyId(row.id);
    try {
      await axiosInstance.delete(API.remove(row.id));
      toast.success("Blog deleted.");
      load();
    } catch (err) {
      toast.error(errorText(err, "Could not delete the blog."));
    } finally {
      setBusyId(null);
    }
  };

  const isDrafts = tab === "draft";

  return (
    <>
      <header className="bu-row bu-list-head">
        <div className="bu-tabs">
          <button type="button" className={tab !== "draft" ? "is-on" : ""} onClick={() => setTab("published")}>
            My Blogs
          </button>
          <button type="button" className={isDrafts ? "is-on" : ""} onClick={() => setTab("draft")}>
            Drafts {counts.draft ? <em>{counts.draft}</em> : null}
          </button>
        </div>
        <button type="button" className="bu-btn bu-btn--primary" onClick={onCreate}>
          <LuPlus /> Create New Blog
        </button>
      </header>

      {!isDrafts && (
        <div className="bu-row bu-filters">
          <div className="bu-cats">
            <button type="button" className={!category ? "is-on" : ""} onClick={() => setCategory("")}>
              All
            </button>
            {categories.map((c) => (
              <button key={c.slug} type="button" className={category === c.slug ? "is-on" : ""} onClick={() => setCategory(c.slug)}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="bu-seg bu-seg--status">
            {["published", "scheduled"].map((s) => (
              <button key={s} type="button" className={tab === s ? "is-on" : ""} onClick={() => setTab(s)}>
                {STATUS_LABELS[s]} {counts[s] ? `(${counts[s]})` : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {isDrafts && (
        <div className="bu-row bu-card bu-drafts-bar">
          <b>Draft Blogs</b>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort drafts">
            <option value="last_edited">Sort by : Last Edited</option>
            <option value="title">Sort by : Title</option>
            <option value="published_date">Sort by : Date</option>
          </select>
          <label className="bu-search">
            <LuSearch />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Drafts" />
          </label>
        </div>
      )}

      {loading && (
        <div className="bu-row bu-loading">
          <LuLoaderCircle className="bu-spin" /> Loading…
        </div>
      )}

      {!loading && error && (
        <div className="bu-row bu-card bu-empty bu-empty--error">
          <LuCircleAlert />
          <p>{error}</p>
          <button type="button" className="bu-btn bu-btn--ghost" onClick={load}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="bu-row bu-card bu-empty">
          <LuInbox />
          <p>{isDrafts ? "No drafts yet." : "No blogs here yet."}</p>
          <button type="button" className="bu-btn bu-btn--primary" onClick={onCreate}>
            <LuPlus /> Create New Blog
          </button>
        </div>
      )}

      {/* cards — My Blogs */}
      {!loading && !error && !isDrafts && rows.length > 0 && (
        <div className="bu-row bu-cards">
          {rows.map((r) => (
            <article key={r.id} className="bu-blog-card">
              <div className="bu-blog-thumb">
                {r.thumbnail_url ? <img src={r.thumbnail_url} alt={r.thumbnail_alt || r.title} /> : <LuImage />}
                <span className={`bu-badge bu-badge--${r.status}`}>{STATUS_LABELS[r.status]}</span>
              </div>
              <div className="bu-blog-body">
                <h3>{r.title}</h3>
                <div className="bu-blog-meta">
                  <span>
                    <LuCalendar /> {formatDate(r.published_date || r.updated_at)}
                  </span>
                  <span className="bu-dot">|</span>
                  <span>{r.category_name || "—"}</span>
                </div>
                <div className="bu-blog-foot">
                  <a
                    className="bu-btn bu-btn--ghost bu-btn--sm"
                    href={`https://${SITE}${r.slug}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View Post
                  </a>
                  <div className="bu-blog-tools">
                    <button type="button" onClick={() => onOpen(r.id)} aria-label={`Edit ${r.title}`}>
                      <LuPencil />
                    </button>
                    <button
                      type="button"
                      className="bu-danger"
                      disabled={busyId === r.id}
                      onClick={() => remove(r)}
                      aria-label={`Delete ${r.title}`}
                    >
                      {busyId === r.id ? <LuLoaderCircle className="bu-spin" /> : <LuTrash2 />}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* rows — Drafts */}
      {!loading && !error && isDrafts && rows.length > 0 && (
        <div className="bu-row bu-card">
          <ul className="bu-draft-list">
            {rows.map((r) => (
              <li key={r.id}>
                <div className="bu-draft-thumb">
                  {r.thumbnail_url ? <img src={r.thumbnail_url} alt="" /> : <LuImage />}
                </div>
                <div className="bu-draft-text">
                  <h3>{r.title}</h3>
                  <p>{r.short_description || "No description yet…"}</p>
                  <div className="bu-blog-meta">
                    <span>
                      <LuCalendar /> {formatDate(r.updated_at)}
                    </span>
                    <span className="bu-dot">|</span>
                    <span>{r.category_name || "—"}</span>
                  </div>
                </div>
                <button type="button" className="bu-btn bu-btn--outline" onClick={() => onOpen(r.id)}>
                  Continue Editing
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
};

/* ================================================================
   Page
   ================================================================ */
const Blogupload = () => {
  const [params, setParams] = useSearchParams();
  const view = params.get("view");
  const editId = params.get("id");
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    let alive = true;
    axiosInstance
      .get(API.categories)
      .then((res) => alive && setCategories(res.data?.categories || []))
      .catch(() => alive && setCategories([]));
    return () => {
      alive = false;
    };
  }, []);

  const openList = () => setParams({});

  return (
    <div className="bu">
      <ToastContainer position="top-right" />
      {view === "editor" ? (
        <Editor
          key={editId || "new"}
          blogId={editId ? Number(editId) : null}
          categories={categories}
          onBack={openList}
          onDone={(status) => status !== "draft" && openList()}
        />
      ) : (
        <BlogList
          categories={categories}
          onCreate={() => setParams({ view: "editor" })}
          onOpen={(id) => setParams({ view: "editor", id: String(id) })}
        />
      )}
    </div>
  );
};

export default Blogupload;