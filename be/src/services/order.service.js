'use strict';

const { Op, literal } = require('sequelize');
const { sequelize }   = require('../config/database');
const {
  RepairOrder, OrderStatus, OrderStatusHistory,
  OrderService, OrderSparePart,
  User, CustomerDevice, DeviceBrand, DeviceCategory,
  Service, SparePart, Review, OrderAttachment,
} = require('../models');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const { generateOrderCode } = require('../utils/orderCode');
const notifService = require('./notification.service');
const { validateVietnamesePhone } = require('../utils/phoneValidator');
const { validateCustomerName, validateDeviceModel, validateIssueDescription, isSameDevice } = require('../utils/antiJunkValidator');

// ======================================================
// INCLUDE HELPERS (khớp với tên field DB thực tế)
// ======================================================
const ORDER_INCLUDES = [
  {
    model: User, as: 'customer',
    attributes: ['id', 'full_name', 'email', 'phone', 'address'],
  },
  {
    model: User, as: 'technician',
    attributes: ['id', 'full_name', 'email', 'phone'],
  },
  {
    model: CustomerDevice, as: 'device',
    include: [
      { model: DeviceCategory, as: 'category', attributes: ['id', 'category_name'] },
      { model: DeviceBrand,    as: 'brand',    attributes: ['id', 'brand_name'] },
    ],
  },
  {
    model: OrderStatus, as: 'status',
    attributes: ['id', 'status_name'],
  },
];

const ORDER_DETAIL_INCLUDES = [
  ...ORDER_INCLUDES,
  {
    model: OrderService, as: 'orderServices',
    include: [{ model: Service, as: 'service', attributes: ['id', 'service_name', 'base_price'] }],
  },
  {
    model: OrderSparePart, as: 'orderSpareParts',
    include: [{ model: SparePart, as: 'sparePart', attributes: ['id', 'part_name', 'unit_price'] }],
  },
  {
    model: OrderStatusHistory, as: 'statusHistory',
    include: [
      { model: OrderStatus, as: 'status', attributes: ['id', 'status_name'] },
      { model: User, as: 'updatedBy', attributes: ['id', 'full_name', 'phone'] },
    ],
  },
  { model: Review, as: 'review' },
  {
    model: OrderAttachment, as: 'attachments',
    include: [{ model: User, as: 'uploader', attributes: ['id', 'full_name'] }],
  },
];

// ======================================================
// THUẬT TOÁN AI SMART DISPATCH: TÌM KTV PHÙ HỢP NHẤT
// ======================================================
const findBestTechnicianCandidate = async ({
  brandName = '',
  categoryName = '',
  modelName = '',
  issueDescription = '',
}) => {
  const brand = (brandName || '').toLowerCase();
  const category = (categoryName || '').toLowerCase();
  const model = (modelName || '').toLowerCase();
  const issue = (issueDescription || '').toLowerCase();

  const technicians = await User.findAll({
    where: { role_id: 2 },
    attributes: ['id', 'full_name', 'email', 'phone'],
    order: [['id', 'ASC']],
  });

  if (!technicians || technicians.length === 0) {
    return null;
  }

  const isApple = brand.includes('apple') || model.includes('iphone') || model.includes('ipad') || model.includes('macbook') || model.includes('apple watch') || model.includes('airpods');
  const isAndroid = brand.includes('samsung') || brand.includes('xiaomi') || brand.includes('oppo') || brand.includes('vivo') || brand.includes('realme') || model.includes('galaxy') || model.includes('redmi');
  const isLaptopOrPC = category.includes('laptop') || category.includes('pc') || category.includes('máy tính') || brand.includes('dell') || brand.includes('hp') || brand.includes('lenovo') || brand.includes('asus') || brand.includes('acer') || brand.includes('msi') || model.includes('laptop') || model.includes('thinkpad');
  const isScreenGlass = issue.includes('ép kính') || issue.includes('vỡ kính') || issue.includes('màn hình') || issue.includes('cảm ứng') || issue.includes('oled') || issue.includes('amoled') || issue.includes('sọc màn') || issue.includes('vỡ màn');

  const candidates = [];
  for (const tech of technicians) {
    const activeTasksCount = await RepairOrder.count({
      where: {
        technician_id: tech.id,
        status_id: { [Op.in]: [2, 3, 4, 5] },
      },
    });

    let specialtyTitle = 'Kỹ thuật viên đa năng';
    let skillScore = 75; // Điểm nền tảng
    const techName = (tech.full_name || '').toLowerCase();
    const techEmail = (tech.email || '').toLowerCase();

    if (techEmail.includes('kythuat1') || techName.includes('apple') || tech.id === 6 || tech.id === 2) {
      specialtyTitle = 'Chuyên viên Apple (iPhone, iPad, MacBook)';
      if (isApple) skillScore = 98;
    } else if (techEmail.includes('kythuat2') || techName.includes('android') || tech.id === 3) {
      specialtyTitle = 'Chuyên viên Android (Samsung, Xiaomi, Oppo)';
      if (isAndroid) skillScore = 98;
    } else if (techEmail.includes('kythuat3') || techName.includes('nam') || tech.id === 21 || tech.id === 4) {
      specialtyTitle = 'Chuyên viên Laptop & PC (Mainboard, Phần cứng)';
      if (isLaptopOrPC) skillScore = 98;
    } else if (techEmail.includes('kythuat4') || techName.includes('tuấn') || tech.id === 22 || tech.id === 5) {
      specialtyTitle = 'Chuyên viên Màn hình & Ép kính chân không';
      if (isScreenGlass) skillScore = 98;
    }

    // Điểm phạt tải việc: Mỗi ca đang phụ trách trừ 6 điểm
    const workloadPenalty = activeTasksCount * 6;
    const finalScore = Math.max(30, Math.min(100, skillScore - workloadPenalty));

    candidates.push({
      id: tech.id,
      full_name: tech.full_name,
      email: tech.email,
      phone: tech.phone,
      specialty: specialtyTitle,
      active_tasks: activeTasksCount,
      skill_match_score: skillScore,
      final_score: finalScore,
    });
  }

  candidates.sort((a, b) => b.final_score - a.final_score);
  const bestCandidate = candidates[0];

  return {
    bestCandidate,
    allCandidates: candidates,
    reason: `Hệ thống tự động phân công kỹ thuật viên ${bestCandidate.full_name} (${bestCandidate.specialty}) vì độ phù hợp chuyên môn đạt ${bestCandidate.skill_match_score}% và khối lượng công việc hiện chỉ có ${bestCandidate.active_tasks} ca đang xử lý.`,
  };
};

