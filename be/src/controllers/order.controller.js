'use strict';

const orderSvc = require('../services/order.service');
const { successResponse, createdResponse } = require('../utils/response');

// =============================================
// CUSTOMER & ADMIN: TẠO ĐƠN SỬA CHỮA
// =============================================
const createOrder = async (req, res, next) => {
  try {
    const order = await orderSvc.createOrder(req.user.id, req.body);
    return createdResponse(res, 'Tạo đơn sửa chữa thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ALL ROLES: DANH SÁCH ĐƠN (RBAC filtered)
// =============================================
const getOrders = async (req, res, next) => {
  try {
    const result = await orderSvc.getOrders(req.query, req.user);
    return res.status(200).json({
      status:     'success',
      message:    'Lấy danh sách đơn hàng thành công',
      data:       result.orders,
      pagination: result.pagination,
    });
  } catch (err) { next(err); }
};

// =============================================
// ALL ROLES: CHI TIẾT ĐƠN
// =============================================
const getOrderById = async (req, res, next) => {
  try {
    const order = await orderSvc.getOrderById(req.params.id, req.user);
    return successResponse(res, 'Lấy chi tiết đơn hàng thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN + TECHNICIAN: CẬP NHẬT TRẠNG THÁI
// =============================================
const updateOrderStatus = async (req, res, next) => {
  try {
    const order = await orderSvc.updateOrderStatus(req.params.id, req.body, req.user.id);
    return successResponse(res, 'Cập nhật trạng thái đơn hàng thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN + TECHNICIAN: THÊM DỊCH VỤ/LINH KIỆN
// =============================================
const addOrderItems = async (req, res, next) => {
  try {
    const order = await orderSvc.addOrderItems(req.params.id, req.body, req.user.id);
    return successResponse(res, 'Thêm dịch vụ/linh kiện vào đơn hàng thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN + TECHNICIAN: XÓA DỊCH VỤ KHỎI ĐƠN
// =============================================
const removeOrderService = async (req, res, next) => {
  try {
    const order = await orderSvc.removeOrderService(req.params.id, req.params.serviceId);
    return successResponse(res, 'Đã xóa dịch vụ khỏi đơn hàng', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN + TECHNICIAN: XÓA LINH KIỆN KHỎI ĐƠN & HOÀN KHO
// =============================================
const removeOrderSparePart = async (req, res, next) => {
  try {
    const order = await orderSvc.removeOrderSparePart(req.params.id, req.params.partId);
    return successResponse(res, 'Đã xóa linh kiện và hoàn trả tồn kho', order);
  } catch (err) { next(err); }
};

// =============================================
// CUSTOMER: HỦY ĐƠN
// =============================================
const cancelOrder = async (req, res, next) => {
  try {
    const { reason } = req.body;
    const order = await orderSvc.cancelOrder(req.params.id, req.user.id, reason);
    return successResponse(res, 'Hủy đơn hàng thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN: GÁN KỸ THUẬT VIÊN
// POST /orders/:id/assign-technician
// =============================================
const assignTechnician = async (req, res, next) => {
  try {
    const { technician_id } = req.body;
    if (!technician_id) {
      return res.status(422).json({ status: 'error', message: 'technician_id là bắt buộc', data: null });
    }
    const order = await orderSvc.assignTechnician(req.params.id, technician_id, req.user.id);
    return successResponse(res, 'Phân công kỹ thuật viên thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// TECHNICIAN: TIẾP NHẬN THIẾT BỊ
// POST /orders/:id/receive
// =============================================
const receiveDevice = async (req, res, next) => {
  try {
    const { note } = req.body;
    const order = await orderSvc.receiveDevice(req.params.id, req.user.id, note);
    return successResponse(res, 'Tiếp nhận thiết bị thành công, bắt đầu sửa chữa', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN + TECHNICIAN: CẬP NHẬT CHI PHÍ & THỜI GIAN
// PATCH /orders/:id/cost
// =============================================
const updateCostAndTime = async (req, res, next) => {
  try {
    const order = await orderSvc.updateCostAndTime(req.params.id, req.body, req.user.id);
    return successResponse(res, 'Cập nhật chi phí & thời gian thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// TECHNICIAN: XEM ĐƠN ĐƯỢC GIAO CHO MÌNH
// GET /orders/my-tasks
// =============================================
const getMyTasks = async (req, res, next) => {
  try {
    const userRole = req.user.role?.role_name || (req.user.role_id === 1 ? 'Admin' : 'Technician');
    const result = await orderSvc.getMyTasks(req.query, req.user.id, userRole);
    return res.status(200).json({
      status:     'success',
      message:    'Lấy danh sách công việc thành công',
      data:       result.orders,
      pagination: result.pagination,
    });
  } catch (err) { next(err); }
};

// =============================================
// CUSTOMER: LỊCH SỬ SỬA CHỮA
// GET /orders/history
// =============================================
const getOrderHistory = async (req, res, next) => {
  try {
    const result = await orderSvc.getOrderHistory(req.user.id, req.query);
    return res.status(200).json({
      status:     'success',
      message:    'Lấy lịch sử sửa chữa thành công',
      data:       result.orders,
      stats:      result.stats,
      pagination: result.pagination,
    });
  } catch (err) { next(err); }
};

// =============================================
// TECHNICIAN: ĐÁNH DẤU HOÀN THÀNH SỬA CHỮA
// POST /orders/:id/complete
// =============================================
const completeOrder = async (req, res, next) => {
  try {
    const {
      note,
      total_cost,
      qc_checklist,
      warranty_period_months,
      internal_tech_notes,
      handover_notes,
      technician_diagnosis,
      repair_method,
      warranty_seal_code,
      after_repair_advice,
      labor_cost,
      parts_cost,
      discount_amount,
    } = req.body;

    // Cập nhật chi phí cuối và các trường KCS, bảo hành, chẩn đoán nếu có
    const updatePayload = {};
    if (total_cost !== undefined) updatePayload.total_cost = total_cost;
    if (qc_checklist !== undefined) updatePayload.qc_checklist = qc_checklist;
    if (warranty_period_months !== undefined) updatePayload.warranty_period_months = warranty_period_months;
    if (internal_tech_notes !== undefined) updatePayload.internal_tech_notes = internal_tech_notes;
    if (handover_notes !== undefined) updatePayload.handover_notes = handover_notes;
    if (technician_diagnosis !== undefined) updatePayload.technician_diagnosis = technician_diagnosis;
    if (repair_method !== undefined) updatePayload.repair_method = repair_method;
    if (warranty_seal_code !== undefined) updatePayload.warranty_seal_code = warranty_seal_code;
    if (after_repair_advice !== undefined) updatePayload.after_repair_advice = after_repair_advice;
    if (labor_cost !== undefined) updatePayload.labor_cost = labor_cost;
    if (parts_cost !== undefined) updatePayload.parts_cost = parts_cost;
    if (discount_amount !== undefined) updatePayload.discount_amount = discount_amount;

    if (Object.keys(updatePayload).length > 0) {
      await orderSvc.updateCostAndTime(req.params.id, updatePayload, req.user.id);
    }
    const order = await orderSvc.updateOrderStatus(req.params.id, {
      status_id: 6, // 6: Hoàn thành
      note:      note || 'Đã hoàn thành sửa chữa, sẵn sàng bàn giao',
    }, req.user.id);
    return successResponse(res, 'Hoàn thành sửa chữa thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN + TECHNICIAN: BÀN GIAO THIẾT BỊ
// POST /orders/:id/deliver
// =============================================
const deliverOrder = async (req, res, next) => {
  try {
    const rawBody = req.body || {};
    const {
      note,
      handover_staff_name,
      handover_receiver_name,
      handover_receiver_phone,
      is_proxy_receiver,
      receiver_relationship,
      handover_checklist,
      handover_notes,
      after_repair_advice,
      payment_status,
      payment_method,
    } = rawBody;

    const existingOrder = await orderSvc.getOrderById(req.params.id);
    if (!existingOrder) {
      const err = new Error('Không tìm thấy đơn sửa chữa');
      err.statusCode = 404;
      throw err;
    }
    if ([7, 8].includes(existingOrder.status_id)) {
      const err = new Error('Đơn hàng đã được bàn giao hoặc đã hủy trước đó');
      err.statusCode = 400;
      throw err;
    }
    if (existingOrder.status_id !== 6) {
      const err = new Error('Chỉ có thể bàn giao khi đơn hàng đã ở trạng thái Hoàn thành sửa chữa');
      err.statusCode = 400;
      throw err;
    }

    // Phòng vệ: nếu client gửi nhầm object vào note, trích xuất an toàn thay vì gây SequelizeValidationError
    const safeNote = typeof note === 'string'
      ? note.trim()
      : (note && typeof note === 'object' && typeof note.note === 'string' ? note.note.trim() : '');

    const cleanReceiver = typeof handover_receiver_name === 'string' ? handover_receiver_name.trim() : '';
    const cleanReceiverPhone = typeof handover_receiver_phone === 'string' ? handover_receiver_phone.trim() : '';
    const cleanRelation = typeof receiver_relationship === 'string' ? receiver_relationship.trim() : '';
    const cleanHandoverNotes = typeof handover_notes === 'string' ? handover_notes.trim() : '';
    const cleanAdvice = typeof after_repair_advice === 'string' ? after_repair_advice.trim() : '';

    // Bên giao (nhân viên đang đăng nhập + KTV phụ trách)
    const staffName = (req.user?.full_name || handover_staff_name || 'Nhân viên trung tâm').trim();
    const roleName = req.user?.role?.role_name || '';
    const staffRoleLabel = roleName === 'Admin'
      ? 'Quản trị / Tiếp nhận'
      : (roleName === 'Technician' ? 'Kỹ thuật viên' : 'Nhân viên');
    const staffPhone = req.user?.phone || '';
    const techName = existingOrder.technician?.full_name || '';

    // Bên nhận (chủ đơn hoặc người nhận hộ)
    const ownerName = existingOrder.customer?.full_name || 'Khách hàng';
    const ownerPhone = existingOrder.customer?.phone || '';
    const effectiveReceiverName = cleanReceiver || ownerName;
    const effectiveReceiverPhone = cleanReceiverPhone || ownerPhone;
    const receiverModeLabel = is_proxy_receiver
      ? `Nhận hộ${cleanRelation ? ` (${cleanRelation})` : ''}`
      : 'Chính chủ nhận máy';

    const deviceTitle = [existingOrder.device?.brand?.brand_name, existingOrder.device?.model_name]
      .filter(Boolean)
      .join(' ') || 'Thiết bị sửa chữa';

    const paymentStatusMap = {
      paid: 'Đã thanh toán đủ',
      partially_paid: 'Đã cọc một phần',
      unpaid: 'Chưa thanh toán (công nợ)',
    };
    const paymentMethodMap = {
      cash: 'Tiền mặt',
      transfer: 'Chuyển khoản / VietQR',
      card: 'Quẹt thẻ ATM / Visa',
    };
    const finalPaymentStatus = payment_status || existingOrder.payment_status || 'paid';
    const finalPaymentMethod = payment_method || existingOrder.payment_method || 'cash';
    const payStatusLabel = paymentStatusMap[finalPaymentStatus] || finalPaymentStatus;
    const payMethodLabel = paymentMethodMap[finalPaymentMethod] || finalPaymentMethod;

    const totalCost = Number(existingOrder.total_cost || 0);
    const depositAmount = Number(existingOrder.deposit_amount || 0);
    const remainingCost = Math.max(0, totalCost - depositAmount);

    const checklistLabels = [];
    if (handover_checklist?.function_checked) checklistLabels.push('[✓] Đã test chức năng');
    if (handover_checklist?.accessories_returned) checklistLabels.push('[✓] Đủ máy & phụ kiện');
    if (handover_checklist?.warranty_explained) checklistLabels.push('[✓] Đã dán tem & hướng dẫn BH');

    let formattedHandoverNotes = cleanHandoverNotes;
    if (!cleanHandoverNotes.startsWith('[Biên bản bàn giao]')) {
      const noteLines = [
        '[Biên bản bàn giao]',
        `• Bên giao: ${staffName} (${staffRoleLabel})${staffPhone ? ` - SĐT: ${staffPhone}` : ''}${techName && techName !== staffName ? ` | KTV sửa chữa: ${techName}` : ''}`,
        `• Bên nhận: ${effectiveReceiverName} — ${receiverModeLabel}${effectiveReceiverPhone ? ` - SĐT: ${effectiveReceiverPhone}` : ''}`,
        `• Thiết bị: ${deviceTitle}${existingOrder.imei ? ` | IMEI: ${existingOrder.imei}` : ''}${existingOrder.included_accessories ? ` | Phụ kiện: ${existingOrder.included_accessories}` : ''}`,
        `• Thanh toán: ${payStatusLabel} (${payMethodLabel}) | Tổng: ${totalCost.toLocaleString('vi-VN')} đ${remainingCost > 0 ? ` | Còn thu khi giao: ${remainingCost.toLocaleString('vi-VN')} đ` : ''}`,
      ];
      if (checklistLabels.length > 0) {
        noteLines.push(`• Xác nhận: ${checklistLabels.join(' | ')}`);
      }
      if (cleanHandoverNotes) {
        noteLines.push(`• Ghi chú nghiệm thu: ${cleanHandoverNotes}`);
      }
      formattedHandoverNotes = noteLines.join('\n');
    }

    // Lưu tên người nhận súc tích trong giới hạn STRING(100)
    const persistedReceiverName = (
      is_proxy_receiver && cleanRelation && `${effectiveReceiverName} (${cleanRelation})`.length <= 100
        ? `${effectiveReceiverName} (${cleanRelation})`
        : effectiveReceiverName
    ).slice(0, 100);

    // Cập nhật thông tin bàn giao & thanh toán
    const handoverPayload = {
      handover_datetime: new Date(),
      handover_receiver_name: persistedReceiverName,
      handover_notes: formattedHandoverNotes,
      payment_status: finalPaymentStatus,
      payment_method: finalPaymentMethod,
    };
    if (cleanAdvice) handoverPayload.after_repair_advice = cleanAdvice;

    await orderSvc.updateCostAndTime(req.params.id, handoverPayload, req.user.id);

    const historyNote = safeNote ||
      `${staffName} (${staffRoleLabel}) đã bàn giao ${deviceTitle} cho ${effectiveReceiverName} (${receiverModeLabel}${effectiveReceiverPhone ? ` - SĐT: ${effectiveReceiverPhone}` : ''}). ${payStatusLabel} qua ${payMethodLabel}.`;

    const customerMessage =
      `Đơn #${existingOrder.order_code} (${deviceTitle}) đã được ${staffName} (${staffRoleLabel}) bàn giao cho ${effectiveReceiverName}${is_proxy_receiver ? ` (${receiverModeLabel})` : ''}${effectiveReceiverPhone ? ` - SĐT: ${effectiveReceiverPhone}` : ''}. ${payStatusLabel}. Cảm ơn quý khách đã tin tưởng RepairFlow!`;

    const order = await orderSvc.updateOrderStatus(req.params.id, {
      status_id: 7, // 7: Đã bàn giao/Thanh toán
      note: historyNote,
      customerMessage,
    }, req.user.id);
    return successResponse(res, 'Bàn giao thiết bị thành công', order);
  } catch (err) { next(err); }
};

// =============================================
// ALL/KTV/ADMIN: TRA CỨU LỊCH SỬ BẢO HÀNH THIẾT BỊ
// GET /orders/device-history
// =============================================
const getDeviceWarrantyHistory = async (req, res, next) => {
  try {
    const orders = await orderSvc.getDeviceWarrantyHistory(req.query);
    return successResponse(res, 'Tra cứu lịch sử bảo hành thiết bị thành công', orders);
  } catch (err) { next(err); }
};

// =============================================
// TECHNICIAN: HIỆU SUẤT & THU NHẬP CỦA TÔI
// GET /orders/my-performance
// =============================================
const getTechnicianPerformance = async (req, res, next) => {
  try {
    const result = await orderSvc.getTechnicianPerformance(req.user.id);
    return successResponse(res, 'Lấy báo cáo hiệu suất kỹ thuật viên thành công', result);
  } catch (err) { next(err); }
};

// =============================================
// PUBLIC: ĐẶT LỊCH SỬA CHỮA (KHÁCH VÃNG LAI)
// POST /orders/public-booking
// =============================================
const publicBooking = async (req, res, next) => {
  try {
    const result = await orderSvc.publicBooking(req.body);
    return createdResponse(res, 'Đặt lịch sửa chữa thành công! Chúng tôi sẽ liên hệ xác nhận sớm nhất.', result);
  } catch (err) { next(err); }
};

// =============================================
// PUBLIC: TRA CỨU TIẾN ĐỘ ĐƠN HÀNG
// GET /orders/public-track?code=... hoặc ?phone=...
// =============================================
const publicTrack = async (req, res, next) => {
  try {
    const orders = await orderSvc.publicTrack(req.query);
    return successResponse(res, 'Tra cứu tiến độ sửa chữa thành công', orders);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN: LẤY ĐỀ XUẤT PHÂN BỔ AI CHO ĐƠN HÀNG
// GET /orders/:id/ai-dispatch
// =============================================
const getAiDispatchRecommendation = async (req, res, next) => {
  try {
    const recommendation = await orderSvc.getAiDispatchRecommendation(req.params.id);
    return successResponse(res, 'Lấy đề xuất phân bổ AI thành công', recommendation);
  } catch (err) { next(err); }
};

// =============================================
// ADMIN: XÁC NHẬN PHÂN BỔ ĐƠN HÀNG QUA AI
// POST /orders/:id/ai-dispatch
// =============================================
const aiDispatchOrder = async (req, res, next) => {
  try {
    const { technician_id } = req.body;
    const result = await orderSvc.aiDispatchOrder(req.params.id, req.user.id, technician_id ? Number(technician_id) : null);
    return successResponse(res, 'Phân bổ kỹ thuật viên tự động thành công!', result);
  } catch (err) { next(err); }
};

module.exports = {
  createOrder, getOrders, getOrderById, updateOrderStatus,
  addOrderItems, removeOrderService, removeOrderSparePart, cancelOrder,
  assignTechnician, receiveDevice, updateCostAndTime,
  getMyTasks, getOrderHistory, completeOrder, deliverOrder,
  getDeviceWarrantyHistory, getTechnicianPerformance,
  publicBooking, publicTrack,
  getAiDispatchRecommendation, aiDispatchOrder,
};


