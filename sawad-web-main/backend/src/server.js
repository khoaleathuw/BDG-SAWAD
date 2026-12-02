
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { sessionMiddleware } from "./config/session.js";
import { connectDB, sequelize } from "./config/db.js";
import vehicleRoutes from "./routes/vehicleRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import "./models/auth/authModels.js";
// Load cấu hình môi trường local
dotenv.config({ path: ".env.local" });

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware

app.use(cors({
    origin: [
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "http://192.168.89.182:8080"
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true
}));


app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// Session đăng nhập SAWAD
app.use(sessionMiddleware);

// Kiểm tra backend
app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "SAWAD Local Backend is running!"
    });
});

// Đăng ký API routes
app.use("/api", vehicleRoutes);
app.use("/api/auth", authRoutes);

// Xử lý API không tồn tại
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `API không tồn tại: ${req.method} ${req.originalUrl}`
    });
});

// Xử lý lỗi
app.use((err, req, res, next) => {
    console.error("Backend error:", err);

    res.status(500).json({
        success: false,
        message: "Lỗi máy chủ",
        error: process.env.NODE_ENV === "development"
            ? err.message
            : undefined
    });
});

// Khởi động server
const startServer = async () => {
    try {
        console.log("Đang kết nối MySQL local...");

        await connectDB();

        await sequelize.sync();

        console.log("MySQL local đã kết nối thành công!");
        console.log("Database và tables đã sẵn sàng!");

        app.listen(PORT, () => {
            console.log("----------------------------------");
            console.log("SAWAD LOCAL SERVER");
            console.log(`Backend: http://localhost:${PORT}`);
            console.log(`Database: ${process.env.DB_NAME}`);
            console.log("----------------------------------");
        });

    } catch (error) {
        console.error("Không thể khởi động backend:", error);
        process.exit(1);
    }
};

startServer();
