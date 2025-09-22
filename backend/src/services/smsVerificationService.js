const { auth, updateUserPhoneVerification, getUserPhoneVerification } = require('../config/firebase');
const { validatePhoneNumber } = require('../utils/phoneValidation');

/**
 * SMS Verification Service using Firebase Authentication
 * Handles phone number verification via SMS codes
 */
class SMSVerificationService {
  constructor() {
    this.verificationAttempts = new Map(); // Track attempts per phone number
    this.rateLimits = {
      maxAttemptsPerHour: 5,
      maxAttemptsPerDay: 20,
      cooldownMinutes: 2
    };
  }

  /**
   * Generate and send verification code via Firebase
   * @param {string} phoneNumber - Phone number in E.164 format
   * @param {string} recaptchaToken - reCAPTCHA token for web flows
   * @returns {Promise<Object>} Verification session info
   */
  async sendVerificationCode(phoneNumber, recaptchaToken = null) {
    try {
      // Validate phone number format
      const validation = validatePhoneNumber(phoneNumber);
      if (!validation.isValid) {
        throw new Error(`Invalid phone number: ${validation.error}`);
      }

      // Check rate limiting
      const rateLimitCheck = this.checkRateLimit(phoneNumber);
      if (!rateLimitCheck.allowed) {
        throw new Error(`Rate limit exceeded: ${rateLimitCheck.message}`);
      }

      // For Firebase phone auth, we need to create a verification session
      // This would typically be done on the frontend, but we can simulate it here
      const verificationId = this.generateVerificationId();
      const code = this.generateVerificationCode();
      
      // Store verification attempt
      this.recordVerificationAttempt(phoneNumber, verificationId, code);

      // In a real implementation, Firebase would send the SMS
      // For now, we'll simulate the SMS delivery
      console.log(`📱 SMS verification code ${code} sent to ${phoneNumber}`);

      return {
        success: true,
        verificationId,
        phoneNumber: validation.formatted,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
        message: 'Verification code sent successfully'
      };
    } catch (error) {
      console.error('Error sending verification code:', error);
      throw error;
    }
  }

  /**
   * Verify the SMS code
   * @param {string} phoneNumber - Phone number in E.164 format
   * @param {string} verificationId - Verification session ID
   * @param {string} code - User-submitted verification code
   * @param {string} userId - User ID to update profile
   * @returns {Promise<Object>} Verification result
   */
  async verifyCode(phoneNumber, verificationId, code, userId = null) {
    try {
      // Validate phone number format
      const validation = validatePhoneNumber(phoneNumber);
      if (!validation.isValid) {
        throw new Error(`Invalid phone number: ${validation.error}`);
      }

      // Get stored verification attempt
      const attempt = this.verificationAttempts.get(phoneNumber);
      if (!attempt || attempt.verificationId !== verificationId) {
        throw new Error('Invalid verification session');
      }

      // Check if code has expired
      if (new Date() > attempt.expiresAt) {
        this.verificationAttempts.delete(phoneNumber);
        throw new Error('Verification code has expired');
      }

      // Check if code matches
      if (attempt.code !== code) {
        // Increment failed attempts
        attempt.failedAttempts = (attempt.failedAttempts || 0) + 1;
        
        if (attempt.failedAttempts >= 3) {
          // Too many failed attempts, invalidate session
          this.verificationAttempts.delete(phoneNumber);
          throw new Error('Too many failed attempts. Please request a new code.');
        }
        
        throw new Error('Invalid verification code');
      }

      // Verification successful
      const result = {
        success: true,
        phoneNumber: validation.formatted,
        verifiedAt: new Date(),
        message: 'Phone number verified successfully'
      };

      // Store verification status in user profile if userId provided
      if (userId) {
        try {
          const verificationData = {
            verificationId,
            verifiedAt: result.verifiedAt,
            metadata: validation.metadata
          };
          
          await updateUserPhoneVerification(userId, validation.formatted, verificationData);
          result.userProfileUpdated = true;
        } catch (profileError) {
          console.warn('Failed to update user profile with verification status:', profileError);
          // Don't fail the verification if profile update fails
        }
      }

      // Clean up verification attempt
      this.verificationAttempts.delete(phoneNumber);

      return result;
    } catch (error) {
      console.error('Error verifying code:', error);
      throw error;
    }
  }

