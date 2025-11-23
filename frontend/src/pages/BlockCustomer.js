// frontend/src/pages/BlockCustomer.js
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

// أيقونة نجاح مخصصة
const CustomCheckIcon = () => (
  <svg className="w-16 h-16 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
  </svg>
);

const BlockCustomer = () => {
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [blockModal, setBlockModal] = useState(null);
  const [blockReasonModal, setBlockReasonModal] = useState('');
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
      setFetching(false);
    }
  };

  // حظر عميل من النموذج العلوي
  const handleBlock = async (e) => {
    e.preventDefault();
    setLoading(true);

    if (!/^\d{11}$/.test(phone)) {
      showToast('رقم الهاتف يجب أن يكون 11 رقمًا', 'error');
      setLoading(false);
      return;
    }

    try {
      const token = localStorage.getItem('token');
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/auth/block-customer`,
        { phone, reason: reason || 'لا يوجد سبب محدد' },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setPhone('');
      setReason('');
      fetchCustomers();
      setShowSuccessAnimation(true);
      showToast('تم حظر العميل بنجاح', 'success');
      setTimeout(() => setShowSuccessAnimation(false), 1500);
    } catch (err) {
      showToast(err.response?.data?.message || 'حدث خطأ', 'error');
    } finally {
      setLoading(false);
    }
  };

  // تأكيد الحظر من الكرت
  const confirmBlock = async (id) => {
    if (!blockReasonModal.trim()) {
      showToast('يرجى كتابة سبب الحظر', 'error');
      return;
    }

    const customer = customers.find(c => c._id === id);
    try {
      const token = localStorage.getItem('token');
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/auth/block-customer`,
        { phone: customer.phone, reason: blockReasonModal },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setBlockModal(null);
      setBlockReasonModal('');
      fetchCustomers();
      showToast('تم الحظر بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل الحظر', 'error');
    }
  };

  // إلغاء الحظر
  const handleUnblock = async (id) => {
    const customer = customers.find(c => c._id === id);
    try {
      const token = localStorage.getItem('token');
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

  // تعديل عميل
  const handleUpdate = async (id) => {
    const customer = customers.find(c => c._id === id);
    try {
      const token = localStorage.getItem('token');
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/auth/update-customer`,
        { ...editing, phone: customer.phone },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setEditing(null);
      fetchCustomers();
      showToast('تم التحديث بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل التحديث', 'error');
    }
  };

  // تصفية العملاء حسب البحث
  const filteredCustomers = customers.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search)
  );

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
            حظر العملاء
          </h1>
          <p className="text-red-300 mt-2 text-lg">إدارة الحظر والتعديل</p>
        </div>

        {/* Toast */}
        {toast.show && (
          <div className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 text-white font-bold transition-all duration-500 ${
            toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
          }`}>
            <span>{toast.message}</span>
          </div>
        )}

        {/* نموذج حظر عميل برقم الهاتف */}
        <div className="bg-[#242526]/80 backdrop-blur-xl p-6 md:p-8 rounded-2xl shadow-2xl border border-gray-700/50 mb-10">
          <h2 className="text-xl font-bold text-red-400 mb-6 text-center">حظر عميل برقم الهاتف</h2>
          <form onSubmit={handleBlock} className="space-y-4">
            <input
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
              placeholder="رقم الهاتف (11 رقم)"
              className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30"
              required
              disabled={loading}
              maxLength="11"
            />
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="سبب الحظر (اختياري)"
              className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 h-24 resize-none focus:outline-none focus:border-red-500"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 bg-gradient-to-r from-red-600 to-red-700 rounded-xl font-bold shadow-lg hover:from-red-700 hover:to-red-800 disabled:opacity-70 transition-all duration-300"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  جارٍ الحظر...
                </span>
              ) : (
                'حظر العميل'
              )}
            </button>
          </form>
        </div>

        {/* حقل البحث */}
        <div className="mb-8">
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو رقم الهاتف..."
            className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30"
          />
        </div>

        {/* قائمة العملاء */}
        {fetching ? (
          <div className="flex justify-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <p className="text-center text-slate-400 text-xl py-10">
            لا يوجد عملاء
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCustomers.map((customer) => (
              <div
                key={customer._id}
                className={`bg-[#242526]/80 backdrop-blur-xl p-6 rounded-2xl shadow-xl border transition-all duration-300 hover:shadow-2xl hover:border-red-600/50 ${
                  customer.isBlocked ? 'border-red-600' : 'border-gray-700/50'
                }`}
              >
                {editing === customer._id ? (
                  <div className="space-y-3">
                    <input
                      type="text"
                      defaultValue={customer.name}
                      onChange={e => setEditing({ ...editing, name: e.target.value })}
                      className="w-full p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right"
                      placeholder="الاسم"
                    />
                    <input
                      type="text"
                      defaultValue={customer.phone}
                      onChange={e => setEditing({ ...editing, newPhone: e.target.value.replace(/\D/g, '').slice(0, 11) })}
                      className="w-full p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right"
                      placeholder="رقم الهاتف"
                      maxLength="11"
                    />
                    <input
                      type="password"
                      placeholder="كلمة مرور جديدة (اختياري)"
                      onChange={e => setEditing({ ...editing, password: e.target.value })}
                      className="w-full p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right"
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
                            سبب: {customer.blockReason || 'غير محدد'}
                          </p>
                        )}
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                        customer.isBlocked ? 'bg-red-600' : 'bg-green-600'
                      } text-white`}>
                        {customer.isBlocked ? 'محظور' : 'نشط'}
                      </span>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => setEditing(customer._id)}
                        className="flex-1 py-2 bg-gradient-to-r from-blue-600 to-blue-700 rounded-xl text-sm font-medium hover:from-blue-700 hover:to-blue-800 transition-all"
                      >
                        تعديل
                      </button>
                      {customer.isBlocked ? (
                        <button
                          onClick={() => handleUnblock(customer._id)}
                          className="flex-1 py-2 bg-gradient-to-r from-green-600 to-green-700 rounded-xl text-sm font-medium hover:from-green-700 hover:to-green-800 transition-all"
                        >
                          إلغاء حظر
                        </button>
                      ) : (
                        <button
                          onClick={() => setBlockModal(customer._id)}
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

        {/* مودال تأكيد الحظر */}
        {blockModal && (
          <div
            className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-50"
            onClick={() => { setBlockModal(null); setBlockReasonModal(''); }}
          >
            <div
              className="bg-[#242526]/90 backdrop-blur-xl p-6 rounded-2xl shadow-2xl border border-gray-700 w-full max-w-md"
              onClick={e => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-red-400 mb-4 text-center">تأكيد الحظر</h3>
              <p className="text-gray-300 mb-4 text-center">
                العميل: <strong>{customers.find(c => c._id === blockModal)?.name}</strong>
              </p>
              <textarea
                value={blockReasonModal}
                onChange={e => setBlockReasonModal(e.target.value)}
                placeholder="سبب الحظر..."
                className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-right placeholder-gray-400 h-24 resize-none focus:outline-none focus:border-red-500"
              />
              <div className="flex gap-3 mt-5">
                <button
                  onClick={() => confirmBlock(blockModal)}
                  className="flex-1 py-3 bg-gradient-to-r from-red-600 to-red-700 rounded-xl font-bold hover:from-red-700 hover:to-red-800 transition-all"
                >
                  تأكيد الحظر
                </button>
                <button
                  onClick={() => { setBlockModal(null); setBlockReasonModal(''); }}
                  className="flex-1 py-3 bg-gradient-to-r from-gray-600 to-gray-700 rounded-xl font-bold hover:from-gray-700 hover:to-gray-800 transition-all"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}

        {/* شاشة النجاح الكبيرة */}
        {showSuccessAnimation && (
          <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50">
            <div className="bg-[#242526] p-10 rounded-3xl shadow-2xl">
              <CustomCheckIcon />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default BlockCustomer;
