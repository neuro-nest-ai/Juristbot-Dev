import React, { useState, useEffect } from 'react';
import "../style/SubscriptionPlans.css";
import axiosInstance from "../config/config";
import { ToastContainer, toast } from "react-toastify";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSearch, faEye, faSpinner, faCheck, faTimes } from '@fortawesome/free-solid-svg-icons';
import 'react-toastify/dist/ReactToastify.css';
import Pagination from '@mui/material/Pagination';

function Documentsverify() {
  const [drafts, setDrafts] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 17;
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal states
  const [declineModal, setDeclineModal] = useState(false);
  const [approveModal, setApproveModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [credits, setCredits] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSearch = (e) => setSearchTerm(e.target.value);
  const handlePageChange = (event, value) => setCurrentPage(value);

  const filteredDrafts = drafts.filter((doc) =>
    doc.topic?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doc.username?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentDrafts = filteredDrafts.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredDrafts.length / itemsPerPage);

  const fetchDrafts = async () => {
    setIsLoading(true);
    try {
      const response = await axiosInstance.get(`/admin/getAllDocuments`);
      setDrafts(response.data.data || []);
    } catch (error) {
      console.error("Error fetching documents:", error);
      toast.error("Failed to load documents.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDrafts();
  }, []);

  // Open decline modal
  const openDeclineModal = (doc) => {
    setSelectedDoc(doc);
    setDeclineModal(true);
    setDeclineReason('');
  };

  // Open approve modal
  const openApproveModal = (doc) => {
    setSelectedDoc(doc);
    setApproveModal(true);
    setCredits('');
  };

  // Handle decline submission
  const handleDecline = async () => {
    if (!declineReason.trim()) {
      toast.error("Please enter a reason for declining");
      return;
    }

    setIsSubmitting(true);
    try {
      await axiosInstance.put(`/admin/updateDocumentStatus`, {
        id: selectedDoc.id,
        status: 'rejected',
        comments: declineReason
      });

      toast.success("Document declined successfully");
      setDeclineModal(false);
      setSelectedDoc(null);
      setDeclineReason('');
      fetchDrafts();
    } catch (error) {
      toast.error("Failed to decline document");
      console.error("Decline error:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle approve submission
  const handleApprove = async () => {
    if (!credits || credits <= 0) {
      toast.error("Please enter valid credits");
      return;
    }

    setIsSubmitting(true);
    try {
      await axiosInstance.put(`/admin/updateDocumentStatus`, {
        id: selectedDoc.id,
        status: 'approved',
        credits: parseInt(credits),
        comments: 'Approved'
      });

      toast.success("Document approved successfully");
      setApproveModal(false);
      setSelectedDoc(null);
      setCredits('');
      fetchDrafts();
    } catch (error) {
      toast.error("Failed to approve document");
      console.error("Approve error:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-GB');
  };

  return (
    <div className='Teams'>
      <ToastContainer />

      <div className="d-flex justify-content-between align-items-center">
        <h6 className="inboxhead">Total Docs : {String(drafts.length).padStart(2, '0')}</h6>
        <div className="search-box-r">
          <FontAwesomeIcon icon={faSearch} className="search-icon-r" />
          <input
            type="text"
            className="search-input-r"
            placeholder="Search by topic or name"
            value={searchTerm}
            onChange={handleSearch}
          />
        </div>
      </div>

      {/* Table */}
      <div className="common-overall-container mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className="text-center">S.no</th>
                <th>Uploaded by</th>
                <th>Topic</th>
                <th>Date</th>
                <th>Status</th>
                <th>Comments</th>
                <th>Credits</th>
                <th>View Document</th>
                <th className="text-center">Action</th>
              </tr>
            </thead>
            <tbody className="tbody-responsive-container">
              {isLoading ? (
                <tr>
                  <td colSpan="9" className="text-center" style={{ padding: '40px' }}>
                    <FontAwesomeIcon icon={faSpinner} spin size="2x" style={{ color: '#f5c518' }} />
                  </td>
                </tr>
              ) : currentDrafts.length > 0 ? (
                currentDrafts.map((doc, index) => (
                  <tr key={doc.id || index} className="email-item">
                    <td className="text-center">{indexOfFirstItem + index + 1}</td>
                    <td>{doc.username || "--"}</td>
                    <td>{doc.topic}</td>
                    <td>{formatDate(doc.created_at)}</td>
                    <td>
                      <span className={`badge ${doc.status === 'approved' ? 'bg-success' : doc.status === 'rejected' ? 'bg-danger' : 'bg-warning text-dark'}`}>
                        {doc.status || 'Pending'}
                      </span>
                    </td>
                    <td>{doc.comments || '-'}</td>
                    <td>{doc.credits || 0}</td>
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
                    <td className="text-center">
                      {doc.status === 'pending' ? (
                        <div className="d-flex justify-content-center gap-2">
                          <button
                            className="btn btn-sm btn-success"
                            onClick={() => openApproveModal(doc)}
                            title="Approve"
                          >
                            <FontAwesomeIcon icon={faCheck} />
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => openDeclineModal(doc)}
                            title="Decline"
                          >
                            <FontAwesomeIcon icon={faTimes} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="9" className="text-center" style={{ padding: '40px', color: '#999' }}>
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

      {/* Decline Modal */}
      {declineModal && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content-ref">
            <h5 className="modal-title-ref">Reason to decline this document?</h5>
            <div className="pt-3">
              <textarea
                className="draft-input"
                rows="4"
                placeholder="Enter reason for declining..."
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                style={{ resize: 'vertical' }}
              />
            </div>
            <div className="d-flex justify-content-end gap-2 mt-3">
              <button
                className="close-button-ref"
                onClick={() => { setDeclineModal(false); setDeclineReason(''); }}
              >
                Cancel
              </button>
              <button
                className="Save-button-ref"
                onClick={handleDecline}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Declining..." : "Decline"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve Modal */}
      {approveModal && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content-ref">
            <h5 className="modal-title-ref">Enter credits for approved document</h5>
            <div className="pt-3">
              <input
                type="number"
                className="draft-input"
                placeholder="Enter credits (e.g., 50)"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                min="1"
              />
            </div>
            <div className="d-flex justify-content-end gap-2 mt-3">
              <button
                className="close-button-ref"
                onClick={() => { setApproveModal(false); setCredits(''); }}
              >
                Cancel
              </button>
              <button
                className="Save-button-ref"
                onClick={handleApprove}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Approving..." : "Enter"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Documentsverify;