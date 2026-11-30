import React, { useState, useEffect,useRef } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import "../style/userlist.css";
import axiosInstance from "../config/config";
import Pagination from '@mui/material/Pagination';
import Export from './exportsub';
import {  ToastContainer } from "react-toastify";
import 'react-toastify/dist/ReactToastify.css';

const Userlist = () => {
  const [users, setUsers] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [exportin, setExportin] = useState(false);
  const PerPage = 17;
  const dropdownRef = useRef(null);
    useEffect(() => {
      function handleClickOutside(event) {
        if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
          setExportin(false);
        }
      }
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);
    // const openexportmodel = () => { setExportin(true);}
    const closexportmodel = () => { setExportin(false);}

  useEffect(() => {
    axiosInstance.get(`/admin/userlist`)
      .then(response => {
        setUsers(response.data);
      })
      .catch(error => {
        console.error('There was an error fetching the user list!', error);
      });
  }, []);

  const filteredUsers = users.filter(user => {
    const search = searchTerm.toLowerCase();
    return (
      user.username?.toLowerCase().includes(search) ||
      user.role?.toLowerCase().includes(search) ||
      user.mobile_no?.toLowerCase().includes(search)||
      user.source?.toLowerCase().includes(search)||
      user.email?.toLowerCase().includes(search)
    );
  });

  const indexOfLastUser = currentPage * PerPage;
  const indexOfFirstUser = indexOfLastUser - PerPage;
  const currentUsers = filteredUsers.slice(indexOfFirstUser, indexOfLastUser);
  const totalPages = Math.ceil(filteredUsers.length / PerPage);

  const handlePageChange = (event, value) => {
    setCurrentPage(value);
  };

  return (
    <div className="Teams">
              <ToastContainer   style={{ zIndex: 99999 }}/>
      <div className='d-flex justify-content-between align-items-center mb-3'>
        <h1 className="usertitle">User List</h1>
        <div className='button-group-ul d-flex align-items-center gap-2'>
          <input
            type='search'
            className='form-control search-bar-ul'
            placeholder='Search name, role, or mobile no...'
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {/* <button type='button' onClick={openexportmodel} className='sub-export-btn'>Export</button> */}
        </div>
      </div>

      <div className="common-overall-container mt-3">
        <div className="table-responsive leads_height_table">
          <table className="table table-bordered">
            <thead className="table-th">
              <tr>
                <th className='text-center'>S.no</th>
                <th>Username</th>
                <th>Mobile Number</th>
                <th>Role</th>
                <th>Email</th>
                <th>Date</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody className="tbody-responsive">
              {currentUsers.map((user, index) => (
                <tr key={user.id}>
                  <td className='text-center'>{indexOfFirstUser + index + 1}</td>
                  <td>{user.username}</td>
                  <td>{user.mobile_no}</td>
                  <td>{user.role}</td>
                  <td>{user.email}</td>
                  <td>{user.created_at}</td>
                 <td>{user.source || "direct"}</td>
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
        {exportin && (
                   <Export onClose={closexportmodel} /> )
            }
    </div>
  );
};

export default Userlist;
