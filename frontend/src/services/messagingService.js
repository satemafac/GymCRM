import { auth } from '../config/firebase';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

/**
 * Frontend messaging service for handling chat functionality
 * Manages API calls and real-time updates
 */
class MessagingService {
  constructor() {
    this.conversations = new Map();
    this.messages = new Map();
    this.listeners = new Map();
    this.currentUser = null;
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
      
      const response = await fetch(`${API_BASE_URL}/messaging${endpoint}`, {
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
   * Create a new conversation
   * @param {Object} conversationData - Conversation data
   * @returns {Promise<Object>} Created conversation
   */
  async createConversation(conversationData) {
    try {
      const response = await this.makeRequest('/conversations', {
        method: 'POST',
        body: JSON.stringify(conversationData)
      });

      const conversation = response.conversation;
      this.conversations.set(conversation.id, conversation);
      
      return conversation;
    } catch (error) {
      console.error('Error creating conversation:', error);
      throw error;
    }
  }

  /**
   * Get user's conversations
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Array of conversations
   */
  async getConversations(options = {}) {
    try {
      const queryParams = new URLSearchParams();
      if (options.limit) queryParams.append('limit', options.limit);
      if (options.before) queryParams.append('before', options.before);

      const response = await this.makeRequest(`/conversations?${queryParams}`);
      
      // Update local cache
      response.conversations.forEach(conversation => {
        this.conversations.set(conversation.id, conversation);
      });

      return response.conversations;
    } catch (error) {
      console.error('Error getting conversations:', error);
      throw error;
    }
  }

  /**
   * Get conversation details
   * @param {string} conversationId - Conversation ID
   * @returns {Promise<Object>} Conversation details
   */
  async getConversation(conversationId) {
    try {
      const response = await this.makeRequest(`/conversations/${conversationId}`);
      
      const conversation = response.conversation;
      this.conversations.set(conversation.id, conversation);
      
      return conversation;
    } catch (error) {
      console.error('Error getting conversation:', error);
      throw error;
    }
  }

  /**
   * Send a message in a conversation
   * @param {string} conversationId - Conversation ID
   * @param {Object} messageData - Message data
   * @returns {Promise<Object>} Created message
   */
  async sendMessage(conversationId, messageData) {
    try {
      const response = await this.makeRequest(`/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify(messageData)
      });

      const message = response.message;
      
      // Add message to local cache
      if (!this.messages.has(conversationId)) {
        this.messages.set(conversationId, []);
      }
      this.messages.get(conversationId).push(message);

      // Update conversation last message
      const conversation = this.conversations.get(conversationId);
      if (conversation) {
        conversation.lastMessage = {
          content: message.content.length > 100 ? message.content.substring(0, 100) + '...' : message.content,
          senderId: message.senderId,
          timestamp: message.timestamp
        };
        conversation.lastMessageAt = message.timestamp;
        conversation.updatedAt = new Date();
      }

      // Notify listeners
      this.notifyListeners(conversationId, 'message', message);

      return message;
    } catch (error) {
      console.error('Error sending message:', error);
      throw error;
    }
  }

  /**
   * Get messages for a conversation
   * @param {string} conversationId - Conversation ID
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Array of messages
   */
  async getMessages(conversationId, options = {}) {
    try {
      const queryParams = new URLSearchParams();
      if (options.limit) queryParams.append('limit', options.limit);
      if (options.before) queryParams.append('before', options.before);
      if (options.after) queryParams.append('after', options.after);

      const response = await this.makeRequest(`/conversations/${conversationId}/messages?${queryParams}`);
      
      // Update local cache
      this.messages.set(conversationId, response.messages);
      
      return response.messages;
    } catch (error) {
      console.error('Error getting messages:', error);
      throw error;
    }
  }

  /**
   * Mark messages as read
   * @param {string} conversationId - Conversation ID
   * @param {Array} messageIds - Array of message IDs to mark as read
   * @returns {Promise<Object>} Update result
   */
  async markMessagesAsRead(conversationId, messageIds) {
    try {
      const response = await this.makeRequest(`/conversations/${conversationId}/messages/read`, {
        method: 'POST',
        body: JSON.stringify({ messageIds })
      });

      // Update local message cache
      const messages = this.messages.get(conversationId) || [];
      messageIds.forEach(messageId => {
        const message = messages.find(m => m.id === messageId);
        if (message && !message.readBy.includes(auth.currentUser?.uid)) {
          message.readBy.push(auth.currentUser?.uid);
        }
      });

      // Reset unread count for this conversation
      const conversation = this.conversations.get(conversationId);
      if (conversation && conversation.unreadCount) {
        conversation.unreadCount[auth.currentUser?.uid] = 0;
      }

      return response.result;
    } catch (error) {
      console.error('Error marking messages as read:', error);
      throw error;
    }
  }

  /**
   * Delete a message
   * @param {string} messageId - Message ID
   * @returns {Promise<Object>} Deletion result
   */
  async deleteMessage(messageId) {
    try {
      const response = await this.makeRequest(`/messages/${messageId}`, {
        method: 'DELETE'
      });

      // Remove message from local cache
      for (const [conversationId, messages] of this.messages.entries()) {
        const messageIndex = messages.findIndex(m => m.id === messageId);
        if (messageIndex !== -1) {
          messages.splice(messageIndex, 1);
          break;
        }
      }

      return response.result;
    } catch (error) {
      console.error('Error deleting message:', error);
      throw error;
    }
  }

  /**
   * Search messages in a conversation
   * @param {string} conversationId - Conversation ID
   * @param {string} query - Search query
   * @param {Object} options - Search options
   * @returns {Promise<Array>} Array of matching messages
   */
  async searchMessages(conversationId, query, options = {}) {
    try {
      const queryParams = new URLSearchParams();
      queryParams.append('q', query);
      if (options.limit) queryParams.append('limit', options.limit);

      const response = await this.makeRequest(`/conversations/${conversationId}/search?${queryParams}`);
      
      return response.messages;
    } catch (error) {
      console.error('Error searching messages:', error);
      throw error;
    }
  }

  /**
   * Add participants to a conversation
   * @param {string} conversationId - Conversation ID
   * @param {Array} participantIds - Array of participant IDs
   * @returns {Promise<Object>} Result
   */
  async addParticipants(conversationId, participantIds) {
    try {
      const response = await this.makeRequest(`/conversations/${conversationId}/participants`, {
        method: 'POST',
        body: JSON.stringify({ participantIds })
      });

      // Update local conversation cache
      const conversation = this.conversations.get(conversationId);
      if (conversation) {
        conversation.participantIds = [...conversation.participantIds, ...response.addedParticipants];
        conversation.metadata.participantCount = conversation.participantIds.length;
        conversation.updatedAt = new Date();
      }

      return response;
    } catch (error) {
      console.error('Error adding participants:', error);
      throw error;
    }
  }

  /**
   * Subscribe to real-time updates for a conversation
   * @param {string} conversationId - Conversation ID
   * @param {string} event - Event type ('message', 'conversation')
   * @param {Function} callback - Callback function
   * @returns {Function} Unsubscribe function
   */
  subscribe(conversationId, event, callback) {
    const key = `${conversationId}:${event}`;
    
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    
    this.listeners.get(key).add(callback);

    // Return unsubscribe function
    return () => {
      const listeners = this.listeners.get(key);
      if (listeners) {
        listeners.delete(callback);
        if (listeners.size === 0) {
          this.listeners.delete(key);
        }
      }
    };
  }

  /**
   * Notify listeners of an event
   * @param {string} conversationId - Conversation ID
   * @param {string} event - Event type
   * @param {Object} data - Event data
   */
  notifyListeners(conversationId, event, data) {
    const key = `${conversationId}:${event}`;
    const listeners = this.listeners.get(key);
    
    if (listeners) {
      listeners.forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error('Error in listener callback:', error);
        }
      });
    }
  }

  /**
   * Get cached conversation
   * @param {string} conversationId - Conversation ID
   * @returns {Object|null} Cached conversation or null
   */
  getCachedConversation(conversationId) {
    return this.conversations.get(conversationId) || null;
  }

  /**
   * Get cached messages for a conversation
   * @param {string} conversationId - Conversation ID
   * @returns {Array} Cached messages or empty array
   */
  getCachedMessages(conversationId) {
    return this.messages.get(conversationId) || [];
  }

  /**
   * Clear cache for a conversation
   * @param {string} conversationId - Conversation ID
   */
  clearCache(conversationId) {
    this.conversations.delete(conversationId);
    this.messages.delete(conversationId);
    
    // Clear listeners
    for (const key of this.listeners.keys()) {
      if (key.startsWith(conversationId + ':')) {
        this.listeners.delete(key);
      }
    }
  }

  /**
   * Clear all cache
   */
  clearAllCache() {
    this.conversations.clear();
    this.messages.clear();
    this.listeners.clear();
  }
}

// Export singleton instance
export default new MessagingService();


