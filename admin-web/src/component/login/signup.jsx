import React, { useState } from "react";
import './login.css';
import logoLight from '../../assets/jbw.png';
import logoDark from '../../assets/jbb.png';
import { useTheme } from "../theme/ThemeProvider";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faEyeSlash } from "@fortawesome/free-regular-svg-icons";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import axiosInstance from "../config/config";
import Otpverify from "./otpverify"

function Signup() {
  const { theme } = useTheme();
  const logo = theme === "dark" ? logoLight : logoDark;
  const [username, setUsername] = useState("");
  const [mobile_no, setMobileNo] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [usernameError, setUsernameError] = useState("");
  const [mobileError, setMobileError] = useState("");
  const [optpopup, setOptPopup] = useState(false);

  const validateName = (value) => {
    const nameRegex = /^[a-zA-Z\s]*$/;
    return nameRegex.test(value);
  };

  const validateMobileNumber = (value) => {
    const mobileRegex = /^[0-9]*$/;
    return mobileRegex.test(value);
  };

  const handleUsernameChange = (e) => {
    const value = e.target.value;
    
    if (value === "" || validateName(value)) {
      setUsername(value);
      setUsernameError("");
    } else {
      setUsernameError("Name should only contain letters and spaces");
    }
  };

  const handleMobileNoChange = (e) => {
    const value = e.target.value;
    
    if (value === "" || validateMobileNumber(value)) {
      setMobileNo(value);
      setMobileError("");
    } else {
      setMobileError("Mobile number should only contain digits");
    }
  };

  const handlesigup = async (e) => {
    e.preventDefault();
    
    if (!username.trim()) {
      toast.error("Name field cannot be empty");
      return;
    }

    if (!validateName(username)) {
      toast.error("Name should only contain alphabetic characters");
      return;
    }

    if (!email.trim()) {
      toast.error("Email cannot be empty");
      return;
    }

    if (!mobile_no.trim()) {
      toast.error("Mobile number cannot be empty");
      return;
    }

    if (!validateMobileNumber(mobile_no)) {
      toast.error("Mobile number should only contain digits");
      return;
    }

    if (mobile_no.length < 10) {
      toast.error("Mobile number must be at least 10 digits");
      return;
    }

    if (!password.trim()) {
      toast.error("Password cannot be empty");
      return;
    }

    setIsLoading(true);

    try {
      await axiosInstance.post(`/adminauth/adminemployeereg`, {
        username: username.trim(),
        mobile_no,
        email,
        pass_word: password,
      });

      toast.success("Registration successful!");
      setOptPopup(true);
   
    } catch (error) {
      console.error('Error:', error);
      if (error.response) {
        toast.error(`Error: ${error.response.data.message || error.response.data.error}`);
      } else {
        toast.error("Network error. Try again later.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };

  const handleOtpVerified = (data) => {
    console.log("OTP verified successfully:", data);
    window.location.href = "/"; 
    setUsername("");
    setEmail("");
    setMobileNo("");
    setPassword("");
    setOptPopup(false);
  };

  const handleCloseOtpPopup = () => {
    setOptPopup(false);
  };

  return (
    <div className="container-fluid">
      <div className="login-container">
        <div className="login-box">
          <img src={logo} alt="Kovai Caterers" className="logos" />
          <form>
            <div className="pt-3">
              <h6 className="reglable">Enter your Name</h6>
              <input
                type="text"
                className={`reg-form custom-inputs ${usernameError ? 'is-invalid' : ''}`}
                value={username}
                placeholder="Enter your name"
                onChange={handleUsernameChange}
                required
              />
              {usernameError && (
                <small className="text-danger d-block mt-1">{usernameError}</small>
              )}
            </div>

            <div className="pt-3">
              <h6 className="reglable">Enter your E-mail</h6>
              <input
                type="email"
                className="reg-form custom-inputs"
                value={email}
                placeholder="Enter your email"
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="pt-3">
              <h6 className="reglable">Enter whatsapp number</h6>
              <input
                type="tel"
                className={`reg-form custom-inputs ${mobileError ? 'is-invalid' : ''}`}
                value={mobile_no}
                placeholder="Enter whatsapp number"
                onChange={handleMobileNoChange}
                required
              />
              {mobileError && (
                <small className="text-danger d-block mt-1">{mobileError}</small>
              )}
            </div>

            <div className="mt-3">
              <h6 className="reglable">Enter password</h6>
              <div className="password-input-container">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  className="reg-form custom-inputs"
                  placeholder="Enter your password"
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <span className="password-toggle" onClick={togglePasswordVisibility}>
                  <FontAwesomeIcon className="eyepassword" icon={showPassword ? faEyeSlash : faEye} />
                </span>
              </div>
            </div>

            <button 
              type="button" 
              onClick={handlesigup} 
              className="login-button mt-4" 
              disabled={isLoading || usernameError || mobileError}
            >
              {isLoading ? "Registering..." : "Register"}
            </button>
          </form>
        </div>
      </div>

      {optpopup && (
        <Otpverify 
          email={email}
          onVerify={handleOtpVerified}
          onClose={handleCloseOtpPopup}
        />
      )}

      <ToastContainer />
    </div>
  );
}

export default Signup;