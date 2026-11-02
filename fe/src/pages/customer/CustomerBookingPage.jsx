import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  CalendarCheck, Smartphone, Laptop, Tablet, Watch, Wrench, CheckCircle2,
  Clock, AlertCircle, ArrowRight, ArrowLeft, Plus, Check, ShieldCheck, Sparkles,
  MapPin, Phone, User, DollarSign, RefreshCw, Printer, FileText, QrCode
} from 'lucide-react';
import { ordersApi } from '../../api/orders.api';
import { myDevicesApi } from '../../api/myDevices.api';
import { servicesApi } from '../../api/services.api';
import { brandsApi } from '../../api/brands.api';
import { useAuth } from '../../context/AuthContext';
import { PrintOrderVoucherModal } from '../../components/orders/PrintOrderVoucherModal';
import { validatePhone } from '../../utils/bookingValidator';

const COMMON_ISSUES = [
  'Vỡ kính / Lỗi cảm ứng màn hình',
  'Pin chai, sụt pin nhanh hoặc phồng pin',
  'Không lên nguồn / Treo logo',
  'Rơi xuống nước / Chập mạch',
  'Máy quá nóng / Chạy chậm / Đơ lag',
  'Hỏng chân sạc / Không nhận sạc',
  'Loa rè, mic không thu được tiếng',
  'Camera mờ, rung, không lấy nét được',
  'Bảo dưỡng tra keo tản nhiệt & vệ sinh máy',
];

const TIME_SLOTS = [
  '08:30 - 10:00 (Sáng sớm)',
  '10:00 - 12:00 (Trưa)',
  '13:30 - 15:30 (Đầu giờ chiều)',
  '15:30 - 17:30 (Cuối giờ chiều)',
  '18:00 - 19:30 (Tối)',
];

