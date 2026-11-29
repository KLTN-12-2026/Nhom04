'use strict';

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const bcrypt = require('bcryptjs');

/**
 * users: id, role_id, full_name, email, password_hash, phone, address, created_at, updated_at
 */
const User = sequelize.define('users', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  role_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 3,
    comment: '1=Admin, 2=Technician, 3=Customer',
  },
  full_name: {
    type: DataTypes.STRING(100),
    allowNull: false,
    comment: 'Họ và tên đầy đủ',
  },
  email: {
    type: DataTypes.STRING(100),
    allowNull: false,
    unique: true,
    validate: { isEmail: true },
  },
  password_hash: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  phone: {
    type: DataTypes.STRING(15),
    allowNull: true,
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  // Virtual fields (không có trong DB nhưng thêm cho chức năng)
  is_active: {
    type: DataTypes.VIRTUAL,
    get() { return true; },
  },
  last_login: {
    type: DataTypes.VIRTUAL,
    get() { return null; },
  },
  avatar_url: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
}, {
  tableName: 'users',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  hooks: {
    beforeCreate: async (user) => {
      if (user.password_hash) {
        const salt = parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12;
        user.password_hash = await bcrypt.hash(user.password_hash, salt);
      }
    },
    beforeUpdate: async (user) => {
      if (user.changed('password_hash')) {
        const salt = parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12;
        user.password_hash = await bcrypt.hash(user.password_hash, salt);
      }
    },
  },
});

User.prototype.comparePassword = async function (password) {
  return bcrypt.compare(password, this.password_hash);
};

User.prototype.toJSON = function () {
  const values = { ...this.get() };
  delete values.password_hash;
  return values;
};

module.exports = User;
