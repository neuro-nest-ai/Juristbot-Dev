import "./setting.css";
import React, { useState, useEffect } from "react";
import axiosInstance from "../config/config";
import { toast, ToastContainer } from "react-toastify";
import Pagination from '@mui/material/Pagination';
import Stack from '@mui/material/Stack';

const ITEMS_PER_PAGE = 20;

function Setting() {
  const [loading, setLoading] = useState(false);
  const [feedbackList, setFeedbackList] = useState([]);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");

  const getfeedback = async () => {
    setLoading(true);
    try {
      const response = await axiosInstance.get(`/adminhistory/feedback`);
      setFeedbackList(response.data || []);
    } catch (error) {
      console.error("Failed to load feedback:", error);
      toast.error("Failed to load feedback");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getfeedback();
  }, []);

  // search change aana page 1-ku reset pannanum
  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  const filteredList = feedbackList.filter((item) => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;

    const userName = (item.user_name || "").toLowerCase();
    const mobileNo = (item.mobile_no || item.user_id || "").toString().toLowerCase();

    return userName.includes(term) || mobileNo.includes(term);
  });

  const totalPages = Math.ceil(filteredList.length / ITEMS_PER_PAGE);

  const paginatedList = filteredList.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE
  );

  const handlePageChange = (event, value) => {
    setPage(value);
  };

  return (
    <div className="">
      <ToastContainer />
      <div className='d-flex justify-content-between align-items-center mb-3'>
        <h1 className="usertitle">Feedback</h1>
        <div className='button-group-ul d-flex align-items-center gap-2'>
          <input
            type='search'
            className='form-control search-bar-ul'
            placeholder='Search mobile no or username'
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>
      <div className="common-overall-container">
        {loading ? (
          <p>Loading...</p>
        ) : filteredList.length === 0 ? (
          <p className="p-2">No feedback found.</p>
        ) : (
          <>
            <div className="table-responsive">
              <table className="table table-bordered">
                <thead className="table-th">
                  <tr>
                    <th>User ID</th>
                    <th>User Name</th>
                    <th>Feedback</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody className="tbody-responsive">
                  {paginatedList.map((item, index) => (
                    <tr key={item._id || index}>
                      <td>{item.user_id}</td>
                      <td>{item.user_name || "--"}</td>
                      <td>{item.comment}</td>
                      <td>{item.created_at ? new Date(item.created_at).toLocaleString() : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <Stack alignItems="center" sx={{ mt: 2 }}>
        <Pagination
          count={totalPages}
          page={page}
          onChange={handlePageChange}
          color="primary"
        />
      </Stack>
    </div>
  );
}

export default Setting;