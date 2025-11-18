// backend/routes/orders.js
const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const auth = require('../middleware/auth');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose'); // مهم جدًا للـ ObjectId

// === إعداد Multer لتخزين الصور في مجلد Uploads (بكبيتل) ===
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '..', 'Uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const filename = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
    cb(null, filename);
  },
});
const upload = multer({ storage });

console.log('Orders route loaded');

// === دالة لحساب عدد الرسائل غير المقروءة لمستخدم معين ===
const calculateUnreadCount = (messages = [], userRole) => {
  const fromField = userRole === 'vendor' ? 'customer' : 'vendor';
  return messages.filter(msg => msg.from === fromField && !msg.isRead).length;
};

// === دالة لإرسال تحديث unreadCount لكل المستخدمين المرتبطين ===
const broadcastUnreadUpdate = async (orderId, io) => {
  try {
    const order = await Order.findById(orderId)
      .populate('user', '_id name')
      .populate('vendor', '_id name')
      .lean();
    if (!order || !order.user || !order.vendor) {
      console.warn(`broadcastUnreadUpdate: order/user/vendor missing for orderId=${orderId}`);
      return;
    }
    const adminRoom = 'admin_room';
    const customerRoom = `user_${order.user._id}`;
    const vendorRoom = `user_${order.vendor._id}`;
    const messages = order.messages || [];
    const customerUnread = calculateUnreadCount(messages, 'customer');
    const vendorUnread = calculateUnreadCount(messages, 'vendor');

    io.to(customerRoom).emit('unreadUpdate', { orderId, unreadCount: customerUnread });
    io.to(vendorRoom).emit('unreadUpdate', { orderId, unreadCount: vendorUnread });
    io.to(adminRoom).emit('unreadUpdate', { orderId, unreadCount: customerUnread });
  } catch (err) {
    console.error('Error broadcasting unread update:', err);
  }
};

// === عرض الطلبات (مع كل الفلاتر الجديدة) ===
router.get('/', auth, async (req, res) => {
  try {
    console.log(`Fetching orders for user: ${req.user.id}, role: ${req.user.role}`);
    const {
      vendorName,
      startDate,
      endDate,
      phone,
      orderNumber,
      status,
      unreadOnly,
      page = 1,
      limit = 20
    } = req.query;
    let query = {};

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    if (orderNumber) {
      const num = parseInt(orderNumber);
      if (!isNaN(num)) {
        query.orderNumber = num;
      } else {
        query.orderNumber = { $regex: orderNumber, $options: 'i' };
      }
    }

    if (status) {
      const statuses = Array.isArray(status) ? status : [status];
      if (statuses.length > 0) {
        query.status = { $in: statuses };
      }
    }

    if (phone) {
      const users = await Customer.find({ phone: { $regex: phone, $options: 'i' } }).select('_id').lean();
      if (users.length > 0) {
        query.user = { $in: users.map(u => u._id) };
      } else {
        return res.json({ orders: [], total: 0 });
      }
    }

    if (unreadOnly === 'true') {
      const role = req.user.role;
      const fromField = role === 'vendor' ? 'customer' : 'vendor';
      query['messages'] = {
        $elemMatch: {
          from: fromField,
          isRead: false
        }
      };
    }

    if (req.user.role === 'admin' && vendorName) {
      query.vendorName = { $regex: vendorName, $options: 'i' };
    }

    if (req.user.role === 'vendor') {
      const vendor = await Vendor.findById(req.user.id).select('name').lean();
      if (vendor && vendor.name) {
        query.vendorName = vendor.name;
      } else {
        return res.json({ orders: [], total: 0 });
      }
    }

    if (req.user.role === 'customer') {
      query.user = req.user.id;
    }

    let ordersQuery = Order.find(query)
      .populate({
        path: 'product',
        select: 'name vendor',
        populate: { path: 'vendor', select: 'name' }
      })
      .populate('user', 'name phone')
      .populate('vendor', 'name')
      .sort({ createdAt: -1 });

    const limitNum = parseInt(limit) || 20;
    const skip = (parseInt(page) - 1) * limitNum;
    ordersQuery = ordersQuery.skip(skip).limit(limitNum);
    let orders = await ordersQuery.lean();

    orders = orders.map(order => {
      const safeOrder = { ...order };
      safeOrder.user = safeOrder.user || { name: 'زائر', phone: '-', _id: null };
      safeOrder.vendor = safeOrder.vendor || { name: safeOrder.vendorName || 'غير معروف' };

      if (!safeOrder.product) {
        safeOrder.product = {
          name: safeOrder.productName || 'غير معروف',
          vendor: { name: safeOrder.vendorName || 'غير معروف' }
        };
      } else {
        safeOrder.product.vendor = safeOrder.product.vendor || { name: safeOrder.vendorName || 'غير معروف' };
      }
      const unreadCount = calculateUnreadCount(safeOrder.messages, req.user.role);
      safeOrder.unreadCount = unreadCount;
      return safeOrder;
    });

    const total = await Order.countDocuments(query);
    console.log(`Fetched ${orders.length} orders, total: ${total}`);
    res.json({ orders, total });
  } catch (err) {
    console.error('Detailed Retrieval Error:', err);
    res.status(500).json({ message: 'خطأ داخلي في السيرفر: ' + err.message });
  }
});

