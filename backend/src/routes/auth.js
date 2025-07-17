const express = require('express');
const { body, validationResult } = require('express-validator');
const {
  registerTrainer,
  createClientAccount,
  getUserProfile,
  updateUserProfile,
  changePassword,
  disableAccount,
  enableAccount,
  getTrainerClients,
  getClientTrainer,
  verifyToken
} = require('../controllers/authController');
const {
  verifyToken: verifyTokenMiddleware,
  requireTrainer,
  requireClient,
  requireAdmin,
  requireTrainerOrAdmin,
  authRateLimit
} = require('../middleware/auth');

const router = express.Router();

// Validation middleware
const validateRegistration = [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters long'),
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('phone').optional().isMobilePhone('any').withMessage('Invalid phone number'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }
    next();
  }
];

const validateClientRegistration = [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters long'),
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('trainerId').notEmpty().withMessage('Trainer ID is required'),
  body('phone').optional().isMobilePhone('any').withMessage('Invalid phone number'),
  body('dateOfBirth').optional().isISO8601().toDate().withMessage('Invalid date format'),
  body('goals').optional().isArray().withMessage('Goals must be an array'),
  body('medicalConditions').optional().isArray().withMessage('Medical conditions must be an array'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }
    next();
  }
];

const validateProfileUpdate = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('phone').optional().isMobilePhone('any').withMessage('Invalid phone number'),
  body('dateOfBirth').optional().isISO8601().toDate().withMessage('Invalid date format'),
  body('goals').optional().isArray().withMessage('Goals must be an array'),
  body('medicalConditions').optional().isArray().withMessage('Medical conditions must be an array'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }
    next();
  }
];

const validatePasswordChange = [
  body('newPassword').isLength({ min: 8 }).withMessage('Password must be at least 8 characters long'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }
    next();
  }
];

// Public routes (no authentication required)
router.post('/register/trainer', 
  authRateLimit(15 * 60 * 1000, 5), // 5 attempts per 15 minutes
  validateRegistration,
  registerTrainer
);

router.post('/register/client',
  authRateLimit(15 * 60 * 1000, 5), // 5 attempts per 15 minutes
  validateClientRegistration,
  createClientAccount
);

// Protected routes (authentication required)
router.use(verifyTokenMiddleware); // All routes below require authentication

// Token verification
router.post('/verify', verifyToken);

// Profile management
router.get('/profile', getUserProfile);
router.put('/profile', validateProfileUpdate, updateUserProfile);
router.put('/password', validatePasswordChange, changePassword);

// Trainer-specific routes
router.get('/clients', requireTrainer, getTrainerClients);

// Client-specific routes
router.get('/trainer', requireClient, getClientTrainer);

// Admin-only routes
router.put('/users/:userId/disable', requireAdmin, disableAccount);
router.put('/users/:userId/enable', requireAdmin, enableAccount);

// Health check for authenticated routes
router.get('/health', (req, res) => {
  res.json({
    message: 'Auth routes are working',
    user: {
      uid: req.user.uid,
      email: req.user.email,
      role: req.user.role
    },
    timestamp: new Date().toISOString()
  });
});

module.exports = router; 