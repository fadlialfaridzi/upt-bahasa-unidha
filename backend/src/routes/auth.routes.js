import { Router } from 'express';
import {
  register,
  login,
  requestRegistrationOtp,
  verifyRegistrationOtp,
  getProfile,
  forgotPassword,
  verifyOtp,
  resetPassword,
  switchRole,
  grantRoleEkstra,
  updateProfile,
  uploadFotoProfilHandler,
  changePassword,
} from '../controllers/auth.controller.js';
import { authenticate, authorizeAdmin } from '../middlewares/auth.middleware.js';
import { createIpRateLimiter } from '../middlewares/auth-rate-limit.middleware.js';
import { uploadFotoProfil } from '../middlewares/upload.middleware.js';

const router = Router();
const loginIpLimit = createIpRateLimiter({ limit: 30, windowMs: 15 * 60 * 1000 });
const otpRequestIpLimit = createIpRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const otpVerifyIpLimit = createIpRateLimiter({ limit: 20, windowMs: 15 * 60 * 1000 });
const registrationIpLimit = createIpRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const passwordChangeIpLimit = createIpRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

// ─── Publik ───────────────────────────────────────────────────────────────────
router.post('/register/request-otp', otpRequestIpLimit, requestRegistrationOtp);
router.post('/register/verify-otp',  otpVerifyIpLimit, verifyRegistrationOtp);
router.post('/register',             registrationIpLimit, register);
router.post('/login',                loginIpLimit, login);

// ─── Reset Password (OTP) ─────────────────────────────────────────────────────
router.post('/forgot-password',  otpRequestIpLimit, forgotPassword);
router.post('/verify-otp',       otpVerifyIpLimit, verifyOtp);
router.post('/reset-password',   resetPassword);

// ─── Butuh login ─────────────────────────────────────────────────────────────
router.get('/profile',           authenticate, getProfile);
router.put('/profile',           authenticate, updateProfile);
router.post('/profile/foto',     authenticate, uploadFotoProfil, uploadFotoProfilHandler);
router.put('/change-password',   authenticate, passwordChangeIpLimit, changePassword);
router.post('/switch-role',      authenticate, switchRole);

// ─── Hanya super_admin ───────────────────────────────────────────────────────
router.post('/grant-role-ekstra', authenticate, authorizeAdmin, grantRoleEkstra);

export default router;
