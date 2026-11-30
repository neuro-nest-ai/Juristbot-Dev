const { getPool } = require("../database/db");
const db = getPool();
const { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

/* ⚠️ same import your other controllers use — change this path if it differs */
const { getAwsSecrets } = require("../utils/razorpayvalut");

/* ================================================================
   S3
   ================================================================ */
let awsSecrets;
let s3Client;

(async () => {
  try {
    awsSecrets = await getAwsSecrets();

    s3Client = new S3Client({
      region: awsSecrets.region,
      credentials: {
        accessKeyId: awsSecrets.accessKeyId,
        secretAccessKey: awsSecrets.secretAccessKey,
      },
    });

    console.log("✅ Blog S3 client ready");
  } catch (error) {
    console.error("❌ Error initializing AWS S3 for blogs:", error);
  }
})();

/** the DB holds the S3 key; the API always returns a full URL */
const s3Url = (value) => {
  const key = value === undefined || value === null ? "" : String(value).trim();
  if (!key) return null;
  if (/^https?:\/\//i.test(key) || key.startsWith("data:")) return key; // already a URL, or pasted by hand
  if (!awsSecrets) return key;
  return `https://${awsSecrets.bucket}.s3.${awsSecrets.region}.amazonaws.com/${key.replace(/^\/+/, "")}`;
};

/** full URL -> the bare key, so a URL pasted back into the editor is stored tidily */
const s3Key = (value) => {
  const v = value === undefined || value === null ? "" : String(value).trim();
  if (!v || !awsSecrets) return v || null;
  const prefix = `https://${awsSecrets.bucket}.s3.${awsSecrets.region}.amazonaws.com/`;
  return v.startsWith(prefix) ? v.slice(prefix.length) : v;
};

/** is this file ours, and still there? */
const s3Exists = async (key) => {
  if (!key || !s3Client || !awsSecrets) return false;
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: awsSecrets.bucket, Key: String(key).trim() }));
    return true;
  } catch (err) {
    return false;
  }
};

const q = (conn, sql, params = []) =>
  new Promise((resolve, reject) => conn.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));

const getConn = () =>
  new Promise((resolve, reject) => db.getConnection((err, conn) => (err ? reject(err) : resolve(conn))));

const begin = (conn) => new Promise((resolve, reject) => conn.beginTransaction((e) => (e ? reject(e) : resolve())));
const commit = (conn) => new Promise((resolve, reject) => conn.commit((e) => (e ? reject(e) : resolve())));
const rollback = (conn) => new Promise((resolve) => conn.rollback(() => resolve()));

/* ---------------- helpers ---------------- */
const SECTION_TYPES = ["text", "image", "table", "link"];
const STATUSES = ["draft", "scheduled", "published"];

const str = (v, max) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return max ? s.slice(0, max) : s;
};

const slugify = (text) =>
  String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);

/** "2026-11-18T11:30:00.000Z" / "18 Nov 2026 11:30" -> "YYYY-MM-DD HH:MM:SS" */
const toDateTime = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const toDate = (v) => {
  const dt = toDateTime(v);
  return dt ? dt.slice(0, 10) : null;
};

/** MySQL JSON comes back parsed on mysql2, as a string on mysql */
const parseJson = (v, fallback = null) => {
  if (v === null || v === undefined) return fallback;
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch (e) {
    return fallback;
  }
};

/** rough "13 min read" from the text blocks */
const readMinutes = (sections) => {
  const words = (sections || [])
    .map((s) => `${s.heading || ""} ${String(s.content || "").replace(/<[^>]*>/g, " ")}`)
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
};

const fail = (res, code, message, extra = {}) => res.status(code).json({ ok: false, message, ...extra });

const serverError = (res, err, message) => {
  console.error(message, err);
  return res.status(500).json({ ok: false, message });
};

