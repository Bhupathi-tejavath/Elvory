const express = require('express');
const adminController = require('../controllers/adminController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

// Strictly restricted to the single administrator account
router.use(authenticate, requireRole('admin'));

router.get('/overview', adminController.getOverview);
router.get('/users', adminController.listUsers);
router.patch('/users/:id/status', adminController.updateUserStatus);
router.delete('/users/:id', adminController.deleteUser);
router.get('/activity', adminController.getPlatformActivity);
router.get('/notifications', adminController.getNotificationDelivery);
router.post('/notifications/test', adminController.sendAdminTestNotification);

router.get('/categories', adminController.listGlobalCategories);
router.post('/categories', adminController.createGlobalCategory);
router.patch('/categories/:id', adminController.updateGlobalCategory);
router.delete('/categories/:id', adminController.deleteGlobalCategory);

router.get('/reports', adminController.listReports);
router.patch('/reports/:id', adminController.reviewReport);
router.delete('/reports/:id', adminController.deleteReport);

router.get('/settings', adminController.getSettings);
router.patch('/settings', adminController.updateSettings);

module.exports = router;
