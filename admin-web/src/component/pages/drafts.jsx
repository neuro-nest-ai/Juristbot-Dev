import React, { useState, useEffect, useRef } from 'react';
import "../style/SubscriptionPlans.css";
import axios from "axios";
import axiosInstance from "../config/config";
import { ToastContainer, toast } from "react-toastify";
import 'react-toastify/dist/ReactToastify.css';
import Pagination from '@mui/material/Pagination';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/* Date range picker — same library the Dashboard uses (needs date-fns v2) */
import { DateRange } from "react-date-range";
import { format, startOfDay, endOfDay, isSameDay } from "date-fns";
import { enUS } from 'date-fns/locale';
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";


const normalizeMarkdownContent = (text) => {
  if (!text) return text;

  text = text.replace(/\t/g, '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0');

  const isTableRow = (line) => /^\s*\|.*\|\s*$/.test(line);
  const lines = text.split('\n');
  const result = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const prevLine = result[result.length - 1];

    if (isTableRow(line)) {
      if (prevLine !== undefined && prevLine.trim() !== '' && !isTableRow(prevLine)) {
        result.push(''); // blank line before table
      }
      result.push(line);
      const nextLine = lines[i + 1];
      if (nextLine !== undefined && nextLine.trim() !== '' && !isTableRow(nextLine)) {
        result.push(''); 
      }
    } else {
      if (line.trim() !== '' && i < lines.length - 1) {
        line = line.replace(/[ \t]+$/, '') + '  ';
      }
      result.push(line);
    }
  }

  return result.join('\n');
};

// Reads "2026-11-11 15:45:29", "2026-11-11T15:45:29", or an ISO string with Z.
// Returns a Date, or null if it can't be read.
const parseCreatedAt = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const d = new Date(String(value).trim().replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
};

