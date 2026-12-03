import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import { kirimPesanChatbot } from '../controllers/chatbot.controller.js';

const router = Router();

router.use(authenticate);
router.post('/chat', kirimPesanChatbot);

export default router;
