import express from "express";
import { login, verifyOTP, getMe } from "../controllers/auth/authController.js";

const router = express.Router();

// POST /api/auth/login
router.post("/login", login);

// POST /api/auth/verify-otp
router.post("/verify-otp", verifyOTP);

// GET /api/auth/me
router.get("/me", getMe);

export default router;