import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import './login.css';
import { useTheme } from "../theme/ThemeProvider";
import { LuEye, LuEyeOff, LuMail, LuLock } from "react-icons/lu";
import mascot from "../../assets/mascot.png";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import axiosInstance from "../config/config";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const message = location.state?.message;

  useEffect(() => {
    if (message) {
      toast.warn(message);
    }
  }, [message]);

const handleLogin = async (e) => {
  e.preventDefault();
  setIsLoading(true);

  try {
    const response = await axiosInstance.post(`/adminauth/adminlogin`, {
      email,
      pass_word: password,
    });

    const { id, username, role, screens, referral_code, token } = response.data;

    localStorage.setItem('userId', id);
    localStorage.setItem('username', username);
    localStorage.setItem('role', role);
    localStorage.setItem('screens', JSON.stringify(screens));
    localStorage.setItem('referral_code', referral_code);
    localStorage.setItem('authToken', token || '');

    toast.success("Login successful!");

    // 🚀 Redirect to first allowed screen dynamically
    if (screens && Array.isArray(screens) && screens.length > 0) {
      const firstScreen = screens[0].toLowerCase();
      setTimeout(() => {
        navigate(`/${firstScreen}`);
      }, 1000);
    } else {
      // fallback route
      navigate('/dashboard');
    }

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

  return (
    <>
    <div className="auth">
      <aside className="auth-art" aria-hidden="true">
        <div className="auth-art-stage">
          <span className="auth-disc" />
          <span className="auth-ring" />
          <img src={mascot} alt="" className="auth-mascot" />
        </div>
        <div className="auth-art-copy">
          <h2>The admin desk for Juristbot.</h2>
          <p>Track users, subscriptions, referrals and conversations in one place.</p>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <h1 className="auth-title">Welcome back</h1>
          <p className="auth-sub">Log in with your admin account to continue.</p>

          <form onSubmit={handleLogin} className="auth-form">
            <label className="auth-field">
              <span className="auth-label">Email</span>
              <span className="auth-input-wrap">
                <LuMail className="auth-input-icon" aria-hidden="true" />
                <input
                  type="email"
                  className="auth-input"
                  value={email}
                  placeholder="you@company.com"
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </span>
            </label>

            <label className="auth-field">
              <span className="auth-label-row">
                <span className="auth-label">Password</span>
                <Link to="/Sendmailotp" className="auth-link">Forgot password?</Link>
              </span>
              <span className="auth-input-wrap">
                <LuLock className="auth-input-icon" aria-hidden="true" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  className="auth-input"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-eye"
                  onClick={togglePasswordVisibility}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <LuEyeOff /> : <LuEye />}
                </button>
              </span>
            </label>

            <button type="submit" className="auth-submit" disabled={isLoading}>
              {isLoading ? <span className="auth-spinner" aria-hidden="true" /> : null}
              {isLoading ? "Logging in…" : "Log in"}
            </button>
          </form>
        </div>
      </main>
    </div>
    <ToastContainer position="top-right" />
    </>
  );
}

export default Login;
