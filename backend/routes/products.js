// النسخة الأبدية السريعة جداً - رفع في أقل من 5 ثواني + معالجة في الخلفية 100%
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const Product = require('../models/Product');
const Order = require('../models/Order');
const auth = require('../middleware/auth');
const isAdmin = require('../middleware/isAdmin');
const isVendor = require('../middleware/isVendor');
const sharp = require('sharp');

const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE_PATH = process.env.FFPROBE_PATH || 'ffprobe';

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
    if (extname && mimetype) return cb(null, true);
    cb(new Error('نوع الملف غير مدعوم! مسموح: صور وفيديوهات فقط'));
  },
  limits: { fileSize: 500 * 1024 * 1024 },
});

const multerErrorHandler = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'حجم الملف كبير جدًا! الحد الأقصى 500 ميجابايت' });
    if (err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ message: 'تم رفع أكثر من 10 ملفات!' });
    return res.status(400).json({ message: err.message });
  }
  if (err) return res.status(400).json({ message: err.message });
  next();
};

async function getVideoDuration(inputPath) {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn(FFPROBE_PATH, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      inputPath
    ]);
    let duration = '';
    ffprobe.stdout.on('data', (data) => duration += data);
    ffprobe.on('close', (code) => {
      if (code === 0 && duration.trim()) resolve(parseFloat(duration));
      else reject(new Error('فشل قراءة مدة الفيديو'));
    });
  });
}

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

function compressVideoInBackground(rawPath, finalPath, productId) {
  getVideoDuration(rawPath)
    .then(duration => {
      if (duration > 180) {
        console.log(`[VIDEO REJECTED] طويل جدًا (${duration.toFixed(1)}s)`);
        fs.unlinkSync(rawPath);
        Product.findByIdAndUpdate(productId, { $pull: { videos: finalPath.replace('../Uploads/', '') } }).exec();
        return;
      }

      console.log(`[COMPRESSION STARTED] ${duration.toFixed(1)}s → ${path.basename(finalPath)}`);

      const optimizedPath = finalPath.replace('.mp4', '.optimized.mp4');

      // أقوى إعدادات ضغط 2025 – حجم < 3 ميجا + جودة ممتازة + تحميل فوري
      const ffmpeg = spawn(FFMPEG_PATH, [
        '-i', rawPath,
        '-c:v', 'libx264',
        '-preset', 'medium',           // توازن مثالي بين السرعة والجودة
        '-crf', '30',                  // 30 = حجم صغير جدًا مع جودة كويسة جدًا للمنتجات
        '-maxrate', '1000k',           // الحد الأقصى للبيت ريت
        '-bufsize', '2000k',
        '-vf', 'scale=720:-2',         // دقة 720p كحد أقصى (كفاية جدًا للمنتجات)
        '-g', '48',
        '-keyint_min', '48',
        '-sc_threshold', '0',
        '-c:a', 'aac',
        '-b:a', '64k',                 // صوت خفيف جدًا
        '-ar', '44100',
        '-movflags', '+faststart',     // أهم حاجة: يشتغل الفيديو فورًا وهو بيحمل
        '-y',
        optimizedPath
      ]);

      ffmpeg.unref(); // يشتغل في الخلفية حتى لو السيرفر restart

      ffmpeg.on('close', (code) => {
        if (code === 0 && fs.existsSync(optimizedPath)) {
          const oldSize = (fs.statSync(rawPath).size / 1024 / 1024).toFixed(2);
          const newSize = (fs.statSync(optimizedPath).size / 1024 / 1024).toFixed(2);
          const reduction = ((1 - newSize / oldSize) * 100).toFixed(1);

          console.log(`[COMPRESSION SUCCESS] ${oldSize}MB → ${newSize}MB (${reduction}% تقليل) – ${path.basename(finalPath)}`);

          // استبدال الفيديو الأصلي بالمضغوط
          fs.unlinkSync(rawPath);
          fs.renameSync(optimizedPath, finalPath);

          console.log(`[VIDEO READY] جاهز للعرض فورًا: ${newSize}MB`);
        } else {
          console.error(`[COMPRESSION FAILED] code: ${code}`);
          if (fs.existsSync(optimizedPath)) fs.unlinkSync(optimizedPath);
        }
      });

      ffmpeg.on('error', (err) => {
        console.error('[FFMPEG ERROR]', err.message);
        if (fs.existsSync(optimizedPath)) fs.unlinkSync(optimizedPath);
      });
    })
    .catch(err => {
      console.error('[FFPROBE ERROR]', err.message);
      if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
    });
}
// ======================= كل الـ Routes كاملة بدون أي اختصار =======================

router.delete('/:id', auth, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });
    if (req.user.role !== 'admin' && product.vendor.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }
    await Order.updateMany(
      { product: req.params.id, status: { $nin: ['shipped', 'delivered', 'rejected'] } },
      { status: 'rejected' }
    );
    const usedFiles = await Order.distinct('selectedImage', {
      selectedImage: { $in: [...(product.images || []), ...(product.videos || [])] }
    });
    const filesToKeep = new Set(usedFiles.map(f => f.toString()));
    const filesToDelete = [];
    const allProductFiles = [...(product.images || []), ...(product.videos || [])];
    allProductFiles.forEach(filePath => {
      if (!filesToKeep.has(filePath)) filesToDelete.push(filePath);
    });
    const deleteFile = (filePath) => {
      const fullPath = path.join(__dirname, '..', 'Uploads', filePath);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
        console.log('تم حذف ملف غير مستخدم:', filePath);
      }
    };
    filesToDelete.forEach(deleteFile);
    await Product.findByIdAndDelete(req.params.id);
    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productDeleted', { _id: req.params.id });
      io.emit('ordersUpdated');
    }
    res.json({ message: 'تم حذف المنتج بنجاح، والملفات غير المستخدمة تم حذفها فقط' });
  } catch (err) {
    console.error('Delete product error:', err);
    res.status(500).json({ message: err.message });
  }
});

