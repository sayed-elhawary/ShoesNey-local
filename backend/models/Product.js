// backend/models/Product.js
const mongoose = require('mongoose');
const Order = require('./Order'); // إضافة استيراد Order

const productSchema = new mongoose.Schema({
  name: { type: String, required: true },
  type: { type: String, required: true },
  price: { type: Number, required: true },
  quantityPerCarton: { type: Number, required: true },
  manufacturer: { type: String, required: true },
  description: { type: String },
  images: [{
    type: String,
    validate: {
      validator: function (images) {
        if (this.videos && this.videos.length > 0) {
          return images && images.length >= 1;
        }
        return true;
      },
      message: 'يجب رفع صورة واحدة على الأقل عند رفع فيديو'
    }
  }],
  videos: [{ type: String }],
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
  approved: { type: Boolean, default: false },
}, {
  timestamps: true
});

// === Hook: عند حذف المنتج، حوّل كل الطلبات المتبقية (pending) إلى rejected ===
productSchema.pre('deleteOne', { document: true, query: false }, async function(next) {
  try {
    console.log(`جاري تحديث الطلبات المرتبطة بالمنتج المحذوف: ${this._id}`);
    
    const result = await Order.updateMany(
      { 
        product: this._id, 
        status: 'pending' 
      },
      { 
        $set: { 
          status: 'rejected',
          rejectionReason: 'المنتج تم حذفه من قبل التاجر' 
        }
      }
    );

    console.log(`تم تحويل ${result.modifiedCount} طلب إلى مرفوض تلقائيًا بسبب حذف المنتج.`);

    // إرسال إشعار عبر Socket.IO لكل الطلبات المحدثة
    const io = mongoose.connection.db.s && mongoose.connection.db.s.app?.get('io');
    if (io && result.modifiedCount > 0) {
      const updatedOrders = await Order.find({ product: this._id, status: 'rejected' })
        .select('_id')
        .lean();
      
      updatedOrders.forEach(order => {
        io.to(`order_${order._id}`).emit('orderRejected', { 
          orderId: order._id, 
          reason: 'المنتج تم حذفه من قبل التاجر' 
        });
        // تحديث unreadCount
        const broadcastUnreadUpdate = require('../routes/orders').broadcastUnreadUpdate;
        if (typeof broadcastUnreadUpdate === 'function') {
          broadcastUnreadUpdate(order._id, io).catch(console.error);
        }
      });
    }

    next();
  } catch (err) {
    console.error('خطأ في Hook حذف المنتج:', err);
    next(err);
  }
});

// === Hook: عند حذف عدة منتجات (deleteMany) ===
productSchema.pre('deleteMany', async function(next) {
  try {
    const filter = this.getFilter();
    const productIds = Object.keys(filter).includes('_id') ? 
      (Array.isArray(filter._id.$in) ? filter._id.$in : [filter._id]) : 
      await this.model.find(filter).distinct('_id');

    if (productIds.length === 0) return next();

    console.log(`جاري معالجة حذف ${productIds.length} منتج...`);

    const result = await Order.updateMany(
      { 
        product: { $in: productIds }, 
        status: 'pending' 
      },
      { 
        $set: { 
          status: 'rejected',
          rejectionReason: 'المنتج تم حذفه من قبل التاجر' 
        }
      }
    );

    console.log(`تم تحويل ${result.modifiedCount} طلب إلى مرفوض بسبب حذف المنتجات.`);

    const io = mongoose.connection.db.s && mongoose.connection.db.s.app?.get('io');
    if (io && result.modifiedCount > 0) {
      const updatedOrders = await Order.find({ 
        product: { $in: productIds }, 
        status: 'rejected' 
      }).select('_id').lean();

      updatedOrders.forEach(order => {
        io.to(`order_${order._id}`).emit('orderRejected', { 
          orderId: order._id, 
          reason: 'المنتج تم حذفه من قبل التاجر' 
        });
      });
    }

    next();
  } catch (err) {
    console.error('خطأ في deleteMany Hook:', err);
    next(err);
  }
});

module.exports = mongoose.model('Product', productSchema);
