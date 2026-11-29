'use strict';

const { Op, fn, col, literal } = require('sequelize');
const { User, RepairOrder, OrderStatus, Review, CustomerDevice, DeviceCategory, DeviceBrand } = require('../models');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');

/**
 * Admin xem danh sách khách hàng
 */
const getAllCustomers = async (query) => {
  const { page, limit, offset } = getPagination(query);
  const { keyword, status, sort_by = 'created_at', sort_order = 'DESC' } = query;

  const where = { role_id: 3 };
  if (keyword) {
    where[Op.or] = [
      { full_name: { [Op.like]: `%${keyword}%` } },
      { email:     { [Op.like]: `%${keyword}%` } },
      { phone:     { [Op.like]: `%${keyword}%` } },
    ];
  }
  if (status === 'active') {
    where.is_active = true;
  } else if (status === 'inactive') {
    where.is_active = false;
  }

  const { count, rows } = await User.findAndCountAll({
    where,
    limit,
    offset,
    distinct: true,
    attributes: { exclude: ['password_hash'] },
    include: [
      {
        model: CustomerDevice,
        as: 'devices',
        attributes: ['id', 'model_name', 'brand_id', 'category_id', 'serial_number', 'imei'],
        include: [
          { model: DeviceBrand, as: 'brand', attributes: ['id', 'brand_name'] },
        ],
      },
      {
        model: RepairOrder,
        as: 'orders',
        attributes: ['id', 'order_code', 'total_cost', 'status_id', 'created_at'],
      },
    ],
    order: [[sort_by, sort_order.toUpperCase()]],
  });

  return { customers: rows, pagination: buildPaginationMeta(count, page, limit) };
};

/**
 * Admin xem chi tiết khách hàng + số liệu đơn hàng
 */
const getCustomerDetail = async (customerId) => {
  const customer = await User.findOne({
    where: { id: customerId, role_id: 3 },
    attributes: { exclude: ['password_hash'] },
  });

  if (!customer) {
    const err = new Error('Không tìm thấy khách hàng');
    err.statusCode = 404;
    throw err;
  }

  // Đếm thiết bị của khách hàng
  const deviceCount = await CustomerDevice.count({ where: { user_id: customerId } });

  // Thống kê đơn hàng
  const orderStats = await RepairOrder.findOne({
    where: { customer_id: customerId },
    attributes: [
      [fn('COUNT', col('id')), 'total_orders'],
      [fn('COALESCE', fn('SUM', col('total_cost')), 0), 'total_spent'],
    ],
    raw: true,
  });

  // 5 đơn gần nhất
  const recentOrders = await RepairOrder.findAll({
    where: { customer_id: customerId },
    include: [
      { model: OrderStatus, as: 'status', attributes: ['id', 'status_name'] },
      { model: CustomerDevice, as: 'device', attributes: ['id', 'model_name'] },
    ],
    order: [['created_at', 'DESC']],
    limit: 5,
  });

  const devices = await CustomerDevice.findAll({
    where: { user_id: customerId },
    include: [
      { model: DeviceCategory, as: 'category', attributes: ['id', 'category_name'] },
      { model: DeviceBrand,    as: 'brand',    attributes: ['id', 'brand_name'] },
    ],
    order: [['created_at', 'DESC']],
  });

  return {
    customer,
    ...customer.toJSON(),
    stats: {
      device_count:  deviceCount,
      total_orders:  parseInt(orderStats?.total_orders || 0),
      total_spent:   parseFloat(orderStats?.total_spent || 0),
    },
    recent_orders: recentOrders,
    devices,
    CustomerDevices: devices,
  };
};

/**
 * Admin cập nhật thông tin khách hàng
 */
const updateCustomer = async (customerId, data) => {
  const customer = await User.findOne({ where: { id: customerId, role_id: 3 } });
  if (!customer) {
    const err = new Error('Không tìm thấy khách hàng');
    err.statusCode = 404;
    throw err;
  }
  const allowed = ['full_name', 'phone', 'address'];
  const updateData = {};
  allowed.forEach((f) => { if (data[f] !== undefined) updateData[f] = data[f]; });
  await customer.update(updateData);
  return customer.reload({ attributes: { exclude: ['password_hash'] } });
};

/**
 * Admin vô hiệu hoá khách hàng (đổi password thành giá trị ngẫu nhiên = block)
 * Lưu ý: DB không có cột is_active → dùng cơ chế đặt email thành blocked_{id}@deactivated
 */
const deactivateCustomer = async (customerId) => {
  const customer = await User.findOne({ where: { id: customerId, role_id: 3 } });
  if (!customer) {
    const err = new Error('Không tìm thấy khách hàng');
    err.statusCode = 404;
    throw err;
  }
  await customer.update({
    email: `deactivated_${customerId}_${Date.now()}@blocked`,
  });
  return { message: `Đã vô hiệu hóa tài khoản khách hàng ID ${customerId}` };
};

module.exports = { getAllCustomers, getCustomerDetail, updateCustomer, deactivateCustomer };