/* ---------------- validate + shape the body ---------------- */
const readBody = (body) => {
  const errors = [];

  const title = str(body.title, 200);
  if (!title) errors.push("Blog title is required.");

  let slug = slugify(body.slug || body.url_slug || title);
  if (!slug) errors.push("URL slug is required.");

  const status = String(body.status || "draft").toLowerCase();
  if (!STATUSES.includes(status)) errors.push(`status must be one of: ${STATUSES.join(", ")}.`);

  const publishAt = toDateTime(body.publish_at || body.publish_date);
  if (status === "scheduled" && !publishAt) errors.push("A scheduled blog needs publish_at (date + time).");

  const sections = Array.isArray(body.sections) ? body.sections : [];
  sections.forEach((s, i) => {
    const type = String(s.type || "").toLowerCase();
    if (!SECTION_TYPES.includes(type)) errors.push(`Section ${i + 1}: type must be text, image, table or link.`);
    if (type === "image" && !str(s.image_url)) errors.push(`Section ${i + 1}: an image block needs image_url.`);
    if (type === "link" && !str(s.link_url)) errors.push(`Section ${i + 1}: a link block needs link_url.`);
  });

  const links = Array.isArray(body.reference_links) ? body.reference_links.filter((l) => str(l && l.url)) : [];

  const blog = {
    title,
    slug,
    short_description: str(body.short_description, 300),
    author: str(body.author, 120),
    author_designation: str(body.author_designation, 120),
    category_slug: body.category ? slugify(body.category) : null,
    thumbnail_url: str(s3Key(body.thumbnail_url), 600),
    thumbnail_alt: str(body.thumbnail_alt, 255),
    status,
    published_date: toDate(body.published_date) || (status === "published" ? toDate(new Date()) : null),
    publish_at: publishAt,
    meta_title: str(body.meta_title, 255),
    meta_description: str(body.meta_description, 500),
    read_minutes: Number(body.read_minutes) || readMinutes(sections),
    created_by: Number(body.created_by || body.staff_id) || null,
  };

  return { errors, blog, sections, links };
};

/** one section -> the column values, in the order used by the INSERT below */
const sectionValues = (blogId, s, index) => {
  const type = String(s.type || "").toLowerCase();
  const table = Array.isArray(s.table_data) ? s.table_data : parseJson(s.table_data, null);
  return [
    blogId,
    Number.isFinite(Number(s.position)) ? Number(s.position) : index,
    type,
    str(s.heading, 255),
    type === "text" ? (s.content ? String(s.content) : null) : null,
    type === "image" ? str(s3Key(s.image_url), 600) : null,
    type === "image" || type === "table" ? str(s.caption || s.table_caption, 500) : null,
    s.has_header_row === false || s.has_header_row === 0 ? 0 : 1,
    type === "table" && table ? JSON.stringify(table) : null,
    type === "link" ? str(s.link_url, 600) : null,
    type === "link" ? str(s.link_title, 255) : null,
    type === "link" ? str(s.link_description, 500) : null,
    type === "link" ? str(s3Key(s.link_image), 600) : null,
  ];
};

const SECTION_COLS = `(blog_id, position, type, heading, content, image_url, caption,
   has_header_row, table_data, link_url, link_title, link_description, link_image)`;

const insertSections = async (conn, blogId, sections) => {
  if (!sections.length) return;
  const values = sections.map((s, i) => sectionValues(blogId, s, i));
  const placeholders = values.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?)").join(",");
  await q(conn, `INSERT INTO blog_sections ${SECTION_COLS} VALUES ${placeholders}`, values.flat());
};

const insertLinks = async (conn, blogId, links) => {
  if (!links.length) return;
  const values = links.map((l, i) => [blogId, str(l.title, 255), str(l.url, 600), Number(l.position) || i]);
  const placeholders = values.map(() => "(?,?,?,?)").join(",");
  await q(conn, `INSERT INTO blog_reference_links (blog_id, title, url, position) VALUES ${placeholders}`, values.flat());
};

