// frontend/src/pages/AdminDashboard.js
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const AdminDashboard = () => {
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [currentMediaIndex, setCurrentMediaIndex] = useState({});
  const [currentMediaType, setCurrentMediaType] = useState({});
  const [error, setError] = useState('');
  const intervalRefs = useRef({});

  // === جلب المنتجات (مرة واحدة فقط) ===
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setError('غير مصرح: يرجى تسجيل الدخول');
      return;
    }
    axios
      .get(`${API_URL}/api/products/all-products`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then(res => {
        const data = res.data || [];
        setProducts(data);
        setFilteredProducts(data);
        const initialIndexes = data.reduce((acc, p) => ({ ...acc, [p._id]: 0 }), {});
        const initialTypes = data.reduce((acc, p) => ({
          ...acc,
          [p._id]: p.videos?.length > 0 ? 'video' : 'image'
        }), {});
        setCurrentMediaIndex(initialIndexes);
        setCurrentMediaType(initialTypes);
        setError('');
      })
      .catch(err => {
        const msg = err.response?.data?.message || 'خطأ في جلب المنتجات';
        setError(msg);
        if (err.response?.status === 401) {
          localStorage.clear();
          window.location.href = '/login';
        }
      });
  }, []);

  // === تصفية المنتجات (محسّنة بـ useMemo) ===
  const filtered = useMemo(() => {
    let filtered = products;
    if (filterType) {
      filtered = filtered.filter(p => p.type === filterType);
    }
    if (filterStatus === 'pending') {
      filtered = filtered.filter(p => !p.approved);
    } else if (filterStatus === 'approved') {
      filtered = filtered.filter(p => p.approved);
    }
    return filtered;
  }, [products, filterType, filterStatus]);

  useEffect(() => {
    setFilteredProducts(filtered);
  }, [filtered]);

  // === تدوير الصور تلقائيًا ===
  const startAutoRotate = useCallback((productId, totalImages) => {
    if (totalImages <= 1) return;
    clearInterval(intervalRefs.current[productId]);
    intervalRefs.current[productId] = setInterval(() => {
      setCurrentMediaIndex(prev => ({
        ...prev,
        [productId]: (prev[productId] + 1) % totalImages
      }));
      setCurrentMediaType(prev => ({ ...prev, [productId]: 'image' }));
    }, 3000);
  }, []);

  useEffect(() => {
    products.forEach(p => {
      const totalImages = p.images?.length || 0;
      if (totalImages > 1 && (!p.videos || p.videos.length === 0)) {
        startAutoRotate(p._id, totalImages);
      } else {
        clearInterval(intervalRefs.current[p._id]);
      }
    });

    return () => {
      Object.values(intervalRefs.current).forEach(clearInterval);
      intervalRefs.current = {};
    };
  }, [products, startAutoRotate]);

  // === الموافقة ===
  const handleApprove = useCallback((id) => {
    const token = localStorage.getItem('token');
    axios
      .put(`${API_URL}/api/products/${id}/approve`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then(res => {
        setProducts(prev => prev.map(p => p._id === id ? res.data : p));
        alert('تمت الموافقة على المنتج بنجاح');
      })
      .catch(err => {
        alert('خطأ: ' + (err.response?.data?.message || err.message));
      });
  }, []);

  // === إلغاء الموافقة ===
  const handleUnapprove = useCallback((id) => {
    if (!window.confirm('هل تريد إلغاء الموافقة؟ سيُعاد المنتج للانتظار.')) return;
    const token = localStorage.getItem('token');
    axios
      .put(`${API_URL}/api/products/${id}/unapprove`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then(res => {
        setProducts(prev => prev.map(p => p._id === id ? res.data : p));
        alert('تم إلغاء الموافقة');
      })
      .catch(err => {
        alert('خطأ: ' + (err.response?.data?.message || err.message));
      });
  }, []);

  // === الوسائط ===
  const openMedia = (media, type) => {
    setSelectedMedia({ url: `${API_URL}/Uploads/${media}`, type });
  };

  const closeMedia = () => setSelectedMedia(null);

  const handlePrevMedia = useCallback((id, p) => {
    const total = (p.videos?.length || 0) + (p.images?.length || 0);
    setCurrentMediaIndex(prev => {
      const next = (prev[id] - 1 + total) % total;
      setCurrentMediaType(t => ({
        ...t,
        [id]: next < (p.videos?.length || 0) ? 'video' : 'image'
      }));
      return { ...prev, [id]: next };
    });
    clearInterval(intervalRefs.current[id]);
  }, []);

  const handleNextMedia = useCallback((id, p) => {
    const total = (p.videos?.length || 0) + (p.images?.length || 0);
    setCurrentMediaIndex(prev => {
      const next = (prev[id] + 1) % total;
      setCurrentMediaType(t => ({
        ...t,
        [id]: next < (p.videos?.length || 0) ? 'video' : 'image'
      }));
      return { ...prev, [id]: next };
    });
    clearInterval(intervalRefs.current[id]);
  }, []);

  // === عرض الصورة/الفيديو الرئيسي ===
  const MainMedia = ({ product }) => {
    const videoCount = product.videos?.length || 0;
    const imageCount = product.images?.length || 0;
    const total = videoCount + imageCount;
    const currentIdx = currentMediaIndex[product._id] || 0;

    if (total === 0) {
      return (
        <img
          src={`${API_URL}/Uploads/placeholder-image.jpg`}
          alt="بديل"
          className="w-full h-full object-contain"
        />
      );
    }

    const isVideo = currentIdx < videoCount;
    const mediaSrc = isVideo
      ? product.videos[currentIdx]
      : product.images[currentIdx - videoCount];

    return isVideo ? (
      <video
        src={`${API_URL}/Uploads/${mediaSrc}`}
        className="w-full h-full object-contain"
        controls
        onClick={() => openMedia(mediaSrc, 'video')}
        preload="metadata"
      />
    ) : (
      <img
        src={`${API_URL}/Uploads/${mediaSrc}`}
        alt={product.name}
        className="w-full h-full object-contain cursor-pointer"
        onClick={() => openMedia(mediaSrc, 'image')}
        onError={e => {
          e.target.onerror = null;
          e.target.src = `${API_URL}/Uploads/placeholder-image.jpg`;
        }}
      />
    );
  };

  return (
    <div className="min-h-screen bg-[#18191a] text-white p-4 relative overflow-hidden">
      {/* خلفية ناعمة */}
      <div className="absolute inset-0 opacity-10 pointer-events-none">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-7xl mx-auto">
        {/* العنوان + الفلاتر */}
        <div className="flex flex-col md:flex-row justify-between items-center mb-10 gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
              لوحة تحكم الأدمن
            </h1>
            <p className="text-red-300 mt-2">مراجعة وموافقة المنتجات</p>
          </div>
          <div className="flex gap-3">
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20 transition"
            >
              <option value="">جميع الحالات</option>
              <option value="pending">في انتظار الموافقة</option>
              <option value="approved">الموافق عليها</option>
            </select>
            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value)}
              className="p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20 transition"
            >
              <option value="">جميع الأنواع</option>
              <option value="رجالي">رجالي</option>
              <option value="حريمي">حريمي</option>
              <option value="أطفال">أطفال</option>
            </select>
          </div>
        </div>

        {/* رسالة الخطأ */}
        {error && (
          <p className="text-center text-red-400 mb-6 text-lg">
            {error}
          </p>
        )}

        {/* الكروت */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredProducts.length === 0 ? (
            <p className="col-span-full text-center text-slate-400 text-xl py-10">
              لا توجد منتجات تطابق الفلاتر
            </p>
          ) : (
            filteredProducts.map((product) => (
              <div
                key={product._id}
                className="bg-[#242526]/80 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-700/50 overflow-hidden"
              >
                {/* الوسائط الرئيسية */}
                <div className="relative aspect-[4/3] bg-[#3a3b3c] overflow-hidden">
                  <MainMedia product={product} />
                  {/* أزرار التنقل */}
                  {(product.videos?.length + product.images?.length) > 1 && (
                    <div className="absolute inset-x-0 bottom-3 flex justify-center gap-3">
                      <button
                        onClick={() => handlePrevMedia(product._id, product)}
                        className="bg-black/60 text-white p-2 rounded-full hover:bg-black/80 transition"
                      >
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleNextMedia(product._id, product)}
                        className="bg-black/60 text-white p-white p-2 rounded-full hover:bg-black/80 transition"
                      >
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>

                {/* المعلومات */}
                <div className="p-5 space-y-2 text-right">
                  <h3 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
                    {product.name}
                  </h3>
                  <p className="text-sm text-gray-300">التاجر: {product.vendor?.name || 'غير معروف'}</p>
                  <p className="text-sm text-gray-300">النوع: {product.type}</p>
                  <p className="text-sm text-gray-300">سعر الكرتونة: {product.price} جنيه</p>
                  <p className="text-sm text-gray-300">سعر الجوز: {(product.price / product.quantityPerCarton).toFixed(2)} جنيه</p>
                  <p className="text-sm text-gray-300">الكمية: {product.quantityPerCarton} جوز</p>
                  <p className="text-sm text-gray-300">المصنع: {product.manufacturer}</p>

                  {/* معاينة الوسائط الصغيرة */}
                  <div className="flex flex-wrap gap-2 mt-3 justify-end">
                    {product.images?.map((img, idx) => (
                      <img
                        key={`img-${idx}`}
                        src={`${API_URL}/Uploads/${img}`}
                        alt=""
                        className="w-12 h-12 object-cover rounded-lg cursor-pointer ring-2 ring-red-500 ring-offset-2 ring-offset-[#242526] transition"
                        onClick={() => {
                          setCurrentMediaIndex(prev => ({ ...prev, [product._id]: idx + (product.videos?.length || 0) }));
                          setCurrentMediaType(prev => ({ ...prev, [product._id]: 'image' }));
                          openMedia(img, 'image');
                        }}
                        onError={e => {
                          e.target.onerror = null;
                          e.target.src = `${API_URL}/Uploads/placeholder-image.jpg`;
                        }}
                      />
                    ))}
                    {product.videos?.map((vid, idx) => (
                      <video
                        key={`vid-${idx}`}
                        src={`${API_URL}/Uploads/${vid}`}
                        className="w-12 h-12 object-cover rounded-lg cursor-pointer ring-2 ring-red-500 ring-offset-2 ring-offset-[#242526] transition"
                        onClick={() => openMedia(vid, 'video')}
                      />
                    ))}
                  </div>

                  {/* حالة الموافقة */}
                  <div className={`mt-4 p-3 rounded-xl text-center font-medium text-sm ${
                    product.approved
                      ? 'bg-green-600/20 text-green-300 border border-green-600/50'
                      : 'bg-yellow-600/20 text-yellow-300 border border-yellow-600/50'
                  }`}>
                    {product.approved ? 'موافق عليه' : 'في انتظار الموافقة'}
                  </div>

                  {/* أزرار التحكم */}
                  <div className="mt-4">
                    {!product.approved ? (
                      <button
                        onClick={() => handleApprove(product._id)}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-bold shadow-lg hover:from-red-700 hover:to-red-800 transition"
                      >
                        الموافقة
                      </button>
                    ) : (
                      <button
                        onClick={() => handleUnapprove(product._id)}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-bold shadow-lg hover:from-red-700 hover:to-red-800 transition"
                      >
                        إلغاء الموافقة
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* مودال الوسائط */}
      {selectedMedia && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={closeMedia}>
          <div className="relative max-w-4xl w-full" onClick={e => e.stopPropagation()}>
            {selectedMedia.type === 'image' ? (
              <img
                src={selectedMedia.url}
                alt=""
                className="max-w-full max-h-screen rounded-2xl shadow-2xl"
              />
            ) : (
              <video
                src={selectedMedia.url}
                controls
                autoPlay
                className="max-w-full max-h-screen rounded-2xl shadow-2xl"
              />
            )}
            <button
              onClick={closeMedia}
              className="absolute top-4 right-4 bg-red-600 text-white w-10 h-10 rounded-full flex items-center justify-center text-xl shadow-lg hover:bg-red-700 transition"
            >
              X
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
