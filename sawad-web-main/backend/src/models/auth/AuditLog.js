import { DataTypes } from "sequelize";
import { sequelize } from "../../config/db.js";

const AuditLog = sequelize.define("AuditLog", {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },

    user_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },

    actor_email: {
        type: DataTypes.STRING(150),
        allowNull: true
    },

    action: {
        type: DataTypes.STRING(100),
        allowNull: false
    },

    details: {
        type: DataTypes.TEXT,
        allowNull: true
    },

    ip_address: {
        type: DataTypes.STRING(45),
        allowNull: true
    }
}, {
    tableName: "audit_logs",
    timestamps: true
});

export default AuditLog;