  /**
   * Check rate limiting for phone number
   * @param {string} phoneNumber - Phone number to check
   * @returns {Object} Rate limit status
   */
  checkRateLimit(phoneNumber) {
    const now = new Date();
    const attempts = this.verificationAttempts.get(phoneNumber);

    if (!attempts) {
      return { allowed: true };
    }

    // Check hourly limit
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const hourlyAttempts = attempts.attempts.filter(
      attempt => attempt.timestamp > oneHourAgo
    );

    if (hourlyAttempts.length >= this.rateLimits.maxAttemptsPerHour) {
      return {
        allowed: false,
        message: 'Too many attempts this hour. Please try again later.'
      };
    }

    // Check daily limit
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const dailyAttempts = attempts.attempts.filter(
      attempt => attempt.timestamp > oneDayAgo
    );

    if (dailyAttempts.length >= this.rateLimits.maxAttemptsPerDay) {
      return {
        allowed: false,
        message: 'Daily limit exceeded. Please try again tomorrow.'
      };
    }

    // Check cooldown period
    const lastAttempt = attempts.attempts[attempts.attempts.length - 1];
    const cooldownEnd = new Date(lastAttempt.timestamp.getTime() + this.rateLimits.cooldownMinutes * 60 * 1000);

    if (now < cooldownEnd) {
      const remainingMinutes = Math.ceil((cooldownEnd - now) / (60 * 1000));
      return {
        allowed: false,
        message: `Please wait ${remainingMinutes} minute(s) before requesting another code.`
      };
    }

    return { allowed: true };
  }

  /**
   * Record a verification attempt
   * @param {string} phoneNumber - Phone number
   * @param {string} verificationId - Verification session ID
   * @param {string} code - Generated verification code
   */
  recordVerificationAttempt(phoneNumber, verificationId, code) {
    const now = new Date();
    
    if (!this.verificationAttempts.has(phoneNumber)) {
      this.verificationAttempts.set(phoneNumber, {
        verificationId,
        code,
        expiresAt: new Date(now.getTime() + 10 * 60 * 1000), // 10 minutes
        attempts: [],
        failedAttempts: 0
      });
    }

    const record = this.verificationAttempts.get(phoneNumber);
    record.attempts.push({
      timestamp: now,
      type: 'code_sent'
    });
  }

  /**
   * Generate a unique verification ID
   * @returns {string} Verification ID
   */
  generateVerificationId() {
    return `verif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Generate a 6-digit verification code
   * @returns {string} 6-digit code
   */
  generateVerificationCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Get verification status for a phone number
   * @param {string} phoneNumber - Phone number to check
   * @returns {Object} Verification status
   */
  getVerificationStatus(phoneNumber) {
    const attempt = this.verificationAttempts.get(phoneNumber);
    
    if (!attempt) {
      return {
        verified: false,
        hasActiveSession: false
      };
    }

    return {
      verified: false,
      hasActiveSession: new Date() < attempt.expiresAt,
      expiresAt: attempt.expiresAt,
      failedAttempts: attempt.failedAttempts || 0
    };
  }

  /**
   * Clean up expired verification attempts
   */
  cleanupExpiredAttempts() {
    const now = new Date();
    
    for (const [phoneNumber, attempt] of this.verificationAttempts.entries()) {
      if (now > attempt.expiresAt) {
        this.verificationAttempts.delete(phoneNumber);
      }
    }
  }

  /**
   * Get verification statistics (for monitoring)
   * @returns {Object} Statistics
   */
  getStats() {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    let hourlyAttempts = 0;
    let dailyAttempts = 0;
    let totalActiveSessions = 0;

    for (const attempt of this.verificationAttempts.values()) {
      if (attempt.expiresAt > now) {
        totalActiveSessions++;
      }

      for (const record of attempt.attempts) {
        if (record.timestamp > oneHourAgo) {
          hourlyAttempts++;
        }
        if (record.timestamp > oneDayAgo) {
          dailyAttempts++;
        }
      }
    }

    return {
      totalActiveSessions,
      hourlyAttempts,
      dailyAttempts,
      totalPhoneNumbers: this.verificationAttempts.size
    };
  }
}

// Clean up expired attempts every 5 minutes
const service = new SMSVerificationService();
setInterval(() => {
  service.cleanupExpiredAttempts();
}, 5 * 60 * 1000);

module.exports = service;
