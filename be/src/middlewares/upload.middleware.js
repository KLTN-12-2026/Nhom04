'use strict';

const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

// Đảm bảo thư mục lưu trữ tồn tại
const ensureDirExists = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

const BASE_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');
ensureDirExists(BASE_UPLOAD_DIR);
ensureDirExists(path.join(BASE_UPLOAD_DIR, 'orders'));
ensureDirExists(path.join(BASE_UPLOAD_DIR, 'parts'));
ensureDirExists(path.join(BASE_UPLOAD_DIR, 'avatars'));
ensureDirExists(path.join(BASE_UPLOAD_DIR, 'documents'));

// Cấu hình Storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // Cho phép chỉ định subfolder qua query/body hoặc tự động suy luận theo route
    let subfolder = req.query?.folder || req.body?.folder;
    if (!subfolder) {
      const url = (req.originalUrl || req.url || '').toLowerCase();
      if (url.includes('spare-parts') || url.includes('part')) {
        subfolder = 'parts';
      } else if (url.includes('avatar')) {
        subfolder = 'avatars';
      } else if (url.includes('document')) {
        subfolder = 'documents';
      } else {
        subfolder = 'orders';
      }
    }
    req._uploadSubfolder = subfolder;
    const targetDir = path.join(BASE_UPLOAD_DIR, subfolder);
    ensureDirExists(targetDir);
    cb(null, targetDir);
  },
  filename: (req, file, cb) => {
    // Sinh tên file: timestamp-random-tên_gốc_sạch
    const ext = path.extname(file.originalname).toLowerCase();
    const cleanName = path.basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueSuffix = `${Date.now()}_${Math.round(Math.random() * 1E6)}`;
    cb(null, `${cleanName}_${uniqueSuffix}${ext}`);
  },
});

// Kiểm tra định dạng file (ảnh + tài liệu)
const fileFilter = (req, file, cb) => {
  const allowedExtensions = /^(jpeg|jpg|png|webp|gif|pdf|doc|docx|xlsx|xls|txt)$/i;
  const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
  const isExtValid = Boolean(ext) && allowedExtensions.test(ext);

  if (isExtValid) {
    cb(null, true);
  } else {
    const error = new Error(`Định dạng tệp không được hỗ trợ (.${ext}). Chỉ chấp nhận hình ảnh (jpg, png, webp) hoặc tài liệu (pdf, doc, docx, xlsx).`);
    error.statusCode = 400;
    cb(error, false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB max
  },
});

module.exports = upload;