// ======================================================
// TẠO ĐƠN SỬA CHỮA (Tự động gán KTV phù hợp nếu chưa có)
// ======================================================
const createOrder = async (customerId, data) => {
  const { device_id, issue_description, appointment_date, priority, customer_note, estimated_cost } = data;

  // Kiểm tra mô tả lỗi hợp lệ
  if (issue_description && issue_description.trim()) {
    const issueVal = validateIssueDescription(issue_description);
    if (!issueVal.isValid) {
      const err = new Error(issueVal.message);
      err.statusCode = 400;
      throw err;
    }
  }

  // Kiểm tra tên model thiết bị hợp lệ nếu có tạo mới
  if (data.model_name && data.model_name.trim()) {
    const devVal = validateDeviceModel(data.model_name);
    if (!devVal.isValid) {
      const err = new Error(devVal.message);
      err.statusCode = 400;
      throw err;
    }
  }

  const finalCustomerId = (data.customer_id) ? Number(data.customer_id) : Number(customerId);

  let finalDeviceId = data.device_id ? Number(data.device_id) : null;
  if (!finalDeviceId) {
    if (data.model_name) {
      const newDevice = await CustomerDevice.create({
        user_id: finalCustomerId,
        category_id: data.category_id ? Number(data.category_id) : 1,
        brand_id: data.brand_id ? Number(data.brand_id) : 1,
        model_name: data.model_name,
        serial_number: data.serial_number || 'Chưa rõ',
        imei: data.imei || null,
        color: data.device_color || null,
        storage_capacity: data.device_capacity || null,
      });
      finalDeviceId = newDevice.id;
    } else {
      const existingDev = await CustomerDevice.findOne({ where: { user_id: finalCustomerId } });
      if (existingDev) {
        finalDeviceId = existingDev.id;
      } else {
        const err = new Error('Vui lòng cung cấp thông tin thiết bị (tên model, hãng, số serial)');
        err.statusCode = 400;
        throw err;
      }
    }
  } else {
    const device = await CustomerDevice.findByPk(finalDeviceId);
    if (!device) {
      const err = new Error('Thiết bị không tồn tại');
      err.statusCode = 400;
      throw err;
    }
  }

  // Kiểm tra thiết bị đã có đơn sửa chữa đang hoạt động (chưa hoàn thành / chưa hủy) hay chưa
  const existingActiveOrder = await RepairOrder.findOne({
    where: {
      device_id: finalDeviceId,
      status_id: { [Op.notIn]: [7, 8] },
    },
    include: [
      { model: OrderStatus, as: 'status' },
      { model: CustomerDevice, as: 'device' },
    ],
    order: [['id', 'DESC']],
  });

  if (existingActiveOrder) {
    const devName = existingActiveOrder.device?.model_name || data.model_name || 'Thiết bị này';
    const err = new Error(
      `Thiết bị "${devName}" đang có đơn sửa chữa #${existingActiveOrder.order_code} (Trạng thái: ${existingActiveOrder.status?.status_name || 'Đang xử lý'}). Vui lòng không tạo thêm đơn trùng lặp!`
    );
    err.statusCode = 409;
    throw err;
  }

  // Lấy thông tin thiết bị để AI tự động phân công kỹ thuật viên
  const targetDevice = await CustomerDevice.findByPk(finalDeviceId, {
    include: [
      { model: DeviceCategory, as: 'category' },
      { model: DeviceBrand,    as: 'brand' },
    ],
  });

  const brandName = targetDevice?.brand?.brand_name || '';
  const categoryName = targetDevice?.category?.category_name || '';
  const modelName = targetDevice?.model_name || data.model_name || 'Thiết bị';

  let assignedTechId = data.technician_id ? Number(data.technician_id) : null;
  let autoAssignResult = null;

  if (!assignedTechId) {
    autoAssignResult = await findBestTechnicianCandidate({
      brandName,
      categoryName,
      modelName,
      issueDescription: issue_description || '',
    });
    if (autoAssignResult?.bestCandidate) {
      assignedTechId = autoAssignResult.bestCandidate.id;
    }
  }

  // Lấy trạng thái đầu tiên: Nếu đã có KTV phân công thì chuyển sang 2 (Đã tiếp nhận), nếu chưa thì 1 (Chờ xác nhận)
  const pendingStatus = await OrderStatus.findOne({ where: { id: 1 } });
  const finalStatusId = assignedTechId ? 2 : (pendingStatus ? pendingStatus.id : 1);

  const order_code = generateOrderCode();

  const transaction = await sequelize.transaction();
  try {
    const initialCondition = typeof data.initial_condition_checklist === 'object'
      ? JSON.stringify(data.initial_condition_checklist)
      : (data.initial_condition_checklist || null);

    const order = await RepairOrder.create({
      order_code,
      customer_id:                 finalCustomerId,
      technician_id:               assignedTechId,
      device_id:                   finalDeviceId,
      status_id:                   finalStatusId,
      issue_description,
      total_cost:                  data.total_cost || estimated_cost || 0,
      expected_completion:         appointment_date || null,
      passcode:                    data.passcode || null,
      initial_condition_checklist: initialCondition,
      deposit_amount:              data.deposit_amount || 0,
      payment_method:              data.payment_method || 'cash',
      payment_status:              data.payment_status || (data.deposit_amount > 0 ? 'partially_paid' : 'unpaid'),
      customer_sim_card:           data.customer_sim_card ? true : false,
      customer_memory_card:        data.customer_memory_card ? true : false,
      internal_tech_notes:         [
        data.internal_tech_notes,
        autoAssignResult ? `[AI Tự Động Phân KTV] ${autoAssignResult.bestCandidate.full_name} (${autoAssignResult.bestCandidate.specialty})` : null,
      ].filter(Boolean).join(' | ') || null,
      warranty_period_months:      data.warranty_period_months || 6,
      warranty_expiry_date:        data.warranty_expiry_date || null,
      imei:                        data.imei || null,
      device_color:                data.device_color || null,
      device_capacity:             data.device_capacity || null,
      battery_health:              data.battery_health || null,
      power_status:                data.power_status || 'on',
      included_accessories:        data.included_accessories || null,
      customer_backup_consent:     data.customer_backup_consent !== undefined ? Boolean(data.customer_backup_consent) : true,
      is_urgent:                   Boolean(data.is_urgent),
      technician_diagnosis:        data.technician_diagnosis || null,
      repair_method:               data.repair_method || null,
      estimated_duration_minutes:  data.estimated_duration_minutes || 60,
      labor_cost:                  data.labor_cost || 0,
      parts_cost:                  data.parts_cost || 0,
      discount_amount:             data.discount_amount || 0,
      vat_tax_percent:             data.vat_tax_percent || 0,
      vat_company_name:            data.vat_company_name || null,
      vat_tax_code:                data.vat_tax_code || null,
      vat_company_address:         data.vat_company_address || null,
      warranty_seal_code:          data.warranty_seal_code || null,
      handover_receiver_name:      data.handover_receiver_name || null,
      handover_datetime:           data.handover_datetime || null,
      after_repair_advice:         data.after_repair_advice || null,
    }, { transaction });

    // Ghi lịch sử trạng thái ban đầu
    await OrderStatusHistory.create({
      order_id:   order.id,
      status_id:  1,
      updated_by: customerId,
      note:       finalCustomerId !== customerId ? 'Tiếp nhận máy sửa chữa tại quầy' : 'Khách hàng tạo đơn đặt lịch sửa chữa',
    }, { transaction });

    // Nếu đã tự động gán KTV, ghi tiếp bước lịch sử đã phân công
    if (assignedTechId) {
      const techNote = autoAssignResult
        ? `Hệ thống tự động phân công kỹ thuật viên: ${autoAssignResult.bestCandidate.full_name} (${autoAssignResult.bestCandidate.specialty})`
        : 'Đã phân công kỹ thuật viên xử lý';

      await OrderStatusHistory.create({
        order_id:   order.id,
        status_id:  2,
        updated_by: customerId,
        note:       techNote,
      }, { transaction });
    }

    await transaction.commit();
    const createdOrder = await getOrderById(order.id);

    // Phát thông báo realtime tới Admin, KTV và Khách hàng
    try {
      const customerName = createdOrder?.customer?.full_name || 'Khách hàng';
      const devName = createdOrder?.device?.model_name || modelName || 'Thiết bị';

      await notifService.createNotification({
        role: 'admin',
        title: `Đơn sửa chữa mới #${order_code}${assignedTechId ? ' (Đã tự động phân KTV)' : ''}`,
        message: `Khách hàng ${customerName} vừa tạo yêu cầu sửa máy ${devName}${autoAssignResult ? ` - Phân công KTV ${autoAssignResult.bestCandidate.full_name}` : ''}`,
        type: 'order_created',
        orderId: order.id,
        link: '/admin/orders',
      });

      if (assignedTechId) {
        await notifService.createNotification({
          userId: assignedTechId,
          role: 'technician',
          title: `Có đơn sửa chữa mới được phân công #${order_code}`,
          message: `Hệ thống đã tự động phân công bạn phụ trách đơn sửa thiết bị ${devName} của khách ${customerName}`,
          type: 'order_assigned',
          orderId: order.id,
          link: '/tech/tasks',
        });

        await notifService.createNotification({
          userId: finalCustomerId,
          role: 'customer',
          title: `Đơn sửa chữa #${order_code} đã có kỹ thuật viên tiếp nhận`,
          message: autoAssignResult
            ? `Kỹ thuật viên ${autoAssignResult.bestCandidate.full_name} (${autoAssignResult.bestCandidate.specialty}) đã được tự động phân công tiếp nhận thiết bị của bạn.`
            : 'Đơn của bạn đã được phân công kỹ thuật viên xử lý.',
          type: 'order_assigned',
          orderId: order.id,
          link: '/customer/orders',
        });
      } else {
        await notifService.createNotification({
          role: 'technician',
          title: `Có đơn sửa chữa mới #${order_code}`,
          message: `Thiết bị ${devName} cần tiếp nhận kiểm tra`,
          type: 'order_created',
          orderId: order.id,
          link: '/tech/tasks',
        });
      }
    } catch (notifErr) {
      console.warn('⚠️ Lỗi phát thông báo tạo đơn:', notifErr.message);
    }

    if (createdOrder) {
      const orderJson = createdOrder.toJSON ? createdOrder.toJSON() : { ...createdOrder };
      if (orderJson.technician && autoAssignResult?.bestCandidate?.specialty) {
        orderJson.technician.specialty = autoAssignResult.bestCandidate.specialty;
      }
      if (autoAssignResult?.bestCandidate) {
        orderJson.assigned_technician = autoAssignResult.bestCandidate;
      }
      return orderJson;
    }

    return createdOrder;
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
};

// ======================================================
// LẤY DANH SÁCH ĐƠN HÀNG
// ======================================================
const getOrders = async (query, currentUser) => {
  const { page, limit, offset } = getPagination(query);
  const {
    status_id, customer_id, technician_id,
    from_date, to_date, keyword,
    sort_by = 'created_at', sort_order = 'DESC',
  } = query;

  const where = {};

  // RBAC: Customer chỉ thấy đơn của mình
  const roleName = currentUser.role ? currentUser.role.role_name : null;
  if (roleName === 'Customer') {
    where.customer_id = currentUser.id;
  } else {
    if (customer_id)   where.customer_id   = customer_id;
    if (technician_id) where.technician_id = technician_id;
  }

  if (status_id) where.status_id = status_id;

  if (from_date || to_date) {
    where.created_at = {};
    if (from_date) where.created_at[Op.gte] = new Date(from_date);
    if (to_date)   where.created_at[Op.lte] = new Date(new Date(to_date).setHours(23, 59, 59, 999));
  }

  if (keyword) {
    where[Op.or] = [
      { order_code:        { [Op.like]: `%${keyword}%` } },
      { issue_description: { [Op.like]: `%${keyword}%` } },
    ];
  }

  const { count, rows } = await RepairOrder.findAndCountAll({
    where,
    limit,
    offset,
    include: ORDER_INCLUDES,
    order: [[sort_by, sort_order.toUpperCase()]],
    distinct: true,
  });

  return {
    orders:     rows,
    pagination: buildPaginationMeta(count, page, limit),
  };
};

// ======================================================
// XEM CHI TIẾT ĐƠN
// ======================================================
const getOrderById = async (id, currentUser = null) => {
  const order = await RepairOrder.findByPk(id, {
    include: ORDER_DETAIL_INCLUDES,
    order: [
      [{ model: OrderStatusHistory, as: 'statusHistory' }, 'created_at', 'ASC'],
    ],
  });

  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }

  if (currentUser) {
    const roleName = currentUser.role ? currentUser.role.role_name : null;
    if (roleName === 'Customer' && order.customer_id !== currentUser.id) {
      const err = new Error('Bạn không có quyền xem đơn hàng này');
      err.statusCode = 403;
      throw err;
    }
  }

  return order;
};

