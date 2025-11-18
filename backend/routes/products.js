// backend/routes/products.js
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Product = require('../models/Product');
const Order = require('../models/Order');
const auth = require('../middleware/auth');
const isAdmin = require('../middleware/isAdmin');
const isVendor = require('../middleware/isVendor');
const sharp = require('sharp');
const ffmpeg = require('fluent-ffmpeg');

// === استخدام ffmpeg و ffprobe من النظام (الحل النهائي لـ Docker + Alpine) ===
if (process.env.FFMPEG_PATH) ffmpeg.setFfmpegPath(process.env.FFMPEG_PATH);
if (process.env.FFPROBE_PATH) ffmpeg.setFfprobePath(process.env.FFPROBE_PATH);

// === إنشاء مجلد حسب التاريخ: Uploads/2025/11/18/ ===
function getDatedUploadDir() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const datedDir = path.join(__dirname, '../Uploads', String(year), month, day);
  if (!fs.existsSync(datedDir)) {
    fs.mkdirSync(datedDir, { recursive: true });
  }
  return datedDir;
}

// === Multer Storage: مؤقت في Uploads/temp ===
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../Uploads/temp');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const filetypes = /jpeg|jpg|png|gif|webp|mp4|mov|avi|mkv|webm/;
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = filetypes.test(file.mimetype);
    if (extname && mimetype) {
      return cb(null, true);
    }
    cb(new Error('نوع الملف غير مدعوم! مسموح: صور وفيديوهات فقط'));
  },
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 ميجا
});

const multerErrorHandler = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
 tore
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'حجم الملف كبير جداً! الحد الأقصى 500 ميجابايت' });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ message: 'تم رفع أكثر من 10 ملفات!' });
    }
    return res.status(400).json({ message: err.message });
  }
  if (err) {
    return res.status(400).json({ message: err.message });
  }
  next();
};

// === جلب مدة الفيديو (ffprobe) ===
function getVideoDuration(inputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(inputPath, (err, metadata) => {
      if (err) return reject(new Error('لا يمكن قراءة مدة الفيديو'));
      const duration = metadata.format.duration;
      if (!duration || isNaN(duration)) return reject(new Error('مدة الفيديو غير معروفة'));
      resolve(duration);
    });
  });
}

// === ضغط الصور بسرعة عالية وجودة ممتازة ===
async function compressImage(inputPath, outputPath) {
  try {
    await sharp(inputPath)
      .rotate()
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85, effort: 6, lossless: false })
      .toFile(outputPath.replace(/\.(jpg|jpeg|png|gif)$/i, '.webp'));
  } catch (err) {
    await sharp(inputPath)
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toFile(outputPath);
  }
}

// === ضغط الفيديو في الخلفية (بدون انتظار اليوزر) ===
function processVideoInBackground(rawPath, finalPath, productId) {
  getVideoDuration(rawPath)
    .then(duration => {
      if (duration > 210) {
        console.log(`فيديو طويل جداً (${duration}s) - تم حذفه - المنتج: ${productId}`);
        fs.unlinkSync(rawPath);
        Product.findByIdAndUpdate(productId, { $pull: { videos: finalPath.replace('../Uploads/', '') } }).exec();
        return;
      }

      ffmpeg(rawPath)
        .videoCodec('libx264')
        .audioCodec('aac')
        .addOptions([
          '-crf 30',
          '-preset ultrafast',
          '-movflags +faststart',
          '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2'
        ])
        .format('mp4')
        .output(finalPath)
        .on('end', () => {
          console.log('تم ضغط الفيديو بنجاح:', finalPath);
          if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
        })
        .on('error', (err) => {
          console.error('فشل ضغط الفيديو (سيبقى raw):', err.message);
        })
        .run();
    })
    .catch(err => {
      console.log('خطأ في ffprobe - الفيديو سيبقى raw:', err.message);
    });
}