// === إضافة طلب جديد - بدون نسخ ملفات (الحل النهائي) ===
router.post('/', auth, async (req, res) => {
  console.log('Received token: Token exists');
  console.log('Decoded token:', { id: req.user.id, role: req.user.role });

  try {
    const { product: productId, quantity, address, selectedImage } = req.body;
    const userId = req.user.id;

    if (!productId || !quantity || !address || !selectedImage) {
      return res.status(400).json({ message: 'جميع الحقول مطلوبة: المنتج، الكمية، العنوان، الصورة' });
    }

    const product = await Product.findById(productId).populate('vendor', 'name');
    if (!product || !product.approved) {
      return res.status(404).json({ message: 'المنتج غير موجود أو غير مفعل' });
    }

    if (!product.images?.includes(selectedImage) && !product.videos?.includes(selectedImage)) {
      return res.status(400).json({ message: 'الصورة المختارة غير موجودة في المنتج' });
    }

    const order = new Order({
      product: product._id,
      vendor: product.vendor._id,
      user: userId,
      quantity: Number(quantity),
      address,
      status: 'pending',
      selectedImage: selectedImage, // نخزن المسار النسبي زي ما هو (مثل: 2025/11/18/image.webp)
      productName: product.name,
      vendorName: product.vendor.name,
      orderNumber: Date.now().toString().slice(-6),
      messages: []
    });

    await order.save();

    const populatedOrder = await Order.findById(order._id)
      .populate('product', 'name price quantityPerCarton images videos')
      .populate('vendor', 'name')
      .populate('user', 'name phone');

    const io = req.app.get('io');
    if (io) {
      io.to(`vendor_${product.vendor._id}`).emit('newOrder', populatedOrder);
      io.to('admin_room').emit('newOrder', populatedOrder);
    }

    console.log('تم إنشاء الطلب بنجاح بدون نسخ ملفات:', order._id);
    res.status(201).json(populatedOrder);

  } catch (err) {
    console.error('Error creating order:', err);
    res.status(500).json({ message: 'فشل إنشاء الطلب', error: err.message });
  }
});

// === تحديث حالة الطلب ===
router.put('/:id/status', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('vendor', '_id');
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    if (req.user.role !== 'vendor' || !order.vendor || order.vendor._id.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    const { status } = req.body;
    const validStatuses = ['pending', 'shipped', 'delivered', 'rejected'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'حالة غير صالحة' });
    }

    order.status = status;
    await order.save();

    const populated = await Order.findById(order._id)
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .lean();

    if (!populated.product) {
      populated.product = {
        name: populated.productName || 'غير معروف',
        vendor: { name: populated.vendorName || 'غير معروف' }
      };
    }

    const io = req.app.get('io');
    io.to(`order_${req.params.id}`).emit('messagesUpdated', populated.messages || []);
    await broadcastUnreadUpdate(req.params.id, io);

    res.json({ message: 'تم تحديث الحالة', order: populated });
  } catch (err) {
    console.error('Status update error:', err);
    res.status(400).json({ message: err.message });
  }
});

// === تعديل الطلب ===
router.put('/:id', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    if (req.user.role !== 'customer' || order.user.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    if (order.status !== 'pending') {
      return res.status(403).json({ message: 'لا يمكن التعديل' });
    }

    const { quantity, address } = req.body;
    if (quantity !== undefined && (isNaN(quantity) || quantity < 1)) {
      return res.status(400).json({ message: 'الكمية يجب > 0' });
    }

    if (quantity !== undefined) order.quantity = parseInt(quantity);
    if (address !== undefined) order.address = address;
    await order.save();

    const populated = await Order.findById(order._id)
      .populate({ path: 'product', populate: { path: 'vendor', select: 'name' } })
      .populate('user', 'name phone')
      .lean();

    res.json({ message: 'تم التعديل', order: populated });
  } catch (err) {
    console.error('Edit error:', err);
    res.status(400).json({ message: err.message });
  }
});

