'use strict';

/**
 * /api/customers  - Admin quản lý khách hàng
 */

const router    = require('express').Router();
const userCtrl  = require('../controllers/user.controller');
const customerCtrl = require('../controllers/customer.controller');
const { verifyToken, checkRole } = require('../middlewares/auth.middleware');

router.use(verifyToken, checkRole(['Admin', 'Technician']));

// GET /api/customers - Danh sách tất cả khách hàng
router.get('/', customerCtrl.getAllCustomers);

// GET /api/customers/:id - Chi tiết khách hàng + lịch sử đơn
router.get('/:id', customerCtrl.getCustomerDetail);

// PUT /api/customers/:id - Cập nhật thông tin khách hàng
router.put('/:id', customerCtrl.updateCustomer);

// DELETE /api/customers/:id - Vô hiệu hóa (Admin)
router.delete('/:id', customerCtrl.deactivateCustomer);

module.exports = router;
