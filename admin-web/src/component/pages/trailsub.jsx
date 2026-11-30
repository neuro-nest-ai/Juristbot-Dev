import "../style/SubscriptionPlans.css";
import React, { useState, useEffect } from "react";
import axiosInstance from "../config/config";
import Pagination from '@mui/material/Pagination'; 
import { ToastContainer} from "react-toastify";
import 'react-toastify/dist/ReactToastify.css';

function Trailsub() {
  const [currentPage, setCurrentPage] = useState(1);
  const emailsPerPage = 17;
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");

  const subscription = async () => {
    try {
      const response = await axiosInstance.get(`/admin/trainew`);
      setPaymentHistory(response.data);
    } catch (error) {
      console.log("Failed to fetch payment history", error);
    }
  };

  useEffect(() => {
    subscription();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  // Search filter only
  const filteredEmails = paymentHistory.filter((email) => {
    const term = searchTerm.toLowerCase();
    return (
      String(email.user_id).toLowerCase().includes(term) ||
      String(email.username).toLowerCase().includes(term) ||
      String(email.mobile_no).toLowerCase().includes(term)
    );
  });

  const indexOfLastEmail = currentPage * emailsPerPage;
  const indexOfFirstEmail = indexOfLastEmail - emailsPerPage;
  const currentEmails = filteredEmails.slice(indexOfFirstEmail, indexOfLastEmail);
  const totalPages = Math.ceil(filteredEmails.length / emailsPerPage);

  const handlePageChange = (event, value) => {
    setCurrentPage(value);
  };

  return (
    <div className="Teams">
      <ToastContainer />
      <div className="d-flex justify-content-between align-item-center">
        <div><h6 className="inboxhead">Trail Subscription</h6></div>
        <div className="button-group-ul d-flex align-items-center gap-2">
          <input 
            type="search" 
            placeholder='Search..'
            className='form-control search-bar-ul'
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>
      
      <div className="common-overall-container mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className="text-center">S.NO</th>
                <th>USERID</th>
                <th>NAME</th>
                <th>PHONE NO</th>
                <th>ROLE</th>
                <th>PLAN</th>
                <th>DATE</th>
              </tr>
            </thead>
            <tbody className="tbody-responsive-container">
              {currentEmails.length > 0 ? (
                currentEmails.map((email, index) => (
                  <tr key={email.id} className="email-item">
                    <td className="text-center">{indexOfFirstEmail + index + 1}</td>
                    <td>{email.id}</td>
                    <td>{email.username}</td>
                    <td>{email.mobile_no}</td>
                    <td>{email.role}</td>
                    <td>{email.plan_name}</td>
                    <td>{email.trail_pack_date && !isNaN(new Date(email.trail_pack_date)) ? new Date(email.trail_pack_date).toISOString().split('T')[0] : '--'}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="text-center text-muted py-3">
                    No data found.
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
    </div>
  );
}

export default Trailsub;