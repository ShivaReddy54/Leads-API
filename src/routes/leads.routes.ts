import { Router } from 'express';
import { createLead, getLead, listLeads, updateLead } from '../controllers/leads.controller.js';

const router = Router();

router.post('/api/leads', createLead);
router.get('/api/leads', listLeads);
router.get('/api/leads/:id', getLead);
router.patch('/api/leads/:id', updateLead);

export default router;
