// frontend/src/pages/AdminDashboard.js
import { useState, useEffect, useCallback, memo } from 'react';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const ProductCard = memo(({ product, onApprove, onUnapprove }) => {
  const [mediaIndex, setMediaIndex] = useState(0);
  const [selectedMedia, setSelectedMedia] = useState(null);

  const videos = product.videos || [];
  const images = product.images || [];
  const allMedia = [
    ...videos.map(v => ({ type: 'video', file: v })),
    ...images.map(i => ({ type: 'image', file: i }))
  ];
  const totalMedia = allMedia.length;
  const currentMedia = allMedia[mediaIndex];

  const handlePrev = () => {
    if (totalMedia <= 1) return;
    setMediaIndex(prev => (prev - 1 + totalMedia) % totalMedia);
  };

  const handleNext = () => {
    if (totalMedia <= 1) return;
    setMediaIndex(prev => (prev + 1) % totalMedia);
  };

  const openFullScreen = () => {
    if (!currentMedia) return;
    setSelectedMedia({
      url: `${API_URL}/Uploads/${currentMedia.file}`,
      type: currentMedia.type
    });
  };

  const closeFullScreen = () => {
    setSelectedMedia(null);
  };

  const switchToMedia = (index) => {
    setMediaIndex(index);
  };

  return (
    <>
      <div className="bg-[#242526]/80 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-700/50 overflow-hidden flex flex-col">
        {/* الصورة الكبيرة */}
        <div
          className="relative aspect-[4/3] bg-[#3a3b3c] overflow-hidden flex-shrink-0 group cursor-pointer"
          onClick={openFullScreen}
        >
          {totalMedia === 0 ? (
            <img
              src={`${API_URL}/Uploads/placeholder-image.jpg`}
              alt="بديل"
              className="w-full h-full object-contain"
            />
          ) : currentMedia.type === 'video' ? (
            <video
              key={currentMedia.file}
              src={`${API_URL}/Uploads/${currentMedia.file}`}
              className="w-full h-full object-contain"
              controls
              preload="metadata"
            />
          ) : (
            <img
              key={currentMedia.file}
              src={`${API_URL}/Uploads/${currentMedia.file}`}
              alt={product.name}
              className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = `${API_URL}/Uploads/placeholder-image.jpg`;
              }}
            />
          )}

          {/* أيقونة التكبير */}
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all duration-300 flex items-center justify-center">
            <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-white/20 backdrop-blur-sm p-4 rounded-full">
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l-4 4m0 0l-4-4m4 4V3" />
              </svg>
            </div>
          </div>

          {/* الأسهم */}
          {totalMedia > 1 && (
            <>
              <button
                onClick={(e) => { e.stopPropagation(); handlePrev(); }}
                className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white p-3 rounded-full transition z-10"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); handleNext(); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white p-3 rounded-full transition z-10"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}

          {/* عداد */}
          {totalMedia > 1 && (
            <div className="absolute top-3 left-3 bg-black/70 text-white px-3 py-1.5 rounded-full text-xs font-semibold">
              {mediaIndex + 1} / {totalMedia}
            </div>
          )}
        </div>

        {/* معلومات المنتج */}
        <div className="p-5 space-y-3 text-right flex-1 flex flex-col justify-between">
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
              {product.name}
            </h3>
            <p className="text-sm text-gray-300">التاجر: {product.vendor?.name || 'غير معروف'}</p>
            <p className="text-sm text-gray-300">النوع: {product.type}</p>
            <p className="text-sm text-gray-300">سعر الكرتونة: {product.price} جنيه</p>
            <p className="text-sm text-gray-300">
              سعر الجوز: {(product.price / product.quantityPerCarton).toFixed(2)} جنيه
            </p>
            <p className="text-sm text-gray-300">الكمية: {product.quantityPerCarton} جوز</p>
            <p className="text-sm text-gray-300">المصنع: {product.manufacturer}</p>

            {/* الصور المصغرة */}
            {totalMedia > 0 && (
              <div className="flex flex-wrap gap-2 mt-4 justify-end">
                {allMedia.map((media, idx) => (
                  <div
                    key={`${media.type}-${idx}`}
                    onClick={(e) => { e.stopPropagation(); switchToMedia(idx); }}
                    className={`relative w-12 h-12 rounded-lg overflow-hidden cursor-pointer transition-all duration-200 ${
                      idx === mediaIndex
                        ? 'ring-4 ring-red-500 ring-offset-2 ring-offset-[#242526] scale-110 shadow-xl'
                        : 'ring-2 ring-gray-600 hover:ring-red-400'
                    }`}
                  >
                    {media.type === 'video' ? (
                      <>
                        <video src={`${API_URL}/Uploads/${media.file}`} className="w-full h-full object-cover" muted />
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                          <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        </div>
                      </>
                    ) : (
                      <img
                        src={`${API_URL}/Uploads/${media.file}`}
                        alt=""
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = `${API_URL}/Uploads/placeholder-image.jpg`;
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className={`mt-4 p-3 rounded-xl text-center font-medium text-sm ${
              product.approved
                ? 'bg-green-600/20 text-green-300 border border-green-600/50'
                : 'bg-yellow-600/20 text-yellow-300 border border-yellow-600/50'
            }`}>
              {product.approved ? 'موافق عليه' : 'في انتظار الموافقة'}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-700">
            {!product.approved ? (
              <button
                onClick={() => onApprove(product._id)}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-green-600 to-green-700 text-white font-bold shadow-lg hover:from-green-700 hover:to-green-800 transition"
              >
                الموافقة على المنتج
              </button>
            ) : (
              <button
                onClick={() => onUnapprove(product._id)}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-bold shadow-lg hover:from-red-700 hover:to-red-800 transition"
              >
                إلغاء الموافقة
              </button>
            )}
          </div>
        </div>
      </div>

      {/* مودال التكبير - مع زر × واضح 100% على كل الموبايلات */}
      {selectedMedia && (
        <div
          className="fixed inset-0 bg-black/95 flex items-center justify-center z-50 p-4"
          onClick={closeFullScreen}
        >
          <div
            className="relative max-w-full max-h-full"
            onClick={(e) => e.stopPropagation()}
          >
            {/* الصورة أو الفيديو */}
            {selectedMedia.type === 'image' ? (
              <img
                src={selectedMedia.url}
                alt="مكبرة"
                className="max-w-full max-h-screen object-contain rounded-xl shadow-2xl"
              />
            ) : (
              <video
                src={selectedMedia.url}
                controls
                autoPlay
                className="max-w-full max-h-screen object-contain rounded-xl shadow-2xl"
              />
            )}

            {/* زر الإغلاق - داخل الصورة نفسها، كبير جدًا، واضح جدًا، ما يختفيش أبدًا */}
            <button
              onClick={closeFullScreen}
              className="absolute top-4 right-4 
                         w-16 h-16 
                         bg-red-600 hover:bg-red-700 
                         text-white text-5xl font-bold 
                         rounded-full 
                         flex items-center justify-center 
                         shadow-2xl 
                         border-4 border-white 
                         z-50
                         transition-all duration-200 
                         active:scale-95"
              style={{ boxShadow: '0 8px 25px rgba(0,0,0,0.9)' }}
            >
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
});

const AdminDashboard = () => {
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setError('غير مصرح: يرجى تسجيل الدخول');
      return;
    }
    axios.get(`${API_URL}/api/products/all-products`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .then(res => {
      setProducts(res.data || []);
      setFilteredProducts(res.data || []);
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

  useEffect(() => {
    let filtered = products;
    if (filterType) filtered = filtered.filter(p => p.type === filterType);
    if (filterStatus === 'pending') filtered = filtered.filter(p => !p.approved);
    else if (filterStatus === 'approved') filtered = filtered.filter(p => p.approved);
    setFilteredProducts(filtered);
  }, [products, filterType, filterStatus]);

  const handleApprove = useCallback((id) => {
    const token = localStorage.getItem('token');
    axios.put(`${API_URL}/api/products/${id}/approve`, {}, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        setProducts(prev => prev.map(p => p._id === id ? res.data : p));
        alert('تمت الموافقة على المنتج بنجاح');
      })
      .catch(err => alert('خطأ: ' + (err.response?.data?.message || err.message)));
  }, []);

  const handleUnapprove = useCallback((id) => {
    if (!window.confirm('هل تريد إلغاء الموافقة؟ سيُعاد المنتج للانتظار.')) return;
    const token = localStorage.getItem('token');
    axios.put(`${API_URL}/api/products/${id}/unapprove`, {}, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        setProducts(prev => prev.map(p => p._id === id ? res.data : p));
        alert('تم إلغاء الموافقة');
      })
      .catch(err => alert('خطأ: ' + (err.response?.data?.message || err.message)));
  }, []);

  return (
    <div className="min-h-screen bg-[#18191a] text-white p-4 relative overflow-hidden">
      <div className="absolute inset-0 opacity-10 pointer-events-none">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-center mb-10 gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
              لوحة تحكم الأدمن
            </h1>
            <p className="text-red-300 mt-2">مراجعة وموافقة المنتجات</p>
          </div>
          <div className="flex gap-3">
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20 transition">
              <option value="">جميع الحالات</option>
              <option value="pending">في انتظار الموافقة</option>
              <option value="approved">الموافق عليها</option>
            </select>
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="p-3 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20 transition">
              <option value="">جميع الأنواع</option>
              <option value="رجالي">رجالي</option>
              <option value="حريمي">حريمي</option>
              <option value="أطفال">أطفال</option>
            </select>
          </div>
        </div>

        {error && <p className="text-center text-red-400 mb-6 text-lg font-bold">{error}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredProducts.length === 0 ? (
            <p className="col-span-full text-center text-slate-400 text-xl py-10">
              لا توجد منتجات تطابق الفلاتر
            </p>
          ) : (
            filteredProducts.map(product => (
              <ProductCard
                key={product._id}
                product={product}
                onApprove={handleApprove}
                onUnapprove={handleUnapprove}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