const getOrderByCode = async (orderCode) => {
  return RepairOrder.findOne({
    where: { order_code: orderCode },
    include: ORDER_DETAIL_INCLUDES,
  });
};

// ======================================================
// CẬP NHẬT TRẠNG THÁI
// ======================================================
const updateOrderStatus = async (orderId, data, changedByUserId) => {
  const { status_id, note, technician_id, diagnosis_notes, customerMessage } = data;

  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }

  const newStatus = await OrderStatus.findByPk(status_id);
  if (!newStatus) {
    const err = new Error('Trạng thái không hợp lệ');
    err.statusCode = 400;
    throw err;
  }

  const transaction = await sequelize.transaction();
  try {
    const updateData = { status_id };
    if (technician_id) updateData.technician_id = technician_id;

    await order.update(updateData, { transaction });

    await OrderStatusHistory.create({
      order_id:   orderId,
      status_id,
      updated_by: changedByUserId,
      note:       note || `Chuyển sang trạng thái: ${newStatus.status_name}`,
    }, { transaction });

    await transaction.commit();
    const updatedOrder = await getOrderById(orderId);

    // Gửi thông báo realtime cập nhật trạng thái
    try {
      if (updatedOrder?.customer_id) {
        const notifTitle = status_id === 7
          ? `Đã bàn giao thiết bị - Đơn #${updatedOrder.order_code}`
          : `Cập nhật đơn hàng #${updatedOrder.order_code}`;
        await notifService.createNotification({
          userId: updatedOrder.customer_id,
          role: 'customer',
          title: notifTitle,
          message: customerMessage || `Đơn hàng của bạn đã chuyển sang trạng thái: "${newStatus.status_name}".`,
          type: 'status_changed',
          orderId: orderId,
          link: '/customer/orders',
        });
      }

      if (updatedOrder?.technician_id && updatedOrder.technician_id !== changedByUserId) {
        await notifService.createNotification({
          userId: updatedOrder.technician_id,
          role: 'technician',
          title: `Đơn hàng #${updatedOrder.order_code} đổi trạng thái`,
          message: `Trạng thái mới: "${newStatus.status_name}" (${note || ''})`,
          type: 'status_changed',
          orderId: orderId,
          link: '/tech/tasks',
        });
      }
    } catch (notifErr) {
      console.warn('⚠️ Lỗi phát thông báo đổi trạng thái:', notifErr.message);
    }

    return updatedOrder;
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
};

