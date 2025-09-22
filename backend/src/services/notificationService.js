const admin = require('firebase-admin');
const { db } = require('../config/firebase');

/**
 * Firebase Cloud Messaging (FCM) Notification Service
 * Handles sending push notifications to users
 */
class NotificationService {
  constructor() {
    this.messaging = admin.messaging();
    this.db = db;
  }

  /**
   * Send notification to a specific user
   * @param {string} userId - Target user ID
   * @param {Object} notification - Notification payload
   * @param {Object} data - Data payload
   * @returns {Promise<Object>} Send result
   */
  async sendToUser(userId, notification, data = {}) {
    try {
      // Get user's FCM tokens
      const userTokens = await this.getUserTokens(userId);
      
      if (!userTokens || userTokens.length === 0) {
        return {
          success: false,
          error: 'No FCM tokens found for user',
          userId
        };
      }

      // Check user's notification preferences
      const preferences = await this.getUserNotificationPreferences(userId);
      if (!preferences.enabled) {
        return {
          success: false,
          error: 'Notifications disabled for user',
          userId
        };
      }

      // Send to all user's devices
      const results = await this.sendToTokens(userTokens, notification, data);
      
      // Clean up invalid tokens
      if (results.invalidTokens.length > 0) {
        await this.removeInvalidTokens(userId, results.invalidTokens);
      }

      return {
        success: results.successCount > 0,
        successCount: results.successCount,
        failureCount: results.failureCount,
        invalidTokens: results.invalidTokens,
        userId
      };
    } catch (error) {
      console.error('Error sending notification to user:', error);
      return {
        success: false,
        error: error.message,
        userId
      };
    }
  }

  /**
   * Send notification to multiple users
   * @param {Array} userIds - Array of user IDs
   * @param {Object} notification - Notification payload
   * @param {Object} data - Data payload
   * @returns {Promise<Array>} Array of send results
   */
  async sendToUsers(userIds, notification, data = {}) {
    const results = [];
    
    for (const userId of userIds) {
      const result = await this.sendToUser(userId, notification, data);
      results.push(result);
    }

    return results;
  }

  /**
   * Send notification to specific FCM tokens
   * @param {Array} tokens - Array of FCM tokens
   * @param {Object} notification - Notification payload
   * @param {Object} data - Data payload
   * @returns {Promise<Object>} Send result
   */
  async sendToTokens(tokens, notification, data = {}) {
    try {
      if (!tokens || tokens.length === 0) {
        return {
          successCount: 0,
          failureCount: 0,
          invalidTokens: []
        };
      }

      const message = {
        notification: {
          title: notification.title,
          body: notification.body,
          icon: notification.icon || '/icon-192x192.png'
        },
        data: {
          ...data,
          // Ensure all data values are strings
          timestamp: new Date().toISOString(),
          type: data.type || 'message'
        },
        tokens: Array.isArray(tokens) ? tokens : [tokens],
        // Android specific options
        android: {
          notification: {
            icon: 'ic_notification',
            color: '#3B82F6',
            channelId: 'gym_crm_messages',
            priority: 'high',
            defaultSound: true,
            defaultVibrateTimings: true
          }
        },
        // Apple specific options
        apns: {
          payload: {
            aps: {
              alert: {
                title: notification.title,
                body: notification.body
              },
              badge: 1,
              sound: 'default'
            }
          }
        },
        // Web specific options
        webpush: {
          notification: {
            title: notification.title,
            body: notification.body,
            icon: notification.icon || '/icon-192x192.png',
            badge: '/badge-72x72.png',
            tag: data.conversationId || 'gym-crm-message',
            requireInteraction: true,
            actions: [
              {
                action: 'reply',
                title: 'Reply'
              },
              {
                action: 'view',
                title: 'View'
              }
            ]
          }
        }
      };

      const response = await this.messaging.sendMulticast(message);

      // Process results
      const invalidTokens = [];
      let successCount = 0;
      let failureCount = 0;

      response.responses.forEach((result, index) => {
        if (result.success) {
          successCount++;
        } else {
          failureCount++;
          
          // Check for invalid token errors
          const errorCode = result.error?.code;
          if (errorCode === 'messaging/invalid-registration-token' ||
              errorCode === 'messaging/registration-token-not-registered') {
            invalidTokens.push(tokens[index]);
          }
          
          console.error(`Failed to send to token ${tokens[index]}:`, result.error);
        }
      });

      console.log(`Notification sent: ${successCount} success, ${failureCount} failures`);

      return {
        successCount,
        failureCount,
        invalidTokens,
        response
      };
    } catch (error) {
      console.error('Error sending notification to tokens:', error);
      throw error;
    }
  }