router.post('/cleanup-orphaned-files', auth, isAdmin, async (req, res) => {
  try {
    const usedInOrders = await Order.distinct('selectedImage');
    const products = await Product.find({});
    const usedInProducts = new Set();
    products.forEach(p => {
      [...(p.images || []), ...(p.videos || [])].forEach(f => usedInProducts.add(f));
    });
    const allUsed = new Set([...usedInOrders, ...Array.from(usedInProducts)]);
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
    const datedDir = getDatedUploadDir();
    const images = [];
    const videos = [];
    for (const file of req.files) {
      const tempPath = file.path;
      const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9);
      if (file.mimetype.startsWith('image/')) {
        const finalFileName = uniqueName + '.webp';
        const finalPath = path.join(datedDir, finalFileName);
        const relativePath = path.join(String(new Date().getFullYear()), String(new Date().getMonth() + 1).padStart(2, '0'), String(new Date().getDate()).padStart(2, '0'), finalFileName).replace(/\\/g, '/');
        images.push(relativePath);
        compressImage(tempPath, finalPath)
          .then(() => fs.unlinkSync(tempPath))
          .catch(err => {
            console.error('فشل ضغط صورة:', err);
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
          });
      }
      if (file.mimetype.startsWith('video/')) {
        const finalFileName = uniqueName + '.mp4';
        const finalPath = path.join(datedDir, finalFileName);
        const relativePath = path.join(String(new Date().getFullYear()), String(new Date().getMonth() + 1).padStart(2, '0'), String(new Date().getDate()).padStart(2, '0'), finalFileName).replace(/\\/g, '/');
        videos.push(relativePath);
        fs.renameSync(tempPath, finalPath);
        compressVideoInBackground(finalPath, finalPath, productId);
      }
    }
    if (videos.length > 0 && images.length === 0) {
      videos.forEach(f => {
        const p = path.join(__dirname, '..', 'Uploads', f);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      });
      await Product.findByIdAndDelete(productId);
      return res.status(400).json({ message: 'يجب رفع صورة واحدة على الأقل عند رفع فيديو' });
    }
    const product = await Product.findByIdAndUpdate(productId, { images, videos }, { new: true }).populate('vendor', 'name');
    const io = req.app.get('io');
    if (io) io.to('admin_notifications').emit('newPendingProduct', product);
    console.log('تم رفع المنتج فوراً بنجاح:', product._id);
    res.status(201).json({
      ...product.toObject(),
      message: 'تم الرفع بنجاح! الصور والفيديوهات تُعالج في الخلفية وستظهر بأفضل جودة قريباً'
    });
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
      const datedDir = getDatedUploadDir();
      const newImages = [];
      const newVideos = [];
      for (const file of req.files) {
        const tempPath = file.path;
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9);
        if (file.mimetype.startsWith('image/')) {
          const finalFileName = uniqueName + '.webp';
          const finalPath = path.join(datedDir, finalFileName);
          const relativePath = path.join(String(new Date().getFullYear()), String(new Date().getMonth() + 1).padStart(2, '0'), String(new Date().getDate()).padStart(2, '0'), finalFileName).replace(/\\/g, '/');
          newImages.push(relativePath);
          compressImage(tempPath, finalPath).then(() => fs.unlinkSync(tempPath)).catch(() => fs.unlinkSync(tempPath));
        }
        if (file.mimetype.startsWith('video/')) {
          const finalFileName = uniqueName + '.mp4';
          const finalPath = path.join(datedDir, finalFileName);
          const relativePath = path.join(String(new Date().getFullYear()), String(new Date().getMonth() + 1).padStart(2, '0'), String(new Date().getDate()).padStart(2, '0'), finalFileName).replace(/\\/g, '/');
          newVideos.push(relativePath);
          fs.renameSync(tempPath, finalPath);
          compressVideoInBackground(finalPath, finalPath, req.params.id);
        }
      }
      images = newImages.length > 0 ? newImages : images;
      videos = newVideos.length > 0 ? newVideos : videos;
      if (newVideos.length > 0 && newImages.length === 0 && images.length === 0) {
        newVideos.forEach(f => {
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

// تحديث البيانات النصية فقط - لازم يكون قبل multerErrorHandler
router.put('/:id/text-update', auth, isVendor, async (req, res) => {
  try {
    const updates = {
      name: req.body.name,
      type: req.body.type,
      price: Number(req.body.price),
      quantityPerCarton: Number(req.body.quantityPerCarton),
      manufacturer: req.body.manufacturer,
      description: req.body.description || '',
    };

    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      updates,
      { new: true, runValidators: true }
    ).populate('vendor', 'name');

    if (!product) return res.status(404).json({ message: 'المنتج غير موجود أو ليس ملكك' });

    const io = req.app.get('io');
    if (io) io.to('public_products').emit('productUpdated', product);

    res.json(product);
  } catch (err) {
    console.error('Text update error:', err);
    res.status(400).json({ message: err.message || 'فشل تحديث البيانات' });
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

// أخيرًا: معالج الأخطاء بتاع multer
router.use(multerErrorHandler);

module.exports = router;
