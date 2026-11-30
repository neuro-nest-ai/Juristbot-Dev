import React, { useState, useEffect, useRef ,useCallback } from 'react';
import "../style/SubscriptionPlans.css";
import axiosInstance from "../config/config";
import { ToastContainer, toast } from "react-toastify";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSearch, faUpload, faFilePdf, faFileWord, faEye, faTrash, faSpinner } from '@fortawesome/free-solid-svg-icons';
import 'react-toastify/dist/ReactToastify.css';
import Pagination from '@mui/material/Pagination';

function Documents() {
  const [drafts, setDrafts] = useState([]);
  const [totalCredits, setTotalCredits] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 17;
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [uploadModal, setUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [topic, setTopic] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const userId = localStorage.getItem('userId');
  const user_name = localStorage.getItem('username');

  const handleSearch = (e) => setSearchTerm(e.target.value);
  const handlePageChange = (event, value) => setCurrentPage(value);

  const filteredDrafts = drafts.filter((doc) =>
    doc.topic?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentDrafts = filteredDrafts.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredDrafts.length / itemsPerPage);

  const fetchDrafts = useCallback(async () => {
  setIsLoading(true);
  try {
    const response = await axiosInstance.get(`/admin/getpadDocuments/${userId}`);
    setDrafts(response.data.data || []);
    setTotalCredits(response.data.totalCredits || 0);
  } catch (error) {
    console.error("Error fetching documents:", error);
    toast.error("Failed to load documents.");
  } finally {
    setIsLoading(false);
  }
}, [userId]);

// 3. Add fetchDrafts to useEffect deps (warning gone)
useEffect(() => {
  fetchDrafts();
}, [fetchDrafts]);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    validateAndSetFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    validateAndSetFile(file);
  };

  const validateAndSetFile = (file) => {
    if (!file) return;
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    if (!allowedTypes.includes(file.type)) {
      toast.error("Only PDF and Word (.doc, .docx) files are allowed!");
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      toast.error("File size must be less than 30MB!");
      return;
    }
    setSelectedFile(file);
  };

  const handleRemoveFile = (e) => {
    e.stopPropagation();
    setSelectedFile(null);
    fileInputRef.current.value = '';
  };

  const handleUpload = async () => {
    if (!topic.trim()) {
      toast.error("Please enter a topic!");
      return;
    }
    if (!selectedFile) {
      toast.error("Please select a file!");
      return;
    }

    setIsSaving(true);
    try {
      const formData = new FormData();
      formData.append('legalpdf', selectedFile);
      formData.append('maindraft_name', topic);
      formData.append('userId', userId);
      formData.append('user_name', user_name);

      await axiosInstance.post(`/admin/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0, // uploads can take longer than the default 30s
      });

      toast.success("Document uploaded successfully!");
      setUploadModal(false);
      setSelectedFile(null);
      setTopic('');
      fetchDrafts();
    } catch (error) {
      toast.error("Failed to upload document.");
      console.error("Upload error:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const getFileIcon = (filename) => {
    if (!filename) return null;
    const ext = filename.split('.').pop().toLowerCase();
    if (ext === 'pdf') return <FontAwesomeIcon icon={faFilePdf} style={{ color: '#e74c3c' }} />;
    if (['doc', 'docx'].includes(ext)) return <FontAwesomeIcon icon={faFileWord} style={{ color: '#2980b9' }} />;
    return null;
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-GB');
  };

  return (
    <div className='Teams'>
      <ToastContainer />

      {/* Summary Card */}
      <div className="myreferrals-summary-card">
        <div className="myreferrals-summary-info">
          <div className="myreferrals-summary-row">
            <span className="summary-label">Total Docs</span>
            <span className="summary-separator">:</span>
            <span className="summary-value">
              {String(drafts.length).padStart(2, '0')}
            </span>
          </div>
          <div className="myreferrals-summary-row">
            <span className="summary-label">Total Credits</span>
            <span className="summary-separator">:</span>
            <span className="summary-value">
              {totalCredits}
            </span>
          </div>
        </div>
     <div className='d-flex gap-2'>
        <div className="search-box-r">
          <FontAwesomeIcon icon={faSearch} className="search-icon-r" />
          <input
            type="text"
            className="search-input-r"
            placeholder="Search by topic"
            value={searchTerm}
            onChange={handleSearch}
          />
        </div>

        <button type="button" className="add-new-btn" onClick={() => setUploadModal(true)}>
          <FontAwesomeIcon icon={faUpload} />
          <span>Upload</span>
        </button>
      </div>

      </div>

      {/* Table */}
      <div className="common-overall-container mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className="text-center">S.no</th>
                <th>Topic</th>
                <th>Date</th>
                <th>Status</th>
                <th>Comments</th>
                <th>View Document</th>
              </tr>
            </thead>
            <tbody className="tbody-responsive-container">
              {isLoading ? (
                <tr>
                  <td colSpan="6" className="text-center" style={{ padding: '40px' }}>
                    <FontAwesomeIcon icon={faSpinner} spin size="2x" style={{ color: '#f5c518' }} />
                  </td>
                </tr>
              ) : currentDrafts.length > 0 ? (
                currentDrafts.map((doc, index) => (
                  <tr key={doc.id || index} className="email-item">
                    <td className="text-center">{indexOfFirstItem + index + 1}</td>
                    <td>{doc.topic}</td>
                    <td>{formatDate(doc.created_at)}</td>
                    <td>
                      <span className={`badge ${doc.status === 'approved' ? 'bg-success' : doc.status === 'rejected' ? 'bg-danger' : 'bg-warning text-dark'}`}>
                        {doc.status || 'Pending'}
                      </span>
                    </td>
                    <td>{doc.comments || '-'}</td>
                    <td>
                      <a
                        href={`${doc.file_path}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-outline-primary"
                      >
                        <FontAwesomeIcon icon={faEye} /> View
                      </a>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="text-center" style={{ padding: '40px', color: '#999' }}>
                    No documents found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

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

      {/* Upload Modal */}
      {uploadModal && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content-ref">
            <h5 className="modal-title-ref">Upload Document</h5>

            <div className="pt-3 row">
              <p className="mb-1 modal-head-ref">Draft Name</p>
              <div className="col-12">
                <input
                  type="text"
                  className="draft-input"
                  placeholder="Enter document topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                />
              </div>
            </div>

            <div className="pt-3 row">
              <p className="mb-1 modal-head-ref">File (PDF or Word)</p>
              <div className="col-12">
                <div
                  className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => !selectedFile && fileInputRef.current.click()}
                >
                  {selectedFile ? (
                    <div className="selected-file-info">
                      {getFileIcon(selectedFile.name)}
                      <span className="ms-2">{selectedFile.name}</span>
                      <span className="text-muted ms-2">
                        ({(selectedFile.size / 1024).toFixed(1)} KB)
                      </span>
                      <button
                        className="remove-file-btn"
                        onClick={handleRemoveFile}
                        title="Remove file"
                      >
                        <FontAwesomeIcon icon={faTrash} />
                      </button>
                    </div>
                  ) : (
                    <div className="drop-zone-placeholder">
                      <FontAwesomeIcon icon={faUpload} size="2x" className="mb-2" />
                      <p className="mb-0">Drag & drop or <span className="text-primary">browse</span></p>
                      <small className="text-muted">PDF, DOC, DOCX — Max 30MB</small>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
              </div>
            </div>

            <div className="d-flex justify-content-end gap-2 mt-3">
              <button className="close-button-ref" onClick={() => { setUploadModal(false); setSelectedFile(null); setTopic(''); }}>
                Close
              </button>
              <button className="Save-button-ref" onClick={handleUpload} disabled={isSaving}>
                {isSaving ? "Uploading..." : "Upload"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Documents;