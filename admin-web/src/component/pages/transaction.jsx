import "../style/SubscriptionPlans.css";
import React, { useState, useEffect } from "react";
import axiosInstance from "../config/config";
import Pagination from '@mui/material/Pagination'; 
import { ToastContainer } from "react-toastify";
import 'react-toastify/dist/ReactToastify.css';

function Transaction() {
  const [currentPage, setCurrentPage] = useState(1);
  const emailsPerPage = 17;
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");


  const subscription = async () => {
    try {
      const response = await axiosInstance.get(`/admin/Paytransaction`);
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
const filteredEmails = paymentHistory.filter((email) => {
  const term = searchTerm.toLowerCase();
  return (
    String(email.user_id).toLowerCase().includes(term) ||
    String(email.username).toLowerCase().includes(term) ||
    String(email.amount_in_paise / 100).toLowerCase().includes(term)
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
            <div><h6 className="inboxhead">Invoice List</h6></div>
            <div>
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
                    <th className="text-center">S.no</th>
                    <th>NAME</th>
                    <th>PAYMENT_ID</th>
                    <th>PAYMENT_METHOD</th>
                    <th>DATE</th> 
                    <th>INVOICE_DOWNLOAD</th>                  
                  </tr>
                </thead>
                <tbody className="tbody-responsive-container">
                  {currentEmails.map((email, index) => (
                    <tr key={email.id} className="email-item">
                      <td className="text-center">{indexOfFirstEmail + index + 1}</td>
                      <td>{email.username}</td>
                      <td>{email.razorpay_pay_id}</td>
                      <td>{email.payment_method}</td>
                      <td>{email.created_at}</td>      
                     <td>
                    {email.invoice_url ? (
                        <a
                        href={email.invoice_url}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        >
                        {email.invoice_number}
                        </a>
                    ) : (
                        "N/A"
                    )}
                    </td>
                    </tr>
                  ))}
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
  )
}

export default Transaction
