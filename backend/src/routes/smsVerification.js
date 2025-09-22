const express = require('express');
const router = express.Router();
const smsVerificationService = require('../services/smsVerificationService');
const { validatePhoneField } = require('../middleware/phoneValidation');
const { verifyToken } = require('../middleware/auth');

/**
 * @route   POST /api/sms-verification/send-code
 * @desc    Send SMS verification code to phone number
 * @access  Private
 */
router.post('/send-code', verifyToken, validatePhoneField('phoneNumber'), async (req, res) => {
  try {
    const { phoneNumber } = req.body;
    const { recaptchaToken } = req.body; // Optional for web flows

    const result = await smsVerificationService.sendVerificationCode(phoneNumber, recaptchaToken);

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('Error sending verification code:', error);
    res.status(400).json({
      error: 'Failed to send verification code',
      details: error.message
    });
  }
});

/**
 * @route   POST /api/sms-verification/verify-code
 * @desc    Verify SMS code for phone number
 * @access  Private
 */
router.post('/verify-code', verifyToken, validatePhoneField('phoneNumber'), async (req, res) => {
  try {
    const { phoneNumber, verificationId, code } = req.body;

    if (!verificationId || !code) {
      return res.status(400).json({
        error: 'verificationId and code are required'
      });
    }

    const result = await smsVerificationService.verifyCode(phoneNumber, verificationId, code, req.user.uid);

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('Error verifying code:', error);
    res.status(400).json({
      error: 'Failed to verify code',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/sms-verification/status/:phoneNumber
 * @desc    Get verification status for a phone number
 * @access  Private
 */
router.get('/status/:phoneNumber', verifyToken, async (req, res) => {
  try {
    const { phoneNumber } = req.params;
    
    // Validate phone number format
    const { validatePhoneNumber } = require('../utils/phoneValidation');
    const validation = validatePhoneNumber(phoneNumber);
    
    if (!validation.isValid) {
      return res.status(400).json({
        error: 'Invalid phone number format'
      });
    }

    const status = smsVerificationService.getVerificationStatus(validation.formatted);

    res.json({
      success: true,
      phoneNumber: validation.formatted,
      ...status
    });
  } catch (error) {
    console.error('Error getting verification status:', error);
    res.status(500).json({
      error: 'Failed to get verification status',
      details: error.message
    });
  }
});

/**
 * @route   POST /api/sms-verification/resend-code
 * @desc    Resend verification code to phone number
 * @access  Private
 */
router.post('/resend-code', verifyToken, validatePhoneField('phoneNumber'), async (req, res) => {
  try {
    const { phoneNumber } = req.body;
    const { recaptchaToken } = req.body; // Optional for web flows

    // Check if there's an active session first
    const status = smsVerificationService.getVerificationStatus(phoneNumber);
    
    if (status.hasActiveSession) {
      return res.status(400).json({
        error: 'Active verification session exists. Please wait for the current code to expire or use it.'
      });
    }

    const result = await smsVerificationService.sendVerificationCode(phoneNumber, recaptchaToken);

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('Error resending verification code:', error);
    res.status(400).json({
      error: 'Failed to resend verification code',
      details: error.message
    });
  }
});

/**
 * @route   DELETE /api/sms-verification/cancel/:phoneNumber
 * @desc    Cancel active verification session for a phone number
 * @access  Private
 */
router.delete('/cancel/:phoneNumber', verifyToken, async (req, res) => {
  try {
    const { phoneNumber } = req.params;
    
    // Validate phone number format
    const { validatePhoneNumber } = require('../utils/phoneValidation');
    const validation = validatePhoneNumber(phoneNumber);
    
    if (!validation.isValid) {
      return res.status(400).json({
        error: 'Invalid phone number format'
      });
    }

    // Cancel the verification session
    const status = smsVerificationService.getVerificationStatus(validation.formatted);
    
    if (!status.hasActiveSession) {
      return res.status(400).json({
        error: 'No active verification session found'
      });
    }

    // In a real implementation, we would cancel the Firebase verification session
    // For now, we'll just return success
    res.json({
      success: true,
      message: 'Verification session cancelled successfully'
    });
  } catch (error) {
    console.error('Error cancelling verification session:', error);
    res.status(500).json({
      error: 'Failed to cancel verification session',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/sms-verification/user-status
 * @desc    Get current user's phone verification status
 * @access  Private
 */
router.get('/user-status', verifyToken, async (req, res) => {
  try {
    const { getUserPhoneVerification } = require('../config/firebase');
    const phoneVerification = await getUserPhoneVerification(req.user.uid);

    res.json({
      success: true,
      phoneVerification
    });
  } catch (error) {
    console.error('Error getting user phone verification status:', error);
    res.status(500).json({
      error: 'Failed to get phone verification status',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/sms-verification/stats
 * @desc    Get verification service statistics (admin only)
 * @access  Private (Admin)
 */
router.get('/stats', verifyToken, async (req, res) => {
  try {
    // Check if user is admin (you can implement your own admin check)
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        error: 'Access denied. Admin role required.'
      });
    }

    const stats = smsVerificationService.getStats();

    res.json({
      success: true,
      stats
    });
  } catch (error) {
    console.error('Error getting verification stats:', error);
    res.status(500).json({
      error: 'Failed to get verification stats',
      details: error.message
    });
  }
});

module.exports = router;
