import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

// Chống HTML Injection khi đưa email vào nội dung HTML
const escapeHTML = (value) => {
    return String(value).replace(/[&<>"']/g, (char) => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[char];
    });
};

export const sendITOTP = async (otp, employeeEmail) => {
    const safeEmail = escapeHTML(employeeEmail);

    return await transporter.sendMail({
        from: `"SAWAD Security" <${process.env.SMTP_USER}>`,
        to: process.env.IT_EMAIL,
        subject: "[SAWAD] Yêu cầu xác minh đăng nhập",

        text: `Nhân viên ${employeeEmail} đang yêu cầu đăng nhập SAWAD.

OTP xác minh: ${otp}

Mã có hiệu lực trong 5 phút.
Nếu không phải bạn đang xử lý yêu cầu này, vui lòng bỏ qua.`,

        html: `
            <div style="font-family:Arial,sans-serif;padding:20px;">
                <h2>SAWAD - Login Verification</h2>
                <p>Nhân viên <b>${safeEmail}</b> đang yêu cầu đăng nhập.</p>
                <p>Mã OTP xác minh của IT:</p>
                <h1 style="letter-spacing:8px;color:#2563eb;">${otp}</h1>
                <p>Mã có hiệu lực trong <b>5 phút</b>.</p>
                <p>Vui lòng không chia sẻ mã này với người yêu cầu đăng nhập.</p>
            </div>
        `
    });
};

export default transporter;