// === حذف طلب - آمن 100% - لا يمسح الصورة لأنها مشتركة ===
router.delete('/:id', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    const isAdmin = req.user.role === 'admin';
    const isCustomerPending = req.user.role === 'customer' &&
                              order.user.toString() === req.user.id &&
                              order.status === 'pending';

    if (!isAdmin && !isCustomerPending) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    // ما بنحذفش الصورة لأنها مشتركة بين المنتج وكل الطلبات
    await Order.findByIdAndDelete(req.params.id);

    const io = req.app.get('io');
    if (io) {
      io.to(`order_${req.params.id}`).emit('orderDeleted', { orderId: req.params.id });
    }

    res.json({ message: 'تم حذف الطلب بنجاح.' });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(400).json({ message: err.message });
  }
});

// === إضافة رسالة ===
router.post('/:id/message', auth, upload.single('image'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', '_id')
      .populate('vendor', '_id name');
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });
    if (!order.vendor) {
      return res.status(500).json({ message: 'خطأ: التاجر غير محدد' });
    }

    const { text } = req.body;
    const image = req.file ? req.file.filename : null;

    if (!text?.trim() && !image) {
      return res.status(400).json({ message: 'يجب إرسال نص أو صورة' });
    }

    let from;
    if (req.user.role === 'vendor' && order.vendor._id.toString() === req.user.id) {
      from = 'vendor';
    } else if (req.user.role === 'customer' && order.user._id.toString() === req.user.id) {
      from = 'customer';
    } else {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    const messageObj = {
      from,
      text: text?.trim() || '',
      image,
      timestamp: new Date(),
      isDelivered: false,
      isRead: false
    };

    order.messages.push(messageObj);
    await order.save();

    const recipientId = from === 'vendor' ? order.user._id.toString() : order.vendor._id.toString();
    const onlineUsers = req.app.get('onlineUsers') || new Set();
    if (onlineUsers.has(recipientId)) {
      order.messages[order.messages.length - 1].isDelivered = true;
      await order.save();
    }

    const populatedOrder = await Order.findById(order._id)
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .lean();

    if (!populatedOrder.product) {
      populatedOrder.product = {
        name: populatedOrder.productName || 'غير معروف',
        vendor: { name: populatedOrder.vendorName || 'غير معروف' }
      };
    }

    const io = req.app.get('io');
    const room = `order_${req.params.id}`;
    io.to(room).emit('newMessage', messageObj);
    io.to(room).emit('messagesUpdated', populatedOrder.messages || []);
    await broadcastUnreadUpdate(req.params.id, io);

    res.json({ message: 'تم إرسال الرسالة', order: populatedOrder });
  } catch (err) {
    console.error('Message send error:', err);
    res.status(500).json({ message: 'خطأ في السيرفر: ' + err.message });
  }
});

// === تحديث قراءة الرسائل ===
router.post('/:id/markRead', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('vendor', '_id');
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });
    if (!order.vendor) return res.status(500).json({ message: 'خطأ: التاجر غير محدد' });

    const role = req.user.role;
    const isAuthorized =
      (role === 'customer' && order.user.toString() === req.user.id) ||
      (role === 'vendor' && order.vendor._id.toString() === req.user.id);

    if (!isAuthorized) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    const from = role === 'customer' ? 'vendor' : 'customer';
    let updated = false;
    for (let msg of order.messages) {
      if (msg.from === from) {
        if (!msg.isDelivered) { msg.isDelivered = true; updated = true; }
        if (!msg.isRead) { msg.isRead = true; updated = true; }
      }
    }
    if (updated) await order.save();

    const io = req.app.get('io');
    io.to(`order_${req.params.id}`).emit('messagesUpdated', order.messages);
    await broadcastUnreadUpdate(req.params.id, io);

    const populatedOrder = await Order.findById(order._id)
      .populate({ path: 'product', populate: { path: 'vendor', select: 'name' } })
      .populate('user', 'name phone')
      .lean();

    res.json({ message: 'تم تحديث القراءة', order: populatedOrder });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
