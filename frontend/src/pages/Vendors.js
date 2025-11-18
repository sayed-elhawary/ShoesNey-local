// frontend/src/pages/Vendors.js
import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Search } from 'lucide-react';

const VendorCard = ({ vendor }) => {
  const apiUrl = process.env.REACT_APP_API_URL;

  return (
    <div className="bg-[#242526]/90 backdrop-blur-xl rounded-2xl shadow-2xl border border-gray-700/50 overflow-hidden flex flex-col transition-all duration-300 hover:shadow-3xl hover:border-red-600/30">
      <div className="p-6 flex justify-center items-center flex-1 bg-gradient-to-b from-transparent to-[#1a1b1c]/50">
        <img
          src={vendor.logo ? `${apiUrl}/Uploads/${vendor.logo}` : `${apiUrl}/Uploads/placeholder-image.jpg`}
          alt={`لوجو ${vendor.name}`}
          className="w-32 h-32 object-contain rounded-xl border border-gray-600 shadow-lg"
          loading="lazy"
          onError={(e) => {
            e.currentTarget.src = `${apiUrl}/Uploads/placeholder-image.jpg`;
          }}
        />
      </div>

      <div className="p-5 space-y-3 text-right border-t border-gray-700 bg-gradient-to-t from-[#1f2021] to-transparent">
        <h3 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-red-400 to-red-600">
          {vendor.name}
        </h3>
        <p className="text-sm text-gray-300 line-clamp-2 min-h-[3rem]">
          {vendor.description || 'لا يوجد وصف'}
        </p>
        <Link
          to={`/vendors/${vendor._id}/products`}
          className="block w-full py-3 text-center rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-800 shadow-lg transition-all duration-300 hover:from-red-700 hover:to-red-900 hover:shadow-2xl hover:scale-105 active:scale-95 text-lg"
        >
          عرض المنتجات
        </Link>
      </div>
    </div>
  );
};

const Vendors = () => {
  const [vendors, setVendors] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    
    const fetchVendors = async () => {
      setLoading(true);
      try {
        const res = await axios.get(`${process.env.REACT_APP_API_URL}/api/vendors`, {
          signal: controller.signal
        });
        setVendors(res.data);
        setError('');
      } catch (err) {
        if (!axios.isCancel(err)) {
          setError('فشل جلب التجار، حاول مرة أخرى');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchVendors();
    return () => controller.abort();
  }, []);

  // فلترة فورية وسريعة جدًا بدون debounce
  const filteredVendors = useMemo(() => {
    if (!searchTerm.trim()) return vendors;
    const term = searchTerm.toLowerCase().trim();
    return vendors.filter(vendor =>
      vendor.name?.toLowerCase().includes(term)
    );
  }, [vendors, searchTerm]);

  return (
    <div className="min-h-screen bg-[#18191a] text-white relative overflow-x-hidden">
      {/* الخلفية الجمالية الدايرة الحمراء */}
      <div className="fixed inset-0 opacity-5 pointer-events-none">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl"></div>
      </div>

      <div className="relative z-10 max-w-7xl mx-auto p-4 sm:p-6 pb-32">
        {/* العنوان */}
        <div className="text-center mb-8">
          <h1 className="text-4xl sm:text-5xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-red-400 to-red-600 drop-shadow-lg">
            قائمة التجار
          </h1>
          <p className="text-red-300 mt-3 text-lg">اختر تاجرك المفضل</p>
        </div>

        {/* رسالة الخطأ */}
        {error && (
          <div className="bg-red-900/90 text-white p-4 rounded-2xl mb-6 text-center font-medium shadow-2xl max-w-2xl mx-auto">
            {error}
            <button onClick={() => setError('')} className="mr-4 text-xl font-bold">×</button>
          </div>
        )}

        {/* شريط البحث */}
        <div className="max-w-2xl mx-auto mb-10">
          <div className="relative">
            <Search className="absolute right-5 top-1/2 -translate-y-1/2 text-red-400 w-6 h-6" />
            <input
              type="text"
              placeholder="ابحث عن تاجر بالاسم..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full p-4 pr-14 pl-6 rounded-2xl bg-[#242526] text-white border border-gray-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all duration-300 text-lg shadow-xl"
            />
          </div>
        </div>

        {/* حالة التحميل أو النتايج */}
        {loading ? (
          <div className="text-center py-20">
            <p className="text-2xl text-red-400">جاري تحميل التجار...</p>
          </div>
        ) : filteredVendors.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-2xl text-gray-400">
              {searchTerm ? 'لا يوجد تاجر بهذا الاسم.' : 'لا توجد تجار متاحين حاليًا.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredVendors.map((vendor) => (
              <VendorCard key={vendor._id} vendor={vendor} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Vendors;
