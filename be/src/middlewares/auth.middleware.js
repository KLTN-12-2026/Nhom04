'use strict';

const jwt  = require('jsonwebtoken');
const jwtConfig = require('../config/jwt');
const { User, Role } = require('../models');
const { unauthorizedResponse, forbiddenResponse } = require('../utils/response');

/**
 * ============================================================
 * MIDDLEWARE: verifyToken
 * Xác thực JWT token từ header Authorization
 * ============================================================
 */
const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
      return unauthorizedResponse(res, 'Vui lòng đăng nhập để tiếp tục');
    }

    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : authHeader;

    if (!token) {
      return unauthorizedResponse(res, 'Token không hợp lệ');
    }

    // Xác thực token
    const decoded = jwt.verify(token, jwtConfig.secret);

    // Lấy thông tin user từ DB (đảm bảo account vẫn active)
    const user = await User.findOne({
      where: { id: decoded.id },
      include: [{ model: Role, as: 'role', attributes: ['id', 'role_name'] }],
      attributes: { exclude: ['password_hash'] },
    });

    if (!user) {
      return unauthorizedResponse(res, 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa');
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return unauthorizedResponse(res, 'Token đã hết hạn, vui lòng đăng nhập lại');
    }
    if (error.name === 'JsonWebTokenError') {
      return unauthorizedResponse(res, 'Token không hợp lệ');
    }
    return unauthorizedResponse(res, 'Lỗi xác thực token');
  }
};

/**
 * ============================================================
 * MIDDLEWARE: checkRole
 * Kiểm tra role của user (RBAC)
 * @param {string[]} allowedRoles - Mảng tên role được phép (VD: ['Admin', 'Technician'])
 * ============================================================
 */
const checkRole = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return unauthorizedResponse(res, 'Vui lòng đăng nhập để tiếp tục');
    }

    const userRole = req.user.role ? req.user.role.role_name : null;

    if (!userRole || !allowedRoles.includes(userRole)) {
      return forbiddenResponse(
        res,
        `Bạn không có quyền thực hiện thao tác này. Yêu cầu quyền: ${allowedRoles.join(', ')}`
      );
    }

    next();
  };
};

/**
 * ============================================================
 * MIDDLEWARE: checkOwnerOrAdmin
 * Cho phép chủ tài nguyên hoặc Admin/Technician truy cập
 * ============================================================
 */
const checkOwnerOrAdmin = (req, res, next) => {
  if (!req.user) {
    return unauthorizedResponse(res, 'Vui lòng đăng nhập để tiếp tục');
  }

  const userRole = req.user.role ? req.user.role.role_name : null;
  const paramId  = parseInt(req.params.id) || parseInt(req.params.customerId);

  // Admin và Technician luôn được phép
  if (['Admin', 'Technician'].includes(userRole)) {
    return next();
  }

  // Customer chỉ được phép truy cập tài nguyên của chính mình
  if (req.user.id === paramId) {
    return next();
  }

  return forbiddenResponse(res, 'Bạn chỉ có thể truy cập thông tin của chính mình');
};

module.exports = { verifyToken, checkRole, checkOwnerOrAdmin };
