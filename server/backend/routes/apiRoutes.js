const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/authMiddleware');
const {
    getAllProperties,
    getPropertyById,
    createProperty,
    saveBuyerSelections,
    getReceivedCustomizations
} = require('../controllers/propertyController');
const {
  initiateBookingPayment,
  getPaymentStatus,
  mpesaWebhook
} = require('../controllers/paymentController');
const {
    getMyListings,
    updateProperty,
    deleteProperty,
    getMyPurchases,
    
} = require('../controllers/dashboardController');

// Public Routes (No login required)
router.get('/properties', getAllProperties);
router.post('/webhooks/mpesa', mpesaWebhook);

// Developer dashboard (Member 4). "mine" MUST come before '/properties/:id', or :id would match "mine".
router.get('/properties/mine', requireAuth, getMyListings);
router.get('/properties/:id', getPropertyById);
router.get('/customizations/received', requireAuth, getReceivedCustomizations);

// Protected Routes (Requires valid Supabase Bearer token)
router.post('/properties', requireAuth, createProperty);
router.put('/properties/:id', requireAuth, updateProperty);
router.delete('/properties/:id', requireAuth, deleteProperty);
router.post('/customizations', requireAuth, saveBuyerSelections);

// Payment & booking routes
router.post('/payments/book', requireAuth, initiateBookingPayment);
router.get('/payments/status/:id', requireAuth, getPaymentStatus);

// Buyer dashboard (Member 4)
router.get('/purchases/me', requireAuth, getMyPurchases);

module.exports = router;