export const CustomerBookingPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState(1);
  const [myDevices, setMyDevices] = useState([]);
  const [services, setServices] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Form selections
  const [selectedDeviceId, setSelectedDeviceId] = useState(searchParams.get('deviceId') || '');
  const [useNewDevice, setUseNewDevice] = useState(false);

  // New device fields
  const [newDeviceData, setNewDeviceData] = useState({
    model_name: searchParams.get('model') || '',
    category_id: 1,
    brand_id: 1,
    serial_number: '',
    color: '',
  });

  // Issue & Service fields
  const [selectedIssues, setSelectedIssues] = useState([]);
  const [issueDescription, setIssueDescription] = useState(searchParams.get('note') || '');
  const [selectedServiceId, setSelectedServiceId] = useState(searchParams.get('serviceId') || '');
  
  // Warranty claim detection
  const isWarrantyClaim = useMemo(() => {
    const note = searchParams.get('note') || '';
    const type = searchParams.get('type') || '';
    return note.toLowerCase().includes('bảo hành') || type === 'warranty';
  }, [searchParams]);

  const [priority, setPriority] = useState(isWarrantyClaim ? 'Urgent' : 'Normal'); // Normal, High, Urgent
  const [customerPasscode, setCustomerPasscode] = useState('');

  // Time & Contact fields
  const [appointmentDate, setAppointmentDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [appointmentSlot, setAppointmentSlot] = useState(TIME_SLOTS[0]);
  const [customerNote, setCustomerNote] = useState('');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerName, setCustomerName] = useState(user?.full_name || '');

  // Submission State
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Load registered devices and catalog
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoadingInitial(true);
        const [devRes, srvRes, bndRes, catRes] = await Promise.all([
          myDevicesApi.getMyDevices().catch(() => ({ data: [] })),
          servicesApi.getAll({ limit: 100 }).catch(() => ({ data: [] })),
          brandsApi.getBrands().catch(() => ({ data: [] })),
          brandsApi.getDeviceCategories().catch(() => ({ data: [] })),
        ]);

        const devList = devRes.data?.data || devRes.data || [];
        setMyDevices(devList);
        setServices(srvRes.data?.data || srvRes.data || []);
        setBrands(bndRes.data?.data || bndRes.data || []);
        setCategories(catRes.data?.data || catRes.data || []);

        if (devList.length === 0 && !searchParams.get('model')) {
          setUseNewDevice(true);
        } else if (searchParams.get('deviceId')) {
          setSelectedDeviceId(searchParams.get('deviceId'));
          setUseNewDevice(false);
        } else if (devList.length > 0 && !searchParams.get('model')) {
          setSelectedDeviceId(String(devList[0].id));
          setUseNewDevice(false);
        }
      } catch (err) {
        console.error('Lỗi khi tải thông tin khởi tạo:', err);
      } finally {
        setLoadingInitial(false);
      }
    };

    fetchData();
  }, [searchParams]);

  // Selected device object
  const activeDeviceObj = useMemo(() => {
    if (useNewDevice) return null;
    return myDevices.find((d) => String(d.id) === String(selectedDeviceId));
  }, [myDevices, selectedDeviceId, useNewDevice]);

  // Selected service object
  const activeServiceObj = useMemo(() => {
    return services.find((s) => String(s.id) === String(selectedServiceId));
  }, [services, selectedServiceId]);

  // Toggle issue chip
  const toggleIssueChip = (issue) => {
    if (selectedIssues.includes(issue)) {
      setSelectedIssues(selectedIssues.filter((i) => i !== issue));
    } else {
      setSelectedIssues([...selectedIssues, issue]);
    }
  };

  // Step 1 Validation
  const handleNextFromStep1 = () => {
    if (useNewDevice && !newDeviceData.model_name.trim()) {
      setErrorMessage('Vui lòng nhập tên model thiết bị');
      return;
    }
    if (!useNewDevice && !selectedDeviceId && myDevices.length > 0) {
      setErrorMessage('Vui lòng chọn thiết bị hoặc chuyển sang nhập máy mới');
      return;
    }
    setErrorMessage('');
    setStep(2);
  };

  // Step 2 Validation
  const handleNextFromStep2 = () => {
    const combinedDesc = [...selectedIssues, issueDescription].filter(Boolean).join('; ');
    if (!combinedDesc.trim() && !selectedServiceId) {
      setErrorMessage('Vui lòng chọn ít nhất 1 hiện tượng lỗi hoặc mô tả chi tiết');
      return;
    }
    setErrorMessage('');
    setStep(3);
  };

  // Submit appointment
  const handleSubmitBooking = async () => {
    try {
      if (customerPhone && customerPhone.trim()) {
        const phoneCheck = validatePhone(customerPhone);
        if (!phoneCheck.isValid) {
          setErrorMessage(phoneCheck.message);
          return;
        }
      }

      setSubmitting(true);
      setErrorMessage('');

      const fullIssue = [
        selectedIssues.length > 0 ? `Lỗi gặp phải: ${selectedIssues.join(', ')}` : '',
        issueDescription ? `Chi tiết: ${issueDescription}` : '',
        activeServiceObj ? `Dịch vụ quan tâm: ${activeServiceObj.service_name}` : '',
      ].filter(Boolean).join('\n');

      const fullCustomerNote = [
        customerNote ? `Ghi chú: ${customerNote}` : '',
        `Khung giờ mong muốn: ${appointmentSlot}`,
        customerPhone ? `SĐT khách: ${customerPhone}` : '',
      ].filter(Boolean).join(' | ');

      // Parse slot starting hour (e.g. "08:30:00")
      const slotMatch = appointmentSlot.match(/^(\d{2}:\d{2})/);
      const timePart = slotMatch ? `${slotMatch[1]}:00` : '09:00:00';
      const appointmentDateTime = `${appointmentDate} ${timePart}`;

      const payload = {
        appointment_date: appointmentDateTime,
        priority: priority,
        issue_description: isWarrantyClaim
          ? `[YÊU CẦU BẢO HÀNH 0Đ]\n${fullIssue || 'Bảo hành lại theo chính sách linh kiện'}`
          : (fullIssue || 'Khách mang máy đến kiểm tra tổng quát'),
        customer_note: fullCustomerNote,
        estimated_cost: isWarrantyClaim ? 0 : (activeServiceObj ? Number(activeServiceObj.base_price) : 0),
        passcode: customerPasscode.trim() || null,
      };

      if (!useNewDevice && selectedDeviceId) {
        payload.device_id = Number(selectedDeviceId);
      } else {
        payload.model_name = newDeviceData.model_name;
        payload.category_id = Number(newDeviceData.category_id || 1);
        payload.brand_id = Number(newDeviceData.brand_id || 1);
        payload.serial_number = newDeviceData.serial_number || 'Khách mang trực tiếp';
        payload.device_color = newDeviceData.color || null;
      }

      const res = await ordersApi.createOrder(payload);
      setBookingSuccess(res.data?.data || res.data);
      setStep(4);
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Có lỗi khi tạo lịch sửa chữa, vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Đặt Lịch Sửa Chữa Thiết Bị</h1>
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Tiếp Nhận 24/7
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Đặt hẹn trước để được ưu tiên kiểm tra lấy liền, linh kiện sẵn có và nhận nhiều ưu đãi bảo hành
          </p>
        </div>

        <Link
          to="/customer/orders"
          className="text-xs font-semibold text-slate-600 hover:text-indigo-600 flex items-center gap-1 transition-colors"
        >
          Xem lịch sử đơn của bạn <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Reassurance Banner for Warranty Claim */}
      {isWarrantyClaim && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300 text-amber-950 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0 text-amber-700">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-amber-900">Chế Độ Đặt Lịch Bảo Hành Điện Tử (Chi Phí: 0đ)</h4>
              <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-amber-200/70 text-amber-900 uppercase">
                Ưu Tiên Cấp Tốc
              </span>
            </div>
            <p className="text-xs text-amber-800 mt-1 leading-relaxed">
              Yêu cầu bảo hành lại của bạn sẽ được hệ thống xếp hàng ưu tiên tiếp nhận ngay khi đến và bảo hành linh kiện miễn phí theo chính sách tiêu chuẩn của trung tâm.
            </p>
          </div>
        </div>
      )}

      {/* Stepper Wizard Bar */}
      {step < 4 && (
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
            {[
              { id: 1, label: '1. Chọn Thiết Bị' },
              { id: 2, label: '2. Mô Tả Lỗi & Dịch Vụ' },
              { id: 3, label: '3. Giờ Hẹn & Xác Nhận' },
            ].map((s) => (
              <div
                key={s.id}
                className={`py-2 px-3 rounded-xl transition-all ${
                  step === s.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : step > s.id
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-50 text-slate-400'
                }`}
              >
                {step > s.id ? `✓ ${s.label}` : s.label}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error alert */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-700 font-medium flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          {errorMessage}
        </div>
      )}

      {/* STEP 1: CHỌN THIẾT BỊ */}
      {step === 1 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Bước 1: Chọn Thiết Bị Sửa Chữa</h2>
              <p className="text-xs text-slate-500">
                Chọn thiết bị đã lưu trong tài khoản của bạn hoặc đăng ký thông tin máy mới
              </p>
            </div>

            {myDevices.length > 0 && (
              <button
                type="button"
                onClick={() => setUseNewDevice(!useNewDevice)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200/80 transition-colors"
              >
                {useNewDevice ? '← Chọn thiết bị có sẵn' : '+ Nhập máy khác'}
              </button>
            )}
          </div>

          {/* List of saved devices */}
          {!useNewDevice && myDevices.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {myDevices.map((dev) => {
                const isSelected = String(selectedDeviceId) === String(dev.id);
                return (
                  <div
                    key={dev.id}
                    onClick={() => setSelectedDeviceId(String(dev.id))}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-start justify-between ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-indigo-600 shadow-xs">
                        <Smartphone className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">{dev.model_name}</h4>
                        <p className="text-xs text-slate-500 font-mono">Serial: {dev.serial_number || 'Chưa rõ'}</p>
                        {dev.color && <p className="text-xs text-slate-400">Màu: {dev.color}</p>}
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* New device input form */
            <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200 space-y-4">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                Thông tin thiết bị mang đến sửa:
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Loại thiết bị</label>
                  <select
                    value={newDeviceData.category_id}
                    onChange={(e) => setNewDeviceData({ ...newDeviceData, category_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.category_name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Hãng sản xuất</label>
                  <select
                    value={newDeviceData.brand_id}
                    onChange={(e) => setNewDeviceData({ ...newDeviceData, brand_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>{b.brand_name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên model máy <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: iPhone 13 Pro 128GB, Dell XPS 15 9520, iPad Air 5..."
                  value={newDeviceData.model_name}
                  onChange={(e) => setNewDeviceData({ ...newDeviceData, model_name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Số Serial / IMEI (nếu có)</label>
                  <input
                    type="text"
                    placeholder="VD: F17C123..."
                    value={newDeviceData.serial_number}
                    onChange={(e) => setNewDeviceData({ ...newDeviceData, serial_number: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Màu sắc máy</label>
                  <input
                    type="text"
                    placeholder="VD: Xanh Navy, Bạc, Vàng..."
                    value={newDeviceData.color}
                    onChange={(e) => setNewDeviceData({ ...newDeviceData, color: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end pt-2">
            <button
              type="button"
              onClick={handleNextFromStep1}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-sm shadow-indigo-200 transition-colors"
            >
              Tiếp tục: Mô tả lỗi <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: MÔ TẢ LỖI & DỊCH VỤ */}
      {step === 2 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Bước 2: Tình Trạng Lỗi & Dịch Vụ Quan Tâm</h2>
            <p className="text-xs text-slate-500">
              Chọn nhanh hiện tượng hư hỏng để kỹ thuật viên chuẩn bị linh kiện trước khi bạn mang máy tới
            </p>
          </div>

          {/* Quick Issue Chips */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">Chọn nhanh các hiện tượng máy đang gặp:</label>
            <div className="flex flex-wrap gap-2">
              {COMMON_ISSUES.map((issue) => {
                const isChecked = selectedIssues.includes(issue);
                return (
                  <button
                    type="button"
                    key={issue}
                    onClick={() => toggleIssueChip(issue)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                      isChecked
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    {isChecked ? `✓ ${issue}` : `+ ${issue}`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detailed Issue Textarea */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Mô tả chi tiết tình trạng hoặc diễn biến xảy ra lỗi:
            </label>
            <textarea
              rows={3}
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
              placeholder="Ví dụ: Máy đang dùng bình thường thì tự tắt nguồn, cắm sạc vào máy rung nhẹ nhưng màn hình không sáng..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            ></textarea>
          </div>

          {/* Service Selector (Optional) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Gói dịch vụ sửa chữa quan tâm (tùy chọn):
            </label>
            <select
              value={selectedServiceId}
              onChange={(e) => setSelectedServiceId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">-- Để kỹ thuật viên kiểm tra & báo giá sau --</option>
              {services.map((srv) => (
                <option key={srv.id} value={srv.id}>
                  {srv.service_name} ({Number(srv.base_price || 0).toLocaleString('vi-VN')} đ)
                </option>
              ))}
            </select>
          </div>

          {/* Device Screen Unlock Passcode */}
          <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Mật khẩu màn hình / Mã PIN thiết bị (Tùy chọn)</span>
              </label>
              <span className="text-[11px] text-slate-400">Giúp KTV test máy sau khi sửa</span>
            </div>
            <input
              type="text"
              value={customerPasscode}
              onChange={(e) => setCustomerPasscode(e.target.value)}
              placeholder="VD: 123456, hình vẽ chữ L (hoặc để trống nếu đã gỡ mật khẩu)"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Cam kết bảo mật 100%: Kỹ thuật viên chỉ truy cập để test màn hình, cảm ứng, loa & camera.</span>
            </p>
          </div>

          {/* Priority Level */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">Mức độ ưu tiên xử lý:</label>
            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'Normal', label: 'Bình thường', desc: 'Trong 1-2 ngày' },
                { id: 'High', label: 'Ưu tiên cao', desc: 'Trong ngày' },
                { id: 'Urgent', label: 'Khẩn cấp', desc: 'Lấy ngay 1-2h' },
              ].map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPriority(p.id)}
                  className={`p-3 rounded-xl border text-center transition-all ${
                    priority === p.id
                      ? 'bg-indigo-50 border-indigo-600 text-indigo-700 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                  }`}
                >
                  <div className="font-bold text-xs">{p.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Quay lại
            </button>
            <button
              type="button"
              onClick={handleNextFromStep2}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-sm shadow-indigo-200 transition-colors"
            >
              Tiếp tục: Chọn thời gian <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: THỜI GIAN HẸN & XÁC NHẬN */}
      {step === 3 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Bước 3: Chọn Thời Gian Hẹn Mang Máy</h2>
            <p className="text-xs text-slate-500">
              Chọn ngày giờ thuận tiện nhất để trung tâm giữ linh kiện và bố trí kỹ thuật viên đón tiếp bạn
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Ngày hẹn mang máy</label>
              <input
                type="date"
                min={new Date().toISOString().split('T')[0]}
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Khung giờ tiếp nhận ưu tiên</label>
              <select
                value={appointmentSlot}
                onChange={(e) => setAppointmentSlot(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>{slot}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Họ tên người gửi máy</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Số điện thoại liên hệ xác nhận</label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="VD: 0987654321"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Ghi chú thêm cho kỹ thuật viên (nếu có)</label>
            <input
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="VD: Máy có cài mật khẩu màn hình 1234, vui lòng không xóa dữ liệu..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {/* Booking Summary Box */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2 text-xs">
            <span className="font-bold text-slate-700 block uppercase tracking-wider">Tóm tắt thông tin đặt hẹn:</span>
            <div className="flex justify-between">
              <span className="text-slate-500">Thiết bị:</span>
              <span className="font-bold text-slate-800">
                {useNewDevice ? newDeviceData.model_name : activeDeviceObj?.model_name || 'Thiết bị'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Thời gian hẹn:</span>
              <span className="font-bold text-indigo-700">
                {appointmentDate} ({appointmentSlot})
              </span>
            </div>
            {activeServiceObj && (
              <div className="flex justify-between">
                <span className="text-slate-500">Gói dịch vụ:</span>
                <span className="font-semibold text-slate-800">
                  {activeServiceObj.service_name} (~{Number(activeServiceObj.base_price).toLocaleString('vi-VN')} đ)
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-500">Mật khẩu màn hình:</span>
              <span className="font-semibold text-slate-800">
                {customerPasscode.trim() ? '●●●● (Đã cung cấp an toàn)' : 'Không cài đặt / Mang trực tiếp'}
              </span>
            </div>
            {isWarrantyClaim && (
              <div className="flex justify-between items-center bg-amber-50 p-2 rounded-lg border border-amber-200">
                <span className="text-amber-800 font-bold">Chính sách áp dụng:</span>
                <span className="font-extrabold text-amber-900">Bảo Hành 0đ (1 Đổi 1)</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-500">Địa chỉ trung tâm:</span>
              <span className="font-medium text-slate-800">Tầng 1, Tòa Nhà RepairFlow, 123 Cầu Giấy, Hà Nội</span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Quay lại
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitBooking}
              className="flex items-center gap-2 px-7 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-200 transition-colors disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Đang tạo đơn...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Xác Nhận Đặt Lịch Sửa
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: SUCCESS CONFIRMATION & PRINTABLE VOUCHER */}
      {step === 4 && bookingSuccess && (
        <div className="space-y-6 animate-in zoom-in-95 duration-200">
          {/* Printable Voucher Card */}
          <div
            id="printable-voucher"
            className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-6 sm:p-8 shadow-sm relative overflow-hidden"
          >
            {/* Watermark Logo */}
            <div className="absolute right-0 bottom-0 translate-x-8 translate-y-8 opacity-5 pointer-events-none">
              <Wrench className="w-64 h-64 text-indigo-900" />
            </div>

            {/* Voucher Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-200 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold shadow-xs">
                  <Wrench className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black tracking-wider uppercase text-slate-900">
                      Repair<span className="text-indigo-600">Flow</span> ERP
                    </span>
                    <span className="text-[10px] font-extrabold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                      PHIẾU HẸN TIẾP NHẬN
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Trung tâm bảo hành & sửa chữa thiết bị điện tử công nghệ cao
                  </p>
                </div>
              </div>

              {/* Order Code Badge */}
              <div className="text-left sm:text-right">
                <span className="text-[11px] font-bold text-slate-400 block uppercase">MÃ ĐƠN TIẾP NHẬN</span>
                <span className="font-mono text-xl sm:text-2xl font-black text-indigo-700">
                  {bookingSuccess.order_code || `RP-#${bookingSuccess.id}`}
                </span>
              </div>
            </div>

            {/* Voucher Details Grid */}
            <div className="py-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block font-medium">Thiết bị mang đến:</span>
                <span className="font-bold text-slate-900 text-sm mt-0.5 block">
                  {useNewDevice ? newDeviceData.model_name : activeDeviceObj?.model_name || 'Thiết bị'}
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  S/N: {useNewDevice ? newDeviceData.serial_number || 'Tại quầy' : activeDeviceObj?.serial_number || 'Chưa rõ'}
                </span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block font-medium">Ngày & Giờ hẹn:</span>
                <span className="font-bold text-indigo-700 text-sm mt-0.5 block">
                  {appointmentDate}
                </span>
                <span className="text-[11px] text-slate-600 font-medium">{appointmentSlot}</span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block font-medium">Khách hàng:</span>
                <span className="font-bold text-slate-900 text-sm mt-0.5 block">{customerName}</span>
                <span className="text-[11px] text-slate-600 font-mono">{customerPhone}</span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block font-medium">Mức độ ưu tiên:</span>
                <span className="font-bold text-emerald-700 text-sm mt-0.5 block">
                  {priority === 'Urgent' ? 'Khẩn cấp' : priority === 'High' ? 'Ưu tiên cao' : 'Tiêu chuẩn'}
                </span>
                <span className="text-[11px] text-slate-500">Tiếp nhận nhanh</span>
              </div>
            </div>

            {/* Reported Issues */}
            <div className="p-4 bg-amber-50/60 border border-amber-200/80 rounded-2xl text-xs space-y-1">
              <span className="font-bold text-amber-900 block">Triệu chứng & Hiện tượng đã báo trước:</span>
              <p className="text-amber-950 font-medium">
                {[selectedIssues.join(', '), issueDescription].filter(Boolean).join(' - ') || 'Kiểm tra chẩn đoán toàn diện'}
              </p>
            </div>

            {/* Assigned Technician Card (AI Auto Dispatch) */}
            {(bookingSuccess?.technician || bookingSuccess?.Technician || bookingSuccess?.order?.technician) && (
              <div className="p-4 bg-gradient-to-r from-indigo-50/80 via-white to-blue-50/60 border border-indigo-200/80 rounded-2xl text-xs space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-indigo-100">
                  <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-indigo-600" />
                    Kỹ Thuật Viên Phụ Trách (AI Tự Động Điều Phối)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                    <Sparkles className="w-3 h-3 text-indigo-600" />
                    Phù hợp chuyên môn
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-slate-400 block font-medium">Kỹ thuật viên:</span>
                    <span className="font-bold text-slate-900 text-sm block mt-0.5">
                      {bookingSuccess?.technician?.full_name || bookingSuccess?.Technician?.full_name || bookingSuccess?.order?.technician?.full_name}
                    </span>
                    <span className="text-[11px] text-indigo-600 font-medium block">
                      {bookingSuccess?.technician?.specialty || 'Chuyên viên kỹ thuật sửa chữa'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Số điện thoại liên hệ:</span>
                    <span className="font-bold font-mono text-slate-800 text-sm block mt-0.5">
                      {bookingSuccess?.technician?.phone || bookingSuccess?.Technician?.phone || bookingSuccess?.order?.technician?.phone || '1900 6868'}
                    </span>
                    <span className="text-[11px] text-emerald-600 font-medium block">
                      ● Đã sẵn sàng tiếp nhận máy
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Trạng thái điều phối:</span>
                    <span className="font-bold text-blue-700 block mt-0.5">Đã phân công trực tiếp</span>
                    <span className="text-[11px] text-slate-500 block">KTV sẽ tiếp nhận ngay khi bạn đến chi nhánh</span>
                  </div>
                </div>
              </div>
            )}

            {/* Instructions */}
            <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between text-xs text-slate-500 gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Địa chỉ tiếp nhận: <strong>Tòa nhà RepairFlow, 123 Cầu Giấy, Hà Nội</strong> (Hotline: 1900 8888)</span>
              </div>
              <div className="text-[11px] text-slate-400 italic">
                * Vui lòng đưa mã đơn hoặc phiếu hẹn này cho nhân viên lễ tân khi đến
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 no-print">
            <button
              onClick={() => setIsPrintModalOpen(true)}
              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-200 transition-colors"
            >
              <Printer className="w-4 h-4" />
              In Phiếu Tiếp Nhận A4 (Có Mã QR/Barcode)
            </button>

            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              <FileText className="w-4 h-4" />
              In Nhanh Trang Này
            </button>

            <Link
              to="/customer/orders"
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-200 transition-colors"
            >
              Theo Dõi Đơn Hàng Này <ArrowRight className="w-4 h-4" />
            </Link>

            <button
              onClick={() => {
                setBookingSuccess(null);
                setStep(1);
                setSelectedIssues([]);
                setIssueDescription('');
              }}
              className="px-5 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors"
            >
              + Đặt thêm thiết bị khác
            </button>
          </div>
        </div>
      )}

      {/* Official A4 Voucher Modal */}
      {isPrintModalOpen && bookingSuccess && (
        <PrintOrderVoucherModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
          order={bookingSuccess}
        />
      )}
    </div>
  );
};

export default CustomerBookingPage;
