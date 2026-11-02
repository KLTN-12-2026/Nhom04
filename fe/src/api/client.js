import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Gắn Token tự động vào header cho mọi request
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('repair_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Xử lý response tập trung
api.interceptors.response.use(
  (response) => {
    // Trả về thẳng data payload (thường là { status: 'success', data: ... })
    return response.data;
  },
  (error) => {
    if (error.response && error.response.status === 401) {
      // Token hết hạn hoặc không hợp lệ -> dispatch event để AuthContext xử lý
      // Dùng custom event thay vì window.location.href để tránh full page reload
      const currentPath = window.location.pathname;
      if (currentPath !== '/login') {
        localStorage.removeItem('repair_token');
        localStorage.removeItem('repair_user');
        window.dispatchEvent(new CustomEvent('auth:logout'));
      }
    }
    
    // Chuẩn hóa thông điệp lỗi cho UI dễ hiển thị
    const message =
      error.response?.data?.message ||
      error.response?.data?.errors?.[0]?.message ||
      error.message ||
      'Đã có lỗi xảy ra. Vui lòng thử lại.';
    
    return Promise.reject(new Error(message));
  }
);

export default api;