// ======================================================
// THÊM DỊCH VỤ VÀ LINH KIỆN VÀO ĐƠN
// ======================================================
const addOrderItems = async (orderId, data) => {
  const { services = [], spare_parts = [] } = data;

  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }

  const transaction = await sequelize.transaction();
  try {
    // ---- Thêm dịch vụ ----
    for (const item of services) {
      const service = await Service.findByPk(item.service_id);
      if (!service) {
        throw Object.assign(new Error(`Dịch vụ ID ${item.service_id} không tồn tại`), { statusCode: 400 });
      }

      // Kiểm tra đã có chưa (composite PK)
      const existing = await OrderService.findOne({
        where: { order_id: orderId, service_id: item.service_id }, transaction,
      });

      if (!existing) {
        await OrderService.create({
          order_id:      orderId,
          service_id:    item.service_id,
          price_applied: parseFloat(service.base_price),
        }, { transaction });
      }
    }

    // ---- Thêm linh kiện ----
    for (const item of spare_parts) {
      const part = await SparePart.findByPk(item.spare_part_id);
      if (!part) {
        throw Object.assign(new Error(`Linh kiện ID ${item.spare_part_id} không tồn tại`), { statusCode: 400 });
      }

      if (part.stock_quantity < item.quantity) {
        throw Object.assign(
          new Error(`Linh kiện '${part.part_name}' không đủ tồn kho (còn ${part.stock_quantity})`),
          { statusCode: 400 }
        );
      }

      const existing = await OrderSparePart.findOne({
        where: { order_id: orderId, part_id: item.spare_part_id }, transaction,
      });

      if (!existing) {
        await OrderSparePart.create({
          order_id:      orderId,
          part_id:       item.spare_part_id,
          quantity:      item.quantity,
          price_applied: parseFloat(part.unit_price),
        }, { transaction });
        await part.update({ stock_quantity: part.stock_quantity - item.quantity }, { transaction });
      } else {
        const addQty = item.quantity;
        if (part.stock_quantity < addQty) {
          throw Object.assign(new Error(`Linh kiện '${part.part_name}' không đủ tồn kho`), { statusCode: 400 });
        }
        await existing.update({ quantity: existing.quantity + addQty }, { transaction });
        await part.update({ stock_quantity: part.stock_quantity - addQty }, { transaction });
      }
    }

    // ---- Tính lại total_cost, labor_cost, parts_cost ----
    const [serviceTotals] = await sequelize.query(
      'SELECT COALESCE(SUM(price_applied), 0) AS total FROM order_services WHERE order_id = ?',
      { replacements: [orderId], transaction }
    );
    const [partTotals] = await sequelize.query(
      'SELECT COALESCE(SUM(price_applied * quantity), 0) AS total FROM order_spare_parts WHERE order_id = ?',
      { replacements: [orderId], transaction }
    );

    const servicesCost = parseFloat(serviceTotals[0].total);
    const partsCost = parseFloat(partTotals[0].total);
    const totalCost = servicesCost + partsCost;

    await order.update({
      labor_cost: servicesCost,
      parts_cost: partsCost,
      total_cost: totalCost,
    }, { transaction });

    await transaction.commit();
    return getOrderById(orderId);
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
};

/**
 * Xóa dịch vụ khỏi đơn hàng & tính lại chi phí
 */
const removeOrderService = async (orderId, serviceId) => {
  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }

  const transaction = await sequelize.transaction();
  try {
    const existing = await OrderService.findOne({
      where: { order_id: orderId, service_id: serviceId },
      transaction,
    });
    if (!existing) {
      throw Object.assign(new Error('Dịch vụ không tồn tại trong đơn hàng'), { statusCode: 404 });
    }

    await existing.destroy({ transaction });

    // Tính lại chi phí
    const [serviceTotals] = await sequelize.query(
      'SELECT COALESCE(SUM(price_applied), 0) AS total FROM order_services WHERE order_id = ?',
      { replacements: [orderId], transaction }
    );
    const [partTotals] = await sequelize.query(
      'SELECT COALESCE(SUM(price_applied * quantity), 0) AS total FROM order_spare_parts WHERE order_id = ?',
      { replacements: [orderId], transaction }
    );

    const servicesCost = parseFloat(serviceTotals[0].total);
    const partsCost = parseFloat(partTotals[0].total);
    const totalCost = servicesCost + partsCost;

    await order.update({
      labor_cost: servicesCost,
      parts_cost: partsCost,
      total_cost: totalCost,
    }, { transaction });

    await transaction.commit();
    return getOrderById(orderId);
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
};

/**
 * Xóa linh kiện khỏi đơn hàng, hoàn trả tồn kho & tính lại chi phí
 */
const removeOrderSparePart = async (orderId, partId) => {
  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }

  const transaction = await sequelize.transaction();
  try {
    const existing = await OrderSparePart.findOne({
      where: { order_id: orderId, part_id: partId },
      transaction,
    });
    if (!existing) {
      throw Object.assign(new Error('Linh kiện không tồn tại trong đơn hàng'), { statusCode: 404 });
    }

    const returnQty = existing.quantity;

    // Hoàn trả tồn kho cho linh kiện
    const part = await SparePart.findByPk(partId, { transaction });
    if (part) {
      await part.update({ stock_quantity: part.stock_quantity + returnQty }, { transaction });
    }

    await existing.destroy({ transaction });

    // Tính lại chi phí
    const [serviceTotals] = await sequelize.query(
      'SELECT COALESCE(SUM(price_applied), 0) AS total FROM order_services WHERE order_id = ?',
      { replacements: [orderId], transaction }
    );
    const [partTotals] = await sequelize.query(
      'SELECT COALESCE(SUM(price_applied * quantity), 0) AS total FROM order_spare_parts WHERE order_id = ?',
      { replacements: [orderId], transaction }
    );

    const servicesCost = parseFloat(serviceTotals[0].total);
    const partsCost = parseFloat(partTotals[0].total);
    const totalCost = servicesCost + partsCost;

    await order.update({
      labor_cost: servicesCost,
      parts_cost: partsCost,
      total_cost: totalCost,
    }, { transaction });

    await transaction.commit();
    return getOrderById(orderId);
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
};

/**
 * Hủy đơn hàng
 */
const cancelOrder = async (orderId, userId, reason) => {
  const order = await RepairOrder.findByPk(orderId, {
    include: [{ model: OrderStatus, as: 'status' }],
  });

  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }

  // Chỉ hủy khi status_id là 1 hoặc 2 (chờ xác nhận / đã tiếp nhận)
  if (![1, 2].includes(order.status_id)) {
    const err = new Error('Không thể hủy đơn hàng ở trạng thái này');
    err.statusCode = 400;
    throw err;
  }

  // Tìm status_id của "Đã hủy" (id = 8)
  let cancelledStatus = await OrderStatus.findOne({
    where: { status_name: { [Op.like]: '%hủy%' } },
  });
  if (!cancelledStatus) {
    cancelledStatus = await OrderStatus.findByPk(8);
  }

  return updateOrderStatus(orderId, {
    status_id: cancelledStatus ? cancelledStatus.id : 8,
    note:      reason || 'Đơn hàng đã bị hủy',
  }, userId);
};

// ======================================================
// ADMIN: GAN KY THUAT VIEN VAO DON HANG
// ======================================================
const assignTechnician = async (orderId, technicianId, adminId) => {
  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }
  if ([6, 7, 8].includes(order.status_id)) {
    const err = new Error('Không thể phân công cho đơn đã hoàn thành, bàn giao hoặc đã hủy');
    err.statusCode = 400;
    throw err;
  }
  const technician = await User.findOne({ where: { id: technicianId, role_id: 2 } });
  if (!technician) {
    const err = new Error('Kỹ thuật viên không tồn tại hoặc không hợp lệ');
    err.statusCode = 400;
    throw err;
  }
  const transaction = await sequelize.transaction();
  try {
    const newStatusId = order.status_id === 1 ? 2 : order.status_id;
    await order.update({ technician_id: technicianId, status_id: newStatusId }, { transaction });
    await OrderStatusHistory.create({
      order_id:   orderId,
      status_id:  newStatusId,
      updated_by: adminId,
      note:       `Đã phân công kỹ thuật viên: ${technician.full_name}`,
    }, { transaction });
    await transaction.commit();
    const assignedOrder = await getOrderById(orderId);

    // Gửi thông báo realtime đến KTV và Khách hàng
    try {
      await notifService.createNotification({
        userId: technicianId,
        role: 'technician',
        title: `Phân công đơn hàng #${order.order_code}`,
        message: `Quản trị viên đã chỉ định bạn phụ trách đơn sửa chữa thiết bị ${assignedOrder?.device?.device_name || ''}`,
        type: 'order_assigned',
        orderId: orderId,
        link: '/tech/tasks',
      });

      if (assignedOrder?.customer_id) {
        await notifService.createNotification({
          userId: assignedOrder.customer_id,
          role: 'customer',
          title: `Đơn hàng #${order.order_code} đã có kỹ thuật viên tiếp nhận`,
          message: `Kỹ thuật viên ${technician.full_name} đã được phân công phụ trách máy của bạn.`,
          type: 'order_assigned',
          orderId: orderId,
          link: '/customer/orders',
        });
      }
    } catch (notifErr) {
      console.warn('⚠️ Lỗi phát thông báo phân công KTV:', notifErr.message);
    }

    return assignedOrder;
  } catch (e) { await transaction.rollback(); throw e; }
};

