import { doc, updateDoc, getDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '../config/firebase';
import notificationService from './notificationService';

/**
 * User Token Service
 * Manages FCM tokens for users in Firestore
 */
class UserTokenService {
  constructor() {
    this.currentUserId = null;
    this.currentToken = null;
  }

  /**
   * Initialize token service for a user
   * @param {string} userId - User ID
   * @returns {Promise<boolean>} Success status
   */
  async initialize(userId) {
    if (!userId) {
      console.warn('Cannot initialize UserTokenService: userId is required');
      return false;
    }

    this.currentUserId = userId;

    try {
      // Initialize notification service
      const notificationInitialized = await notificationService.initialize();
      if (!notificationInitialized) {
        console.warn('Notification service failed to initialize');
        return false;
      }

      // Set up service worker message listener
      notificationService.setupServiceWorkerMessageListener();

      return true;
    } catch (error) {
      console.error('Error initializing UserTokenService:', error);
      return false;
    }
  }

  /**
   * Request notification permission and register FCM token
   * @returns {Promise<Object>} Registration result
   */
  async requestNotificationPermission() {
    if (!this.currentUserId) {
      return { success: false, error: 'User not initialized' };
    }

    try {
      // Request permission
      const permission = await notificationService.requestPermission();
      
      if (permission !== 'granted') {
        return { 
          success: false, 
          error: 'Notification permission denied',
          permission 
        };
      }

      // Generate and register token
      const token = await notificationService.getCurrentToken();
      
      if (!token) {
        return { 
          success: false, 
          error: 'Failed to generate FCM token' 
        };
      }

      // Save token to user profile
      const tokenSaved = await this.saveTokenToProfile(token);
      
      if (!tokenSaved) {
        return { 
          success: false, 
          error: 'Failed to save token to profile' 
        };
      }

      this.currentToken = token;
      
      return { 
        success: true, 
        token,
        permission 
      };
    } catch (error) {
      console.error('Error requesting notification permission:', error);
      return { 
        success: false, 
        error: error.message 
      };
    }
  }

  /**
   * Save FCM token to user profile
   * @param {string} token - FCM token
   * @returns {Promise<boolean>} Success status
   */
  async saveTokenToProfile(token) {
    if (!this.currentUserId || !token) {
      return false;
    }

    try {
      const userRef = doc(db, 'users', this.currentUserId);
      
      // Get current user data
      const userDoc = await getDoc(userRef);
      if (!userDoc.exists) {
        console.error('User document does not exist');
        return false;
      }

      const userData = userDoc.data();
      const currentTokens = userData.fcmTokens || [];

      // Only add token if it doesn't already exist
      if (!currentTokens.includes(token)) {
        await updateDoc(userRef, {
          fcmTokens: arrayUnion(token),
          lastTokenUpdate: new Date(),
          notificationEnabled: true
        });

        console.log('FCM token saved to user profile');
      }

      return true;
    } catch (error) {
      console.error('Error saving token to profile:', error);
      return false;
    }
  }

  /**
   * Remove FCM token from user profile
   * @param {string} token - FCM token to remove
   * @returns {Promise<boolean>} Success status
   */
  async removeTokenFromProfile(token) {
    if (!this.currentUserId || !token) {
      return false;
    }

    try {
      const userRef = doc(db, 'users', this.currentUserId);
      
      await updateDoc(userRef, {
        fcmTokens: arrayRemove(token),
        lastTokenUpdate: new Date()
      });

      console.log('FCM token removed from user profile');
      return true;
    } catch (error) {
      console.error('Error removing token from profile:', error);
      return false;
    }
  }

  /**
   * Get user's FCM tokens
   * @returns {Promise<Array>} Array of FCM tokens
   */
  async getUserTokens() {
    if (!this.currentUserId) {
      return [];
    }

    try {
      const userRef = doc(db, 'users', this.currentUserId);
      const userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        const userData = userDoc.data();
        return userData.fcmTokens || [];
      }
      
      return [];
    } catch (error) {
      console.error('Error getting user tokens:', error);
      return [];
    }
  }

  /**
   * Update user's notification preferences
   * @param {Object} preferences - Notification preferences
   * @returns {Promise<boolean>} Success status
   */
  async updateNotificationPreferences(preferences) {
    if (!this.currentUserId) {
      return false;
    }

    try {
      const userRef = doc(db, 'users', this.currentUserId);
      
      const updates = {
        notificationPreferences: {
          enabled: preferences.enabled !== undefined ? preferences.enabled : true,
          sound: preferences.sound !== undefined ? preferences.sound : true,
          vibration: preferences.vibration !== undefined ? preferences.vibration : true,
          newMessages: preferences.newMessages !== undefined ? preferences.newMessages : true,
          mentions: preferences.mentions !== undefined ? preferences.mentions : true,
          ...preferences
        },
        lastPreferencesUpdate: new Date()
      };

      await updateDoc(userRef, updates);
      console.log('Notification preferences updated');
      return true;
    } catch (error) {
      console.error('Error updating notification preferences:', error);
      return false;
    }
  }

  /**
   * Get user's notification preferences
   * @returns {Promise<Object>} Notification preferences
   */
  async getNotificationPreferences() {
    if (!this.currentUserId) {
      return this.getDefaultPreferences();
    }

    try {
      const userRef = doc(db, 'users', this.currentUserId);
      const userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        const userData = userDoc.data();
        return userData.notificationPreferences || this.getDefaultPreferences();
      }
      
      return this.getDefaultPreferences();
    } catch (error) {
      console.error('Error getting notification preferences:', error);
      return this.getDefaultPreferences();
    }
  }

  /**
   * Get default notification preferences
   * @returns {Object} Default preferences
   */
  getDefaultPreferences() {
    return {
      enabled: true,
      sound: true,
      vibration: true,
      newMessages: true,
      mentions: true,
      quietHours: {
        enabled: false,
        start: '22:00',
        end: '08:00'
      }
    };
  }

  /**
   * Disable notifications for current user
   * @returns {Promise<boolean>} Success status
   */
  async disableNotifications() {
    try {
      // Delete current FCM token
      if (this.currentToken) {
        await notificationService.deleteCurrentToken();
        await this.removeTokenFromProfile(this.currentToken);
      }

      // Update preferences
      await this.updateNotificationPreferences({ enabled: false });

      this.currentToken = null;
      return true;
    } catch (error) {
      console.error('Error disabling notifications:', error);
      return false;
    }
  }

  /**
   * Cleanup tokens and preferences for user logout
   * @returns {Promise<void>}
   */
  async cleanup() {
    if (this.currentToken && this.currentUserId) {
      // Remove token from profile but keep the local token for re-login
      await this.removeTokenFromProfile(this.currentToken);
    }

    this.currentUserId = null;
    this.currentToken = null;
    
    // Remove message handler
    notificationService.removeMessageHandler();
  }

  /**
   * Refresh FCM token
   * @returns {Promise<boolean>} Success status
   */
  async refreshToken() {
    try {
      // Delete old token
      if (this.currentToken) {
        await notificationService.deleteCurrentToken();
        await this.removeTokenFromProfile(this.currentToken);
      }

      // Generate new token
      const newToken = await notificationService.generateToken();
      
      if (!newToken) {
        return false;
      }

      // Save new token
      const saved = await this.saveTokenToProfile(newToken);
      
      if (saved) {
        this.currentToken = newToken;
        return true;
      }

      return false;
    } catch (error) {
      console.error('Error refreshing token:', error);
      return false;
    }
  }

  /**
   * Get current token
   * @returns {string|null} Current FCM token
   */
  getCurrentToken() {
    return this.currentToken;
  }

  /**
   * Get current user ID
   * @returns {string|null} Current user ID
   */
  getCurrentUserId() {
    return this.currentUserId;
  }

  /**
   * Check if notifications are enabled for user
   * @returns {Promise<boolean>} Enabled status
   */
  async isNotificationEnabled() {
    const preferences = await this.getNotificationPreferences();
    return preferences.enabled && notificationService.getPermissionStatus() === 'granted';
  }

  /**
   * Test notification functionality
   * @returns {Promise<boolean>} Test result
   */
  async testNotification() {
    return await notificationService.testNotification();
  }
}

// Export singleton instance
export default new UserTokenService();