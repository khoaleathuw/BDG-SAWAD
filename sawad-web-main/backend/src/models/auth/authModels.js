import User from "./User.js";
import LoginRequest from "./LoginRequest.js";
import AuditLog from "./AuditLog.js";

// Một User có nhiều lần yêu cầu đăng nhập
User.hasMany(LoginRequest, {
    foreignKey: "user_id",
    onDelete: "CASCADE"
});

LoginRequest.belongsTo(User, {
    foreignKey: "user_id"
});

// Một User có nhiều bản ghi nhật ký
User.hasMany(AuditLog, {
    foreignKey: "user_id",
    onDelete: "SET NULL"
});

AuditLog.belongsTo(User, {
    foreignKey: "user_id"
});

export {
    User,
    LoginRequest,
    AuditLog
};