// ======================================================
// KY THUAT VIEN: TIEP NHAN THIET BI
// ======================================================
const receiveDevice = async (orderId, technicianId, note) => {
  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }
  if (order.technician_id && order.technician_id !== technicianId) {
    const err = new Error('Bạn không được phân công cho đơn hàng này');
    err.statusCode = 403;
    throw err;
  }
  if (![1, 2, 3].includes(order.status_id)) {
    const err = new Error('Đơn hàng không ở trạng thái có thể tiếp nhận');
    err.statusCode = 400;
    throw err;
  }
  // Chuyển sang "Đã tiếp nhận" (2) hoặc "Đang kiểm tra" (3)
  const targetStatusId = order.status_id === 1 ? 2 : 3;
  return updateOrderStatus(orderId, {
    status_id:     targetStatusId,
    technician_id: technicianId,
    note:          note || (targetStatusId === 2 ? 'Đã tiếp nhận thiết bị' : 'Bắt đầu kiểm tra chẩn đoán'),
  }, technicianId);
};

// ======================================================
// KY THUAT VIEN: CAP NHAT CHI PHI & THOI GIAN
// ======================================================
const updateCostAndTime = async (orderId, data, updaterId) => {
  const { total_cost, expected_completion, note } = data;
  const order = await RepairOrder.findByPk(orderId);
  if (!order) {
    const err = new Error('Không tìm thấy đơn sửa chữa');
    err.statusCode = 404;
    throw err;
  }
  if ([7, 8].includes(order.status_id)) {
    const err = new Error('Không thể cập nhật đơn đã bàn giao hoặc đã hủy');
    err.statusCode = 400;
    throw err;
  }
  const updateData = {};
  if (total_cost !== undefined)          updateData.total_cost          = parseFloat(total_cost);
  if (expected_completion !== undefined) updateData.expected_completion = expected_completion;
  if (data.passcode !== undefined)       updateData.passcode            = data.passcode;
  if (data.internal_tech_notes !== undefined) updateData.internal_tech_notes = data.internal_tech_notes;
  if (data.handover_notes !== undefined)      updateData.handover_notes      = data.handover_notes;
  if (data.payment_status !== undefined)      updateData.payment_status      = data.payment_status;
  if (data.payment_method !== undefined)      updateData.payment_method      = data.payment_method;
  if (data.deposit_amount !== undefined)      updateData.deposit_amount      = parseFloat(data.deposit_amount);
  if (data.warranty_period_months !== undefined) updateData.warranty_period_months = parseInt(data.warranty_period_months);
  if (data.warranty_expiry_date !== undefined)   updateData.warranty_expiry_date   = data.warranty_expiry_date;
  if (data.customer_sim_card !== undefined)      updateData.customer_sim_card      = Boolean(data.customer_sim_card);
  if (data.customer_memory_card !== undefined)   updateData.customer_memory_card   = Boolean(data.customer_memory_card);
  if (data.imei !== undefined)                   updateData.imei                   = data.imei;
  if (data.device_color !== undefined)           updateData.device_color           = data.device_color;
  if (data.device_capacity !== undefined)        updateData.device_capacity        = data.device_capacity;
  if (data.battery_health !== undefined)         updateData.battery_health         = data.battery_health;
  if (data.power_status !== undefined)           updateData.power_status           = data.power_status;
  if (data.included_accessories !== undefined)   updateData.included_accessories   = data.included_accessories;
  if (data.customer_backup_consent !== undefined) updateData.customer_backup_consent = Boolean(data.customer_backup_consent);
  if (data.is_urgent !== undefined)              updateData.is_urgent              = Boolean(data.is_urgent);
  if (data.technician_diagnosis !== undefined)   updateData.technician_diagnosis   = data.technician_diagnosis;
  if (data.repair_method !== undefined)          updateData.repair_method          = data.repair_method;
  if (data.estimated_duration_minutes !== undefined) updateData.estimated_duration_minutes = parseInt(data.estimated_duration_minutes);
  if (data.labor_cost !== undefined)             updateData.labor_cost             = parseFloat(data.labor_cost);
  if (data.parts_cost !== undefined)             updateData.parts_cost             = parseFloat(data.parts_cost);
  if (data.discount_amount !== undefined)        updateData.discount_amount        = parseFloat(data.discount_amount);
  if (data.vat_tax_percent !== undefined)        updateData.vat_tax_percent        = parseInt(data.vat_tax_percent);
  if (data.vat_company_name !== undefined)       updateData.vat_company_name       = data.vat_company_name;
  if (data.vat_tax_code !== undefined)           updateData.vat_tax_code           = data.vat_tax_code;
  if (data.vat_company_address !== undefined)    updateData.vat_company_address    = data.vat_company_address;
  if (data.warranty_seal_code !== undefined)     updateData.warranty_seal_code     = data.warranty_seal_code;
  if (data.handover_receiver_name !== undefined) updateData.handover_receiver_name = data.handover_receiver_name;
  if (data.handover_datetime !== undefined)      updateData.handover_datetime      = data.handover_datetime;
  if (data.after_repair_advice !== undefined)    updateData.after_repair_advice    = data.after_repair_advice;

  if (data.initial_condition_checklist !== undefined) {
    updateData.initial_condition_checklist = typeof data.initial_condition_checklist === 'object'
      ? JSON.stringify(data.initial_condition_checklist)
      : data.initial_condition_checklist;
  }
  if (data.qc_checklist !== undefined) {
    updateData.qc_checklist = typeof data.qc_checklist === 'object'
      ? JSON.stringify(data.qc_checklist)
      : data.qc_checklist;
  }
  const transaction = await sequelize.transaction();
  try {
    await order.update(updateData, { transaction });
    if (note || total_cost !== undefined) {
      await OrderStatusHistory.create({
        order_id:   orderId,
        status_id:  order.status_id,
        updated_by: updaterId,
        note:       note || `Cập nhật chi phí: ${Number(total_cost).toLocaleString('vi-VN')} VNĐ`,
      }, { transaction });
    }
    await transaction.commit();
    return getOrderById(orderId);
  } catch (e) { await transaction.rollback(); throw e; }
};

// ======================================================
// KY THUAT VIEN: XEM DON DUOC GIAO
// ======================================================
const getMyTasks = async (query, technicianId, userRole = null) => {
  const { page, limit, offset } = getPagination(query);
  const { status_id, keyword, sort_by = 'created_at', sort_order = 'DESC' } = query;
  const where = {};
  if (userRole === 'Admin') {
    if (query.technician_id) where.technician_id = query.technician_id;
  } else {
    where.technician_id = technicianId;
  }
  if (status_id) where.status_id = status_id;
  if (keyword) {
    where[Op.or] = [
      { order_code:        { [Op.like]: `%${keyword}%` } },
      { issue_description: { [Op.like]: `%${keyword}%` } },
    ];
  }
  const { count, rows } = await RepairOrder.findAndCountAll({
    where, limit, offset,
    include: ORDER_INCLUDES,
    order: [[sort_by, sort_order.toUpperCase()]],
    distinct: true,
  });
  return { orders: rows, pagination: buildPaginationMeta(count, page, limit) };
};

