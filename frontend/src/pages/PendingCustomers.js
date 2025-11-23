// frontend/src/pages/PendingCustomers.js
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const PendingCustomers = () => {
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');
    if (!token || role !== 'admin') {
      navigate('/login');
      return;
    }
    fetchPending();
  }, [navigate]);

  const fetchPending = async () => {
    try {
      const res = await axios.get(`${process.env.REACT_APP_API_URL}/api/auth/pending-customers`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPending(res.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في جلب الطلبات', 'error');
    } finally {
      setLoading(false);
    }
  };

  const approve = async (phone) => {
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/auth/approve-customer`, { phone }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPending(prev => prev.filter(c => c.phone !== phone));
      showToast('تمت الموافقة بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في الموافقة', 'error');
    }
  };

  const reject = async (phone) => {
    if (!window.confirm('هل تريد رفض هذا الطلب؟')) return;
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/auth/reject-customer`, { phone }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPending(prev => prev.filter(c => c.phone !== phone));
      showToast('تم الرفض بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في الرفض', 'error');
    }
  };

  const showToast = (message, type) => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: '' }), 3000);
  };

  return (
    <div className="min-h-screen bg-[#18191a] text-white p-6 relative overflow-hidden">
      {/* خلفية أحمر ناعمة */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-5xl mx-auto">
        {/* العنوان */}
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
            طلبات التسجيل المعلقة
          </h1>
          <p className="text-red-300 mt-2 text-lg">مراجعة طلبات العملاء الجدد</p>
        </div>

        {/* حالة التحميل */}
        {loading ? (
          <div className="flex justify-center items-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : pending.length === 0 ? (
          <p className="text-center text-slate-400 text-xl py-10">
            لا توجد طلبات معلقة حاليًا
          </p>
        ) : (
          <div className="grid gap-5">
            {pending.map((customer) => (
              <div
                key={customer._id}
                className="bg-[#242526]/80 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-700/50 p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:shadow-2xl hover:border-red-600/30 transition-all duration-300"
              >
                <div className="text-right">
                  <p className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
                    {customer.name}
                  </p>
                  <p className="text-sm text-slate-300 mt-1">رقم الهاتف: {customer.phone}</p>
                  <p className="text-xs text-slate-500 mt-2">
                    تاريخ الطلب: {new Date(customer.createdAt).toLocaleString('ar-EG')}
                  </p>
                </div>

                <div className="flex gap-3 w-full sm:w-auto">
                  <button
                    onClick={() => approve(customer.phone)}
                    className="flex-1 sm:flex-initial px-6 py-3 rounded-xl bg-gradient-to-r from-green-600 to-green-700 text-white font-bold shadow-lg hover:from-green-700 hover:to-green-800 transition-all duration-300"
                  >
                    موافقة
                  </button>
                  <button
                    onClick={() => reject(customer.phone)}
                    className="flex-1 sm:flex-initial px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-bold shadow-lg hover:from-red-700 hover:to-red-800 transition-all duration-300"
                  >
                    رفض
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toast.show && (
        <div
          className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 text-white font-bold transition-all duration-500 ${
            toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
          }`}
        >
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default PendingCustomers;
