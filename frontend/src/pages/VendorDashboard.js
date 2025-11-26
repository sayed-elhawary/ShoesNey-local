// frontend/src/pages/VendorDashboard.js
import { useState, useEffect, useRef } from 'react';
import { X, Upload, Image as ImageIcon, Video, FileVideo } from 'lucide-react';

const VendorDashboard = () => {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({
    name: '',
    type: '',
    price: '',
    quantityPerCarton: '',
    manufacturer: '',
    description: ''
  });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [previewFiles, setPreviewFiles] = useState([]);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const fileInputRef = useRef(null);

  // جلب المنتجات
  const fetchProducts = () => {
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    if (!token || !userId) {
      showToast('يرجى تسجيل الدخول', 'error');
      return;
    }
    setLoading(true);
    fetch(`${process.env.REACT_APP_API_URL}/api/products/my-products`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        const filtered = data.filter(p => {
          if (p.vendor) {
            return typeof p.vendor === 'object' ? p.vendor._id === userId : p.vendor === userId;
          }
          return false;
        });
        const sorted = filtered.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        setProducts(sorted);
      })
      .catch(err => {
        console.error('خطأ في جلب المنتجات:', err);
        showToast('فشل جلب المنتجات', 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  // إضافة منتج جديد
  const handleAddProduct = async () => {
    if (!form.name || !form.type || !form.price || !form.quantityPerCarton || !form.manufacturer) {
      showToast('يرجى ملء جميع الحقول المطلوبة', 'error');
      return;
    }
    if (selectedFiles.length === 0) {
      showToast('يجب رفع صورة واحدة على الأقل', 'error');
      return;
    }
    const hasImage = selectedFiles.some(f => f.type.startsWith('image/'));
    const hasVideo = selectedFiles.some(f => f.type.startsWith('video/'));
    if (hasVideo && !hasImage) {
      showToast('يجب رفع صورة واحدة على الأقل عند رفع فيديو', 'error');
      return;
    }

    const formData = new FormData();
    Object.keys(form).forEach(key => formData.append(key, form[key]));
    selectedFiles.forEach(file => formData.append('files', file));

    const token = localStorage.getItem('token');
    setLoading(true);
    setUploadProgress(0);
    setUploadStatus('جاري رفع الملفات...');

    const totalSize = selectedFiles.reduce((acc, f) => acc + f.size, 0);
    let simulatedUploaded = 0;
    const progressInterval = setInterval(() => {
      simulatedUploaded += totalSize * 0.018;
      const percent = Math.min(94, Math.round((simulatedUploaded * 100) / totalSize));
      setUploadProgress(percent);
      if (percent < 70) {
        setUploadStatus('جاري رفع الملفات...');
      } else {
        setUploadStatus('جاري المعالجة في السيرفر...');
      }
    }, 1000);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30 * 60 * 1000); // 30 دقيقة

      const response = await fetch(`${process.env.REACT_APP_API_URL}/api/products`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData,
        signal: controller.signal
      });

      clearTimeout(timeoutId);
      clearInterval(progressInterval);

      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'فشل الرفع' }));
        throw new Error(error.message || 'فشل رفع المنتج');
      }

      await response.json();
      setUploadProgress(100);
      setUploadStatus('تم الرفع بنجاح!');
      showToast('تم إضافة المنتج بنجاح!', 'success');

      setTimeout(() => {
        resetForm();
        fetchProducts();
        setUploadProgress(0);
        setUploadStatus('');
      }, 2000);
    } catch (err) {
      clearInterval(progressInterval);
      console.error('Upload error:', err);
      showToast(err.message || 'فشل الرفع، حاول مرة أخرى', 'error');
      setUploadProgress(0);
      setUploadStatus('');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({ name: '', type: '', price: '', quantityPerCarton: '', manufacturer: '', description: '' });
    setSelectedFiles([]);
    setPreviewFiles([]);
    if (fileInputRef, fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    const maxSize = 500 * 1024 * 1024; // 500 MB
    const validFiles = files.filter(f => {
      if (f.size > maxSize) {
        showToast(`الملف ${f.name} كبير جدًا! الحد الأقصى 500 ميجابايت`, 'error');
        return false;
      }
      return true;
    });

    if (validFiles.length + selectedFiles.length > 10) {
      showToast('حد أقصى 10 ملفات فقط', 'error');
      return;
    }

    setSelectedFiles(prev => [...prev, ...validFiles]);
    const previews = validFiles.map(file => ({
      url: URL.createObjectURL(file),
      name: file.name,
      type: file.type.startsWith('image/') ? 'image' : 'video'
    }));
    setPreviewFiles(prev => [...prev, ...previews]);
  };

  const removeFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setPreviewFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleDelete = async (id) => {
    if (!window.confirm('هل تريد حذف هذا المنتج؟')) return;
    const token = localStorage.getItem('token');
    setLoading(true);
    try {
      await fetch(`${process.env.REACT_APP_API_URL}/api/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast('تم حذف المنتج بنجاح', 'success');
      fetchProducts();
    } catch (err) {
      showToast('خطأ في الحذف', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateProduct = async () => {
    if (!editingProduct.name || !editingProduct.type || !editingProduct.price || !editingProduct.quantityPerCarton || !editingProduct.manufacturer) {
      showToast('يرجى ملء جميع الحقول المطلوبة', 'error');
      return;
    }
    const token = localStorage.getItem('token');
    setLoading(true);
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/api/products/${editingProduct._id}/text-update`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: editingProduct.name,
          type: editingProduct.type,
          price: editingProduct.price,
          quantityPerCarton: editingProduct.quantityPerCarton,
          manufacturer: editingProduct.manufacturer,
          description: editingProduct.description || ''
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'فشل التحديث');
      }

      await response.json();
      showToast('تم تحديث المنتج بنجاح', 'success');
      setEditingProduct(null);
      fetchProducts();
    } catch (err) {
      showToast(err.message || 'فشل التحديث', 'error');
    } finally {
      setLoading(false);
    }
  };

  const openMedia = (media, type) => setSelectedMedia({ url: `${process.env.REACT_APP_API_URL}/Uploads/${media}`, type });
  const closeMedia = () => setSelectedMedia(null);

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: '' }), 4000);
  };

  return (
    <div className="min-h-screen bg-[#18191a] text-white p-4 relative overflow-hidden">
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
            لوحة تحكم التاجر
          </h1>
          <p className="text-red-300 mt-2 text-lg">إدارة منتجاتك بسهولة وسرعة فائقة</p>
        </div>

        {/* Toast */}
        {toast.show && (
          <div className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 ${toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'} text-white animate-pulse`}>
            <span className="font-bold">{toast.message}</span>
          </div>
        )}

        {/* نموذج إضافة منتج */}
        <div className="bg-[#242526]/80 backdrop-blur-xl p-6 md:p-8 rounded-2xl shadow-2xl border border-gray-700/50 mb-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { key: 'name', placeholder: 'اسم المنتج', type: 'text' },
              { key: 'price', placeholder: 'سعر الكرتونة', type: 'number' },
              { key: 'quantityPerCarton', placeholder: 'الكرتونة (جوز)', type: 'number' },
              { key: 'manufacturer', placeholder: 'المصنع', type: 'text' },
              { key: 'description', placeholder: 'الوصف (اختياري)', type: 'text' },
            ].map(field => (
              <input
                key={field.key}
                type={field.type}
                placeholder={field.placeholder}
                value={form[field.key]}
                onChange={e => setForm({ ...form, [field.key]: e.target.value })}
                className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white placeholder-gray-400 text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
              />
            ))}
            <select
              value={form.type}
              onChange={e => setForm({ ...form, type: e.target.value })}
              className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
            >
              <option value="" disabled>اختر النوع</option>
              <option value="رجالي">رجالي</option>
              <option value="حريمي">حريمي</option>
              <option value="أطفال">أطفال</option>
            </select>
          </div>

          <div className="mt-6">
            <label className="block text-sm font-medium text-gray-300 mb-3">
              <Upload className="inline w-5 h-5 ml-2" />
              رفع صور وفيديوهات (حد أقصى 10 ملفات - صورة واحدة على الأقل)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*"
              onChange={handleFileChange}
              className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-red-600 file:text-white hover:file:bg-red-700 transition"
            />
          </div>

          {previewFiles.length > 0 && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {previewFiles.map((file, index) => (
                <div key={index} className="relative group">
                  {file.type === 'image' ? (
                    <img src={file.url} alt="" className="w-full h-32 object-cover rounded-lg border border-red-500" />
                  ) : (
                    <video src={file.url} className="w-full h-32 object-cover rounded-lg border border-red-500" />
                  )}
                  <button
                    onClick={() => removeFile(index)}
                    className="absolute top-2 right-2 bg-red-600 p-1 rounded-full opacity-0 group-hover:opacity-100 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-1 rounded text-xs">
                    {file.type === 'image' ? <ImageIcon className="w-4 h-4 inline" /> : <FileVideo className="w-4 h-4 inline" />}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3 mt-6">
            <button
              onClick={handleAddProduct}
              disabled={loading}
              className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-green-600 to-green-700 shadow-lg disabled:opacity-70 transition relative overflow-hidden"
            >
              {loading ? 'جاري الرفع...' : 'إضافة منتج'}
            </button>
            <button onClick={resetForm} className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-gray-600 to-gray-700 shadow-lg transition">
              مسح النموذج
            </button>
          </div>

          {uploadProgress > 0 && (
            <div className="mt-6 bg-[#242526] rounded-2xl p-6 shadow-2xl border border-red-500/50">
              <div className="flex justify-between items-center mb-3">
                <p className="text-lg font-bold text-red-400">{uploadStatus}</p>
                <p className="text-2xl font-bold">{uploadProgress}%</p>
              </div>
              <div className="w-full bg-gray-800 rounded-full h-6 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-red-400 transition-all duration-500 ease-out flex items-center justify-end pr-4"
                  style={{ width: `${uploadProgress}%` }}
                >
                  {uploadProgress === 100 && <span className="text-white text-sm font-bold">تم!</span>}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* قائمة المنتجات */}
        {loading && uploadProgress === 0 ? (
          <div className="flex justify-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : products.length === 0 ? (
          <p className="text-center text-slate-400 text-xl py-10">
            لا توجد منتجات بعد. ابدأ بإضافة منتج!
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {products.map((product) => (
              <div key={product._id} className="bg-[#242526]/80 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-700/50 overflow-hidden">
                <div className="p-4">
                  {product.images?.[0] ? (
                    <img
                      src={`${process.env.REACT_APP_API_URL}/Uploads/${product.images[0]}`}
                      alt={product.name}
                      className="w-full h-48 object-cover rounded-xl cursor-pointer transition"
                      onClick={() => openMedia(product.images[0], 'image')}
                      onError={e => { e.target.onerror = null; e.target.src = `${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`; }}
                    />
                  ) : (
                    <img src={`${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`} alt="بديل" className="w-full h-48 object-cover rounded-xl" />
                  )}
                </div>
                <div className="p-5 space-y-2 text-right border-t border-gray-700">
                  <h3 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">{product.name}</h3>
                  <p className="text-sm text-gray-300">الحالة: <span className={product.approved ? 'text-green-400' : 'text-yellow-400'}>{product.approved ? 'موافق' : 'في الانتظار'}</span></p>
                  <p className="text-sm text-gray-300">سعر الكرتونة: {product.price} جنيه</p>
                  <p className="text-sm text-gray-300">سعر الجوز: {(product.price / product.quantityPerCarton).toFixed(2)} جنيه</p>
                  <p className="text-sm text-gray-300">الكمية: {product.quantityPerCarton} جوز</p>
                  <p className="text-sm text-gray-300">المصنع: {product.manufacturer}</p>
                  <p className="text-sm text-gray-300 line-clamp-2">الوصف: {product.description || 'لا يوجد'}</p>
                  <div className="flex flex-wrap gap-2 mt-3 justify-end">
                    {product.images?.map((img, i) => (
                      <img
                        key={i}
                        src={`${process.env.REACT_APP_API_URL}/Uploads/${img}`}
                        alt=""
                        className="w-12 h-12 object-cover rounded-lg cursor-pointer ring-2 ring-red-500 ring-offset-2 ring-offset-[#242526]"
                        onClick={() => openMedia(img, 'image')}
                        onError={e => { e.target.onerror = null; e.target.src = `${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`; }}
                      />
                    ))}
                    {product.videos?.map((vid, i) => (
                      <video
                        key={i}
                        src={`${process.env.REACT_APP_API_URL}/Uploads/${vid}`}
                        className="w-12 h-12 object-cover rounded-lg cursor-pointer ring-2 ring-red-500 ring-offset-2 ring-offset-[#242526]"
                        onClick={() => openMedia(vid, 'video')}
                      />
                    ))}
                  </div>
                  <div className="flex gap-2 mt-4">
                    <button
                      onClick={() => setEditingProduct(product)}
                      className="flex-1 py-2 rounded-xl text-white font-medium bg-gradient-to-r from-blue-600 to-blue-700 shadow-lg transition"
                    >
                      تحديث
                    </button>
                    <button
                      onClick={() => handleDelete(product._id)}
                      className="flex-1 py-2 rounded-xl text-white font-medium bg-gradient-to-r from-red-600 to-red-700 shadow-lg transition"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* مودال الوسائط */}
      {selectedMedia && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={closeMedia}>
          <div className="relative max-w-4xl max-h-screen" onClick={e => e.stopPropagation()}>
            {selectedMedia.type === 'image' ? (
              <img src={selectedMedia.url} alt="" className="max-w-full max-h-screen rounded-2xl shadow-2xl" />
            ) : (
              <video src={selectedMedia.url} controls autoPlay className="max-w-full max-h-screen rounded-2xl shadow-2xl" />
            )}
            <button onClick={closeMedia} className="absolute top-4 right-4 bg-red-600 text-white w-10 h-10 rounded-full flex items-center justify-center text-xl shadow-lg hover:bg-red-700 transition">X</button>
          </div>
        </div>
      )}

      {/* مودال التحديث */}
      {editingProduct && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={() => setEditingProduct(null)}>
          <div
            className="bg-[#242526]/95 backdrop-blur-xl p-6 md:p-8 rounded-2xl shadow-2xl border border-gray-700/50 max-w-2xl w-full"
            onClick={e => e.stopPropagation()}
          >
            <h2 className="text-2xl font-bold text-red-400 mb-6 text-center">تحديث المنتج</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { key: 'name', placeholder: 'اسم المنتج' },
                { key: 'price', placeholder: 'سعر الكرتونة', type: 'number' },
                { key: 'quantityPerCarton', placeholder: 'الكرتونة (جوز)', type: 'number' },
                { key: 'manufacturer', placeholder: 'المصنع' },
                { key: 'description', placeholder: 'الوصف (اختياري)' },
              ].map(field => (
                <input
                  key={field.key}
                  type={field.type || 'text'}
                  placeholder={field.placeholder}
                  value={editingProduct[field.key] || ''}
                  onChange={e => setEditingProduct({ ...editingProduct, [field.key]: e.target.value })}
                  className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white placeholder-gray-400 text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
                />
              ))}
              <select
                value={editingProduct.type || ''}
                onChange={e => setEditingProduct({ ...editingProduct, type: e.target.value })}
                className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
              >
                <option value="" disabled>اختر النوع</option>
                <option value="رجالي">رجالي</option>
                <option value="حريمي">حريمي</option>
                <option value="أطفال">أطفال</option>
              </select>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={handleUpdateProduct}
                disabled={loading}
                className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-blue-600 to-blue-700 shadow-lg disabled:opacity-70 transition"
              >
                {loading ? 'جاري التحديث...' : 'تحديث المنتج'}
              </button>
              <button
                onClick={() => setEditingProduct(null)}
                className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-gray-600 to-gray-700 shadow-lg transition"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VendorDashboard;
