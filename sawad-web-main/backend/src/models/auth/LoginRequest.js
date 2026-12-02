import { DataTypes } from "sequelize";
import { sequelize } from "../../config/db.js";

const LoginRequest = sequelize.define("LoginRequest", {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },

    user_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    otp_hash: {
        type: DataTypes.STRING(255),
        allowNull: false
    },

    status: {
        type: DataTypes.ENUM(
            "PENDING",
            "VERIFIED",
            "EXPIRED"
        ),
        defaultValue: "PENDING",
        allowNull: false
    },

    expires_at: {
        type: DataTypes.DATE,
        allowNull: false
    },

    attempts: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        allowNull: false
    },

    verified_at: {
        type: DataTypes.DATE,
        allowNull: true
    },

    ip_address: {
        type: DataTypes.STRING(45),
        allowNull: true
    },

    user_agent: {
        type: DataTypes.TEXT,
        allowNull: true
    }
}, {
    tableName: "login_requests",
    timestamps: true
});

export default LoginRequest;