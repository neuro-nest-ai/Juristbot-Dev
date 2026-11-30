import React, { useState, useEffect } from 'react';
import './otpverify.css';
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import axiosInstance from "../config/config";

function Otpverify({ email, onVerify, onClose }) {
  const [otp, setOtp] = useState("");
  const [timer, setTimer] = useState(60);
  const [isLoading, setIsLoading] = useState(false);
  const [resendCount, setResendCount] = useState(0);

  // Timer countdown effect
  useEffect(() => {
    let interval;
    if (timer > 0 && !isLoading) {
      interval = setInterval(() => {
        setTimer(prev => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [timer, isLoading]);

  const handleOtpChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setOtp(value);
  };

  const handleVerify = async () => {
    if (otp.length !== 6) {
      toast.error("Please enter a valid 6-digit OTP");
      return;
    }

    setIsLoading(true);
    try {
      const response = await axiosInstance.post(`/adminauth/verifyotp`, {
        email,
        otp
      });

      toast.success("✓ OTP verified successfully!");
      
      if (onVerify) onVerify(response.data);
      if (onClose) onClose();
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.message || "Invalid OTP. Please try again.";
      toast.error(errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCount >= 3) {
      toast.error("Maximum resend attempts reached. Please try again later.");
      return;
    }

    setIsLoading(true);
    try {
      await axiosInstance.post(`/adminauth/resend-otp`, {
        email
      });
      setOtp("");
      setTimer(60);
      setResendCount(resendCount + 1);
      toast.success("OTP resent successfully!");
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.message || "Failed to resend OTP";
      toast.error(errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="otp-modal-overlay">
      <div className="otp-modal-box">
        <h3 className="otp-title">Verify Your Account</h3>

        <p className="otp-subtitle">
          Enter the 6-digit code sent to<br />
          <strong>{email}</strong>
        </p>

        <div className="otp-container">
          <input
            type="text"
            value={otp}
            onChange={handleOtpChange}
            placeholder="000000"
            maxLength="6"
            className="otp-input"
            disabled={isLoading}
            autoFocus
          />
        </div>

        <div className="otp-timer-container">
          {timer > 0 ? (
            <p className="otp-timer">
              Resend OTP in <span className="timer-value">{timer}s</span>
            </p>
          ) : (
            <button
              onClick={handleResendOtp}
              disabled={isLoading || resendCount >= 3}
              className="otp-resend-btn"
            >
              {isLoading ? "Sending..." : "Resend OTP"}
            </button>
          )}
        </div>

        <div className="otp-button-group">
          <button
            onClick={handleVerify}
            disabled={otp.length !== 6 || isLoading}
            className="otp-verify-btn"
          >
            {isLoading ? "Verifying..." : "Verify OTP"}
          </button>

          <button
            onClick={onClose}
            disabled={isLoading}
            className="otp-cancel-btn"
          >
            Cancel
          </button>
        </div>

        <p className="otp-info-text">
          Didn't receive code? Check spam folder or wait for timer.
        </p>

        {resendCount > 0 && (
          <p className="otp-resend-count">
            Resend attempts: {resendCount}/3
          </p>
        )}
      </div>
    </div>
  );
}

export default Otpverify;