// === معالجة وتخزين الملفات (صور فوري + فيديو في الخلفية) ===
async function processAndCompressFiles(files, productId) {
  const datedDir = getDatedUploadDir();
  const images = [];
  const videos = [];

  for (let file of files) {
    const tempPath = file.path;
    const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9);

    try {
      if (file.mimetype.startsWith('image/')) {
        const finalFileName = uniqueName + '.webp';
        const finalPath = path.join(datedDir, finalFileName);
        await compressImage(tempPath, finalPath);
        const relativePath = path.join(
          String(new Date().getFullYear()),
          String(new Date().getMonth() + 1).padStart(2, '0'),
          String(new Date().getDate()).padStart(2, '0'),
          finalFileName
        ).replace(/\\/g, '/');
        images.push(relativePath);
        fs.unlinkSync(tempPath);
      }

      if (file.mimetype.startsWith('video/')) {
        const finalFileName = uniqueName + '.mp4';
        const finalPath = path.join(datedDir, finalFileName);
        const relativePath = path.join(
          String(new Date().getFullYear()),
          String(new Date().getMonth() + 1).padStart(2, '0'),
          String(new Date().getDate()).padStart(2, '0'),
          finalFileName
        ).replace(/\\/g, '/');

        // ننقل الفيديو raw فورًا (سريع جدًا)
        fs.renameSync(tempPath, finalPath);
        videos.push(relativePath);

        // نضغط + نفحص المدة في الخلفية
        processVideoInBackground(finalPath, finalPath, productId);
      }
    } catch (err) {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      throw err;
    }
  }

  return { images, videos };
}

// === حذف المنتج نهائيًا مع حذف الملفات من المجلدات الفرعية ===
// === حذف المنتج نهائيًا مع حذف الملفات فقط إذا ما فيش طلبات تستخدمها ===
router.delete('/:id', auth, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    if (req.user.role !== 'admin' && product.vendor.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    // رفض الطلبات اللي لسه pending أو accepted
    await Order.updateMany(
      { product: req.params.id, status: { $nin: ['shipped', 'delivered', 'rejected'] } },
      { status: 'rejected' }
    );

    // جلب كل المسارات المستخدمة في الطلبات (حتى المرفوضة والقديمة)
    const usedFiles = await Order.distinct('selectedImage', {
      selectedImage: { $in: [...(product.images || []), ...(product.videos || [])] }
    });

    const filesToDelete = [];
    const filesToKeep = new Set(usedFiles.map(f => f.toString()));

    // الصور والفيديوهات اللي في المنتج
    const allProductFiles = [...(product.images || []), ...(product.videos || [])];

    allProductFiles.forEach(filePath => {
      if (!filesToKeep.has(filePath)) {
        filesToDelete.push(filePath);
      }
    });

    // حذف الملفات اللي مافيش طلب بيستخدمها فقط
    const deleteFile = (filePath) => {
      const fullPath = path.join(__dirname, '..', 'Uploads', filePath);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
        console.log('تم حذف ملف غير مستخدم:', filePath);
      }
    };

    filesToDelete.forEach(deleteFile);

    // حذف المنتج من قاعدة البيانات
    await Product.findByIdAndDelete(req.params.id);

    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productDeleted', { _id: req.params.id });
      io.emit('ordersUpdated');
    }

    res.json({ 
      message: 'تم حذف المنتج بنجاح، والملفات غير المستخدمة تم حذفها فقط' 
    });
  } catch (err) {
    console.error('Delete product error:', err);
    res.status(500).json({ message: err.message });
  }
});
// === باقي الروتس كما هي تمامًا ===