/** rows from blog_sections -> the shape the editor sends back */
const shapeSection = (r) => {
  const base = { id: r.id, position: r.position, type: r.type, heading: r.heading };
  if (r.type === "text") return { ...base, content: r.content };
  if (r.type === "image") return { ...base, image_url: s3Url(r.image_url), caption: r.caption };
  if (r.type === "table")
    return { ...base, has_header_row: !!r.has_header_row, table_data: parseJson(r.table_data, []), caption: r.caption };
  return {
    ...base,
    link_url: r.link_url,
    link_title: r.link_title,
    link_description: r.link_description,
    link_image: s3Url(r.link_image),
  };
};

/** a blog row on its way out: the stored key becomes a full URL */
const shapeBlog = (row) => ({ ...row, thumbnail_url: s3Url(row.thumbnail_url) });

/* ================================================================
   POST /uploadblog          create a blog with all its sections
   ================================================================ */
exports.uploadblog = async (req, res) => {
  const { errors, blog, sections, links } = readBody(req.body || {});
  if (errors.length) return fail(res, 400, errors[0], { errors });

  let conn;
  try {
    conn = await getConn();

    // slug must be free
    const taken = await q(conn, "SELECT id FROM blogs WHERE slug = ? LIMIT 1", [blog.slug]);
    if (taken.length) {
      conn.release();
      return fail(res, 409, `The URL slug "${blog.slug}" is already used by another blog.`);
    }

    await begin(conn);

    const result = await q(
      conn,
      `INSERT INTO blogs
         (title, slug, short_description, author, author_designation, category_slug,
          thumbnail_url, thumbnail_alt, status, published_date, publish_at,
          meta_title, meta_description, read_minutes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        blog.title, blog.slug, blog.short_description, blog.author, blog.author_designation, blog.category_slug,
        blog.thumbnail_url, blog.thumbnail_alt, blog.status, blog.published_date, blog.publish_at,
        blog.meta_title, blog.meta_description, blog.read_minutes, blog.created_by,
      ]
    );
    const blogId = result.insertId;

    await insertSections(conn, blogId, sections);
    await insertLinks(conn, blogId, links);
    await commit(conn);
    conn.release();

    return res.status(201).json({ ok: true, id: blogId, slug: blog.slug, status: blog.status });
  } catch (err) {
    if (conn) {
      await rollback(conn);
      conn.release();
    }
    if (err && err.code === "ER_DUP_ENTRY") return fail(res, 409, "That URL slug is already used.");
    return serverError(res, err, "Could not save the blog.");
  }
};

/* ================================================================
   PUT /blogs/:id            update everything (sections replaced)
   ================================================================ */
exports.updateblog = async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return fail(res, 400, "Blog id is required.");

  const { errors, blog, sections, links } = readBody(req.body || {});
  if (errors.length) return fail(res, 400, errors[0], { errors });

  let conn;
  try {
    conn = await getConn();

    const rows = await q(conn, "SELECT id FROM blogs WHERE id = ? AND deleted_at IS NULL LIMIT 1", [id]);
    if (!rows.length) {
      conn.release();
      return fail(res, 404, "Blog not found.");
    }

    const taken = await q(conn, "SELECT id FROM blogs WHERE slug = ? AND id <> ? LIMIT 1", [blog.slug, id]);
    if (taken.length) {
      conn.release();
      return fail(res, 409, `The URL slug "${blog.slug}" is already used by another blog.`);
    }

    await begin(conn);

    await q(
      conn,
      `UPDATE blogs SET
         title = ?, slug = ?, short_description = ?, author = ?, author_designation = ?, category_slug = ?,
         thumbnail_url = ?, thumbnail_alt = ?, status = ?, published_date = ?, publish_at = ?,
         meta_title = ?, meta_description = ?, read_minutes = ?
       WHERE id = ?`,
      [
        blog.title, blog.slug, blog.short_description, blog.author, blog.author_designation, blog.category_slug,
        blog.thumbnail_url, blog.thumbnail_alt, blog.status, blog.published_date, blog.publish_at,
        blog.meta_title, blog.meta_description, blog.read_minutes, id,
      ]
    );

    // the editor always sends the whole article, so replace the blocks
    await q(conn, "DELETE FROM blog_sections WHERE blog_id = ?", [id]);
    await q(conn, "DELETE FROM blog_reference_links WHERE blog_id = ?", [id]);
    await insertSections(conn, id, sections);
    await insertLinks(conn, id, links);

    await commit(conn);
    conn.release();
    return res.json({ ok: true, id, slug: blog.slug, status: blog.status });
  } catch (err) {
    if (conn) {
      await rollback(conn);
      conn.release();
    }
    if (err && err.code === "ER_DUP_ENTRY") return fail(res, 409, "That URL slug is already used.");
    return serverError(res, err, "Could not update the blog.");
  }
};

/* ================================================================
   POST /blogs/:id/sections          "Save Section" (one block)
   PUT  /blogs/:id/sections/:sid
   ================================================================ */
exports.saveSection = async (req, res) => {
  const blogId = Number(req.params.id);
  const sectionId = Number(req.params.sectionId) || Number(req.body.id) || null;
  if (!blogId) return fail(res, 400, "Blog id is required.");

  const s = req.body || {};
  const type = String(s.type || "").toLowerCase();
  if (!SECTION_TYPES.includes(type)) return fail(res, 400, "type must be text, image, table or link.");

  try {
    const blog = await q(db, "SELECT id FROM blogs WHERE id = ? AND deleted_at IS NULL LIMIT 1", [blogId]);
    if (!blog.length) return fail(res, 404, "Blog not found.");

    const v = sectionValues(blogId, s, Number(s.position) || 0);

    if (sectionId) {
      const result = await q(
        db,
        `UPDATE blog_sections SET
           position = ?, type = ?, heading = ?, content = ?, image_url = ?, caption = ?,
           has_header_row = ?, table_data = ?, link_url = ?, link_title = ?, link_description = ?, link_image = ?
         WHERE id = ? AND blog_id = ?`,
        [...v.slice(1), sectionId, blogId]
      );
      if (!result.affectedRows) return fail(res, 404, "Section not found.");
      return res.json({ ok: true, id: sectionId });
    }

    const result = await q(db, `INSERT INTO blog_sections ${SECTION_COLS} VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, v);
    return res.status(201).json({ ok: true, id: result.insertId });
  } catch (err) {
    return serverError(res, err, "Could not save the section.");
  }
};

