const express = require('express');
const analyticsController = require('../controllers/analyticsController');
const { authenticate } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/dashboard', analyticsController.dashboard);
router.get('/heatmap', analyticsController.heatmap);
router.get('/day/:dateKey', analyticsController.dayDetail);

module.exports = router;