// ======================================================
// CUSTOMER: LICH SU SUA CHUA
// ======================================================
const getOrderHistory = async (customerId, query) => {
  const { Op: OpLocal, fn, col } = require('sequelize');
  const { page, limit, offset } = getPagination(query);
  const { status_id, keyword, from_date, to_date } = query;
  const where = { customer_id: customerId };
  if (status_id) where.status_id = status_id;
  if (from_date || to_date) {
    where.created_at = {};
    if (from_date) where.created_at[Op.gte] = new Date(from_date);
    if (to_date)   where.created_at[Op.lte] = new Date(new Date(to_date).setHours(23, 59, 59, 999));
  }
  if (keyword) {
    where[Op.or] = [
      { order_code:        { [Op.like]: `%${keyword}%` } },
      { issue_description: { [Op.like]: `%${keyword}%` } },
    ];
  }
  const { count, rows } = await RepairOrder.findAndCountAll({
    where, limit, offset,
    include: [
      ...ORDER_INCLUDES,
      {
        model: OrderService, as: 'orderServices',
        include: [{ model: Service, as: 'service', attributes: ['id', 'service_name', 'base_price'] }],
      },
      {
        model: OrderSparePart, as: 'orderSpareParts',
        include: [{ model: SparePart, as: 'sparePart', attributes: ['id', 'part_name', 'unit_price'] }],
      },
      { model: Review, as: 'review' },
      { model: OrderAttachment, as: 'attachments' },
    ],
    order: [['created_at', 'DESC']],
    distinct: true,
  });
  const totalSpent = await RepairOrder.findOne({
    where: { customer_id: customerId, status_id: { [Op.in]: [6, 7] } },
    attributes: [[fn('COALESCE', fn('SUM', col('total_cost')), 0), 'total']],
    raw: true,
  });
  return {
    orders:     rows,
    stats: {
      total_orders: count,
      total_spent:  parseFloat(totalSpent?.total || 0),
    },
    pagination: buildPaginationMeta(count, page, limit),
  };
};

// ======================================================
// TRA CỨU LỊCH SỬ BẢO HÀNH & SỬA CHỮA THIẾT BỊ (THEO SERIAL/IMEI/SĐT/KEYWORD)
// ======================================================
const getDeviceWarrantyHistory = async (query = {}) => {
  const { serial_number, phone, keyword } = query;
  const where = {};

  if (serial_number) {
    const devs = await CustomerDevice.findAll({
      where: { serial_number: { [Op.like]: `%${serial_number}%` } },
      attributes: ['id'],
    });
    const dIds = devs.map(d => d.id);
    where[Op.or] = [
      ...(dIds.length > 0 ? [{ device_id: { [Op.in]: dIds } }] : []),
      { order_code: { [Op.like]: `%${serial_number}%` } },
    ];
  }

  if (phone) {
    const custs = await User.findAll({
      where: { phone: { [Op.like]: `%${phone}%` } },
      attributes: ['id'],
    });
    const cIds = custs.map(c => c.id);
    where.customer_id = { [Op.in]: cIds };
  }

  if (keyword) {
    const [matchingCusts, matchingDevs] = await Promise.all([
      User.findAll({
        where: {
          [Op.or]: [
            { full_name: { [Op.like]: `%${keyword}%` } },
            { phone:     { [Op.like]: `%${keyword}%` } },
          ],
        },
        attributes: ['id'],
      }),
      CustomerDevice.findAll({
        where: {
          [Op.or]: [
            { model_name:    { [Op.like]: `%${keyword}%` } },
            { serial_number: { [Op.like]: `%${keyword}%` } },
            { imei:          { [Op.like]: `%${keyword}%` } },
          ],
        },
        attributes: ['id'],
      }),
    ]);

    const custIds = matchingCusts.map(c => c.id);
    const devIds = matchingDevs.map(d => d.id);

    where[Op.or] = [
      { order_code:        { [Op.like]: `%${keyword}%` } },
      { issue_description: { [Op.like]: `%${keyword}%` } },
      { imei:              { [Op.like]: `%${keyword}%` } },
      ...(custIds.length > 0 ? [{ customer_id: { [Op.in]: custIds } }] : []),
      ...(devIds.length > 0 ? [{ device_id: { [Op.in]: devIds } }] : []),
    ];
  }

  const rows = await RepairOrder.findAll({
    where,
    include: [
      {
        model: User, as: 'customer',
        attributes: ['id', 'full_name', 'email', 'phone'],
      },
      {
        model: User, as: 'technician',
        attributes: ['id', 'full_name', 'email', 'phone'],
      },
      {
        model: CustomerDevice, as: 'device',
        include: [
          { model: DeviceCategory, as: 'category', attributes: ['id', 'category_name'] },
          { model: DeviceBrand,    as: 'brand',    attributes: ['id', 'brand_name'] },
        ],
      },
      { model: OrderStatus, as: 'status', attributes: ['id', 'status_name'] },
      {
        model: OrderService, as: 'orderServices',
        include: [{ model: Service, as: 'service', attributes: ['id', 'service_name', 'base_price'] }],
      },
      {
        model: OrderSparePart, as: 'orderSpareParts',
        include: [{ model: SparePart, as: 'sparePart', attributes: ['id', 'part_name', 'unit_price'] }],
      },
      { model: Review, as: 'review' },
    ],
    order: [['created_at', 'DESC']],
    limit: 50,
  });

  return rows;
};

// ======================================================
// KỸ THUẬT VIÊN: BÁO CÁO NĂNG SUẤT & THU NHẬP CÁ NHÂN
// ======================================================
const getTechnicianPerformance = async (technicianId) => {
  const { fn, col } = require('sequelize');

  // Completed: status_id 6 ('Hoàn thành'), 7 ('Đã bàn giao')
  const completedOrders = await RepairOrder.count({
    where: { technician_id: technicianId, status_id: { [Op.in]: [6, 7] } },
  });

  // In progress: status_id 2 ('Đã tiếp nhận'), 3 ('Đang kiểm tra'), 4 ('Chờ linh kiện'), 5 ('Đang sửa chữa')
  const inProgressOrders = await RepairOrder.count({
    where: { technician_id: technicianId, status_id: { [Op.in]: [2, 3, 4, 5] } },
  });

  const revenueStat = await RepairOrder.findOne({
    where: { technician_id: technicianId, status_id: { [Op.in]: [6, 7] } },
    attributes: [
      [fn('COALESCE', fn('SUM', col('total_cost')), 0), 'total_revenue'],
    ],
    raw: true,
  });

  const recentCompleted = await RepairOrder.findAll({
    where: { technician_id: technicianId, status_id: { [Op.in]: [6, 7] } },
    include: ORDER_INCLUDES,
    order: [['updated_at', 'DESC']],
    limit: 15,
  });

  const reviews = await Review.findAll({
    include: [
      {
        model: RepairOrder, as: 'order',
        where: { technician_id: technicianId },
        attributes: ['id', 'order_code', 'total_cost'],
      },
      {
        model: User, as: 'customer',
        attributes: ['id', 'full_name', 'email'],
      },
    ],
    order: [['created_at', 'DESC']],
    limit: 20,
  });

  const avgRating = reviews.length > 0
    ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
    : '5.0';

  return {
    completed_orders:   completedOrders,
    in_progress_orders: inProgressOrders,
    total_revenue:      parseFloat(revenueStat?.total_revenue || 0),
    average_rating:     parseFloat(avgRating),
    total_reviews:      reviews.length,
    recent_completed:   recentCompleted,
    reviews,
  };
};

