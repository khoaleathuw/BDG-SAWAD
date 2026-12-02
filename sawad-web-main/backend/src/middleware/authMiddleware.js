// Kiểm tra người dùng đã đăng nhập chưa
export const requireAuth = (req, res, next) => {
    if (!req.session?.user) {
        return res.status(401).json({
            success: false,
            message: "Bạn cần đăng nhập để truy cập"
        });
    }

    next();
};

// Chỉ IT được phép truy cập
export const requireIT = (req, res, next) => {
    if (!req.session?.user) {
        return res.status(401).json({
            success: false,
            message: "Bạn chưa đăng nhập"
        });
    }

    if (req.session.user.role !== "IT") {
        return res.status(403).json({
            success: false,
            message: "Bạn không có quyền IT Admin"
        });
    }

    next();
};

// Chỉ nhân viên được phép truy cập
export const requireEmployee = (req, res, next) => {
    if (!req.session?.user) {
        return res.status(401).json({
            success: false,
            message: "Bạn chưa đăng nhập"
        });
    }

    if (req.session.user.role !== "EMPLOYEE") {
        return res.status(403).json({
            success: false,
            message: "Chỉ tài khoản nhân viên được phép"
        });
    }

    next();
};