function Drafts() {
  const [drafts, setDrafts] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 17;
  const [showModal, setShowModal] = useState(false);
  const [selectedDraft, setSelectedDraft] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [addModal, setAddModal] = useState(false);
  const [form, setForm] = useState({
    draft_name: "",
    draft_type: "",
    sub_type_name: "",
  });
  const [deleteModal, setDeleteModal] = useState(false);
  const [deleteDraft, setDeleteDraft] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // ✅ Fetch (vector) modal state
  const [fetchModal, setFetchModal] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchedDraft, setFetchedDraft] = useState(null);
  const [fetchedResult, setFetchedResult] = useState(null);
  const [fetchError, setFetchError] = useState(null);
  const [editedContent, setEditedContent] = useState("");
  const [isEditingContent, setIsEditingContent] = useState(false);
  const [editMode, setEditMode] = useState("text"); // "text" | "file"
  const [replaceFile, setReplaceFile] = useState(null);
  const [isSubmittingDraft, setIsSubmittingDraft] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);
  const [searchTerm, setSearchTerm] = useState("");

  // ✅ Date filter (Created At)
  const [dateOpen, setDateOpen] = useState(false);
  const [dateRange, setDateRange] = useState({ startDate: null, endDate: null }); // null = "All dates"
  const dateRef = useRef(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  const openModal = (draft) => {
    setSelectedDraft(draft);
    setShowModal(true);
  };

  const closeModal = () => { setShowModal(false); };
  const handlePageChange = (event, value) => {
    setCurrentPage(value);
  };


  const openNewModal = () => {
    setAddModal(true);
  };

  const closeNewModal = () => {
    setAddModal(false);
  };

  /* ---------------- filtering ---------------- */
  const search = searchTerm.trim().toLowerCase();
  const dateActive = Boolean(dateRange.startDate && dateRange.endDate);

  const filteredDrafts = drafts.filter((d) => {
    // search filter
    if (search) {
      const hit = [d.draft_name, d.draft_type, d.sub_type_name].some((v) =>
        String(v ?? "").toLowerCase().includes(search)
      );
      if (!hit) return false;
    }
    // date filter (inclusive of both the start day and the end day)
    if (dateActive) {
      const created = parseCreatedAt(d.created_at);
      if (!created) return false;
      if (created < startOfDay(dateRange.startDate) || created > endOfDay(dateRange.endDate)) return false;
    }
    return true;
  });

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentDrafts = filteredDrafts.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredDrafts.length / itemsPerPage);

  // if the list shrinks (delete / new filter), never stay on a page that no longer exists
  useEffect(() => {
    if (currentPage > 1 && currentPage > totalPages) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages]);

  const handleSearch = (e) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1); // results start from the first page
  };

  const handleDateChange = (item) => {
    const { startDate, endDate } = item.selection;
    setDateRange({ startDate, endDate });
    setCurrentPage(1);
  };

  const clearDates = () => {
    setDateRange({ startDate: null, endDate: null });
    setCurrentPage(1);
    setDateOpen(false);
  };

  const dateLabel = !dateActive
    ? "All dates"
    : isSameDay(dateRange.startDate, dateRange.endDate)
      ? format(dateRange.startDate, "MMM d, yyyy")
      : `${format(dateRange.startDate, "MMM d, yyyy")} – ${format(dateRange.endDate, "MMM d, yyyy")}`;

  const today = new Date();
  const pickerStart = dateRange.startDate || today;
  const pickerEnd = dateRange.endDate || today;


  const fetchDrafts = async () => {
    try {
      const response = await axiosInstance.get(`/admin/legal_draft_pricing`);
      setDrafts(response.data.data || []);
    } catch (error) {
      console.error("Error fetching draft pricing:", error);
      toast.error("Failed to load draft pricing.");
    }
  };
  useEffect(() => {
    fetchDrafts();
  }, []);

  // ✅ close the open ⋮ menu when clicking anywhere outside it
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // ✅ close the date picker on outside click or Escape
  useEffect(() => {
    if (!dateOpen) return undefined;
    const handleClickOutside = (e) => {
      if (dateRef.current && !dateRef.current.contains(e.target)) {
        setDateOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setDateOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [dateOpen]);

  const toggleMenu = (id) => {
    setOpenMenuId((prev) => (prev === id ? null : id));
  };

  const handleFetch = async (draft) => {
    setFetchedDraft(draft);
    setFetchModal(true);
    setIsFetching(true);
    setFetchedResult(null);
    setFetchError(null);
    setEditedContent("");
    setIsEditingContent(false);
    setEditMode("text");
    setReplaceFile(null);
    try {
      const response = await axios.get(`https://model.juristbot.ai/drafts/fetch`, {
        params: { document_ids: draft.document_id }
      });
      setFetchedResult(response.data);
      const doc = response.data?.documents?.[0];
      setEditedContent(doc?.content || "");
    } catch (error) {
      console.error("Fetch Error:", error);
      setFetchError("Failed to fetch draft data.");
      toast.error("Failed to fetch draft data.");
    } finally {
      setIsFetching(false);
    }
  };

  const closeFetchModal = () => {
    setFetchModal(false);
    setFetchedDraft(null);
    setFetchedResult(null);
    setFetchError(null);
    setEditedContent("");
    setIsEditingContent(false);
    setEditMode("text");
    setReplaceFile(null);
  };

  // ✅ true when the fetch returned an existing document for this draft
  const hasExistingDoc = !!fetchedResult?.documents?.[0];

  const handleSubmitDraft = async () => {
    if (editMode === "file" && !replaceFile) {
      toast.error("Please choose a file first");
      return;
    }

    if (editMode === "text" && !hasExistingDoc && !editedContent.trim()) {
      toast.error("Please enter some content first");
      return;
    }

    setIsSubmittingDraft(true);
    try {
      if (!hasExistingDoc && editMode === "file") {
        // ✅ No document yet -> upload as a new document (same API as Add new)
        const formData = new FormData();
        formData.append("file", replaceFile);
        formData.append("name", fetchedDraft.document_id);
        await axios.post(`https://model.juristbot.ai/drafts/upload`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        const formData = new FormData();
        formData.append("document_id", fetchedDraft.document_id);
        if (editMode === "text") {
          formData.append("content", editedContent);
        }

        if (editMode === "file" && replaceFile) {
          formData.append("file", replaceFile);
        }

        await axios.put(`https://model.juristbot.ai/drafts/update`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      toast.success(
        !hasExistingDoc
          ? "Draft content added successfully"
          : editMode === "file"
            ? "Draft file replaced successfully"
            : "Draft content updated successfully"
      );
      setReplaceFile(null);
      setIsEditingContent(false);
      setEditMode("text");
      closeFetchModal();
    } catch (error) {
      console.error("Update Draft Error:", error);
      toast.error("Failed to update draft");
    } finally {
      setIsSubmittingDraft(false);
    }
  };


  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      // ✅ STEP 1: DB delete (id use)
      await axiosInstance.delete(`/admin/deletedraft/${deleteDraft.id}`);

      // ✅ STEP 2: Vector delete (draft_name use)
      await axios.delete(
        `https://model.juristbot.ai/drafts/delete`,
        { data: { document_id: deleteDraft?.document_id } }
      );

      toast.success("Draft deleted successfully");
      setDeleteModal(false);
      setDeleteDraft(null);
      fetchDrafts();

    } catch (error) {
      toast.error("Failed to delete draft");
      console.error("Delete Error:", error);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await axiosInstance.put(`/admin/legal_draft_pricing/${selectedDraft.id}`, selectedDraft);
      toast.success("Draft updated successfully");
      fetchDrafts();
      setTimeout(() => {
        closeModal();
      }, 1000);
    } catch (err) {
      toast.error("Update failed");
      console.log(err, "Update failed")
    } finally {
      setIsSaving(false);
    }
  };

const handleAddDraft = async () => {
  setIsSaving(true);
  try {
    // ✅ STEP 1: Save draft details -> get the new id
    const res = await axiosInstance.post(`/admin/add_legal_draft`, {
      draft_name: form.draft_name,
      draft_type: form.draft_type,
      sub_type_name: form.sub_type_name,
    });

    const newId = res.data?.id;
    const name = res.data?.name;
    if (!newId) throw new Error("Draft id not returned from add_legal_draft");

    // ✅ STEP 2: Upload file with name = id
    if (form.draft_file) {
      const formData = new FormData();
      formData.append("file", form.draft_file);
      formData.append("name", name); // use the name returned from the API
      formData.append("id", String(newId));   // was form.draft_name

      await axios.post(`https://model.juristbot.ai/drafts/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
    }

    toast.success("Draft added successfully");
    setAddModal(false);
    setForm({ draft_name: "", draft_type: "", sub_type_name: "", draft_file: null });
    fetchDrafts();
  } catch (error) {
    toast.error("Failed to add draft");
    console.error("Add Draft Error:", error);
  } finally {
    setIsSaving(false);
  }
};


  return (
    <div className='Teams'>
      <ToastContainer />
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div className=''>
          <h6 className='inboxhead'>Legal Draft</h6>
        </div>
        <div className='button-group-ul d-flex align-items-center gap-2'>
          {/* ✅ Date filter */}
          <div className="date-filter" ref={dateRef}>
            <button
              type="button"
              className={`date-filter-btn${dateActive ? " is-active" : ""}`}
              onClick={() => setDateOpen((o) => !o)}
              aria-haspopup="dialog"
              aria-expanded={dateOpen}
            >
              <span>{dateLabel}</span>
              <span className="date-filter-caret" aria-hidden="true">{dateOpen ? "▲" : "▼"}</span>
            </button>

            {dateOpen && (
              <div className="date-filter-pop" role="dialog" aria-label="Filter by created date">
                <div className="date-filter-inputs">
                  <div className="date-filter-box">{format(pickerStart, "MMM d, yyyy")}</div>
                  <div className="date-filter-box">{format(pickerEnd, "MMM d, yyyy")}</div>
                </div>

                <DateRange
                  ranges={[{ startDate: pickerStart, endDate: pickerEnd, key: "selection" }]}
                  onChange={handleDateChange}
                  locale={enUS}
                  months={1}
                  direction="vertical"
                  maxDate={new Date()}
                  showDateDisplay={false}
                  editableDateInputs={false}
                  moveRangeOnFirstSelection={false}
                  rangeColors={["#FBBF24"]}
                  color="#FBBF24"
                />

                <div className="date-filter-foot">
                  <button type="button" className="date-filter-clear" onClick={clearDates} disabled={!dateActive}>
                    Clear
                  </button>
                  <button type="button" className="date-filter-done" onClick={() => setDateOpen(false)}>
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          <input
            type='search'
            className='form-control search-bar-ul'
            placeholder='Search draft name or type...'
            value={searchTerm}
            onChange={handleSearch}
          />
          <button type="button" className='Add-new-btn' onClick={openNewModal}>Add new</button>
        </div>
      </div>
      <div className="common-overall-container mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className="text-center">S.no</th>
                <th>Draft_name</th>
                <th>Draft_type</th>
                <th>Sub_draft_type</th>
                <th className="text-center">Created At</th>
                <th className="text-center">Action</th>
              </tr>
            </thead>
            <tbody className="tbody-responsive-container">
              {currentDrafts.map((draft, index) => (
                <tr key={draft.id || index} className="email-item">
                  <td className="text-center">{indexOfFirstItem + index + 1}</td>
                  <td>{draft.draft_name}</td>
                  <td>{draft.draft_type}</td>
                  <td>{draft.sub_type_name || "--"}</td>
                  <td>{draft.created_at || "--"}</td>
                  <td className="text-center position-relative">
                    <button
                      type="button"
                      className="kebab-menu-btn"
                      onClick={() => toggleMenu(draft.id || index)}
                      aria-label="Open actions menu"
                    >
                      ⋮
                    </button>

                    {openMenuId === (draft.id || index) && (
                      <div className="kebab-dropdown" ref={menuRef}>
                        <button
                          type="button"
                          className="kebab-dropdown-item fetch-item"
                          onClick={() => {
                            handleFetch(draft);
                            setOpenMenuId(null);
                          }}
                        >
                          Fetch
                        </button>
                        <button
                          type="button"
                          className="kebab-dropdown-item edit-item"
                          onClick={() => {
                            openModal(draft);
                            setOpenMenuId(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="kebab-dropdown-item delete-item"
                          onClick={() => {
                            setDeleteDraft(draft);
                            setDeleteModal(true);
                            setOpenMenuId(null);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {currentDrafts.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center" style={{ padding: '40px', color: 'var(--text-3)' }}>
                    {search || dateActive
                      ? "No drafts match your filters."
                      : "No drafts yet. Use Add new to create one."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {totalPages > 1 && (
      <div className="d-flex justify-content-end mt-3">
        <Pagination
          count={totalPages}
          page={currentPage}
          onChange={handlePageChange}
          color="primary"
          siblingCount={1}
          boundaryCount={1}
        />
      </div>
      )}
      {showModal && selectedDraft && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content">
            <h5 className="modal-title-custom">{selectedDraft.draft_name}</h5>
            <div className='pt-2 row'>
              <div className='col-6 d-flex align-items-center'>
                Inr bot price
              </div>
              <div className='col-6 '>
                <input type="text" className='draft-input' value={selectedDraft.domestic_bot_price}
                  onChange={(e) =>
                    setSelectedDraft({ ...selectedDraft, domestic_bot_price: e.target.value })
                  } />
              </div>
            </div>
            <div className='pt-3 row'>
              <div className='col-6 d-flex align-items-center'>
                Draft Type
              </div>
              <div className='col-6 '>
                <input type="text" className='draft-input' value={selectedDraft.draft_type}
                  onChange={(e) =>
                    setSelectedDraft({ ...selectedDraft, draft_type: e.target.value })
                  } />
              </div>
            </div>
            <div className='pt-3 row'>
              <div className='col-6 d-flex align-items-center'>
                Sub Draft Type
              </div>
              <div className='col-6 '>
                <input type="text" className='draft-input' value={selectedDraft.sub_type_name}
                  onChange={(e) =>
                    setSelectedDraft({ ...selectedDraft, sub_type_name: e.target.value })
                  } />
              </div>
            </div>
           
            <div className='d-flex justify-content-end gap-2'>
              <button className="close-button-drafts" onClick={closeModal}>Close</button>
              <button className="Save-button-drafts" onClick={handleSave} disabled={isSaving}> {isSaving ? "Saving..." : "Save"}</button>
            </div>
          </div>
        </div>
      )}


      {addModal && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content">
            <h5 className="modal-title-custom" >Add New Draft</h5>
            <div className='pt-2 row'>
              <div className='col-6 d-flex align-items-center'>
                Draft Name
              </div>
              <div className='col-6 '>
                <input type="text"
                  className="draft-input"
                  name="draft_name"
                  placeholder="Enter Draft Name"
                  value={form.draft_name}
                  onChange={handleChange} />
              </div>
            </div>
            <div className='pt-3 row'>
              <div className='col-6 d-flex align-items-center'>
                Draft Type
              </div>
              <div className='col-6 '>
                <input type="text" className='draft-input' name="draft_type"
                  placeholder="Enter Draft Type"
                  value={form.draft_type}
                  onChange={handleChange} />
              </div>
            </div>
            <div className='pt-3 row'>
              <div className='col-6 d-flex align-items-center'>
                Sub Draft Type
              </div>
              <div className='col-6 '>
                <input type="text" className='draft-input' name="sub_type_name"
                  placeholder="sub draft type"
                  value={form.sub_type_name}
                  onChange={handleChange} />
              </div>
            </div>
            {/* Upload draft file - replace existing input */}
            <div className='pt-3 row'>
              <div className='col-6 d-flex align-items-center'>
                Upload draft file
              </div>
              <div className='col-6'>
                {form.draft_file ? (
                  <div className="file-chosen-box d-flex align-items-center gap-2 p-2">
                    <i className="ti ti-file" style={{ color: '#378ADD' }}></i>
                    <span className="text-truncate" style={{ fontSize: '12px', flex: 1 }}>{form.draft_file.name}</span>
                    <button type="button" onClick={() => setForm({ ...form, draft_file: null })}
                      style={{ background: 'none', border: 'none', color: '#E24B4A', cursor: 'pointer' }}>✕</button>
                  </div>
                ) : (
                  <label className="upload-zone-custom d-flex flex-column align-items-center justify-content-center"
                    style={{ border: '1.5px dashed #ccc', borderRadius: '8px', padding: '12px', cursor: 'pointer', background: '#fcfcfc' }}>
                    <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'none' }}
                      onChange={(e) => setForm({ ...form, draft_file: e.target.files[0] })} />
                    <span style={{ fontSize: '20px' }}>☁️</span>
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>Click to upload</span>
                    <span style={{ fontSize: '11px', color: '#888' }}>PDF, DOC, DOCX</span>
                  </label>
                )}
              </div>
            </div>
            <div className='d-flex justify-content-end gap-2'>
              <button className="close-button-drafts" onClick={closeNewModal}>Close</button>
              <button className="Save-button-drafts" onClick={handleAddDraft} disabled={isSaving}> {isSaving ? "Saving..." : "Save"}</button>
            </div>
          </div>
        </div>
      )}
      {deleteModal && deleteDraft && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content">
            <h5 className="modal-title-custom">Delete Draft</h5>
            <div className="pt-3 text-center">
              <p style={{ fontSize: '14px', color: '#444' }}>
                Are you sure you want to delete?
              </p>
              <p style={{ fontWeight: 600, fontSize: '15px', color: '#E24B4A' }}>
                "{deleteDraft.draft_name}"
              </p>
              <p style={{ fontSize: '12px', color: '#888' }}>
                This action cannot be undone.
              </p>
            </div>
            <div className="d-flex justify-content-end gap-2 pt-2">
              <button
                className="close-button-drafts"
                onClick={() => { setDeleteModal(false); setDeleteDraft(null); }}
              >
                Cancel
              </button>
              <button
                className="Save-button-drafts"
                style={{ background: '#E24B4A', borderColor: '#E24B4A' }}
                onClick={handleDelete}
                disabled={isDeleting}
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ✅ Fetch (vector data) result modal */}
      {fetchModal && fetchedDraft && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content" style={{ maxWidth: '800px', width: '90%', height: '85%', display: 'flex', flexDirection: 'column' }}>
            <h5 className="modal-title-custom">{fetchedDraft.draft_name}</h5>

            {isFetching && (
              <div className="pt-4 pb-4 text-center" style={{ color: '#666' }}>
                Fetching draft data...
              </div>
            )}

            {!isFetching && fetchError && (
              <div className="pt-3 text-center" style={{ color: '#E24B4A', fontSize: '14px' }}>
                {fetchError}
              </div>
            )}

            {!isFetching && !fetchError && fetchedResult && (() => {
              // ✅ No document yet & not editing -> show message (Edit button is still shown below)
              if (!hasExistingDoc && !isEditingContent) {
                return (
                  <div className="pt-3 text-center" style={{ color: '#888', fontSize: '13px' }}>
                    No document content found. Click <b>Edit</b> to add content or upload a file.
                  </div>
                );
              }

              return (
                <div className="pt-3" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  {isEditingContent && (
                    <div className="d-flex gap-2" style={{ marginBottom: '10px' }}>
                      <button
                        type="button"
                        onClick={() => setEditMode("text")}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '6px',
                          border: editMode === "text" ? '1px solid #378ADD' : '1px solid #ddd',
                          background: editMode === "text" ? '#378ADD' : '#fff',
                          color: editMode === "text" ? '#fff' : '#444',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}
                      >
                        Edit Text
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditMode("file")}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '6px',
                          border: editMode === "file" ? '1px solid #378ADD' : '1px solid #ddd',
                          background: editMode === "file" ? '#378ADD' : '#fff',
                          color: editMode === "file" ? '#fff' : '#444',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}
                      >
                        Replace File
                      </button>
                    </div>
                  )}

                  {isEditingContent && editMode === "file" ? (
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: '13px', color: '#666', marginBottom: '10px' }}>
                        {hasExistingDoc
                          ? "Upload a new file below. It will completely replace this draft's existing content."
                          : "Upload a file below to add content to this draft."}
                      </p>
                      {replaceFile ? (
                        <div className="file-chosen-box d-flex align-items-center gap-2 p-2">
                          <i className="ti ti-file" style={{ color: '#378ADD' }}></i>
                          <span className="text-truncate" style={{ fontSize: '12px', flex: 1 }}>{replaceFile.name}</span>
                          <button
                            type="button"
                            onClick={() => setReplaceFile(null)}
                            style={{ background: 'none', border: 'none', color: '#E24B4A', cursor: 'pointer' }}
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <label
                          className="upload-zone-custom d-flex flex-column align-items-center justify-content-center"
                          style={{ border: '1.5px dashed #ccc', borderRadius: '8px', padding: '24px', cursor: 'pointer', background: '#fcfcfc' }}
                        >
                          <input
                            type="file"
                            accept=".pdf,.doc,.docx"
                            style={{ display: 'none' }}
                            onChange={(e) => setReplaceFile(e.target.files[0])}
                          />
                          <span style={{ fontSize: '20px' }}>☁️</span>
                          <span style={{ fontSize: '12px', fontWeight: 500 }}>Click to upload</span>
                          <span style={{ fontSize: '11px', color: '#888' }}>PDF, DOC, DOCX</span>
                        </label>
                      )}
                    </div>
                  ) : isEditingContent && editMode === "text" ? (
                    <textarea
                      className="draft-input"
                      value={editedContent}
                      onChange={(e) => setEditedContent(e.target.value)}
                      autoFocus
                      style={{
                        width: '100%',
                        flex: 1,
                        minHeight: '300px',
                        background: '#fff',
                        border: '1px solid #378ADD',
                        borderRadius: '8px',
                        padding: '14px',
                        fontSize: '13px',
                        lineHeight: 1.6,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        resize: 'vertical'
                      }}
                    />
                  ) : (
                  
                    <div className="draft-markdown-preview">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {normalizeMarkdownContent(editedContent)}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ✅ marginTop: auto -> buttons always stay at the bottom of the modal */}
            <div className='d-flex justify-content-end gap-2' style={{ marginTop: 'auto', paddingTop: '10px' }}>
              <button className="close-button-drafts" onClick={closeFetchModal}>Close</button>

              {!isFetching && !fetchError && fetchedResult && (
                isEditingContent ? (
                  <>
                    <button
                      className="close-button-drafts"
                      onClick={() => { setIsEditingContent(false); setEditMode("text"); setReplaceFile(null); }}
                    >
                      Back
                    </button>
                    {/* ✅ Single submit button -> single API call, regardless of editMode */}
                    <button
                      className="Save-button-drafts"
                      onClick={handleSubmitDraft}
                      disabled={isSubmittingDraft || (editMode === "file" && !replaceFile)}
                    >
                      {isSubmittingDraft ? "Submitting..." : "Submit"}
                    </button>
                  </>
                ) : (
                  <button
                    className="edit-button-draft"
                    onClick={() => {
                      // ✅ empty draft -> open "Replace File" (upload) tab by default
                      setEditMode(hasExistingDoc ? "text" : "file");
                      setIsEditingContent(true);
                    }}
                  >
                    Edit
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Drafts;