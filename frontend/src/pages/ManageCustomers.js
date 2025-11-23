// frontend/src/pages/ManageCustomers.js
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const ManageCustomers = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [editing, setEditing] = useState(null);
  const [blocking, setBlocking] = useState(null);
  const [form, setForm] = useState({});
  const [blockReason, setBlockReason] = useState('');
  const navigate = useNavigate();

  // التحقق من صلاحية الأدمن
  useEffect(() => {
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');
    if (!token || role !== 'admin') {
      showToast('غير مصرح: للأدمن فقط', 'error');
      navigate('/login');
      return;
    }
    fetchCustomers();
  }, [navigate]);

  // جلب العملاء
  const fetchCustomers = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${process.env.REACT_APP_API_URL}/api/auth/customers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setCustomers(res.data);
    } catch (err) {
      showToast('فشل جلب العملاء', 'error');
    } finally {
      setLoading(false);
    }
  };

  // بدء التعديل
  const handleEdit = (customer) => {
    setEditing(customer._id);
    setForm({
      name: customer.name,
      phone: customer.phone,
      newPhone: customer.phone,
      password: '',
    });
  };

  // حفظ التعديل
  const handleUpdate = async (id) => {
    try {
      const token = localStorage.getItem('token');
      await axios.put(
        `${process.env.REACT_APP_API_URL}/api/auth/update-customer`,
        { ...form, phone: customers.find(c => c._id === id).phone },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setEditing(null);
      fetchCustomers();
      showToast('تم تحديث العميل بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل التحديث', 'error');
    }
  };

  // حظر عميل
  const handleBlock = async (id) => {
    if (!blockReason.trim()) {
      showToast('يرجى كتابة سبب الحظر', 'error');
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const customer = customers.find(c => c._id === id);
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/auth/block-customer`,
        { phone: customer.phone, reason: blockReason },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setBlocking(null);
      setBlockReason('');
      fetchCustomers();
      showToast('تم حظر العميل بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل الحظر', 'error');
    }
  };

  // إلغاء الحظر
  const handleUnblock = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const customer = customers.find(c => c._id === id);
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/auth/unblock-customer`,
        { phone: customer.phone },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchCustomers();
      showToast('تم إلغاء الحظر', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل إلغاء الحظر', 'error');
    }
  };

  // Toast
  const showToast = (message, type) => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: '' }), 3000);
  };

  return (
    <div className="min-h-screen bg-[#18191a] text-white p-4 relative overflow-hidden">
      {/* خلفية أحمر ناعمة */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto">
        {/* العنوان */}
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
            إدارة العملاء
          </h1>
          <p className="text-red-300 mt-2 text-lg">تعديل · حظر · إلغاء</p>
        </div>

        {/* Toast */}
        {toast.show && (
          <div
            className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 text-white font-bold transition-all duration-500 ${
              toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
            }`}
          >
            <span>{toast.message}</span>
          </div>
        )}

        {/* حالة التحميل */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : customers.length === 0 ? (
          <p className="text-center text-slate-400 text-xl py-10">
            لا يوجد عملاء حاليًا
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {customers.map((customer) => (
              <div
                key={customer._id}
                className={`bg-[#242526]/80 backdrop-blur-xl p-6 rounded-2xl shadow-xl border overflow-hidden transition-all duration-300 hover:shadow-2xl hover:border-red-600/40 ${
                  customer.isBlocked ? 'border-red-600' : 'border-gray-700/50'
                }`}
              >
                {editing === customer._id ? (
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 focus:outline-none focus:border-red-500"
                      placeholder="الاسم"
                    />
                    <input
                      type="text"
                      value={form.newPhone}
                      onChange={(e) => setForm({ ...form, newPhone: e.target.value.replace(/\D/g, '').slice(0, 11) })}
                      className="w-full p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 focus:outline-none focus:border-red-500"
                      placeholder="رقم الهاتف الجديد"
                      maxLength="11"
                    />
                    <input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="w-full p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 focus:outline-none focus:border-red-500"
                      placeholder="كلمة مرور جديدة (اختياري)"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleUpdate(customer._id)}
                        className="flex-1 py-2 bg-gradient-to-r from-green-600 to-green-700 rounded-xl font-medium hover:from-green-700 hover:to-green-800 transition-all"
                      >
                        حفظ
                      </button>
                      <button
                        onClick={() => setEditing(null)}
                        className="flex-1 py-2 bg-gradient-to-r from-gray-600 to-gray-700 rounded-xl font-medium hover:from-gray-700 hover:to-gray-800 transition-all"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-start mb-4">
                      <div className="text-right">
                        <h3 className="text-lg font-bold text-white">{customer.name}</h3>
                        <p className="text-sm text-gray-400">{customer.phone}</p>
                        {customer.isBlocked && (
                          <p className="text-xs text-red-400 mt-1">
                            سبب الحظر: {customer.blockReason || 'غير محدد'}
                          </p>
                        )}
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-medium ${
                          customer.isBlocked ? 'bg-red-600' : 'bg-green-600'
                        } text-white`}
                      >
                        {customer.isBlocked ? 'محظور' : 'نشط'}
                      </span>
                    </div>

                    <div className="flex gap-2 mt-4">
                      <button
                        onClick={() => handleEdit(customer)}
                        className="flex-1 py-2 bg-gradient-to-r from-blue-600 to-blue-700 rounded-xl text-sm font-medium hover:from-blue-700 hover:to-blue-800 transition-all"
                      >
                        تعديل
                      </button>
                      {customer.isBlocked ? (
                        <button
                          onClick={() => handleUnblock(customer._id)}
                          className="flex-1 py-2 bg-gradient-to-r from-green-600 to-green-700 rounded-xl text-sm font-medium hover:from-green-700 hover:to-green-800 transition-all"
                        >
                          إلغاء الحظر
                        </button>
                      ) : (
                        <button
                          onClick={() => setBlocking(customer._id)}
                          className="flex-1 py-2 bg-gradient-to-r from-red-600 to-red-700 rounded-xl text-sm font-medium hover:from-red-700 hover:to-red-800 transition-all"
                        >
                          حظر
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* نافذة سبب الحظر */}
        {blocking && (
          <div
            className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-50"
            onClick={() => { setBlocking(null); setBlockReason(''); }}
          >
            <div
              className="bg-[#242526]/90 backdrop-blur-xl p-6 rounded-2xl shadow-2xl border border-gray-700 w-full max-w-md"
              onClick={e => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-red-400 mb-4 text-center">سبب الحظر</h3>
              <textarea
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 h-28 resize-none focus:outline-none focus:border-red-500"
                placeholder="اكتب سبب الحظر..."
              />
              <div className="flex gap-3 mt-5">
                <button
                  onClick={() => handleBlock(blocking)}
                  className="flex-1 py-3 bg-gradient-to-r from-red-600 to-red-700 rounded-xl font-bold hover:from-red-700 hover:to-red-800 transition-all"
                >
                  تأكيد الحظر
                </button>
                <button
                  onClick={() => { setBlocking(null); setBlockReason(''); }}
                  className="flex-1 py-3 bg-gradient-to-r from-gray-600 to-gray-700 rounded-xl font-bold hover:from-gray-700 hover:to-gray-800 transition-all"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ManageCustomers;
