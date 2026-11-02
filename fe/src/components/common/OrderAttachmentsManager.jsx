import React, { useState, useEffect, useRef } from 'react';
import {
  Image as ImageIcon,
  FileText,
  UploadCloud,
  Trash2,
  Eye,
  Plus,
  X,
  Camera,
  CheckCircle2,
  Download,
  Receipt,
  FileCheck,
  ZoomIn,
  Sparkles,
  ArrowUpRight
} from 'lucide-react';
import { uploadApi } from '../../api/upload.api';
import toast from 'react-hot-toast';

const API_BASE_ORIGIN = 'http://localhost:5000';

const getFullAssetUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_BASE_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const OrderAttachmentsManager = ({ orderId, readOnly = false }) => {
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL', 'before_repair', 'after_repair', 'document'
  const [previewImage, setPreviewImage] = useState(null);

  // Modal Upload states
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [fileType, setFileType] = useState('before_repair');
  const [caption, setCaption] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef(null);

  // Quick suggestions based on selected category
  const categorySuggestions = {
    before_repair: [
      'Màn hình nứt vỡ góc trên',
      'Mặt lưng kính trầy xước nặng',
      'Máy cong vênh / móp viền',
      'Không lên nguồn / mất đèn hiển thị',
      'Camera đốm đen / mờ nét',
      'Pin phù kênh nắp lưng'
    ],
    after_repair: [
      'Đã thay thế linh kiện & dán tem bảo hành',
      'Màn hình mới hiển thị sắc nét, cảm ứng mượt',
      'Thay pin dung lượng chuẩn 100% test sạc OK',
      'Ngoại quan vệ sinh sạch sẽ hoàn tất',
      'Đã kiểm tra full tính năng trước bàn giao'
    ],
    document: [
      'Biên bản tiếp nhận thiết bị có chữ ký',
      'Phiếu nghiệm thu và bàn giao máy',
      'Biên lai tạm ứng chi phí sửa chữa'
    ],
    receipt: [
      'Hóa đơn mua linh kiện thay thế',
      'Tem bảo hành nhà phân phối',
      'Phiếu xuất kho nội bộ'
    ]
  };

  useEffect(() => {
    if (orderId) {
      fetchAttachments();
    }
  }, [orderId]);

  const fetchAttachments = async () => {
    setLoading(true);
    try {
      const res = await uploadApi.getOrderAttachments(orderId);
      setAttachments(res?.data?.data || res?.data || []);
    } catch (err) {
      console.error(err);
      toast.error('Không thể tải tệp đính kèm');
    } finally {
      setLoading(false);
    }
  };

  const processFile = (file) => {
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast.error('Kích thước tệp vượt quá giới hạn cho phép (20MB)');
      return;
    }

    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setFilePreview(reader.result);
      reader.readAsDataURL(file);
    } else {
      setFilePreview(null);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    processFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    processFile(file);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Vui lòng chọn hình ảnh hoặc tệp để tải lên');
      return;
    }

    setUploading(true);
    try {
      await uploadApi.addOrderAttachment(orderId, selectedFile, fileType, caption);
      toast.success('Đã lưu tệp đính kèm thành công!');
      setShowUploadModal(false);
      setSelectedFile(null);
      setFilePreview(null);
      setCaption('');
      fetchAttachments();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || err.message || 'Lỗi khi tải tệp lên');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (attachmentId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa tệp đính kèm này?')) return;

    try {
      await uploadApi.deleteOrderAttachment(orderId, attachmentId);
      toast.success('Đã xóa tệp đính kèm');
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (err) {
      console.error(err);
      toast.error('Không thể xóa tệp');
    }
  };

  const formatSize = (bytes) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Filter attachments by tab
  const filteredAttachments = attachments.filter((item) => {
    if (activeTab === 'ALL') return true;
    if (activeTab === 'document') return item.file_type === 'document' || item.file_type === 'receipt';
    return item.file_type === activeTab;
  });

  const countBefore = attachments.filter((a) => a.file_type === 'before_repair').length;
  const countAfter = attachments.filter((a) => a.file_type === 'after_repair').length;
  const countDoc = attachments.filter((a) => a.file_type === 'document' || a.file_type === 'receipt').length;

  return (
    <div className="space-y-4">
      {/* Header Tabs & Action Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'ALL'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <span>Tất cả</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'ALL' ? 'bg-white/25 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {attachments.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('before_repair')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'before_repair'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Ảnh lúc nhận (Trước sửa)</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'before_repair'
                  ? 'bg-white/25 text-white'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {countBefore}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('after_repair')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'after_repair'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Ảnh hoàn tất & Tem BH</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'after_repair'
                  ? 'bg-white/25 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {countAfter}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('document')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'document'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Biên bản & Chứng từ</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                activeTab === 'document' ? 'bg-white/25 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {countDoc}
            </span>
          </button>
        </div>

        {/* Action Upload Button */}
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              setSelectedFile(null);
              setFilePreview(null);
              setCaption('');
              setShowUploadModal(true);
            }}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tải ảnh / Tệp lên</span>
          </button>
        )}
      </div>

      {/* Attachments List / Gallery */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">
          <div className="inline-block animate-spin rounded-full h-7 w-7 border-2 border-blue-600 border-t-transparent mb-2" />
          <p className="font-medium text-slate-600">Đang tải hồ sơ hình ảnh & tài liệu...</p>
        </div>
      ) : filteredAttachments.length === 0 ? (
        <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
            <ImageIcon className="h-6 w-6" />
          </div>
          <p className="text-xs font-bold text-slate-700">Chưa có hình ảnh hoặc tài liệu nào</p>
          <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
            Lưu lại ảnh hiện trạng máy lúc tiếp nhận, tem bảo hành lúc bàn giao hoặc chứng từ hóa đơn linh kiện.
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="mt-3 px-3 py-1.5 bg-white hover:bg-slate-100 text-blue-600 border border-blue-200 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1 shadow-2xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm ảnh tiếp nhận ngay</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {filteredAttachments.map((item) => {
            const isImg =
              item.mime_type?.startsWith('image/') ||
              /\.(jpg|jpeg|png|webp|gif)$/i.test(item.file_url || item.file_name);
            const fullUrl = getFullAssetUrl(item.file_url);

            return (
              <div
                key={item.id}
                className="group relative bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs hover:shadow-xs hover:border-blue-400 transition-all flex flex-col justify-between"
              >
                {/* Image / Document Viewer */}
                {isImg ? (
                  <div
                    className="relative aspect-4/3 bg-slate-100 cursor-pointer overflow-hidden"
                    onClick={() => setPreviewImage(fullUrl)}
                  >
                    <img
                      src={fullUrl}
                      alt={item.caption || item.file_name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = 'https://placehold.co/400x300?text=Image+Unavailable';
                      }}
                    />
                    <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button
                        type="button"
                        className="p-2 bg-white/95 hover:bg-white rounded-full text-slate-800 shadow-md transition-transform hover:scale-110"
                        title="Xem ảnh phóng to"
                      >
                        <ZoomIn className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="aspect-4/3 bg-slate-50 flex flex-col items-center justify-center p-3 text-center border-b border-slate-100">
                    <FileText className="h-9 w-9 text-blue-600 mb-1.5" />
                    <span className="text-[11px] font-bold text-slate-700 truncate w-full">
                      {item.file_name}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {formatSize(item.file_size)}
                    </span>
                  </div>
                )}

                {/* Footer Details & Actions */}
                <div className="p-2.5 bg-white space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                        item.file_type === 'before_repair'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : item.file_type === 'after_repair'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      {item.file_type === 'before_repair'
                        ? 'Trước sửa'
                        : item.file_type === 'after_repair'
                        ? 'Sau sửa'
                        : item.file_type === 'receipt'
                        ? 'Hóa đơn'
                        : 'Biên bản'}
                    </span>

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 transition-colors"
                        title="Xóa tệp đính kèm"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div
                    className="truncate text-[11px] font-semibold text-slate-800"
                    title={item.caption || item.file_name}
                  >
                    {item.caption || item.file_name}
                  </div>

                  <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-100">
                    <span className="font-mono">
                      {new Date(item.created_at || Date.now()).toLocaleDateString('vi-VN')}
                    </span>
                    <a
                      href={fullUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:text-blue-700 font-medium flex items-center gap-0.5 hover:underline"
                    >
                      <Download className="h-3 w-3" /> Tải về
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Upload File Mới */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden animate-in fade-in zoom-in duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tải Tệp & Hồ Sơ Ảnh Mới</h3>
                  <p className="text-[11px] text-slate-500">Đính kèm bằng chứng tiếp nhận hoặc biên bản hoàn tất</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleUploadSubmit} className="p-5 space-y-4">
              {/* Phân loại tài liệu */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Phân loại tệp / ảnh *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFileType('before_repair')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                      fileType === 'before_repair'
                        ? 'border-amber-500 bg-amber-50/60 text-amber-900 ring-1 ring-amber-500'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <Camera className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold">Trước sửa chữa</div>
                      <div className="text-[10px] text-slate-500">Ngoại quan lúc tiếp nhận</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFileType('after_repair')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                      fileType === 'after_repair'
                        ? 'border-emerald-500 bg-emerald-50/60 text-emerald-900 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold">Sau hoàn tất</div>
                      <div className="text-[10px] text-slate-500">Máy đã sửa & Tem BH</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFileType('document')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                      fileType === 'document'
                        ? 'border-indigo-500 bg-indigo-50/60 text-indigo-900 ring-1 ring-indigo-500'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <FileCheck className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold">Biên bản bàn giao</div>
                      <div className="text-[10px] text-slate-500">Phiếu tiếp nhận / giao nhận</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFileType('receipt')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                      fileType === 'receipt'
                        ? 'border-purple-500 bg-purple-50/60 text-purple-900 ring-1 ring-purple-500'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <Receipt className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold">Hóa đơn / Chứng từ</div>
                      <div className="text-[10px] text-slate-500">Chứng từ mua linh kiện</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Vùng Chọn / Kéo thả tệp */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Chọn tệp tải lên *
                </label>

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.doc,.docx,.xlsx"
                  className="hidden"
                />

                {!selectedFile ? (
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                      isDragOver
                        ? 'border-blue-500 bg-blue-50/70 scale-[1.01]'
                        : 'border-slate-200 hover:border-blue-400 bg-slate-50/50 hover:bg-blue-50/20'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-2.5 shadow-2xs">
                      <UploadCloud className="h-6 w-6" />
                    </div>
                    <p className="text-xs font-bold text-slate-800">
                      Kéo thả hình ảnh hoặc tệp vào đây
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      hoặc <span className="text-blue-600 font-bold hover:underline">bấm để duyệt tệp</span> từ máy tính
                    </p>
                    <p className="text-[10px] text-slate-400 mt-2">
                      Hỗ trợ JPG, PNG, WEBP, PDF, DOCX tối đa 20MB
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 flex items-center gap-3">
                    {filePreview ? (
                      <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-slate-200 shrink-0 border border-slate-300">
                        <img src={filePreview} alt="Preview" className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100">
                        <FileText className="h-8 w-8" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 truncate">{selectedFile.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {formatSize(selectedFile.size)} • {selectedFile.type || 'Tệp tài liệu'}
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[11px] text-blue-600 font-bold hover:underline mt-1 inline-flex items-center gap-0.5"
                      >
                        Đổi tệp khác
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setFilePreview(null);
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white transition-colors"
                      title="Hủy chọn tệp"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Ghi chú / Chú thích tệp */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mô tả / Chú thích chi tiết
                </label>
                <input
                  type="text"
                  placeholder="VD: Màn hình nứt góc trên bên phải, Tem bảo hành số 01..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />

                {/* Gợi ý chú thích nhanh */}
                {categorySuggestions[fileType] && (
                  <div className="mt-2">
                    <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1 mb-1">
                      <Sparkles className="h-3 w-3 text-amber-500" /> Gợi ý nhanh:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {categorySuggestions[fileType].map((tag, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setCaption(tag)}
                          className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 border border-slate-200 text-[10px] font-medium text-slate-600 transition-colors"
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <UploadCloud className="h-4 w-4" />
                  <span>{uploading ? 'Đang tải lên...' : 'Lưu tệp đính kèm'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Xem Ảnh Phóng To */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md cursor-zoom-out animate-in fade-in duration-200"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-transparent flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewImage}
              alt="Enlarged"
              className="max-h-[82vh] max-w-full rounded-2xl shadow-2xl object-contain ring-1 ring-white/20"
            />
            <div className="mt-3 flex items-center gap-2">
              <a
                href={previewImage}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg backdrop-blur-md flex items-center gap-1.5 transition-colors"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Mở tab mới
              </a>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg backdrop-blur-md flex items-center gap-1.5 transition-colors"
              >
                <X className="h-3.5 w-3.5" /> Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrderAttachmentsManager;