/* DELETE /blogs/:id/sections/:sectionId */
exports.deleteSection = async (req, res) => {
  const blogId = Number(req.params.id);
  const sectionId = Number(req.params.sectionId);
  if (!blogId || !sectionId) return fail(res, 400, "Blog id and section id are required.");
  try {
    const result = await q(db, "DELETE FROM blog_sections WHERE id = ? AND blog_id = ?", [sectionId, blogId]);
    if (!result.affectedRows) return fail(res, 404, "Section not found.");
    return res.json({ ok: true });
  } catch (err) {
    return serverError(res, err, "Could not delete the section.");
  }
};

/* ================================================================
   GET /blogs        admin list — My Blogs + Drafts
   ?tab=all|published|scheduled|draft  &category= &search= &page=1 &limit=12
   &sort=last_edited|published_date|title
   ================================================================ */
exports.listBlogs = async (req, res) => {
  const tab = String(req.query.tab || "all").toLowerCase();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 12));
  const offset = (page - 1) * limit;

  const where = ["b.deleted_at IS NULL"];
  const params = [];

  if (STATUSES.includes(tab)) {
    where.push("b.status = ?");
    params.push(tab);
  }
  if (req.query.category) {
    where.push("b.category_slug = ?");
    params.push(slugify(req.query.category));
  }
  if (str(req.query.search)) {
    where.push("(b.title LIKE ? OR b.short_description LIKE ? OR b.slug LIKE ?)");
    const like = `%${str(req.query.search)}%`;
    params.push(like, like, like);
  }

  const sortMap = {
    last_edited: "b.updated_at DESC",
    published_date: "b.published_date DESC, b.updated_at DESC",
    title: "b.title ASC",
  };
  const orderBy = sortMap[String(req.query.sort || "last_edited")] || sortMap.last_edited;
  const sql = `
    SELECT b.id, b.title, b.slug, b.short_description, b.author, b.author_designation,
           b.category_slug, c.name AS category_name, b.thumbnail_url, b.thumbnail_alt,
           b.status, b.published_date, b.publish_at, b.read_minutes,
           b.created_at, b.updated_at,
           (SELECT COUNT(*) FROM blog_sections s WHERE s.blog_id = b.id) AS section_count
      FROM blogs b
      LEFT JOIN blog_categories c ON c.slug = b.category_slug
     WHERE ${where.join(" AND ")}
     ORDER BY ${orderBy}
     LIMIT ? OFFSET ?`;

  try {
    const rows = await q(db, sql, [...params, limit, offset]);
    const countRows = await q(db, `SELECT COUNT(*) AS total FROM blogs b WHERE ${where.join(" AND ")}`, params);
    const counts = await q(
      db,
      `SELECT status, COUNT(*) AS n FROM blogs WHERE deleted_at IS NULL GROUP BY status`
    );

    const byStatus = { draft: 0, scheduled: 0, published: 0 };
    counts.forEach((r) => {
      byStatus[r.status] = Number(r.n);
    });

    return res.json({
      ok: true,
      blogs: rows.map(shapeBlog),
      total: Number(countRows[0].total),
      page,
      limit,
      counts: { ...byStatus, all: byStatus.draft + byStatus.scheduled + byStatus.published },
    });
  } catch (err) {
    return serverError(res, err, "Could not load the blogs.");
  }
};

