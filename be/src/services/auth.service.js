'use strict';

const jwt  = require('jsonwebtoken');
const jwtConfig = require('../config/jwt');
const { User, Role } = require('../models');

const register = async (data) => {
  const { full_name, email, phone, password, address } = data;

  const existingUser = await User.findOne({ where: { email } });
  if (existingUser) {
    const err = new Error('Email đã được sử dụng bởi tài khoản khác');
    err.statusCode = 409;
    throw err;
  }

  const newUser = await User.create({
    full_name, email,
    phone:         phone || null,
    password_hash: password,
    role_id:       3,
    address:       address || null,
  });

  const user = await User.findOne({
    where: { id: newUser.id },
    include: [{ model: Role, as: 'role', attributes: ['id', 'role_name'] }],
    attributes: { exclude: ['password_hash'] },
  });
  return user;
};

const login = async (email, password) => {
  const user = await User.findOne({
    where: { email },
    include: [{ model: Role, as: 'role', attributes: ['id', 'role_name'] }],
  });

  if (!user) {
    const err = new Error('Email không tồn tại');
    err.statusCode = 401;
    throw err;
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    const err = new Error('Mật khẩu không chính xác');
    err.statusCode = 401;
    throw err;
  }

  const payload = {
    id:      user.id,
    email:   user.email,
    role_id: user.role_id,
    role:    user.role ? user.role.role_name : null,
  };

  const accessToken = jwt.sign(payload, jwtConfig.secret, { expiresIn: jwtConfig.expiresIn });
  const userData    = user.toJSON();
  return { accessToken, user: userData };
};

const getProfile = async (userId) => {
  const user = await User.findByPk(userId, {
    include: [{ model: Role, as: 'role', attributes: ['id', 'role_name', 'description'] }],
    attributes: { exclude: ['password_hash'] },
  });
  if (!user) {
    const err = new Error('Tài khoản không tồn tại');
    err.statusCode = 404;
    throw err;
  }
  return user;
};

const updateProfile = async (userId, data) => {
  const user = await User.findByPk(userId);
  if (!user) {
    const err = new Error('Tài khoản không tồn tại');
    err.statusCode = 404;
    throw err;
  }
  const allowedFields = ['full_name', 'phone', 'address'];
  const updateData = {};
  allowedFields.forEach((f) => { if (data[f] !== undefined) updateData[f] = data[f]; });
  await user.update(updateData);
  return getProfile(userId);
};

const changePassword = async (userId, currentPassword, newPassword) => {
  const user = await User.findByPk(userId);
  if (!user) {
    const err = new Error('Tài khoản không tồn tại');
    err.statusCode = 404;
    throw err;
  }
  const isValid = await user.comparePassword(currentPassword);
  if (!isValid) {
    const err = new Error('Mật khẩu hiện tại không chính xác');
    err.statusCode = 400;
    throw err;
  }
  await user.update({ password_hash: newPassword });
  return { message: 'Đổi mật khẩu thành công' };
};

module.exports = { register, login, getProfile, updateProfile, changePassword };
