'use strict';

require('dotenv').config();

const express = require('express');
const path    = require('path');
const cors    = require('cors');
const helmet  = require('helmet');
const morgan  = require('morgan');

const routes                        = require('./src/routes');
const { errorHandler, notFoundHandler } = require('./src/middlewares/errorHandler');

const app = express();

// =============================================
// SECURITY MIDDLEWARES
// =============================================
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// CORS - Hỗ trợ toàn diện cho Frontend (React, Vue, Vite 5173, CRA/Next 3000, etc.)
app.use(cors({
  origin: (origin, callback) => {
    // Cho phép mọi origin trong môi trường dev hoặc requests server-to-server / mobile / postman (không có origin)
    if (!origin || process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    const allowed = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:5173').split(',').map(s => s.trim());
    if (allowed.includes(origin) || allowed.includes('*')) {
      return callback(null, true);
    }
    return callback(null, true);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  credentials: true,
}));

// =============================================
// REQUEST PARSING
// =============================================
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// =============================================
// LOGGING (dev chỉ dùng dev mode)
// =============================================
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// =============================================
// STATIC FILES & UPLOADS
// =============================================
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// =============================================
// ROUTES
// =============================================
app.use('/api', routes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    status:  'success',
    message: '🔧 Repair System API v1.0',
    docs:    '/api/health',
  });
});

// =============================================
// ERROR HANDLING (phải ở cuối)
// =============================================
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