/* ================================================================
   GET /blogs/:idOrSlug      one blog with sections + reference links
   ================================================================ */
exports.getBlog = async (req, res) => {
  const key = String(req.params.idOrSlug || req.params.id || "");
  if (!key) return fail(res, 400, "Blog id or slug is required.");

  const byId = /^\d+$/.test(key);
  try {
    const rows = await q(
      db,
      `SELECT b.*, c.name AS category_name
         FROM blogs b
         LEFT JOIN blog_categories c ON c.slug = b.category_slug
        WHERE ${byId ? "b.id = ?" : "b.slug = ?"} AND b.deleted_at IS NULL
        LIMIT 1`,
      [byId ? Number(key) : key]
    );
    if (!rows.length) return fail(res, 404, "Blog not found.");

    const blog = rows[0];
    const sections = await q(
      db,
      "SELECT * FROM blog_sections WHERE blog_id = ? ORDER BY position ASC, id ASC",
      [blog.id]
    );
    const links = await q(
      db,
      "SELECT id, title, url, position FROM blog_reference_links WHERE blog_id = ? ORDER BY position ASC, id ASC",
      [blog.id]
    );

    return res.json({
      ok: true,
      blog: { ...shapeBlog(blog), sections: sections.map(shapeSection), reference_links: links },
    });
  } catch (err) {
    return serverError(res, err, "Could not load the blog.");
  }
};

/* ================================================================
   PATCH /blogs/:id/status   { status, publish_at }
   ================================================================ */
