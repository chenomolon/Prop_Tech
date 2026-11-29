const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/authMiddleware');
const {
    getAllProperties,
    getPropertyById,
    createProperty,
    saveBuyerSelections
} = require('../controllers/propertyController');
const { initiateBookingPayment } = require('../controllers/paymentController');
const {
    getMyListings,
    updateProperty,
    deleteProperty,
    getMyPurchases,
    
} = require('../controllers/dashboardController');

// Public Routes (No login required)
router.get('/properties', getAllProperties);

// Developer dashboard (Member 4). "mine" MUST come before '/properties/:id', or :id would match "mine".
router.get('/properties/mine', requireAuth, getMyListings);

router.get('/properties/:id', getPropertyById);

// Protected Routes (Requires valid Supabase Bearer token)
router.post('/properties', requireAuth, createProperty);
router.put('/properties/:id', requireAuth, updateProperty);
router.delete('/properties/:id', requireAuth, deleteProperty);
router.post('/customizations', requireAuth, saveBuyerSelections);
router.post('/payments/book', requireAuth, initiateBookingPayment);

// Buyer dashboard (Member 4)
router.get('/purchases/me', requireAuth, getMyPurchases);

module.exports = router;