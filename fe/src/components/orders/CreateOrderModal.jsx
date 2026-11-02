import React, { useState, useEffect } from 'react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import Input, { Select } from '../common/Input';
import { customersApi } from '../../api/customers.api';
import { ordersApi } from '../../api/orders.api';
import { servicesApi } from '../../api/services.api';
import toast from 'react-hot-toast';
import { PlusCircle, Smartphone } from 'lucide-react';

export const CreateOrderModal = ({ isOpen, onClose, onSuccess }) => {
  const [customers, setCustomers] = useState([]);
  const [devices, setDevices] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [isAddingNewDevice, setIsAddingNewDevice] = useState(false);

  // New device form
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceModel, setNewDeviceModel] = useState('');
  const [newDeviceSerial, setNewDeviceSerial] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newBrandId, setNewBrandId] = useState('');

  // Order info
  const [issueDescription, setIssueDescription] = useState('');
  const [priority, setPriority] = useState('normal');
  const [customerNote, setCustomerNote] = useState('');

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadInitialData();
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedCustomerId) {
      loadCustomerDevices(selectedCustomerId);
    } else {
      setDevices([]);
      setSelectedDeviceId('');
    }
  }, [selectedCustomerId]);

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [custRes, catRes, brandRes] = await Promise.all([
        customersApi.getAll({ limit: 100 }),
        servicesApi.getCategories(),
        servicesApi.getBrands(),
      ]);
      setCustomers(custRes?.data?.rows || custRes?.data?.data || custRes?.data || []);
      setCategories(catRes?.data?.data || catRes?.data || []);
      setBrands(brandRes?.data?.data || brandRes?.data || []);
    } catch (err) {
      console.error(err);
      toast.error('Không thể tải dữ liệu ban đầu');
    } finally {
      setLoading(false);
    }
  };

  const loadCustomerDevices = async (customerId) => {
    try {
      const res = await customersApi.getDevices(customerId);
      const devList = res?.data?.data || res?.data || [];
      setDevices(devList);
      if (devList.length > 0) {
        setSelectedDeviceId(devList[0].id);
        setIsAddingNewDevice(false);
      } else {
        setIsAddingNewDevice(true);
      }
    } catch (err) {
      console.error(err);
      setIsAddingNewDevice(true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedCustomerId) {
      toast.error('Vui lòng chọn khách hàng');
      return;
    }

    if (issueDescription.trim().length < 10) {
      toast.error('Mô tả tình trạng lỗi phải có ít nhất 10 ký tự');
      return;
    }

    setSubmitting(true);
    try {
      let finalDeviceId = selectedDeviceId;

      if (isAddingNewDevice) {
        if (!newDeviceName || !newCategoryId || !newBrandId) {
          toast.error('Vui lòng điền đủ tên máy, danh mục và thương hiệu');
          setSubmitting(false);
          return;
        }

        const devRes = await customersApi.createDevice(selectedCustomerId, {
          model_name: newDeviceName || newDeviceModel,
          device_name: newDeviceName,
          model: newDeviceModel || newDeviceName,
          serial_number: newDeviceSerial || `SN-${Date.now()}`,
          category_id: Number(newCategoryId),
          brand_id: Number(newBrandId),
        });
        finalDeviceId = devRes?.data?.data?.id || devRes?.data?.id || devRes?.id;
      }

      if (!finalDeviceId) {
        toast.error('Chưa có thông tin thiết bị');
        setSubmitting(false);
        return;
      }

      await ordersApi.createOrder({
        device_id: Number(finalDeviceId),
        issue_description: issueDescription.trim(),
        priority,
        customer_note: customerNote.trim() || undefined,
      });

      toast.success('Tạo phiếu tiếp nhận sửa chữa thành công!');
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err.message || 'Lỗi khi tạo đơn');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-xl"
      title="Tạo Phiếu Tiếp Nhận Máy"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSubmit}
            loading={submitting}
            icon={PlusCircle}
          >
            Lưu Phiếu
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Customer select */}
        <div>
          <Select
            label="Chọn Khách Hàng *"
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
          >
            <option value="">-- Chọn khách hàng trong danh bạ --</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name} ({c.phone || c.email})
              </option>
            ))}
          </Select>
        </div>

        {/* Device select or add */}
        {selectedCustomerId && (
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                Thiết Bị Tiếp Nhận
              </span>

              {devices.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsAddingNewDevice(!isAddingNewDevice)}
                  className="text-xs text-blue-600 font-semibold hover:underline"
                >
                  {isAddingNewDevice ? 'Chọn máy đã có' : '+ Thêm thiết bị mới'}
                </button>
              )}
            </div>

            {!isAddingNewDevice && devices.length > 0 ? (
              <Select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.device_name} ({d.model}) - Serial: {d.serial_number || 'N/A'}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div className="sm:col-span-2">
                  <Input
                    label="Tên Thiết Bị (VD: iPhone 13 Pro Max) *"
                    value={newDeviceName}
                    onChange={(e) => setNewDeviceName(e.target.value)}
                    placeholder="Nhập tên thiết bị"
                  />
                </div>
                <div>
                  <Select
                    label="Danh Mục *"
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                  >
                    <option value="">-- Chọn danh mục --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.category_name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Select
                    label="Thương Hiệu *"
                    value={newBrandId}
                    onChange={(e) => setNewBrandId(e.target.value)}
                  >
                    <option value="">-- Chọn thương hiệu --</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.brand_name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Input
                    label="Mã Model"
                    value={newDeviceModel}
                    onChange={(e) => setNewDeviceModel(e.target.value)}
                    placeholder="VD: A2638"
                  />
                </div>
                <div>
                  <Input
                    label="Số Serial / IMEI"
                    value={newDeviceSerial}
                    onChange={(e) => setNewDeviceSerial(e.target.value)}
                    placeholder="VD: F2LZ70XXXX"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Issue Description */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-slate-700">
              Hiện tượng lỗi * (tối thiểu 10 ký tự)
            </label>
            {issueDescription && (
              <button
                type="button"
                onClick={() => setIssueDescription('')}
                className="text-[10px] text-rose-600 hover:underline font-semibold"
              >
                Xóa
              </button>
            )}
          </div>
          <textarea
            rows={2}
            value={issueDescription}
            onChange={(e) => setIssueDescription(e.target.value)}
            placeholder="Chọn nhanh lỗi bên dưới hoặc tự nhập..."
            className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600"
          />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {[
              'Vỡ kính',
              'Sọc màn',
              'Chảy mực',
              'Liệt cảm ứng',
              'Mất nguồn',
              'Treo logo',
              'Chai pin',
              'Không sạc',
              'Rung camera',
              'Vào nước',
            ].map((s) => {
              const isSelected = issueDescription.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    if (isSelected) {
                      setIssueDescription((prev) =>
                        prev
                          .split(',')
                          .map((x) => x.trim())
                          .filter((x) => x !== s)
                          .join(', ')
                      );
                    } else {
                      setIssueDescription((prev) => (prev ? `${prev}, ${s}` : s));
                    }
                  }}
                  className={`micro-chip ${isSelected ? 'micro-chip-active' : 'micro-chip-default'}`}
                >
                  {isSelected ? `✓ ${s}` : `+ ${s}`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Priority & Note */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Select
            label="Mức độ ưu tiên"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="low">Thấp</option>
            <option value="normal">Bình thường</option>
            <option value="high">Ưu tiên (Lấy sớm)</option>
            <option value="urgent">Hỏa tốc (Trong ngày)</option>
          </Select>

          <Input
            label="Phụ kiện & Ghi chú"
            value={customerNote}
            onChange={(e) => setCustomerNote(e.target.value)}
            placeholder="Cáp, củ sạc, ốp lưng..."
          />
        </div>
      </form>
    </Modal>
  );
};

export default CreateOrderModal;