exports.changeStatus = async (req, res) => {
  const id = Number(req.params.id);
  const status = String((req.body && req.body.status) || "").toLowerCase();
  if (!id) return fail(res, 400, "Blog id is required.");
  if (!STATUSES.includes(status)) return fail(res, 400, `status must be one of: ${STATUSES.join(", ")}.`);

  const publishAt = toDateTime(req.body && req.body.publish_at);
  if (status === "scheduled" && !publishAt) return fail(res, 400, "A scheduled blog needs publish_at.");

  try {
    const result = await q(
      db,
      `UPDATE blogs
          SET status = ?,
              publish_at = ?,
              published_date = CASE WHEN ? = 'published' THEN COALESCE(published_date, CURDATE()) ELSE published_date END
        WHERE id = ? AND deleted_at IS NULL`,
      [status, status === "scheduled" ? publishAt : null, status, id]
    );
    if (!result.affectedRows) return fail(res, 404, "Blog not found.");
    return res.json({ ok: true, id, status });
  } catch (err) {
    return serverError(res, err, "Could not change the status.");
  }
};

/* ================================================================
   DELETE /blogs/:id         soft delete (slug is freed for reuse)
   ================================================================ */
exports.deleteBlog = async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return fail(res, 400, "Blog id is required.");
  try {
    const result = await q(
      db,
      `UPDATE blogs
          SET deleted_at = NOW(),
              slug = CONCAT(LEFT(slug, 180), '-deleted-', id)
        WHERE id = ? AND deleted_at IS NULL`,
      [id]
    );
    if (!result.affectedRows) return fail(res, 404, "Blog not found.");
    return res.json({ ok: true, id });
  } catch (err) {
    return serverError(res, err, "Could not delete the blog.");
  }
};

/* ================================================================
   POST /blog-image      multipart/form-data, field name "image"
   The editor's thumbnail box and image block both post here and
   get back a URL they can show straight away.
   Body (optional): folder = "thumbnails" | "images"
   ================================================================ */
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/svg+xml"];

const safeName = (name) =>
  String(name || "image")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-80) || "image";

exports.uploadImage = async (req, res) => {
  if (!req.file) return fail(res, 400, "No image was received. Send it as form-data with the field name \"image\".");
  if (!s3Client || !awsSecrets) return fail(res, 503, "Image storage is not ready yet. Please try again in a moment.");

  const mime = String(req.file.mimetype || "").toLowerCase();
  if (!IMAGE_TYPES.includes(mime)) return fail(res, 400, "Only JPG, PNG, WEBP, GIF, AVIF or SVG images are allowed.");

  const folder = String((req.body && req.body.folder) || "").toLowerCase() === "thumbnails"
    ? "blog_thumbnails"
    : "blog_images";
  const key = `${folder}/${Date.now()}_${safeName(req.file.originalname)}`;

  try {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: awsSecrets.bucket,
        Key: key,
        Body: req.file.buffer,
        ContentType: req.file.mimetype,
      })
    );

    return res.status(201).json({
      ok: true,
      key,
      url: s3Url(key),
      size: req.file.size,
      type: mime,
    });
  } catch (err) {
    return serverError(res, err, "Could not upload the image.");
  }
};

/* ================================================================
   DELETE /blog-image     { key }  — only for files in our folders
   ================================================================ */
