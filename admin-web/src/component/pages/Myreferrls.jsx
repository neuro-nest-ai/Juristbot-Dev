import React, { useState, useEffect, useCallback } from 'react';
import axiosInstance from "../config/config";
import { toast, ToastContainer } from "react-toastify";
import 'react-toastify/dist/ReactToastify.css';
import "./MyReferrals.css";

function MyReferrals() {
  const [referrals, setReferrals] = useState([]);
  const referral_code = localStorage.getItem('referral_code');

  const fetchReferrals = useCallback(async () => {
    if (!referral_code) return;
    try {
      const response = await axiosInstance.get(`/admin/myreferrals/${referral_code}`);
      setReferrals(response.data.data || []);
    } catch (error) {
      console.error("Error fetching referrals:", error);
      toast.error("Failed to load referrals.");
    }
  }, [referral_code]);

  useEffect(() => {
    fetchReferrals(); 
  }, [fetchReferrals]); 

  const handleCopyLink = () => {
    // navigator.clipboard.writeText(`http://localhost:3000/register?referral_code=${referral_code}`);
    navigator.clipboard.writeText(`https://juristbot.ai/register?referral_code=${referral_code}`);
    toast.success("Referral link copied!");
  };

  return (
    <div className="myreferrals-wrapper">
      <ToastContainer />
      <div className="myreferrals-summary-card">
        <div className="myreferrals-summary-info">
          <div className="myreferrals-summary-row">
            <span className="summary-label">Total Registrations</span>
            <span className="summary-separator">:</span>
            <span className="summary-value">
              {String(referrals.length).padStart(2, '0')}
            </span>
          </div>
          <div className="myreferrals-summary-row">
            <span className="summary-label">Referral code</span>
            <span className="summary-separator">:</span>
            <span className="summary-value">
              {referral_code || "---"}
            </span>
          </div>
        </div>
        <button className="copy-link-btn" onClick={handleCopyLink} title="Copy referral link">
          🔗
        </button>
      </div>

      <div className="myreferrals-table-wrapper mt-3">
        <table className="myreferrals-table">
          <thead>
            <tr>
              <th>S no</th>
              <th>Name</th>
              <th>Mobile number</th>
              <th>Plan</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {referrals.length > 0 ? (
              referrals.map((ref, index) => (
                <tr key={ref.id || index}>
                  <td>{String(index + 1).padStart(2, '0')}</td>
                  <td>{ref.username}</td>
                  <td>{ref.mobile_no}</td>
                  <td>{ref.plan_name || '---'}</td>
                  <td>
                    {ref.created_at
                      ? new Date(ref.created_at).toLocaleDateString('en-GB')
                      : 'DD/MM/YYYY'}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="no-data">No referrals found</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default MyReferrals;