import React, { useState, useEffect } from 'react';
import "../style/SubscriptionPlans.css";
import axiosInstance from "../config/config";
import { ToastContainer, toast } from "react-toastify";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSearch, faPlus } from '@fortawesome/free-solid-svg-icons';
import 'react-toastify/dist/ReactToastify.css';
import Pagination from '@mui/material/Pagination';
import { useNavigate } from 'react-router-dom';


function Referrals() {
   const navigate = useNavigate();
  const [drafts, setDrafts] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 17;
  const [isSaving, setIsSaving] = useState(false);
  const [addModal, setAddModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [form, setForm] = useState({
    name: "",
    role: "",
    email: "",
    mobile_no: "",
    password: ""
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  const handleSearch = (e) => {
    setSearchTerm(e.target.value);
  };


  const handlePageChange = (event, value) => {
    setCurrentPage(value);
  };

  const openNewModal = () => setAddModal(true);
  const closeNewModal = () => setAddModal(false);

  // Filter by search term
  const filteredDrafts = drafts.filter((emp) =>
    emp.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    emp.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    emp.mobile_no?.includes(searchTerm)
  );

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentDrafts = filteredDrafts.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredDrafts.length / itemsPerPage);

  const fetchDrafts = async () => {
    try {
      const response = await axiosInstance.get(`/admin/getadminemployee`);
      setDrafts(response.data.data || []);
    } catch (error) {
      console.error("Error fetching employees:", error);
      toast.error("Failed to load employees.");
    }
  };

  useEffect(() => {
    fetchDrafts();
  }, []);

  const handleAddDraft = async () => {
    setIsSaving(true);
    try {
      await axiosInstance.post(`/admin/adminemployee`, form);
      toast.success("Employee added successfully");
      setAddModal(false);
      setForm({ name: "", role: "", email: "", mobile_no: "", password: "" });
      fetchDrafts();
    } catch (error) {
      toast.error("Failed to add Employee");
      console.error("Add employee Error:", error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className='Teams'>
      <ToastContainer />
      <div className="employee-header">
        <div className="employee-count">
          <h6 className="inboxhead">
            {/* ✅ Total comes from API */}
            Total Employees : {String(drafts.length).padStart(2, '0')}
          </h6>
        </div>

        <div className="header-actions">
          <div className="search-box-r">
            <FontAwesomeIcon icon={faSearch} className="search-icon-r" />
            <input
              type="text"
              className="search-input-r"
              placeholder="Search"
              value={searchTerm}
              onChange={handleSearch}
            />
          </div>

          <button type="button" className="add-new-btn" onClick={openNewModal}>
            <FontAwesomeIcon icon={faPlus} />
            <span>Add new</span>
          </button>
        </div>
      </div>

      <div className="common-overall-container mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className="text-center">S.no</th>
                <th>Name</th>
                <th>Role</th>
                <th>Email</th>
                <th>Mobile Number</th>
                <th>Referral Code</th>
                <th>Created At</th>
                <th>View</th>
              </tr>
            </thead>
            <tbody className="tbody-responsive-container">
              {currentDrafts.length > 0 ? (
                currentDrafts.map((emp, index) => (
                  <tr key={emp.id || index} className="email-item">
                    <td className="text-center">{indexOfFirstItem + index + 1}</td>
                    <td>{emp.username}</td>
                    <td>{emp.role}</td>
                    <td>{emp.email}</td>
                    <td>{emp.mobile_no}</td>
                    <td>{emp.referral_code}</td>
                    <td>{new Date(emp.created_at).toLocaleDateString()}</td>
                    <td><button className='viewbtnr' type="button" onClick={() => navigate('/referralsview', { 
                    state: { 
                      employeeId: emp.id,
                      referral_code: emp.referral_code,
                      username: emp.username
                    } 
                  })} >View</button></td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="text-center">No employees found</td>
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

      {addModal && (
        <div className="custom-modal-backdrop">
          <div className="custom-modal-content-ref">
            <h5 className="modal-title-ref">Add new Intern</h5>
            <div className='pt-2 row'>
              <p className='mb-1 modal-head-ref'>Select Role</p>
              <div className='col-12'>
                <select
                  className="draft-input-ref"
                  name="role"
                  value={form.role}
                  onChange={handleChange}
                >
                  <option value="">Select an option</option>
                  <option value="staff">Sales</option>
                  <option value="intern">Intern</option>
                </select>
              </div>
            </div>
            <div className='pt-3 row'>
              <p className='mb-1 modal-head-ref'>Name</p>
              <div className='col-12'>
                <input type="text" className='draft-input' name="name"
                  value={form.name} onChange={handleChange} />
              </div>
            </div>
            <div className='pt-3 row'>
              <p className='mb-1 modal-head-ref'>Email</p>
              <div className='col-12'>
                <input type="text" className='draft-input' name="email"
                  value={form.email} onChange={handleChange} />
              </div>
            </div>
            <div className='pt-3 row'>
              <p className='mb-1 modal-head-ref'>Mobile Number</p>
              <div className='col-12'>
                <input type="text" className='draft-input' name="mobile_no"
                  value={form.mobile_no} onChange={handleChange} />
              </div>
            </div>
            <div className='pt-3 row'>
              <p className='mb-1 modal-head-ref'>Create password</p>
              <div className='col-12'>
                <input type="password" className='draft-input' name="password"
                  value={form.password} onChange={handleChange} />
              </div>
            </div>
            <div className='pt-3 row'>
              <h6 className='modal-head-ref'>Note:</h6>
              <p className='mb-0'>A unique referral link, Login details will be generated and shared with the new user via email after saving.</p>
            </div>
            <div className='d-flex justify-content-end gap-2'>
              <button className="close-button-ref" onClick={closeNewModal}>Close</button>
              <button className="Save-button-ref" onClick={handleAddDraft} disabled={isSaving}>
                {isSaving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Referrals;