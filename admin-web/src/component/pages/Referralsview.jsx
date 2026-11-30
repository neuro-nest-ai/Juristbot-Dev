import React, { useState, useEffect, useCallback } from 'react';
import axiosInstance from "../config/config";
import { ToastContainer, toast } from 'react-toastify';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import 'react-toastify/dist/ReactToastify.css';
import '../style/SubscriptionPlans.css';
import { useLocation, useNavigate } from 'react-router-dom';

function Referralsview() {
  const navigate = useNavigate();
  const location = useLocation();
  const { referral_code, username } = location.state || {};
  const [referrals, setReferrals] = useState([]); // ✅ Changed to referrals array
  const [totalRegistrations, setTotalRegistrations] = useState(0); // ✅ Added
  const [totalValue, setTotalValue] = useState('0.00'); // ✅ Added
  const [isLoading, setIsLoading] = useState(true);

  const fetchEmployeeDetails = useCallback(async () => {
    if (!referral_code) {
      toast.error('Referral code not found');
      navigate('/referrals');
      return;
    }

    setIsLoading(true);
    try {
      const response = await axiosInstance.get(`/admin/myreferralsview/${referral_code}`);
      
      // ✅ Set data from correct response structure
      setReferrals(response.data.referrals || []);
      setTotalRegistrations(response.data.totalRegistrations || 0);
      setTotalValue(response.data.totalRegistrationValue || '0.00');
    } catch (error) {
      console.error('Error fetching employee:', error);
    } finally {
      setIsLoading(false);
    }
  }, [referral_code, navigate]);

  useEffect(() => {
    fetchEmployeeDetails();
  }, [fetchEmployeeDetails]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-GB');
  };

  if (isLoading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '400px' }}>
        <div className="spinner-border text-warning" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="Teams">
      <ToastContainer />
      <div className="d-flex justify-content-between align-items-center mb-3">
        <button className="btn btn-outline-secondary" onClick={() => navigate('/referrals')}>
          <FontAwesomeIcon icon={faArrowLeft} /> Back
        </button>
      </div>

      {/* Employee Details Card */}
      <div className="card mb-3">
        <div className="card-body">
          <div className="row">
            <p className="form-p mb-0">Name : {username}</p>
            <p className="form-p mb-0">Total Registrations : {totalRegistrations}</p>
            <p className="form-p mb-0">Total registration Value : ₹{totalValue}</p>
          </div>
        </div>
      </div>

      {/* Referrals Table */}
      <div className="common-overall-container-ref mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className="text-center">S.no</th>
                <th>Name</th>
                <th>Role</th>
                <th>Mobile Number</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {referrals.length > 0 ? (
                referrals.map((ref, index) => (
                  <tr key={ref.id || index}>
                    <td className="text-center">{String(index + 1).padStart(2, '0')}</td>
                    <td>{ref.username}</td>
                    <td>{ref.role}</td>
                    <td>{ref.mobile_no}</td>
                    <td>{formatDate(ref.created_at)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="text-center">No referrals found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default Referralsview;