  /**
   * Send message notification
   * @param {Object} messageData - Message data
   * @returns {Promise<Object>} Send result
   */
  async sendMessageNotification(messageData) {
    try {
      const { conversationId, senderId, content, participantIds, senderName } = messageData;

      // Don't send notification to the sender
      const recipients = participantIds.filter(id => id !== senderId);

      if (recipients.length === 0) {
        return { success: true, message: 'No recipients to notify' };
      }

      const notification = {
        title: `New message from ${senderName || 'someone'}`,
        body: content.length > 100 ? content.substring(0, 100) + '...' : content,
        icon: '/icon-192x192.png'
      };

      const data = {
        type: 'new_message',
        conversationId,
        senderId,
        messageId: messageData.messageId || '',
        url: `/trainer/communications?conversation=${conversationId}`
      };

      const results = await this.sendToUsers(recipients, notification, data);

      return {
        success: true,
        results,
        recipientCount: recipients.length
      };
    } catch (error) {
      console.error('Error sending message notification:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get user's FCM tokens from Firestore
   * @param {string} userId - User ID
   * @returns {Promise<Array>} Array of FCM tokens
   */
  async getUserTokens(userId) {
    try {
      const userRef = this.db.collection('users').doc(userId);
      const userDoc = await userRef.get();
      
      if (userDoc.exists) {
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
   * Get user's notification preferences
   * @param {string} userId - User ID
   * @returns {Promise<Object>} Notification preferences
   */
  async getUserNotificationPreferences(userId) {
    try {
      const userRef = this.db.collection('users').doc(userId);
      const userDoc = await userRef.get();
      
      if (userDoc.exists) {
        const userData = userDoc.data();
        return userData.notificationPreferences || { enabled: true };
      }
      
      return { enabled: true };
    } catch (error) {
      console.error('Error getting user notification preferences:', error);
      return { enabled: true };
    }
  }

  /**
   * Remove invalid FCM tokens from user profile
   * @param {string} userId - User ID
   * @param {Array} invalidTokens - Array of invalid tokens
   * @returns {Promise<void>}
   */
  async removeInvalidTokens(userId, invalidTokens) {
    try {
      if (!invalidTokens || invalidTokens.length === 0) {
        return;
      }

      const userRef = this.db.collection('users').doc(userId);
      
      // Remove each invalid token
      for (const token of invalidTokens) {
        await userRef.update({
          fcmTokens: admin.firestore.FieldValue.arrayRemove(token)
        });
      }

      console.log(`Removed ${invalidTokens.length} invalid tokens for user ${userId}`);
    } catch (error) {
      console.error('Error removing invalid tokens:', error);
    }
  }

  /**
   * Subscribe user to a topic
   * @param {Array} tokens - FCM tokens
   * @param {string} topic - Topic name
   * @returns {Promise<Object>} Subscribe result
   */
  async subscribeToTopic(tokens, topic) {
    try {
      const response = await this.messaging.subscribeToTopic(tokens, topic);
      console.log('Successfully subscribed to topic:', topic);
      return response;
    } catch (error) {
      console.error('Error subscribing to topic:', error);
      throw error;
    }
  }

  /**
   * Unsubscribe user from a topic
   * @param {Array} tokens - FCM tokens
   * @param {string} topic - Topic name
   * @returns {Promise<Object>} Unsubscribe result
   */
  async unsubscribeFromTopic(tokens, topic) {
    try {
      const response = await this.messaging.unsubscribeFromTopic(tokens, topic);
      console.log('Successfully unsubscribed from topic:', topic);
      return response;
    } catch (error) {
      console.error('Error unsubscribing from topic:', error);
      throw error;
    }
  }

  /**
   * Send notification to a topic
   * @param {string} topic - Topic name
   * @param {Object} notification - Notification payload
   * @param {Object} data - Data payload
   * @returns {Promise<Object>} Send result
   */
  async sendToTopic(topic, notification, data = {}) {
    try {
      const message = {
        notification: {
          title: notification.title,
          body: notification.body,
          icon: notification.icon || '/icon-192x192.png'
        },
        data: {
          ...data,
          timestamp: new Date().toISOString(),
          type: data.type || 'topic_message'
        },
        topic
      };

      const response = await this.messaging.send(message);
      console.log('Successfully sent message to topic:', topic, response);
      return { success: true, response };
    } catch (error) {
      console.error('Error sending to topic:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get notification statistics
   * @returns {Promise<Object>} Statistics
   */
  async getStats() {
    try {
      // This would typically be stored in a separate collection
      // For now, return basic stats
      return {
        totalUsers: 0,
        totalTokens: 0,
        activeUsers: 0,
        lastUpdated: new Date()
      };
    } catch (error) {
      console.error('Error getting notification stats:', error);
      return null;
    }
  }

  /**
   * Test notification functionality
   * @param {string} userId - User ID for testing
   * @returns {Promise<Object>} Test result
   */
  async testNotification(userId) {
    try {
      const notification = {
        title: 'Test Notification',
        body: 'This is a test notification from Gym CRM',
        icon: '/icon-192x192.png'
      };

      const data = {
        type: 'test',
        timestamp: new Date().toISOString()
      };

      const result = await this.sendToUser(userId, notification, data);
      
      return {
        success: true,
        result,
        message: 'Test notification sent successfully'
      };
    } catch (error) {
      console.error('Error sending test notification:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

// Export singleton instance
module.exports = new NotificationService();