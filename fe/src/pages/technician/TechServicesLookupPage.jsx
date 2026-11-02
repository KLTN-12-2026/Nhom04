import React, { useState, useEffect } from 'react';
import { Layers, Search, RefreshCw, Clock, Shield } from 'lucide-react';
import Button from '../../components/common/Button';
import Table from '../../components/common/Table';
import { servicesApi } from '../../api/services.api';
import { formatCurrency } from '../../utils/formatters';
import toast from 'react-hot-toast';

export const TechServicesLookupPage = () => {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    loadServices();
  }, []);

  const loadServices = async () => {
    setLoading(true);
    try {
      const res = await servicesApi.getAll({ limit: 100, keyword: search || undefined });
      setServices(res?.data?.rows || res?.data || []);
    } catch (err) {
      toast.error('Không thể tra cứu bảng giá dịch vụ');
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      header: 'Tên Gói Dịch Vụ Sửa Chữa',
      accessor: 'service_name',
      render: (row) => (
        <div>
          <div className="font-bold text-xs text-slate-900">{row.service_name}</div>
          <div className="text-[11px] text-slate-500 line-clamp-1">
            {row.description || 'Không có ghi chú thêm'}
          </div>
        </div>
      ),
    },
    {
      header: 'Loại Thiết Bị',
      accessor: 'category',
      render: (row) => (
        <span className="text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
          {row.DeviceCategory?.category_name || row.category_name || 'Điện tử'}
        </span>
      ),
    },
    {
      header: 'Thời Gian Thực Hiện',
      accessor: 'estimated_hours',
      render: (row) => (
        <span className="inline-flex items-center gap-1 text-xs text-slate-600">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          {row.estimated_time_minutes ? `${row.estimated_time_minutes} phút` : `${row.estimated_hours || 1} giờ`}
        </span>
      ),
    },
    {
      header: 'Bảo Hành Sau Sửa',
      accessor: 'warranty_months',
      render: (row) => (
        <span className="inline-flex items-center gap-1 text-xs text-slate-600">
          <Shield className="w-3.5 h-3.5 text-emerald-500" />
          {row.warranty_months || 3} tháng
        </span>
      ),
    },
    {
      header: 'Đơn Giá Tiêu Chuẩn',
      accessor: 'price',
      render: (row) => (
        <span className="text-xs font-bold text-emerald-600 font-mono">
          {formatCurrency(row.base_price || row.price || 0)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* POS Header */}
      <div className="pos-header">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900">Bảng giá dịch vụ sửa chữa</h1>
              <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded-full font-mono">
                {services.length} gói
              </span>
            </div>
            <p className="text-xs text-slate-500">Đơn giá tiền công thợ tiêu chuẩn và thời hạn bảo hành</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadServices}
            disabled={loading}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold shadow-xs transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Search toolbar */}
      <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadServices()}
            placeholder="Tìm dịch vụ: thay pin, ép kính, sửa nguồn, vệ sinh..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-600"
          />
        </div>
        <Button size="sm" variant="primary" onClick={loadServices}>
          Tra Cứu
        </Button>
      </div>

      {/* Table */}
      <Table columns={columns} data={services} loading={loading} />
    </div>
  );
};

export default TechServicesLookupPage;
