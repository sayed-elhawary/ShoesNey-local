# استخدام صورة Node.js الرسمية
FROM node:18-alpine

# تثبيت أدوات إضافية
RUN apk add --no-cache ffmpeg bash

# مجلد العمل
WORKDIR /app

# نسخ ملفات package.json و package-lock.json
COPY package*.json ./

# تثبيت التبعيات
RUN npm install

# تثبيت PM2 عالمياً
RUN npm install -g pm2

# نسخ باقي ملفات المشروع
COPY . .

# تعريض المنفذ
EXPOSE 5000

# تشغيل التطبيق مع PM2 Cluster Mode
CMD ["pm2-runtime", "server.js", "-i", "max", "--name", "backend"]