// ======================================================
// PUBLIC BOOKING (Khách hàng vãng lai / ngoài web đặt lịch)
// ======================================================
const publicBooking = async (data) => {
  const {
    full_name, phone, email, address,
    model_name, category_id, brand_id,
    issue_description, customer_note,
    appointment_date, appointment_slot,
    service_ids = [], receive_method = 'at_store',
    is_urgent = false,
  } = data;

  if (!full_name || !phone) {
    const err = new Error('Vui lòng cung cấp họ tên và số điện thoại liên hệ');
    err.statusCode = 400;
    throw err;
  }

  // 1. Validate Số điện thoại nghiêm ngặt (Chặn số không hợp lệ, đầu số không tồn tại, số spam / dummy)
  const phoneValidation = validateVietnamesePhone(phone);
  if (!phoneValidation.isValid) {
    const err = new Error(phoneValidation.message);
    err.statusCode = 400;
    throw err;
  }
  const cleanPhone = phoneValidation.cleanPhone;

  // 2. Validate Họ và tên khách hàng (Chặn tên troll, spam, phụ âm ngẫu nhiên)
  const nameValidation = validateCustomerName(full_name);
  if (!nameValidation.isValid) {
    const err = new Error(nameValidation.message);
    err.statusCode = 400;
    throw err;
  }
  const cleanFullName = nameValidation.cleanName;

  // 3. Validate Tên dòng máy (Chặn thiết bị ảo, xe cộ, đồ gia dụng, ký tự rác)
  if (model_name && model_name.trim()) {
    const devValidation = validateDeviceModel(model_name);
    if (!devValidation.isValid) {
      const err = new Error(devValidation.message);
      err.statusCode = 400;
      throw err;
    }
  }

  // 4. Validate Mô tả tình trạng lỗi (Chặn câu rác 'không có lỗi', 'đặt cho vui', 'linh tinh'...)
  if (issue_description && issue_description.trim()) {
    const issueValidation = validateIssueDescription(issue_description);
    if (!issueValidation.isValid) {
      const err = new Error(issueValidation.message);
      err.statusCode = 400;
      throw err;
    }
  }

  // 1. Tìm hoặc tạo tài khoản khách hàng
  let customer = await User.findOne({ where: { phone: cleanPhone } });
  if (!customer) {
    // Tạo email mặc định nếu không nhập
    const cleanDigits = cleanPhone.replace(/[^0-9]/g, '');
    const generatedEmail = email && email.trim() ? email.trim().toLowerCase() : `khach.${cleanDigits || Date.now()}@repairsystem.vn`;

    // Kiểm tra trùng email ngẫu nhiên
    const emailExists = await User.findOne({ where: { email: generatedEmail } });
    const finalEmail = emailExists ? `khach.${cleanDigits || Date.now()}_${Math.floor(Math.random()*1000)}@repairsystem.vn` : generatedEmail;

    customer = await User.create({
      full_name: cleanFullName,
      phone: cleanPhone,
      email: finalEmail,
      password_hash: 'Khach@123',
      role_id: 3, // Customer
      address: address ? address.trim() : null,
    });
  } else {
    // Cập nhật thông tin nếu có mới
    const updateFields = {};
    if (address && !customer.address) updateFields.address = address.trim();
    if (email && (!customer.email || customer.email.includes('@repairsystem.vn'))) updateFields.email = email.trim().toLowerCase();
    if (Object.keys(updateFields).length > 0) {
      await customer.update(updateFields);
    }
  }

  // 2. Kiểm tra nếu số điện thoại này đã có đơn đặt lịch đang hoạt động cho cùng thiết bị
  const finalModelName = model_name ? model_name.trim() : 'Thiết bị cần kiểm tra';
  const activeOrdersForPhone = await RepairOrder.findAll({
    where: {
      status_id: { [Op.notIn]: [7, 8] },
    },
    include: [
      {
        model: User,
        as: 'customer',
        where: { phone: cleanPhone },
      },
      {
        model: CustomerDevice,
        as: 'device',
      },
      {
        model: OrderStatus,
        as: 'status',
      },
      {
        model: User,
        as: 'technician',
        attributes: ['id', 'full_name', 'phone'],
      },
    ],
    order: [['id', 'DESC']],
  });

  if (activeOrdersForPhone && activeOrdersForPhone.length > 0) {
    for (const actOrder of activeOrdersForPhone) {
      const existingModel = actOrder.device?.model_name || '';
      if (!model_name || isSameDevice(finalModelName, existingModel)) {
        const err = new Error(
          `Thiết bị "${existingModel || finalModelName}" đã được đặt lịch sửa chữa bởi số điện thoại ${cleanPhone} với mã đơn #${actOrder.order_code} (Trạng thái: ${actOrder.status?.status_name || 'Đang xử lý'}). Quý khách vui lòng không tạo đơn trùng lặp!`
        );
        err.statusCode = 409;
        err.details = {
          order_code: actOrder.order_code,
          status_name: actOrder.status?.status_name,
          technician_name: actOrder.technician?.full_name,
          expected_completion: actOrder.expected_completion,
        };
        throw err;
      }
    }
  }

  // 3. Tạo thiết bị cho khách hàng
  const newDevice = await CustomerDevice.create({
    user_id: customer.id,
    category_id: category_id ? Number(category_id) : 1,
    brand_id: brand_id ? Number(brand_id) : 1,
    model_name: finalModelName,
    serial_number: 'Đang tiếp nhận',
    color: data.device_color || null,
  });

  // Lấy tên hãng và danh mục thiết bị để AI phân công KTV phù hợp
  const brand = await DeviceBrand.findByPk(newDevice.brand_id);
  const category = await DeviceCategory.findByPk(newDevice.category_id);
  const brandName = brand ? brand.brand_name : '';
  const categoryName = category ? category.category_name : '';

  // AI Tự động phân công kỹ thuật viên phù hợp nhất
  const autoDispatch = await findBestTechnicianCandidate({
    brandName,
    categoryName,
    modelName: finalModelName,
    issueDescription: issue_description || '',
  });

  const assignedTech = autoDispatch?.bestCandidate || null;
  const assignedTechId = assignedTech?.id || null;

  // 3. Chuẩn bị thông tin đơn hàng
  const order_code = generateOrderCode();
  const pendingStatus = await OrderStatus.findOne({ where: { id: 1 } });
  // Nếu đã phân công được KTV thì trạng thái chuyển thành 2 (Đã tiếp nhận)
  const statusId = assignedTechId ? 2 : (pendingStatus ? pendingStatus.id : 1);

  let totalCost = 0;
  const servicesToAdd = [];
  if (Array.isArray(service_ids) && service_ids.length > 0) {
    for (const sid of service_ids) {
      const srv = await Service.findByPk(Number(sid));
      if (srv) {
        servicesToAdd.push(srv);
        totalCost += parseFloat(srv.base_price || 0);
      }
    }
  }

  const receiveMethodText = receive_method === 'home_pickup'
    ? `[Hình thức: Giao nhận / Sửa tại nhà] Địa chỉ: ${address || 'Theo SĐT'}`
    : '[Hình thức: Khách mang máy đến chi nhánh]';

  const fullNote = [
    receiveMethodText,
    appointment_slot ? `Khung giờ hẹn: ${appointment_slot}` : null,
    customer_note ? `Ghi chú thêm: ${customer_note}` : null,
    assignedTech ? `[AI Tự Động Phân KTV] ${assignedTech.full_name} (${assignedTech.specialty})` : null,
  ].filter(Boolean).join(' | ');

  const transaction = await sequelize.transaction();
  try {
    const order = await RepairOrder.create({
      order_code,
      customer_id: customer.id,
      technician_id: assignedTechId,
      device_id: newDevice.id,
      status_id: statusId,
      issue_description: issue_description || 'Khách yêu cầu kiểm tra toàn diện và tư vấn sửa chữa',
      total_cost: totalCost,
      expected_completion: appointment_date || null,
      internal_tech_notes: fullNote,
      is_urgent: Boolean(is_urgent),
      customer_backup_consent: true,
      warranty_period_months: 6,
    }, { transaction });

    // Gán dịch vụ nếu có
    for (const srv of servicesToAdd) {
      await OrderService.create({
        order_id: order.id,
        service_id: srv.id,
        price_applied: parseFloat(srv.base_price || 0),
      }, { transaction });
    }

    // Ghi nhận lịch sử tạo đơn
    await OrderStatusHistory.create({
      order_id: order.id,
      status_id: 1,
      updated_by: customer.id,
      note: 'Khách hàng gửi thông tin đặt lịch dịch vụ từ Landing Page',
    }, { transaction });

    // Nếu đã tự động gán KTV, ghi lịch sử tiếp nhận phân công
    if (assignedTech) {
      await OrderStatusHistory.create({
        order_id: order.id,
        status_id: 2,
        updated_by: customer.id,
        note: `Hệ thống tự động phân công kỹ thuật viên: ${assignedTech.full_name} (${assignedTech.specialty})`,
      }, { transaction });
    }

    await transaction.commit();

    // Phát thông báo realtime
    try {
      await notifService.createNotification({
        role: 'admin',
        title: `Đơn đặt lịch mới #${order_code}${assignedTech ? ' (Đã tự động phân KTV)' : ''}`,
        message: `Khách hàng ${customer.full_name} (${cleanPhone}) vừa đặt lịch sửa ${finalModelName}${assignedTech ? ` - Tự động phân công KTV ${assignedTech.full_name}` : ''}`,
        type: 'order_created',
        orderId: order.id,
        link: '/admin/orders',
      });

      if (assignedTech) {
        await notifService.createNotification({
          userId: assignedTech.id,
          role: 'technician',
          title: `Có đơn đặt lịch mới được phân công #${order_code}`,
          message: `Hệ thống đã tự động phân công bạn phụ trách đơn sửa ${finalModelName} cho khách ${customer.full_name} (${cleanPhone})`,
          type: 'order_assigned',
          orderId: order.id,
          link: '/tech/tasks',
        });

        await notifService.createNotification({
          userId: customer.id,
          role: 'customer',
          title: `Đơn đặt lịch #${order_code} đã có kỹ thuật viên tiếp nhận`,
          message: `Kỹ thuật viên ${assignedTech.full_name} (${assignedTech.specialty}) đã được tự động phân công tiếp nhận thiết bị của bạn.`,
          type: 'order_assigned',
          orderId: order.id,
          link: '/customer/orders',
        });
      } else {
        await notifService.createNotification({
          role: 'technician',
          title: `Đơn mới chờ tiếp nhận #${order_code}`,
          message: `Thiết bị ${finalModelName} cần KTV phân công kiểm tra`,
          type: 'order_created',
          orderId: order.id,
          link: '/tech/tasks',
        });
      }
    } catch (notifErr) {
      console.warn('⚠️ Lỗi phát thông báo đặt lịch công khai:', notifErr.message);
    }

    const completeOrder = await getOrderById(order.id);
    return {
      order: completeOrder,
      order_code,
      customer: {
        id: customer.id,
        full_name: customer.full_name,
        phone: customer.phone,
        email: customer.email,
      },
      technician: assignedTech ? {
        id: assignedTech.id,
        full_name: assignedTech.full_name,
        email: assignedTech.email,
        phone: assignedTech.phone,
        specialty: assignedTech.specialty,
      } : (completeOrder?.technician || null),
      assigned_technician: assignedTech ? {
        id: assignedTech.id,
        full_name: assignedTech.full_name,
        email: assignedTech.email,
        phone: assignedTech.phone,
        specialty: assignedTech.specialty,
      } : (completeOrder?.technician || null),
      dispatch_reason: autoDispatch?.reason || null,
    };
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
};

// ======================================================
// PUBLIC ORDER TRACKING (Tra cứu tiến độ đơn công khai)
// ======================================================
const publicTrack = async (query) => {
  const { code, phone } = query;
  if (!code && !phone) {
    const err = new Error('Vui lòng cung cấp mã đơn hàng hoặc số điện thoại để tra cứu');
    err.statusCode = 400;
    throw err;
  }

  let orders = [];

  if (code && code.trim()) {
    const cleanCode = code.trim();
    const order = await RepairOrder.findOne({
      where: {
        [Op.or]: [
          { order_code: cleanCode },
          { order_code: { [Op.like]: `%${cleanCode}%` } },
        ],
      },
      include: ORDER_DETAIL_INCLUDES,
      order: [
        [{ model: OrderStatusHistory, as: 'statusHistory' }, 'created_at', 'ASC'],
      ],
    });
    if (order) orders.push(order);
  } else if (phone && phone.trim()) {
    const cleanPhone = phone.trim();
    const user = await User.findOne({ where: { phone: cleanPhone } });
    if (user) {
      orders = await RepairOrder.findAll({
        where: { customer_id: user.id },
        include: ORDER_DETAIL_INCLUDES,
        order: [
          ['created_at', 'DESC'],
          [{ model: OrderStatusHistory, as: 'statusHistory' }, 'created_at', 'ASC'],
        ],
        limit: 10,
      });
    }
  }

  return orders;
};

// ======================================================
// AI SMART DISPATCH: ĐỀ XUẤT VÀ TỰ ĐỘNG GIAO VIỆC CHO KTV
// ======================================================
const getAiDispatchRecommendation = async (orderId) => {
  const order = await RepairOrder.findByPk(orderId, {
    include: ORDER_DETAIL_INCLUDES,
  });

  if (!order) {
    const err = new Error('Không tìm thấy đơn hàng cần phân bổ');
    err.statusCode = 404;
    throw err;
  }

  const brandName = order.device?.brand?.brand_name || '';
  const categoryName = order.device?.category?.category_name || '';
  const modelName = order.device?.model_name || '';
  const issueDescription = order.issue_description || '';

  const rec = await findBestTechnicianCandidate({
    brandName,
    categoryName,
    modelName,
    issueDescription,
  });

  if (!rec || !rec.bestCandidate) {
    const err = new Error('Hệ thống chưa có kỹ thuật viên khả dụng để phân bổ');
    err.statusCode = 400;
    throw err;
  }

  return {
    order_id: order.id,
    order_code: order.order_code,
    device_name: `${brandName} ${modelName}`.trim(),
    issue_description: order.issue_description,
    recommended_technician: rec.bestCandidate,
    reason: rec.reason,
    all_candidates: rec.allCandidates,
  };
};

const aiDispatchOrder = async (orderId, adminId, preferredTechId = null) => {
  let targetTechId = preferredTechId;
  let dispatchReason = '';

  if (!targetTechId) {
    const rec = await getAiDispatchRecommendation(orderId);
    targetTechId = rec.recommended_technician.id;
    dispatchReason = rec.reason;
  } else {
    dispatchReason = 'Admin xác nhận chỉ định phân công theo hệ thống AI';
  }

  // Thực hiện phân công
  const assigned = await assignTechnician(orderId, targetTechId, adminId);
  return {
    assigned_order: assigned,
    technician_id: targetTechId,
    reason: dispatchReason,
  };
};

module.exports = {
  createOrder, getOrders, getOrderById, getOrderByCode,
  updateOrderStatus, addOrderItems, cancelOrder,
  removeOrderService, removeOrderSparePart,
  assignTechnician, receiveDevice, updateCostAndTime,
  getMyTasks, getOrderHistory,
  getDeviceWarrantyHistory, getTechnicianPerformance,
  publicBooking, publicTrack,
  findBestTechnicianCandidate,
  getAiDispatchRecommendation, aiDispatchOrder,
};


