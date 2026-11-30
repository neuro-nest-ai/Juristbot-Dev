const express = require("express");
const multer = require("multer");
const router = express.Router();
const blogController = require("../controllers/blogcontroller");

/* the file stays in memory and goes straight to S3 — nothing is written to disk */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

/* ---------------- admin ---------------- */
router.post("/uploadblog", blogController.uploadblog);                 // create
router.get("/blogs", blogController.listBlogs);                        // My Blogs + Drafts
router.get("/blogs/publish-due", blogController.publishDue);           // cron — keep ABOVE /blogs/:idOrSlug
router.get("/blogs/:idOrSlug", blogController.getBlog);                // open for editing
router.put("/blogs/:id", blogController.updateblog);                   // save the whole blog
router.patch("/blogs/:id/status", blogController.changeStatus);        // draft <-> scheduled <-> published
router.delete("/blogs/:id", blogController.deleteBlog);                // soft delete

/* one content block — the "Save Section" button */
router.post("/blogs/:id/sections", blogController.saveSection);
router.put("/blogs/:id/sections/:sectionId", blogController.saveSection);
router.delete("/blogs/:id/sections/:sectionId", blogController.deleteSection);

/* images -> S3 (thumbnail box + image block) */
router.post("/blog-image", upload.single("image"), blogController.uploadImage);
router.delete("/blog-image", blogController.deleteImage);

router.get("/blog-categories", blogController.listCategories);

/* ---------------- public website ---------------- */
router.get("/public/blogs", blogController.publicList);
router.get("/public/blogs/:slug", blogController.publicBlog);

/* multer errors (file too big, wrong field name) come back as JSON, not HTML */
router.use((err, req, res, next) => {
  if (err && err.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "That image is larger than 5 MB. Please upload a smaller one."
        : `Upload error: ${err.message}`;
    return res.status(400).json({ ok: false, message });
  }
  return next(err);
});

module.exports = router;