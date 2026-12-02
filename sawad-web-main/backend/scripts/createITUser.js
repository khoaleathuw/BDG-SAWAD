import prompt from "prompt-sync";
import bcrypt from "bcryptjs";
import { connectDB, sequelize } from "../src/config/db.js";
import { User } from "../src/models/auth/authModels.js";

const ask = prompt({ echo: "" });
const askPassword = prompt({ echo: "*" });
const createITUser = async () => {
    try {
        await connectDB();

        console.log("\n=== CREATE SAWAD IT ACCOUNT ===\n");

       const fullName = ask("Họ và tên IT: ");
       const email = ask("Email công ty: ").trim().toLowerCase();
       const password = askPassword("Mật khẩu: ");
       const confirmPassword = askPassword("Nhập lại mật khẩu: ");

        if (!fullName || !email || !password) {
            throw new Error("Không được để trống thông tin.");
        }

        if (!email.endsWith("@vn.srisawadpower.com")) {
            throw new Error("Email không thuộc domain công ty.");
        }

        if (password.length < 8) {
            throw new Error("Mật khẩu phải có ít nhất 8 ký tự.");
        }

        if (password !== confirmPassword) {
            throw new Error("Mật khẩu nhập lại không khớp.");
        }

        const existingUser = await User.findOne({ where: { email } });

        if (existingUser) {
            throw new Error("Email này đã tồn tại.");
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const newUser = await User.create({
            full_name: fullName,
            email,
            password_hash: passwordHash,
            role: "IT",
            is_active: true
        });

        console.log("\nTạo tài khoản IT thành công!");
        console.log("ID:", newUser.id);
        console.log("Email:", newUser.email);
        console.log("Role:", newUser.role);

    } catch (error) {
        console.error("\nLỗi:", error.message);
    } finally {
        await sequelize.close();
    }
};

createITUser();