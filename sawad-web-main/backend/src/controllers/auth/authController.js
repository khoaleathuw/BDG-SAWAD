import bcrypt from "bcryptjs";
import crypto from "crypto";
import { User, LoginRequest, AuditLog } from "../../models/auth/authModels.js";
import { sendITOTP } from "../../config/mailer.js";
import { Op } from "sequelize";
// POST /api/auth/login
export const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Vui lòng nhập email và mật khẩu."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Chỉ chấp nhận email công ty
        if (!normalizedEmail.endsWith("@vn.srisawadpower.com")) {
            return res.status(403).json({
                success: false,
                message: "Chỉ chấp nhận email công ty."
            });
        }

        // Tìm tài khoản
        const user = await User.findOne({
            where: { email: normalizedEmail }
        });

        if (!user || !user.is_active) {
            return res.status(401).json({
                success: false,
                message: "Email hoặc mật khẩu không chính xác."
            });
        }

        // Kiểm tra mật khẩu
        const isPasswordValid = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: "Email hoặc mật khẩu không chính xác."
            });
        }

        // Tạo OTP 6 số bằng random bảo mật
        const otp = crypto.randomInt(100000, 1000000).toString();

        // Hash OTP
        const otpHash = await bcrypt.hash(otp, 10);

        // Thời hạn 5 phút
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        // Tạo yêu cầu OTP
        const loginRequest = await LoginRequest.create({
            user_id: user.id,
            otp_hash: otpHash,
            status: "PENDING",
            expires_at: expiresAt,
            attempts: 0,
            ip_address: req.ip,
            user_agent: req.headers["user-agent"] || null
        });

        // Gửi OTP về email IT
        await sendITOTP(otp, normalizedEmail);

        return res.status(200).json({
            success: true,
            message: "OTP đã được gửi đến bộ phận IT.",
            requestId: loginRequest.id
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Không thể xử lý đăng nhập lúc này."
        });
    }
};
// POST /api/auth/verify-otp
export const verifyOTP = async (req, res) => {
    try {
        const { requestId, otp } = req.body;

        if (!requestId || !otp) {
            return res.status(400).json({
                success: false,
                message: "Vui lòng nhập requestId và OTP."
            });
        }

        if (!/^\d{6}$/.test(String(otp))) {
            return res.status(400).json({
                success: false,
                message: "OTP phải gồm 6 chữ số."
            });
        }

        const loginRequest = await LoginRequest.findByPk(requestId);

        if (!loginRequest) {
            return res.status(404).json({
                success: false,
                message: "Yêu cầu đăng nhập không tồn tại."
            });
        }

        if (loginRequest.status !== "PENDING") {
            return res.status(400).json({
                success: false,
                message: "OTP không còn hiệu lực."
            });
        }

        if (loginRequest.attempts >= 5) {
            loginRequest.status = "EXPIRED";
            await loginRequest.save();

            return res.status(429).json({
                success: false,
                message: "Bạn đã nhập sai OTP quá số lần cho phép."
            });
        }

        if (new Date() > loginRequest.expires_at) {
            loginRequest.status = "EXPIRED";
            await loginRequest.save();

            return res.status(400).json({
                success: false,
                message: "OTP đã hết hạn."
            });
        }

      // Kiểm tra OTP hash
const isOTPValid = await bcrypt.compare(
    String(otp),
    loginRequest.otp_hash
);

// OTP sai → tăng attempts một cách atomic
if (!isOTPValid) {
    await LoginRequest.increment("attempts", {
        where: {
            id: loginRequest.id,
            status: "PENDING",
            attempts: { [Op.lt]: 5 },
            expires_at: { [Op.gt]: new Date() }
        }
    });

    const updatedRequest = await LoginRequest.findByPk(loginRequest.id);

    if (updatedRequest.attempts >= 5) {
        await LoginRequest.update(
            { status: "EXPIRED" },
            {
                where: {
                    id: loginRequest.id,
                    status: "PENDING"
                }
            }
        );

        return res.status(429).json({
            success: false,
            message: "Bạn đã nhập sai OTP 5 lần. Yêu cầu đã bị khóa."
        });
    }

    return res.status(401).json({
        success: false,
        message: "OTP không chính xác.",
        attemptsRemaining: Math.max(
            0,
            5 - updatedRequest.attempts
        )
    });
}

// Tìm và kiểm tra tài khoản
const user = await User.findByPk(loginRequest.user_id);

if (!user || !user.is_active) {
    await LoginRequest.update(
        { status: "EXPIRED" },
        { where: { id: loginRequest.id, status: "PENDING" } }
    );

    return res.status(401).json({
        success: false,
        message: "Tài khoản không còn hoạt động."
    });
}

// Claim OTP: chỉ 1 request có thể chuyển PENDING → VERIFIED
const [claimed] = await LoginRequest.update(
    {
        status: "VERIFIED",
        verified_at: new Date()
    },
    {
        where: {
            id: loginRequest.id,
            status: "PENDING",
            attempts: { [Op.lt]: 5 },
            expires_at: { [Op.gt]: new Date() }
        }
    }
);

if (claimed !== 1) {
    return res.status(400).json({
        success: false,
        message: "OTP đã hết hạn hoặc đã được sử dụng."
    });
}

// Tạo Session mới chống session fixation
req.session.regenerate((err) => {
    if (err) {
        console.error("Session regenerate error:", err);

        return res.status(500).json({
            success: false,
            message: "Không thể tạo phiên đăng nhập."
        });
    }

    req.session.user = {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role
    };

    req.session.save((saveError) => {
        if (saveError) {
            console.error("Session save error:", saveError);

            req.session.destroy(() => {});

            return res.status(500).json({
                success: false,
                message: "Không thể lưu phiên đăng nhập."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Đăng nhập thành công.",
            user: {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });
    });
});

    } catch (error) {
        console.error("Verify OTP error:", error);

        return res.status(500).json({
            success: false,
            message: "Không thể xác minh OTP lúc này."
        });
    }
};
// GET /api/auth/me
export const getMe = async (req, res) => {
    try {
        // Kiểm tra Session
        if (!req.session.user) {
            return res.status(401).json({
                success: false,
                message: "Bạn chưa đăng nhập."
            });
        }

        // Trả về thông tin người dùng hiện tại
        return res.status(200).json({
            success: true,
            user: req.session.user
        });

    } catch (error) {
        console.error("Get me error:", error);

        return res.status(500).json({
            success: false,
            message: "Không thể lấy thông tin tài khoản."
        });
    }
};
// POST /api/auth/logout
export const logout = async (req, res) => {
    try {
        req.session.destroy((error) => {
            if (error) {
                console.error("Logout error:", error);

                return res.status(500).json({
                    success: false,
                    message: "Không thể đăng xuất lúc này."
                });
            }

            res.clearCookie("sawad.sid", {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax"
            });

            return res.status(200).json({
                success: true,
                message: "Đăng xuất thành công."
            });
        });
    } catch (error) {
        console.error("Logout error:", error);

        return res.status(500).json({
            success: false,
            message: "Không thể đăng xuất lúc này."
        });
    }
};