exports.deleteImage = async (req, res) => {
  const key = s3Key((req.body && (req.body.key || req.body.url)) || req.query.key);
  if (!key) return fail(res, 400, "The image key is required.");
  if (!/^blog_(images|thumbnails)\//.test(key)) return fail(res, 400, "That file does not belong to the blog folders.");
  if (!s3Client || !awsSecrets) return fail(res, 503, "Image storage is not ready yet.");

  try {
    const exists = await s3Exists(key);
    if (!exists) return res.json({ ok: true, key, deleted: false });
    await s3Client.send(new DeleteObjectCommand({ Bucket: awsSecrets.bucket, Key: key }));
    return res.json({ ok: true, key, deleted: true });
  } catch (err) {
    return serverError(res, err, "Could not delete the image.");
  }
};

/* ================================================================
   GET /blog-categories
   ================================================================ */
exports.listCategories = async (req, res) => {
  try {
    const rows = await q(
      db,
      `SELECT c.id, c.name, c.slug,
              (SELECT COUNT(*) FROM blogs b
                WHERE b.category_slug = c.slug AND b.deleted_at IS NULL AND b.status = 'published') AS published_count
         FROM blog_categories c
        WHERE c.is_active = 1
        ORDER BY c.position ASC, c.name ASC`
    );
    return res.json({ ok: true, categories: rows });
  } catch (err) {
    return serverError(res, err, "Could not load the categories.");
  }
};

/* ================================================================
   PUBLIC — for the website (Blogindex.jsx and the article page)
   Only published posts, and scheduled ones whose time has passed.
   ================================================================ */
const LIVE = `b.deleted_at IS NULL
  AND (b.status = 'published' OR (b.status = 'scheduled' AND b.publish_at IS NOT NULL AND b.publish_at <= NOW()))`;

/* GET /public/blogs?category=&search=&page=&limit= */
exports.publicList = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 9));
  const offset = (page - 1) * limit;

  const where = [LIVE];
  const params = [];
  if (req.query.category) {
    where.push("b.category_slug = ?");
    params.push(slugify(req.query.category));
  }
  if (str(req.query.search)) {
    where.push("(b.title LIKE ? OR b.short_description LIKE ?)");
    const like = `%${str(req.query.search)}%`;
    params.push(like, like);
  }

  try {
    const rows = await q(
      db,
      `SELECT b.id, b.title, b.slug, b.short_description, b.author, b.author_designation,
              b.category_slug, c.name AS category_name, b.thumbnail_url, b.thumbnail_alt,
              b.published_date, b.read_minutes
         FROM blogs b
         LEFT JOIN blog_categories c ON c.slug = b.category_slug
        WHERE ${where.join(" AND ")}
        ORDER BY b.published_date DESC, b.id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const countRows = await q(db, `SELECT COUNT(*) AS total FROM blogs b WHERE ${where.join(" AND ")}`, params);
    return res.json({ ok: true, blogs: rows.map(shapeBlog), total: Number(countRows[0].total), page, limit });
  } catch (err) {
    return serverError(res, err, "Could not load the blogs.");
  }
};

/* GET /public/blogs/:slug */
exports.publicBlog = async (req, res) => {
  const slug = String(req.params.slug || "");
  if (!slug) return fail(res, 400, "Slug is required.");
  try {
    const rows = await q(
      db,
      `SELECT b.id, b.title, b.slug, b.short_description, b.author, b.author_designation,
              b.category_slug, c.name AS category_name, b.thumbnail_url, b.thumbnail_alt,
              b.published_date, b.read_minutes, b.meta_title, b.meta_description
         FROM blogs b
         LEFT JOIN blog_categories c ON c.slug = b.category_slug
        WHERE b.slug = ? AND ${LIVE}
        LIMIT 1`,
      [slug]
    );
    if (!rows.length) return fail(res, 404, "Blog not found.");

    const blog = rows[0];
    const sections = await q(db, "SELECT * FROM blog_sections WHERE blog_id = ? ORDER BY position ASC, id ASC", [blog.id]);
    const links = await q(
      db,
      "SELECT title, url FROM blog_reference_links WHERE blog_id = ? ORDER BY position ASC, id ASC",
      [blog.id]
    );
    return res.json({
      ok: true,
      blog: { ...shapeBlog(blog), sections: sections.map(shapeSection), reference_links: links },
    });
  } catch (err) {
    return serverError(res, err, "Could not load the blog.");
  }
};

/* ================================================================
   Scheduled -> published.  Call it from a cron every few minutes:
   GET /blogs/publish-due
   ================================================================ */
exports.publishDue = async (req, res) => {
  try {
    const result = await q(
      db,
      `UPDATE blogs
          SET status = 'published',
              published_date = COALESCE(published_date, DATE(publish_at))
        WHERE status = 'scheduled'
          AND deleted_at IS NULL
          AND publish_at IS NOT NULL
          AND publish_at <= NOW()`
    );
    return res.json({ ok: true, published: result.affectedRows });
  } catch (err) {
    return serverError(res, err, "Could not publish the due blogs.");
  }
};