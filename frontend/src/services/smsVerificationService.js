import { auth } from '../config/firebase';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

/**
 * Frontend SMS verification service
 * Handles phone number verification via SMS codes
 */
class SMSVerificationService {
  constructor() {
    this.currentVerification = null;
    this.listeners = new Map();
  }

  /**
   * Get the current user's ID token for authentication
   * @returns {Promise<string>} Firebase ID token
   */
  async getAuthToken() {
    try {
      const user = auth.currentUser;
      if (!user) {
        throw new Error('User not authenticated');
      }
      return await user.getIdToken();
    } catch (error) {
      console.error('Error getting auth token:', error);
      throw error;
    }
  }

  /**
   * Make authenticated API request
   * @param {string} endpoint - API endpoint
   * @param {Object} options - Request options
   * @returns {Promise<Object>} API response
   */
  async makeRequest(endpoint, options = {}) {
    try {
      const token = await this.getAuthToken();
      
      const response = await fetch(`${API_BASE_URL}/sms-verification${endpoint}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          ...options.headers
        }
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      console.error('API request failed:', error);
      throw error;
    }
  }

  /**
   * Send verification code to phone number
   * @param {string} phoneNumber - Phone number in E.164 format
   * @param {string} recaptchaToken - Optional reCAPTCHA token
   * @returns {Promise<Object>} Verification session info
   */
  async sendVerificationCode(phoneNumber, recaptchaToken = null) {
    try {
      const response = await this.makeRequest('/send-code', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber,
          recaptchaToken
        })
      });

      // Store current verification session
      this.currentVerification = {
        phoneNumber: response.phoneNumber,
        verificationId: response.verificationId,
        expiresAt: new Date(response.expiresAt)
      };

      // Notify listeners
      this.notifyListeners('codeSent', this.currentVerification);

      return response;
    } catch (error) {
      console.error('Error sending verification code:', error);
      throw error;
    }
  }

  /**
   * Verify SMS code
   * @param {string} phoneNumber - Phone number in E.164 format
   * @param {string} verificationId - Verification session ID
   * @param {string} code - User-submitted verification code
   * @returns {Promise<Object>} Verification result
   */
  async verifyCode(phoneNumber, verificationId, code) {
    try {
      const response = await this.makeRequest('/verify-code', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber,
          verificationId,
          code
        })
      });

      // Clear current verification session on success
      if (response.success) {
        this.currentVerification = null;
        this.notifyListeners('codeVerified', response);
      }

      return response;
    } catch (error) {
      console.error('Error verifying code:', error);
      throw error;
    }
  }

  /**
   * Get verification status for a phone number
   * @param {string} phoneNumber - Phone number to check
   * @returns {Promise<Object>} Verification status
   */
  async getVerificationStatus(phoneNumber) {
    try {
      const response = await this.makeRequest(`/status/${encodeURIComponent(phoneNumber)}`);
      return response;
    } catch (error) {
      console.error('Error getting verification status:', error);
      throw error;
    }
  }

  /**
   * Get current user's phone verification status
   * @returns {Promise<Object>} User's phone verification status
   */
  async getUserVerificationStatus() {
    try {
      const response = await this.makeRequest('/user-status');
      return response;
    } catch (error) {
      console.error('Error getting user verification status:', error);
      throw error;
    }
  }

  /**
   * Resend verification code
   * @param {string} phoneNumber - Phone number in E.164 format
   * @param {string} recaptchaToken - Optional reCAPTCHA token
   * @returns {Promise<Object>} New verification session info
   */
  async resendCode(phoneNumber, recaptchaToken = null) {
    try {
      const response = await this.makeRequest('/resend-code', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber,
          recaptchaToken
        })
      });

      // Update current verification session
      this.currentVerification = {
        phoneNumber: response.phoneNumber,
        verificationId: response.verificationId,
        expiresAt: new Date(response.expiresAt)
      };

      // Notify listeners
      this.notifyListeners('codeResent', this.currentVerification);

      return response;
    } catch (error) {
      console.error('Error resending verification code:', error);
      throw error;
    }
  }

  /**
   * Cancel active verification session
   * @param {string} phoneNumber - Phone number to cancel
   * @returns {Promise<Object>} Cancellation result
   */
  async cancelVerification(phoneNumber) {
    try {
      const response = await this.makeRequest(`/cancel/${encodeURIComponent(phoneNumber)}`, {
        method: 'DELETE'
      });

      // Clear current verification session
      this.currentVerification = null;
      this.notifyListeners('verificationCancelled', { phoneNumber });

      return response;
    } catch (error) {
      console.error('Error cancelling verification:', error);
      throw error;
    }
  }

  /**
   * Get current verification session
   * @returns {Object|null} Current verification session
   */
  getCurrentVerification() {
    return this.currentVerification;
  }

  /**
   * Check if current verification is expired
   * @returns {boolean} True if expired
   */
  isVerificationExpired() {
    if (!this.currentVerification) {
      return true;
    }
    return new Date() > this.currentVerification.expiresAt;
  }

  /**
   * Get time remaining until verification expires
   * @returns {number} Milliseconds remaining, or 0 if expired
   */
  getTimeRemaining() {
    if (!this.currentVerification) {
      return 0;
    }
    const remaining = this.currentVerification.expiresAt.getTime() - Date.now();
    return Math.max(0, remaining);
  }

  /**
   * Format time remaining as MM:SS
   * @returns {string} Formatted time remaining
   */
  getFormattedTimeRemaining() {
    const remaining = this.getTimeRemaining();
    if (remaining === 0) {
      return '00:00';
    }
    
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }

  /**
   * Add event listener
   * @param {string} event - Event name
   * @param {Function} callback - Callback function
   */
  addListener(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
  }

  /**
   * Remove event listener
   * @param {string} event - Event name
   * @param {Function} callback - Callback function
   */
  removeListener(event, callback) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).delete(callback);
    }
  }

  /**
   * Notify all listeners of an event
   * @param {string} event - Event name
   * @param {*} data - Event data
   */
  notifyListeners(event, data) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error('Error in SMS verification listener:', error);
        }
      });
    }
  }

  /**
   * Clear all listeners
   */
  clearListeners() {
    this.listeners.clear();
  }

  /**
   * Clean up service
   */
  cleanup() {
    this.currentVerification = null;
    this.clearListeners();
  }
}

// Export singleton instance
export default new SMSVerificationService();
