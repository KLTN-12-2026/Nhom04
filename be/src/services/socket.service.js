'use strict';

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const jwtConfig = require('../config/jwt');

let io = null;

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Middleware xác thực JWT cho socket connection
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (token) {
        const cleanToken = token.startsWith('Bearer ') ? token.slice(7) : token;
        const decoded = jwt.verify(cleanToken, jwtConfig.secret);
        socket.user = decoded;
      }
    } catch (err) {
      console.warn('⚠️ Socket connection without valid JWT token (anonymous guest)');
    }
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    if (user) {
      // Tham gia phòng cá nhân theo user id
      const userRoom = `user_${user.id}`;
      socket.join(userRoom);

      // Tham gia phòng theo vai trò (admin, technician, customer)
      if (user.role) {
        const roleRoom = `role_${user.role.toLowerCase()}`;
        socket.join(roleRoom);
      }

      console.log(`🔌 [Socket.IO] User ${user.email} (ID: ${user.id}, Role: ${user.role}) connected: ${socket.id}`);
    } else {
      console.log(`🔌 [Socket.IO] Guest connected: ${socket.id}`);
    }

    // Lắng nghe sự kiện người dùng tự join phòng bổ sung nếu cần
    socket.on('join_room', (roomName) => {
      socket.join(roomName);
    });

    socket.on('disconnect', (reason) => {
      // Disconnect cleanly
    });
  });

  return io;
};

const getIO = () => {
  if (!io) {
    throw new Error('Socket.io chưa được khởi tạo!');
  }
  return io;
};

/**
 * Gửi thông báo đến 1 user cụ thể
 */
const sendToUser = (userId, event, payload) => {
  if (!io) return;
  io.to(`user_${userId}`).emit(event, payload);
};

/**
 * Gửi thông báo đến toàn bộ người dùng thuộc 1 role
 * (admin, technician, customer)
 */
const sendToRole = (role, event, payload) => {
  if (!io) return;
  io.to(`role_${role.toLowerCase()}`).emit(event, payload);
};

/**
 * Gửi thông báo cho toàn bộ hệ thống
 */
const broadcast = (event, payload) => {
  if (!io) return;
  io.emit(event, payload);
};

module.exports = {
  initSocket,
  getIO,
  sendToUser,
  sendToRole,
  broadcast,
};
