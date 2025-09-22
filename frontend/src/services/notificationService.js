import { getMessaging, getToken, onMessage, deleteToken } from 'firebase/messaging';
import { app } from '../config/firebase';

/**
 * Firebase Cloud Messaging (FCM) Notification Service
 * Handles push notifications for the gym CRM application
 */
class NotificationService {
  constructor() {
    this.messaging = null;
    this.currentToken = null;
    this.vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY || 'BF8Q_zQqJ9LwF1wGk7fj8bYvN2kX4dPQr9s_tGj8K3l_mE6vZ9n4qY7wR5u2iO8x1A3sF6g9h2jK5n8qT1vY4zX';
    this.onMessageCallback = null;
    this.permissionStatus = 'default';
    this.initialized = false;
  }

  /**
   * Initialize the notification service
   * @returns {Promise<boolean>} Success status
   */
  async initialize() {
    try {
      if (this.initialized) {
        return true;
      }

      // Check if service worker is supported
      if (!('serviceWorker' in navigator)) {
        console.warn('Service workers are not supported');
        return false;
      }

      // Check if app is initialized
      if (!app) {
        console.warn('Firebase app not initialized');
        return false;
      }

      // Initialize Firebase messaging
      try {
        this.messaging = getMessaging(app);
      } catch (messagingError) {
        console.warn('Firebase messaging not available:', messagingError.message);
        // Continue without messaging - app can still function
        return false;
      }

      // Register service worker if not already registered
      const registration = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
      if (!registration) {
        await navigator.serviceWorker.register('/firebase-messaging-sw.js');
        console.log('Firebase messaging service worker registered');
      }

      // Check current permission status
      this.permissionStatus = Notification.permission;
      
      // Set up foreground message handler
      this.setupForegroundMessageHandler();

      this.initialized = true;
      return true;
    } catch (error) {
      console.error('Error initializing notification service:', error);
      return false;
    }
  }

  /**
   * Request notification permission from user
   * @returns {Promise<string>} Permission status
   */
  async requestPermission() {
    try {
      if (!('Notification' in window)) {
        console.warn('Notifications are not supported');
        return 'denied';
      }

      if (this.permissionStatus === 'granted') {
        return 'granted';
      }

      const permission = await Notification.requestPermission();
      this.permissionStatus = permission;
      
      if (permission === 'granted') {
        console.log('Notification permission granted');
        await this.generateToken();
      } else {
        console.log('Notification permission denied');
      }

      return permission;
    } catch (error) {
      console.error('Error requesting notification permission:', error);
      return 'denied';
    }
  }

  /**
   * Generate FCM token for this device
   * @returns {Promise<string|null>} FCM token
   */
  async generateToken() {
    try {
      if (!this.messaging) {
        console.warn('Firebase messaging not initialized');
        return null;
      }

      if (this.permissionStatus !== 'granted') {
        console.warn('Notification permission not granted');
        return null;
      }

      const token = await getToken(this.messaging, {
        vapidKey: this.vapidKey,
        serviceWorkerRegistration: await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js')
      });

      if (token) {
        console.log('FCM token generated:', token);
        this.currentToken = token;
        return token;
      } else {
        console.warn('No FCM token generated');
        return null;
      }
    } catch (error) {
      console.error('Error generating FCM token:', error);
      return null;
    }
  }

  /**
   * Get current FCM token
   * @returns {Promise<string|null>} Current token
   */
  async getCurrentToken() {
    if (this.currentToken) {
      return this.currentToken;
    }

    return await this.generateToken();
  }

  /**
   * Delete current FCM token
   * @returns {Promise<boolean>} Success status
   */
  async deleteCurrentToken() {
    try {
      if (!this.messaging) {
        console.warn('Firebase messaging not initialized');
        return false;
      }

      if (this.currentToken) {
        await deleteToken(this.messaging);
        this.currentToken = null;
        console.log('FCM token deleted');
        return true;
      }
      return false;
    } catch (error) {
      console.error('Error deleting FCM token:', error);
      return false;
    }
  }

  /**
   * Set up foreground message handler
   */
  setupForegroundMessageHandler() {
    if (!this.messaging) {
      console.warn('Firebase messaging not initialized, skipping message handler setup');
      return;
    }

    onMessage(this.messaging, (payload) => {
      console.log('Foreground message received:', payload);

      // Custom callback for handling foreground messages
      if (this.onMessageCallback) {
        this.onMessageCallback(payload);
        return;
      }

      // Default behavior: show notification
      this.showForegroundNotification(payload);
    });
  }

  /**
   * Show notification when app is in foreground
   * @param {Object} payload - Message payload
   */
  showForegroundNotification(payload) {
    const title = payload.notification?.title || 'New Message';
    const body = payload.notification?.body || 'You have a new message';
    
    // Create in-app notification or use browser notification
    if (Notification.permission === 'granted') {
      const notification = new Notification(title, {
        body,
        icon: '/icon-192x192.png',
        badge: '/badge-72x72.png',
        tag: payload.data?.conversationId || 'gym-crm-message',
        data: payload.data,
        requireInteraction: false
      });

      // Auto-close after 5 seconds
      setTimeout(() => {
        notification.close();
      }, 5000);

      // Handle click
      notification.onclick = () => {
        window.focus();
        // Navigate to conversation if data available
        if (payload.data?.conversationId) {
          // Emit custom event for conversation navigation
          window.dispatchEvent(new CustomEvent('navigate-to-conversation', {
            detail: { conversationId: payload.data.conversationId }
          }));
        }
        notification.close();
      };
    }
  }

  /**
   * Set custom message handler for foreground messages
   * @param {Function} callback - Message handler function
   */
  setMessageHandler(callback) {
    this.onMessageCallback = callback;
  }

  /**
   * Remove custom message handler
   */
  removeMessageHandler() {
    this.onMessageCallback = null;
  }

  /**
   * Get permission status
   * @returns {string} Permission status
   */
  getPermissionStatus() {
    return this.permissionStatus;
  }

  /**
   * Check if notifications are supported
   * @returns {boolean} Support status
   */
  isSupported() {
    return 'Notification' in window && 'serviceWorker' in navigator;
  }

  /**
   * Test notification functionality
   * @returns {Promise<boolean>} Test result
   */
  async testNotification() {
    try {
      if (this.permissionStatus !== 'granted') {
        console.warn('Cannot test notification: permission not granted');
        return false;
      }

      const notification = new Notification('Test Notification', {
        body: 'This is a test notification from Gym CRM',
        icon: '/icon-192x192.png',
        tag: 'test-notification'
      });

      setTimeout(() => {
        notification.close();
      }, 3000);

      return true;
    } catch (error) {
      console.error('Error testing notification:', error);
      return false;
    }
  }

  /**
   * Handle service worker messages
   */
  setupServiceWorkerMessageListener() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        console.log('Message from service worker:', event.data);
        
        if (event.data?.type === 'OPEN_CONVERSATION') {
          // Handle conversation navigation from service worker
          window.dispatchEvent(new CustomEvent('navigate-to-conversation', {
            detail: { conversationId: event.data.conversationId }
          }));
        }
      });
    }
  }
}

// Export singleton instance
export default new NotificationService();