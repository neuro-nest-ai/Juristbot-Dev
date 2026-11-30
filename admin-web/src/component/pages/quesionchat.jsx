import React, { useState, useEffect, useCallback } from "react";
import axiosInstance, { baseURL } from "../config/config";
import { toast, ToastContainer } from "react-toastify";
import './QuestionChat.css';
import io from 'socket.io-client';

function QuestionChat() {
  const [activeTab, setActiveTab] = useState('all');
  const [message, setMessage] = useState('');
  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [discussions, setDiscussions] = useState([]);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [socket, setSocket] = useState(null);

  // Initialize Socket.IO
  useEffect(() => {
    const newSocket = io(baseURL, {
      withCredentials: true,
      extraHeaders: { 'Access-Control-Allow-Origin': '*' }
    });

    newSocket.on('connect', () => {
      console.log('Connected to Socket.IO server');
    });

    newSocket.on('newDiscussion', (data) => {
      setDiscussions((prev) => [{
        discussion_id: data.discussion_id,
        user_name: data.user?.name || 'Unknown',
        user_email: data.user?.email || '',
        message: data.message,
        created_at: data.created_at,
        is_pinned: data.is_pinned,
        status: data.status,
        reply_count: 0,
        instructor_reply_count: 0
      }, ...prev]);
      toast.info('New question received!');
    });

    newSocket.on('instructorReply', (data) => {
      setReplies((prev) => {
        if (prev.some(r => r.reply_id === data.reply_id)) return prev;
        return [...prev, {
          reply_id: data.reply_id,
          user_id: data.user_id,
          message: data.message,
          is_instructor: data.is_instructor,
          created_at: data.created_at
        }];
      });
    });

    newSocket.on('newReply', (data) => {
      setReplies((prev) => {
        if (prev.some(r => r.reply_id === data.reply_id)) return prev;
        return [...prev, {
          reply_id: data.reply_id,
          user_id: data.user_id,
          user_name: data.user?.name || 'Student',
          message: data.message,
          is_instructor: data.is_instructor,
          created_at: data.created_at
        }];
      });
    });

    newSocket.on('disconnect', () => console.log('Disconnected from Socket.IO server'));

    setSocket(newSocket);

    return () => newSocket.disconnect();
  }, []);  // run once on mount — selectedQuestion handled via ref in socket events

  // handleSelectQuestion — stable, only re-created when socket changes
  const handleSelectQuestion = useCallback(async (question) => {
    setSelectedQuestion(question);

    // on phones / tablets the reply panel sits below the list — bring it into view
    if (window.innerWidth < 992) {
      setTimeout(() => {
        document.querySelector('.chat-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
    }

    if (socket) {
      socket.emit('joinRoom', `discussion_${question.discussion_id}`);
    }
    try {
      const res = await axiosInstance.get(
        `/admin/discussions/${question.discussion_id}/${question.user_id}/replies`,
      );
      setReplies(res.data.data || []);
    } catch (err) {
      console.error('Error fetching replies:', err);
    }
  }, [socket]);

  // fetchDiscussions — no selectedQuestion dep, stable reference
  const fetchDiscussions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get(`/admin/discussions`);
      const data = res.data.data || [];
      setDiscussions(data);
      return data;
    } catch (err) {
      console.error('Error fetching discussions:', err);
      toast.error('Failed to load discussions');
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch on mount, auto-select first question
  useEffect(() => {
    fetchDiscussions().then((data) => {
      if (data.length > 0) handleSelectQuestion(data[0]);
    });
  }, [fetchDiscussions, handleSelectQuestion]);

  const handleSend = async () => {
    if (!message.trim() || !selectedQuestion) return;

    try {
      const res = await axiosInstance.post(
        `/admin/discussions/${selectedQuestion.discussion_id}/${selectedQuestion.user_id}/reply`,
        { message },
      );

      if (res.data.success) {
        setMessage('');
        toast.success('Reply sent successfully!');

        setReplies((prev) => [...prev, {
          reply_id: res.data.data.reply_id,
          message: res.data.data.message,
          is_instructor: 1,
          created_at: res.data.data.created_at
        }]);

        setDiscussions((prev) => prev.map(d =>
          d.discussion_id === selectedQuestion.discussion_id
            ? { ...d, instructor_reply_count: (d.instructor_reply_count || 0) + 1 }
            : d
        ));
      }
    } catch (err) {
      console.error('Error sending reply:', err);
      toast.error('Failed to send reply');
    }
  };

  const getInitials = (name) => {
    if (!name) return 'U';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const formatTimestamp = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return '1 day ago';
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="qa-container">
      <ToastContainer />
      <div className="container-fluid">
        <div className="row">
          {/* Left Panel - Questions List */}
          <div className="col-md-5 pe-3">
            <div className="questions-panel">
              <h4 className="qa-title">Q&A</h4>

              {/* Tabs */}
              <div className="tabs-container">
                <button
                  className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
                  onClick={() => setActiveTab('all')}
                >
                  All
                </button>
              </div>

              {/* Questions List */}
              <div className="questions-list">
                {loading ? (
                  <div className="text-center py-4">Loading...</div>
                ) : discussions.length === 0 ? (
                  <div className="text-center py-4 text-muted">No questions yet</div>
                ) : (
                  discussions.map((q) => (
                    <div
                      key={q.discussion_id}
                      className={`question-item ${selectedQuestion?.discussion_id === q.discussion_id ? 'selected' : ''}`}
                      onClick={() => handleSelectQuestion(q)}
                    >
                      <div className="avatar">{getInitials(q.user_name)}</div>
                      <div className="question-content">
                        <div className="question-header">
                          <span className="user-name">{q.user_name}</span>
                          <span className="timestamp">{formatTimestamp(q.created_at)}</span>
                        </div>
                        <p className="question-text">{q.message}</p>
                        {q.instructor_reply_count > 0 && (
                          <span className="badge bg-success mt-1">Answered</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Panel - Chat View */}
          <div className="col-md-7 ps-3">
            <div className="chat-panel">
              <div className="chatbody">
                {selectedQuestion ? (
                  <>
                    {/* Question Card */}
                    <div className="selected-question-card">
                      <div className="d-flex align-items-center mb-3">
                        <div className="avatar">{getInitials(selectedQuestion.user_name)}</div>
                        <div className="ms-3">
                          <div className="user-name">{selectedQuestion.user_name}</div>
                          <div className="timestamp">{formatTimestamp(selectedQuestion.created_at)}</div>
                        </div>
                      </div>
                      <p className="question-text">{selectedQuestion.message}</p>
                    </div>

                    {/* Replies */}
                    <div className="replies-container">
                      {replies.map((reply) => (
                        <div
                          key={reply.reply_id}
                          className={`reply-item ${reply.is_instructor ? 'instructor-response' : 'student-reply'}`}
                        >
                          <div className="mb-2">
                            <span className="reply-author">
                              {reply.is_instructor ? 'Instructor (JuristBot AI)' : reply.user_name || 'Student'}
                            </span>
                            <span className="timestamp ms-2">{formatTimestamp(reply.created_at)}</span>
                          </div>
                          <p className="response-text">{reply.message}</p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="text-center py-5 text-muted">
                    Select a question to view and reply
                  </div>
                )}
              </div>

              <div className="message-input-container">
                <div className="input-group message-input-group">
                  <input
                    type="text"
                    className="form-control message-input"
                    placeholder="Type your reply here..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                  />
                  <button className="btn send-btn" onClick={handleSend}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default QuestionChat;