// === تنظيف الملفات اليتيمة (Orphaned Files) - يدوي أو cron job ===
router.post('/cleanup-orphaned-files', auth, isAdmin, async (req, res) => {
  try {
    // جلب كل المسارات المستخدمة في الطلبات
    const usedInOrders = await Order.distinct('selectedImage');

    // جلب كل المنتجات الحالية
    const products = await Product.find({});
    const usedInProducts = new Set();
    products.forEach(p => {
      [...(p.images || []), ...(p.videos || [])].forEach(f => usedInProducts.add(f));
    });

    // كل الملفات المستخدمة = في المنتجات أو في الطلبات
    const allUsed = new Set([...usedInOrders, ...Array.from(usedInProducts)]);

    // مسح مجلد Uploads كله (بحذر)
    const uploadsDir = path.join(__dirname, '..', 'Uploads');
    const deleteOrphaned = (dir) => {
      if (!fs.existsSync(dir)) return;
      fs.readdirSync(dir).forEach(file => {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          deleteOrphaned(fullPath);
        } else {
          const relativePath = path.relative(uploadsDir, fullPath).replace(/\\/g, '/');
          if (!allUsed.has(relativePath)) {
            fs.unlinkSync(fullPath);
            console.log('تم حذف ملف يتيم:', relativePath);
          }
        }
      });
    };

    deleteOrphaned(uploadsDir);
    res.json({ message: 'تم تنظيف الملفات اليتيمة بنجاح' });
  } catch (err) {
    console.error('Cleanup error:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const products = await Product.find({ approved: true }).populate('vendor', 'name');
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/all-products', auth, isAdmin, async (req, res) => {
  try {
    const products = await Product.find({}).populate('vendor', 'name');
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/vendor/:vendorId', async (req, res) => {
  try {
    const products = await Product.find({ vendor: req.params.vendorId, approved: true }).populate('vendor', 'name');
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/my-products', auth, isVendor, async (req, res) => {
  try {
    const products = await Product.find({ vendor: req.user.id }).populate('vendor', 'name');
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// === إضافة منتج جديد - رفع فوري + ضغط فيديو في الخلفية ===
router.post('/', auth, isVendor, upload.array('files', 10), async (req, res) => {
  console.log('بدأ رفع منتج جديد من Vendor:', req.user.id, '| عدد الملفات:', req.files?.length || 0, '| الوقت:', new Date().toLocaleString());

  let productId;
  try {
    const { name, type, price, quantityPerCarton, manufacturer, description } = req.body;
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'يجب رفع صورة واحدة على الأقل' });
    }

    const tempProduct = new Product({
      name, type, price: Number(price), quantityPerCarton: Number(quantityPerCarton),
      manufacturer, description, images: [], videos: [], vendor: req.user.id, approved: false
    });
    await tempProduct.save();
    productId = tempProduct._id;

    const { images, videos } = await processAndCompressFiles(req.files, productId);

    if (videos.length > 0 && images.length === 0) {
      [...images, ...videos].forEach(f => {
        const p = path.join(__dirname, '..', 'Uploads', f);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      });
      await Product.findByIdAndDelete(productId);
      return res.status(400).json({ message: 'يجب رفع صورة واحدة على الأقل عند رفع فيديو' });
    }

    const product = await Product.findByIdAndUpdate(productId, { images, videos }, { new: true }).populate('vendor', 'name');
    const io = req.app.get('io');
    if (io) io.to('admin_notifications').emit('newPendingProduct', product);

    console.log('تم إضافة المنتج بنجاح في أقل من 10 ثواني:', product._id);
    res.status(201).json({ ...product.toObject(), message: 'تم الرفع بنجاح! الفيديوهات تُعالج في الخلفية.' });
  } catch (err) {
    if (productId) await Product.findByIdAndDelete(productId);
    if (req.files) req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    console.error('Add product error:', err.message);
    res.status(400).json({ message: err.message || 'فشل إضافة المنتج' });
  }
});

router.put('/:id', auth, isVendor, upload.array('files', 10), async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    let images = product.images;
    let videos = product.videos;

    if (req.files && req.files.length > 0) {
      const { images: newImages, videos: newVideos } = await processAndCompressFiles(req.files, req.params.id);
      images = newImages;
      videos = newVideos;

      if (videos.length > 0 && images.length === 0) {
        [...images, ...videos].forEach(f => {
          const p = path.join(__dirname, '..', 'Uploads', f);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        });
        return res.status(400).json({ message: 'يجب رفع صورة واحدة عند رفع فيديو' });
      }
    }

    [...product.images, ...product.videos].forEach(f => {
      const p = path.join(__dirname, '..', 'Uploads', f);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    });

    const updated = await Product.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      { ...req.body, images, videos },
      { new: true }
    ).populate('vendor', 'name');

    const io = req.app.get('io');
    if (io) io.to('public_products').emit('productUpdated', updated);
    res.json(updated);
  } catch (err) {
    if (req.files) req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id/update', auth, isVendor, async (req, res) => {
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      { updatedAt: new Date() },
      { new: true }
    ).populate('vendor', 'name');
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });
    const io = req.app.get('io');
    if (io) io.to('public_products').emit('productUpdated', product);
    res.json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id/approve', auth, isAdmin, async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, { approved: true }, { new: true }).populate('vendor', 'name');
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });
    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productUpdated', product);
      io.to(`vendor_${product.vendor._id}`).emit('productApproved', product);
    }
    res.json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id/unapprove', auth, isAdmin, async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, { approved: false }, { new: true }).populate('vendor', 'name');
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });
    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productDeleted', { _id: product._id });
      io.to(`vendor_${product.vendor._id}`).emit('productUnapproved', product);
    }
    res.json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.use(multerErrorHandler);
module.exports = router;
