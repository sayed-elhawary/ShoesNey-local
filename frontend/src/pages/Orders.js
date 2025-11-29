// frontend/src/pages/Orders.js
import { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { saveAs } from 'file-saver';
import { io } from 'socket.io-client';
import Picker from 'emoji-picker-react';

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [vendorSearch, setVendorSearch] = useState('');
  const [phoneSearch, setPhoneSearch] = useState('');
  const [orderNumberSearch, setOrderNumberSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilters, setStatusFilters] = useState({ rejected: false, shipped: false, delivered: false });
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [error, setError] = useState(null);
  const [editOrder, setEditOrder] = useState(null);
  const [editForm, setEditForm] = useState({ quantity: 1, address: '' });
  const [selectedOrderForMessages, setSelectedOrderForMessages] = useState(null);
  const [isChatManuallyOpened, setIsChatManuallyOpened] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [newImage, setNewImage] = useState(null);
  const [newImagePreview, setNewImagePreview] = useState(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showFloatingChatButton, setShowFloatingChatButton] = useState(true);
  const [showNewMessageBanner, setShowNewMessageBanner] = useState(false);
  const limit = 20;
  const navigate = useNavigate();
  const socketRef = useRef(null);
  const currentOrderIdRef = useRef(null);
  const chatContainerRef = useRef(null);
  const isFirstOpenRef = useRef(true);
  const pollingIntervalRef = useRef(null);
  const notificationSoundRef = useRef(null);
  const previousUnreadCountRef = useRef(0);

  // تحميل صوت التنبيه
  useEffect(() => {
    notificationSoundRef.current = new Audio('/messenger.mp3');
    notificationSoundRef.current.preload = 'auto';
  }, []);

  const playNotificationSound = useCallback(() => {
    if (notificationSoundRef.current) {
      notificationSoundRef.current.currentTime = 0;
      notificationSoundRef.current.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const totalUnread = orders.reduce((acc, o) => acc + (o.unreadCount || 0), 0);
    if (totalUnread > previousUnreadCountRef.current && previousUnreadCountRef.current !== 0) {
      playNotificationSound();
    }
    previousUnreadCountRef.current = totalUnread;
  }, [orders, playNotificationSound]);

  useEffect(() => {
    if (newImage) {
      const reader = new FileReader();
      reader.onloadend = () => setNewImagePreview(reader.result);
      reader.readAsDataURL(newImage);
    } else {
      setNewImagePreview(null);
    }
  }, [newImage]);

  const scrollToBottom = useCallback(() => {
    if (chatContainerRef.current) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const container = chatContainerRef.current;
          if (container) {
            container.scrollTop = container.scrollHeight + 200;
            setShowNewMessageBanner(false);
          }
        }, 50);
      });
    }
  }, []);

  const isAtBottom = () => {
    if (!chatContainerRef.current) return true;
    const c = chatContainerRef.current;
    return c.scrollHeight - c.scrollTop - c.clientHeight < 150;
  };

  const handleChatScroll = () => {
    if (isAtBottom()) setShowNewMessageBanner(false);
  };

  useEffect(() => {
    if (!isChatManuallyOpened) isFirstOpenRef.current = true;
  }, [isChatManuallyOpened]);

  // الحل النهائي والأبدي لمشكلة الإيموجي - يشتغل مع كل إصدارات emoji-picker-react
  const onEmojiClick = (emojiData) => {
    let emoji = '';

    // في الإصدارات الجديدة (v4+) مع native={true} → بيبعت string
    if (typeof emojiData === 'string') {
      emoji = emojiData;
    }
    // في الإصدارات القديمة أو بدون native → object
    else if (emojiData && emojiData.emoji) {
      emoji = emojiData.emoji;
    }
    // fallback قديم
    else if (emojiData && emojiData.native) {
      emoji = emojiData.native;
    }

    if (emoji) {
      setNewMessage(prev => prev + emoji);
      setShowEmojiPicker(false); // إغلاق البيكر بعد الاختيار
    }
  };

  // Socket.IO Connection
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const userRole = payload.role || 'user';
      socketRef.current = io(process.env.REACT_APP_API_URL, { autoConnect: false });
      const socket = socketRef.current;
      socket.connect();
      socket.emit('authenticate', { userId: payload.id, role: userRole });
      socket.on('connect', () => {
        if (userRole === 'admin') {
          axios.get(`${process.env.REACT_APP_API_URL}/api/orders?limit=5000`, {
            headers: { Authorization: `Bearer ${token}` }
          }).then(res => {
            const allOrders = res.data.orders || [];
            allOrders.forEach(order => socket.emit('joinOrder', order._id));
          }).catch(() => {});
        }
        if (currentOrderIdRef.current) socket.emit('joinOrder', currentOrderIdRef.current);
      });
      return () => socket.disconnect();
    } catch (e) {
      localStorage.clear();
      navigate('/login');
    }
  }, [navigate]);

  const fetchUnreadOrders = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    axios.get(`${process.env.REACT_APP_API_URL}/api/orders?unreadOnly=true`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(res => {
      const newOrders = res.data.orders || [];
      setOrders(prev => {
        const map = new Map(prev.map(o => [o._id, o]));
        newOrders.forEach(o => map.set(o._id, { ...map.get(o._id), ...o }));
        return Array.from(map.values());
      });
      const hasUnread = newOrders.some(o => (o.unreadCount || 0) > 0 && !o.isGrouped);
      setShowFloatingChatButton(hasUnread && !isChatManuallyOpened);
    }).catch(err => {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate('/login');
      }
    });
  }, [navigate, isChatManuallyOpened]);

  useEffect(() => {
    const role = getUserRole();
    if (['customer', 'vendor', 'admin'].includes(role)) {
      fetchUnreadOrders();
      pollingIntervalRef.current = setInterval(fetchUnreadOrders, 3000);
    }
    return () => clearInterval(pollingIntervalRef.current);
  }, [fetchUnreadOrders]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const userRole = getUserRole();
    const handleMessagesUpdated = ({ orderId, messages }) => {
      const unreadCount = messages.filter(m =>
        !m.isRead && m.from !== userRole && (userRole !== 'admin' || m.from !== 'admin')
      ).length;
      setOrders(prev => prev.map(o =>
        o._id === orderId ? { ...o, messages, unreadCount } : o
      ));
      if (isChatManuallyOpened && selectedOrderForMessages?._id === orderId) {
        setSelectedOrderForMessages(prev => ({
          ...prev,
          messages: messages || [],
          unreadCount: 0
        }));
        if (!isAtBottom()) setShowNewMessageBanner(true);
        else scrollToBottom();
      }
    };
    socket.on('messagesUpdated', handleMessagesUpdated);
    return () => socket.off('messagesUpdated', handleMessagesUpdated);
  }, [isChatManuallyOpened, selectedOrderForMessages, scrollToBottom]);

  useEffect(() => {
    if (!isChatManuallyOpened || !selectedOrderForMessages || selectedOrderForMessages.isGrouped) {
      if (currentOrderIdRef.current && socketRef.current) {
        socketRef.current.emit('leaveOrder', currentOrderIdRef.current);
        currentOrderIdRef.current = null;
      }
      return;
    }
    const orderId = selectedOrderForMessages._id;
    currentOrderIdRef.current = orderId;
    socketRef.current.emit('joinOrder', orderId);
    const token = localStorage.getItem('token');
    axios.post(`${process.env.REACT_APP_API_URL}/api/orders/${orderId}/markRead`, {}, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(res => {
      setOrders(prev => prev.map(o => o._id === orderId ? res.data.order : o));
      setSelectedOrderForMessages(prev => ({
        ...prev,
        ...res.data.order,
        unreadCount: 0,
        messages: res.data.order.messages || []
      }));
    }).catch(() => {});
    if (isFirstOpenRef.current) {
      scrollToBottom();
      isFirstOpenRef.current = false;
    }
    return () => {
      if (socketRef.current) socketRef.current.emit('leaveOrder', orderId);
      currentOrderIdRef.current = null;
    };
  }, [isChatManuallyOpened, selectedOrderForMessages, scrollToBottom]);

  useLayoutEffect(() => {
    if (isChatManuallyOpened && selectedOrderForMessages && isAtBottom()) {
      scrollToBottom();
    }
  }, [selectedOrderForMessages?.messages?.length, isChatManuallyOpened, scrollToBottom]);

  const fetchOrders = useCallback(() => {
    setLoading(true);
    const token = localStorage.getItem('token');
    if (!token) { setError('يرجى تسجيل الدخول'); navigate('/login'); return; }
    let url = `${process.env.REACT_APP_API_URL}/api/orders`;
    const params = new URLSearchParams();
    if (vendorSearch) params.append('vendorName', vendorSearch);
    if (phoneSearch) params.append('phone', phoneSearch);
    if (orderNumberSearch) params.append('orderNumber', orderNumberSearch);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (statusFilters.rejected) params.append('status', 'rejected');
    if (statusFilters.shipped) params.append('status', 'shipped');
    if (statusFilters.delivered) params.append('status', 'delivered');
    params.append('page', page);
    params.append('limit', limit);
    if (params.toString()) url += `?${params.toString()}`;
    axios.get(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        const fetchedOrders = res.data.orders || [];
        setOrders(fetchedOrders.map(order => ({
          ...order,
          unreadCount: order.unreadCount || 0,
          messages: order.messages || [],
          productName: order.productName || 'غير معروف',
          vendorName: order.vendorName || 'غير معروف',
        })));
        setTotal(res.data.total || 0);
        setError(null);
      })
      .catch(err => {
        setError(err.response?.data?.message || 'خطأ في جلب الطلبات');
        if (err.response?.status === 401) { localStorage.clear(); navigate('/login'); }
      })
      .finally(() => setLoading(false));
  }, [vendorSearch, phoneSearch, orderNumberSearch, startDate, endDate, statusFilters, page, navigate]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const handleDeleteOrder = (id) => {
    if (!window.confirm('هل تريد حذف هذا الطلب؟')) return;
    const token = localStorage.getItem('token');
    axios.delete(`${process.env.REACT_APP_API_URL}/api/orders/${id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(() => { setOrders(prev => prev.filter(o => o._id !== id)); alert('تم حذف الطلب بنجاح'); })
      .catch(err => setError(err.response?.data?.message || 'فشل الحذف'));
  };

  const handleUpdateStatus = (id, status) => {
    const token = localStorage.getItem('token');
    axios.put(`${process.env.REACT_APP_API_URL}/api/orders/${id}/status`, { status }, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => { setOrders(prev => prev.map(o => o._id === id ? res.data.order : o)); alert('تم تحديث الحالة'); })
      .catch(err => setError(err.response?.data?.message || 'فشل التحديث'));
  };

  const handleEditOrder = (order) => {
    setEditOrder(order);
    setEditForm({ quantity: order.quantity || 1, address: order.address || '' });
  };

  const handleEditSubmit = () => {
    const token = localStorage.getItem('token');
    axios.put(`${process.env.REACT_APP_API_URL}/api/orders/${editOrder._id}`, editForm, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        setOrders(prev => prev.map(o => o._id === editOrder._id ? res.data.order : o));
        setEditOrder(null);
        alert('تم التعديل');
      })
      .catch(err => setError(err.response?.data?.message || 'فشل التعديل'));
  };

  const openMedia = (media) => {
    if (media) setSelectedMedia({ url: `${process.env.REACT_APP_API_URL}/Uploads/${media}`, type: 'image' });
  };

  const closeMedia = () => setSelectedMedia(null);

  const groupOrders = useCallback((ordersList, role) => {
    if (role === 'customer') return ordersList;
    const grouped = {};
    ordersList.forEach(order => {
      const key = `${order.product?._id || order.productName}-${order.user._id}-${order.address}`;
      if (!grouped[key]) {
        grouped[key] = { ...order, quantity: 0, orderIds: [], selectedImages: new Set(), messages: [], unreadCount: 0, user: { ...order.user } };
      }
      grouped[key].quantity += order.quantity;
      grouped[key].orderIds.push(order._id);
      if (order.selectedImage) grouped[key].selectedImages.add(order.selectedImage);
      grouped[key].unreadCount += (order.unreadCount || 0);
    });
    return Object.values(grouped).map(group => ({
      ...group,
      selectedImage: Array.from(group.selectedImages)[0] || 'placeholder-image.jpg',
      isGrouped: group.orderIds.length > 1,
      totalOrders: group.orderIds.length,
    }));
  }, []);

  const exportToWord = async () => {
    try {
      const token = localStorage.getItem('token');
      let url = `${process.env.REACT_APP_API_URL}/api/orders`;
      const params = new URLSearchParams();
      if (vendorSearch) params.append('vendorName', vendorSearch);
      if (phoneSearch) params.append('phone', phoneSearch);
      if (orderNumberSearch) params.append('orderNumber', orderNumberSearch);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (statusFilters.rejected) params.append('status', 'rejected');
      if (statusFilters.shipped) params.append('status', 'shipped');
      if (statusFilters.delivered) params.append('status', 'delivered');
      if (params.toString()) url += `?${params.toString()}`;
      const res = await axios.get(url, { headers: { Authorization: `Bearer ${token}` } });
      const allOrders = res.data.orders || res.data;
      const grouped = groupOrders(allOrders, getUserRole());
      const doc = new Document({
        sections: [{
          children: [
            new Paragraph({ children: [new TextRun({ text: 'قائمة الطلبات', size: 32, bold: true, rtl: true })], alignment: 'right', spacing: { after: 200 } }),
            new Table({
              rows: [
                new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph({ text: 'رقم الطلب', rtl: true, bold: true })], width: { size: 10, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'الصورة', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'العميل', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'رقم الهاتف', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'العنوان', rtl: true, bold: true })], width: { size: 15, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'المنتج', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'التاجر', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'تاريخ الطلب', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'الحالة', rtl: true, bold: true })], width: { size: 12, type: WidthType.PERCENTAGE } }),
                    new TableCell({ children: [new Paragraph({ text: 'الكمية', rtl: true, bold: true })], width: { size: 13, type: WidthType.PERCENTAGE } }),
                  ],
                }),
                ...grouped.map(order => new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph({ text: (order.orderNumber || '-').toString(), rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.selectedImage || 'placeholder-image.jpg', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.user?.name || 'زائر', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.user?.phone || '-', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.address || '-', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.productName || 'غير معروف', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.vendorName || 'غير معروف', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: new Date(order.createdAt).toLocaleDateString('ar-EG') || '-', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: { pending: 'تحت المراجعة', shipped: 'جاري الشحن', delivered: 'تم التسليم', rejected: 'مرفوض' }[order.status] || 'غير معروف', rtl: true })] }),
                    new TableCell({ children: [new Paragraph({ text: order.isGrouped ? `${order.quantity} (مجمع)` : order.quantity.toString(), rtl: true })] }),
                  ],
                })),
              ],
              width: { size: 100, type: WidthType.PERCENTAGE },
            }),
          ],
        }],
      });
      const blob = await Packer.toBlob(doc);
      saveAs(blob, 'orders.docx');
    } catch (error) {
      setError('خطأ في تصدير الـ Word: ' + error.message);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (userRole === 'admin') return;
    const token = localStorage.getItem('token');
    if (!token || (!newMessage.trim() && !newImage)) return;
    const formData = new FormData();
    if (newMessage.trim()) formData.append('text', newMessage.trim());
    if (newImage) formData.append('image', newImage);
    try {
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/orders/${selectedOrderForMessages._id}/message`,
        formData,
        { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' }}
      );
      setNewMessage('');
      setNewImage(null);
      setNewImagePreview(null);
      scrollToBottom();
    } catch (err) {
      setError(err.response?.data?.message || 'فشل إرسال الرسالة');
    }
  };

  const openMessages = (order) => {
    if (order.isGrouped) { alert('الشات للطلبات الفردية فقط'); return; }
    setSelectedOrderForMessages(order);
    setShowFloatingChatButton(false);
    setIsChatManuallyOpened(true);
    setShowNewMessageBanner(false);
    setShowEmojiPicker(false);
    isFirstOpenRef.current = true;
  };

  const closeMessages = () => {
    setSelectedOrderForMessages(null);
    setNewMessage('');
    setNewImage(null);
    setNewImagePreview(null);
    setIsChatManuallyOpened(false);
    setShowNewMessageBanner(false);
    setShowEmojiPicker(false);
    const hasUnread = orders.some(o => (o.unreadCount || 0) > 0 && !o.isGrouped);
    setShowFloatingChatButton(hasUnread);
  };

  const getUserRole = () => {
    const token = localStorage.getItem('token');
    if (!token) return 'user';
    try {
      return JSON.parse(atob(token.split('.')[1])).role || 'user';
    } catch { localStorage.clear(); navigate('/login'); return 'user'; }
  };

  const userRole = getUserRole();
  const rawDisplayOrders = showUnreadOnly ? orders.filter(o => (o.unreadCount || 0) > 0) : orders;
  const displayOrders = groupOrders(rawDisplayOrders, userRole);
  const totalUnread = orders.reduce((acc, o) => acc + (o.unreadCount || 0), 0);

  return (
    <div className="min-h-screen flex flex-col items-center bg-[#18191a] p-4 sm:p-6 text-white overflow-x-hidden">
      <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-8 text-center bg-clip-text text-transparent bg-gradient-to-r from-red-400 to-red-600 drop-shadow-lg">
        قائمة الطلبات
      </h1>
      {error && (
        <div className="w-full max-w-4xl bg-red-900/90 text-white p-4 rounded-2xl mb-6 text-center font-medium shadow-2xl flex justify-between items-center">
          {error}
          <button onClick={() => setError(null)} className="text-xl font-bold">×</button>
        </div>
      )}
      {userRole !== 'customer' && (
        <div className="w-full max-w-7xl mb-8 bg-[#242526] p-6 rounded-2xl shadow-2xl border border-gray-700">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-6">
            <input type="text" placeholder="ابحث باسم التاجر" value={vendorSearch} onChange={(e) => setVendorSearch(e.target.value)} className="p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 transition" />
            <input type="text" placeholder="ابحث برقم الهاتف" value={phoneSearch} onChange={(e) => setPhoneSearch(e.target.value)} className="p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 transition" />
            <input type="text" placeholder="ابحث برقم الطلب" value={orderNumberSearch} onChange={(e) => setOrderNumberSearch(e.target.value)} className="p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 transition" />
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 transition" />
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 transition" />
          </div>
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <span className="text-gray-300 font-medium">فلتر الحالة:</span>
            {['rejected', 'shipped', 'delivered'].map(status => (
              <label key={status} className="flex items-center space-x-2 space-x-reverse cursor-pointer">
                <input type="checkbox" checked={statusFilters[status]} onChange={(e) => setStatusFilters(prev => ({ ...prev, [status]: e.target.checked }))} className="w-5 h-5 text-red-600 rounded focus:ring-red-500 accent-red-600" />
                <span className="text-white">
                  {status === 'rejected' ? 'مرفوض' : status === 'shipped' ? 'جاري الشحن' : 'تم التسليم'}
                </span>
              </label>
            ))}
            <label className="flex items-center space-x-2 space-x-reverse cursor-pointer">
              <input type="checkbox" checked={showUnreadOnly} onChange={(e) => setShowUnreadOnly(e.target.checked)} className="w-5 h-5 text-red-600 rounded focus:ring-red-500 accent-red-600" />
              <span className="text-white">الطلبات التي بها رسائل غير مقروءة فقط</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-4">
            <button onClick={fetchOrders} className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-xl text-lg">بحث</button>
            <button onClick={exportToWord} className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-xl text-lg">تصدير إلى Word</button>
          </div>
        </div>
      )}
      {loading && <p className="text-2xl text-gray-400 py-12">جاري التحميل...</p>}
      {!loading && displayOrders.length === 0 && <p className="text-2xl text-gray-400 py-12">لا توجد طلبات حالياً.</p>}
      {!loading && displayOrders.length > 0 && (
        <div className="w-full max-w-7xl overflow-x-auto bg-[#242526] rounded-2xl shadow-2xl border border-gray-700">
          <table className="min-w-full divide-y divide-gray-700">
            <thead className="bg-[#3a3b3c]">
              <tr>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">رقم الطلب</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">الصورة</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">العميل</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">رقم الهاتف</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">العنوان</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">المنتج</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">التاجر</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">تاريخ الطلب</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">الحالة</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">الكمية</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">الرسائل غير المقروءة</th>
                <th className="py-5 px-6 text-right text-sm font-bold text-gray-300 uppercase tracking-wider">إجراءات</th>
              </tr>
            </thead>
            <tbody className="bg-[#242526] divide-y divide-gray-700">
              {displayOrders.map((order, idx) => (
                <tr key={order.isGrouped ? `group-${idx}` : order._id} className="hover:bg-[#3a3b3c] transition duration-200">
                  <td className="py-4 px-6 text-right text-sm">{order.orderNumber || '-'}</td>
                  <td className="py-4 px-6 text-center">
                    <img
                      src={`${process.env.REACT_APP_API_URL}/Uploads/${order.selectedImage}`}
                      alt="صورة الطلب"
                      className="w-20 h-20 object-cover rounded-xl mx-auto cursor-pointer shadow-md hover:shadow-xl transition"
                      onClick={() => openMedia(order.selectedImage)}
                      onError={(e) => { e.target.onerror = null; e.target.src = `${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`; }}
                    />
                  </td>
                  <td className="py-4 px-6 text-right font-medium">{order.user?.name || 'زائر'}</td>
                  <td className="py-4 px-6 text-right">{order.user?.phone || '-'}</td>
                  <td className="py-4 px-6 text-right text-ellipsis overflow-hidden max-w-xs">{order.address || '-'}</td>
                  <td className="py-4 px-6 text-right">{order.productName || 'غير معروف'}</td>
                  <td className="py-4 px-6 text-right">{order.vendorName || 'غير معروف'}</td>
                  <td className="py-4 px-6 text-right">{new Date(order.createdAt).toLocaleDateString('ar-EG')}</td>
                  <td className="py-4 px-6 text-right">
                    <span className={`px-4 py-2 rounded-full text-xs font-bold ${order.status === 'pending' ? 'bg-yellow-600/30 text-yellow-300 border border-yellow-600' : order.status === 'shipped' ? 'bg-blue-600/30 text-blue-300 border border-blue-600' : order.status === 'delivered' ? 'bg-green-600/30 text-green-300 border border-green-600' : 'bg-red-600/30 text-red-300 border border-red-600'}`}>
                      {{ pending: 'تحت المراجعة', shipped: 'جاري الشحن', delivered: 'تم التسليم', rejected: 'مرفوض' }[order.status] || 'غير معروف'}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-right font-bold text-yellow-400">
                    {order.quantity} {order.isGrouped && `(مجمع من ${order.totalOrders} طلب)`}
                  </td>
                  <td className="py-4 px-6 text-center">
                    {!order.isGrouped && (
                      <button
                        onClick={() => openMessages(order)}
                        className={`relative w-12 h-12 rounded-full flex items-center justify-center font-bold shadow-lg text-lg transition-all ${
                          order.unreadCount > 0
                            ? 'bg-gradient-to-r from-red-600 to-red-800 animate-pulse scale-110'
                            : 'bg-gradient-to-r from-gray-600 to-gray-800'
                        }`}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                        {order.unreadCount > 0 && (
                          <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center animate-bounce">
                            {order.unreadCount > 99 ? '99+' : order.unreadCount}
                          </span>
                        )}
                      </button>
                    )}
                    {order.isGrouped && order.unreadCount > 0 && (
                      <div className="text-red-500 font-bold text-lg">{order.unreadCount} رسائل جديدة</div>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center justify-end gap-3 flex-wrap">
                      {userRole === 'admin' && !order.isGrouped && (
                        <>
                          <button className="px-5 py-2 rounded-xl text-white font-bold bg-gradient-to-r from-blue-600 to-blue-800 shadow-lg" onClick={() => handleEditOrder(order)}>تعديل</button>
                          <button onClick={() => handleDeleteOrder(order._id)} className="px-5 py-2 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-lg">حذف</button>
                        </>
                      )}
                      {userRole === 'vendor' && !order.isGrouped && (
                        <select value={order.status} onChange={(e) => handleUpdateStatus(order._id, e.target.value)} className="p-3 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 text-sm">
                          <option value="pending">تحت المراجعة</option>
                          <option value="shipped">جاري الشحن</option>
                          <option value="delivered">تم التسليم</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                      )}
                      {userRole === 'customer' && order.status === 'pending' && !order.isGrouped && (
                        <>
                          <button className="px-5 py-2 rounded-xl text-white font-bold bg-gradient-to-r from-blue-600 to-blue-800 shadow-lg" onClick={() => handleEditOrder(order)}>تعديل</button>
                          <button onClick={() => handleDeleteOrder(order._id)} className="px-5 py-2 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-lg">حذف</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && total > limit && (
        <div className="flex justify-center items-center gap-6 mt-8">
          <button onClick={() => setPage(prev => Math.max(1, prev - 1))} disabled={page === 1} className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-xl disabled:opacity-50 disabled:cursor-not-allowed text-lg">السابق</button>
          <span className="text-xl text-gray-300">صفحة {page} من {Math.ceil(total / limit)}</span>
          <button onClick={() => setPage(prev => prev + 1)} disabled={page * limit >= total} className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-xl disabled:opacity-50 disabled:cursor-not-allowed text-lg">التالي</button>
        </div>
      )}
      {isChatManuallyOpened && selectedOrderForMessages && !selectedOrderForMessages.isGrouped && (
        <div className="fixed inset-0 z-[9999] flex flex-col bg-[#e5ddd5]">
          <div className="bg-[#075e54] px-4 py-3 flex items-center gap-3 shadow-lg">
            <button onClick={closeMessages} className="text-white p-2">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div className="w-10 h-10 bg-gray-500 rounded-full"></div>
            <div className="flex-1 text-right">
              <h3 className="font-semibold text-white text-base truncate">طلب #{selectedOrderForMessages.orderNumber}</h3>
              <p className="text-xs text-gray-200 truncate">التاجر: {selectedOrderForMessages.vendorName || 'غير معروف'}</p>
            </div>
            {userRole === 'admin' && <div className="bg-red-600 text-white px-3 py-1 rounded-full text-xs font-bold">وضع المراقبة</div>}
          </div>
          <div ref={chatContainerRef} onScroll={handleChatScroll} className="flex-1 overflow-y-auto bg-[#e5ddd5] px-2 py-6">
            <div className="max-w-4xl mx-auto space-y-3">
              {selectedOrderForMessages.messages?.map((msg, index) => {
                const isMyMessage = msg.from === userRole;
                const isFromCustomer = msg.from === 'customer';
                const isFromVendor = msg.from === 'vendor';
                return (
                  <div key={msg._id || index} className={`flex ${isMyMessage ? 'justify-end' : 'justify-start'}`}>
                    <div className={`relative max-w-[85%] px-3 py-2 rounded-lg text-sm ${isMyMessage ? 'bg-[#dcf8c6] text-black' : 'bg-white text-black'}`}>
                      {userRole === 'admin' && (
                        <div className={`text-xs font-bold mb-1 ${isFromCustomer ? 'text-blue-600' : 'text-green-600'}`}>
                          {isFromCustomer ? '← العميل' : '→ التاجر'}
                        </div>
                      )}
                      {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                      {msg.image && (
                        <img src={`${process.env.REACT_APP_API_URL}/Uploads/${msg.image}`} alt="صورة" className="mt-2 max-w-full rounded cursor-pointer" onClick={() => openMedia(msg.image)} />
                      )}
                      <div className={`flex items-center gap-1 mt-1 text-xs ${isMyMessage ? 'text-[#667781]' : 'text-gray-600'}`}>
                        <span>{new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                        {isMyMessage && <span className={msg.isRead ? 'text-blue-600' : 'text-gray-600'}>{msg.isRead ? '✓✓' : '✓'}</span>}
                      </div>
                      <div className={`absolute bottom-0 ${isMyMessage ? 'right-0' : 'left-0'} w-3 h-3`} style={{
                        background: isMyMessage ? '#dcf8c6' : 'white',
                        clipPath: isMyMessage ? 'polygon(100% 0, 0 0, 100% 100%)' : 'polygon(0 0, 100% 0, 0 100%)',
                        transform: isMyMessage ? 'translateX(1px)' : 'translateX(-1px)',
                      }} />
                    </div>
                  </div>
                );
              })}
            </div>
            {showNewMessageBanner && (
              <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-10">
                <button onClick={scrollToBottom} className="bg-white text-gray-800 px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-sm">
                  رسالة جديدة <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
                </button>
              </div>
            )}
          </div>
          {userRole !== 'admin' && (
            <div className="bg-[#f0f2f5] p-3 safe-area-bottom">
              {newImagePreview && (
                <div className="mx-2 mb-2 bg-white rounded-lg p-2 flex items-center gap-3 shadow">
                  <img src={newImagePreview} alt="معاينة" className="w-20 h-20 object-cover rounded" />
                  <button onClick={() => { setNewImage(null); setNewImagePreview(null); }} className="text-red-600 text-3xl">×</button>
                </div>
              )}
              {showEmojiPicker && (
                <div className="absolute bottom-20 left-2 right-2 z-50 bg-white rounded-lg shadow-2xl overflow-hidden">
                  <Picker 
                    onEmojiClick={onEmojiClick} 
                    pickerStyle={{ width: '100%', height: '400px' }} 
                  />
                </div>
              )}
              <form onSubmit={handleSendMessage} className="flex items-center bg-white rounded-full shadow-lg overflow-hidden">
                <button type="button" onClick={() => setShowEmojiPicker(p => !p)} className="p-4 text-gray-600 hover:bg-gray-100">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </button>
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="اكتب رسالة..."
                  className="flex-1 px-2 py-4 text-black outline-none text-base min-w-0"
                  dir="rtl"
                />
                <label className="p-4 text-gray-600 hover:bg-gray-100 cursor-pointer">
                  <input type="file" accept="image/*" onChange={(e) => setNewImage(e.target.files[0] || null)} className="hidden" />
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                  </svg>
                </label>
                <button
                  type="submit"
                  disabled={!newMessage.trim() && !newImage}
                  className="bg-[#075e54] text-white w-14 h-14 flex items-center justify-center rounded-full mx-2 disabled:opacity-50 transition-all"
                >
                  <svg className="w-7 h-7 -rotate-45" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              </form>
            </div>
          )}
          {userRole === 'admin' && (
            <div className="bg-[#075e54] text-white text-center py-4 font-bold text-lg">
              أنت في وضع المراقبة فقط - لا يمكنك إرسال رسائل
            </div>
          )}
        </div>
      )}
      {(userRole === 'customer' || userRole === 'vendor' || userRole === 'admin') && totalUnread > 0 && showFloatingChatButton && (
        <button
          onClick={() => {
            const orderWithUnread = orders.find(o => o.unreadCount > 0 && !o.isGrouped);
            openMessages(orderWithUnread || orders[0]);
          }}
          className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25d366] rounded-full shadow-2xl flex items-center justify-center animate-bounce"
        >
          <svg className="w-9 h-9 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs font-bold rounded-full w-7 h-7 flex items-center justify-center">
            {totalUnread > 99 ? '99+' : totalUnread}
          </span>
        </button>
      )}
      {editOrder && !editOrder.isGrouped && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-[#242526] p-8 rounded-2xl shadow-2xl border border-gray-700 w-full max-w-md">
            <h2 className="text-3xl font-bold mb-8 text-right bg-clip-text text-transparent bg-gradient-to-r from-red-500 to-red-700">تعديل الطلب</h2>
            <div className="space-y-6">
              <input type="number" placeholder="الكمية" value={editForm.quantity} onChange={(e) => setEditForm({ ...editForm, quantity: parseInt(e.target.value) || 1 })} className="w-full p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 text-right text-lg" min="1" />
              <input type="text" placeholder="العنوان" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full p-4 rounded-xl bg-[#3a3b3c] text-white border border-gray-600 focus:outline-none focus:ring-2 focus:ring-red-500 text-right text-lg" />
            </div>
            <div className="flex gap-4 mt-8">
              <button onClick={handleEditSubmit} className="flex-1 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-green-600 to-green-800 shadow-xl text-lg">حفظ التعديلات</button>
              <button onClick={() => setEditOrder(null)} className="flex-1 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-xl text-lg">إلغاء</button>
            </div>
          </div>
        </div>
      )}
      {selectedMedia && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[99999] p-4" onClick={closeMedia}>
          <div className="relative max-w-4xl max-h-full" onClick={(e) => e.stopPropagation()}>
            <img src={selectedMedia.url} className="max-w-full max-h-full rounded-2xl shadow-2xl" alt="صورة مكبرة" />
            <button onClick={closeMedia} className="absolute top-4 right-4 text-white text-5xl bg-black/70 rounded-full w-14 h-14 flex items-center justify-center shadow-xl hover:bg-black/90 transition">×</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Orders;
