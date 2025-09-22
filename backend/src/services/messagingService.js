const { db } = require('../config/firebase');
const { validatePhoneNumber } = require('../utils/phoneValidation');

/**
 * Messaging service for handling chat functionality
 * Manages messages, conversations, and real-time updates
 */

class MessagingService {
  constructor() {
    this.messagesCollection = 'messages';
    this.conversationsCollection = 'conversations';
    this.usersCollection = 'users';
  }

  /**
   * Create a new conversation between users
   * @param {Object} conversationData - Conversation data
   * @param {Array} participantIds - Array of user IDs
   * @param {string} title - Conversation title
   * @param {string} type - Conversation type ('direct', 'group')
   * @returns {Promise<Object>} Created conversation
   */
  async createConversation(conversationData) {
    try {
      const { participantIds, title, type = 'direct', createdBy, trainerPhone, clientPhone } = conversationData;
      
      if (!participantIds || participantIds.length < 1) {
        throw new Error('Conversation must have at least 1 participant');
      }

      // For now, skip participant validation to allow trainer-only conversations
      // In a real implementation, you'd look up clients by phone number
      // TODO: Implement client lookup by phone number
      
      // Validate that all participants exist (only validate existing users)
      if (participantIds.length > 1) {
        const participantRefs = participantIds.map(id => 
          db.collection(this.usersCollection).doc(id)
        );
        
        const participantSnapshots = await Promise.all(
          participantRefs.map(ref => ref.get())
        );
        
        const invalidParticipants = participantSnapshots.filter(snap => !snap.exists);
        if (invalidParticipants.length > 0) {
          throw new Error('One or more participants do not exist');
        }
      }

      const conversation = {
        participantIds,
        title: title || this.generateDefaultTitle(participantIds, createdBy),
        type,
        createdBy,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastMessage: null,
        lastMessageAt: null,
        unreadCount: {},
        trainerPhone: trainerPhone || null,
        clientPhone: clientPhone || null,
        metadata: {
          isActive: true,
          participantCount: participantIds.length
        }
      };

      // Initialize unread count for each participant
      participantIds.forEach(id => {
        conversation.unreadCount[id] = 0;
      });

      const docRef = await db.collection(this.conversationsCollection).add(conversation);
      
      return {
        id: docRef.id,
        ...conversation
      };
    } catch (error) {
      console.error('Error creating conversation:', error);
      throw error;
    }
  }

  /**
   * Send a message in a conversation
   * @param {Object} messageData - Message data
   * @param {string} conversationId - Conversation ID
   * @param {string} senderId - Sender user ID
   * @param {string} content - Message content
   * @param {string} type - Message type ('text', 'media', 'system')
   * @param {Object} metadata - Additional message metadata
   * @returns {Promise<Object>} Created message
   */
  async sendMessage(messageData) {
    try {
      const { conversationId, senderId, content, type = 'text', metadata = {} } = messageData;
      
      // Validate conversation exists and sender is a participant
      const conversationRef = db.collection(this.conversationsCollection).doc(conversationId);
      const conversationSnap = await conversationRef.get();
      
      if (!conversationSnap.exists) {
        throw new Error('Conversation not found');
      }
      
      const conversation = conversationSnap.data();
      if (!conversation.participantIds.includes(senderId)) {
        throw new Error('Sender is not a participant in this conversation');
      }

      // Create message object
      const message = {
        conversationId,
        senderId,
        content,
        type,
        metadata,
        timestamp: new Date(),
        status: 'sent',
        readBy: [],
        deliveredTo: [],
        isEdited: false,
        editedAt: null,
        replyTo: metadata.replyTo || null
      };

      // Add message to Firestore
      const messageRef = await db.collection(this.messagesCollection).add(message);
      
      // Update conversation with last message info
      await conversationRef.update({
        lastMessage: {
          content: content.length > 100 ? content.substring(0, 100) + '...' : content,
          senderId,
          timestamp: message.timestamp
        },
        lastMessageAt: message.timestamp,
        updatedAt: new Date()
      });

      // Increment unread count for other participants
      const otherParticipants = conversation.participantIds.filter(id => id !== senderId);
      const updateData = {};
      otherParticipants.forEach(id => {
        updateData[`unreadCount.${id}`] = (conversation.unreadCount[id] || 0) + 1;
      });
      
      if (Object.keys(updateData).length > 0) {
        await conversationRef.update(updateData);
      }

      return {
        id: messageRef.id,
        ...message
      };
    } catch (error) {
      console.error('Error sending message:', error);
      throw error;
    }
  }

  /**
   * Get messages for a conversation with pagination
   * @param {string} conversationId - Conversation ID
   * @param {Object} options - Query options
   * @param {number} options.limit - Number of messages to fetch
   * @param {string} options.before - Message ID to fetch messages before
   * @param {string} options.after - Message ID to fetch messages after
   * @returns {Promise<Array>} Array of messages
   */
  async getMessages(conversationId, options = {}) {
    try {
      const { limit = 50, before, after } = options;
      
      let query = db.collection(this.messagesCollection)
        .where('conversationId', '==', conversationId)
        .orderBy('timestamp', 'desc')
        .limit(limit);

      if (before) {
        const beforeDoc = await db.collection(this.messagesCollection).doc(before).get();
        if (beforeDoc.exists) {
          query = query.startAfter(beforeDoc);
        }
      }

      if (after) {
        const afterDoc = await db.collection(this.messagesCollection).doc(after).get();
        if (afterDoc.exists) {
          query = query.endBefore(afterDoc);
        }
      }

      const snapshot = await query.get();
      const messages = [];
      
      snapshot.forEach(doc => {
        messages.push({
          id: doc.id,
          ...doc.data()
        });
      });

      // Return messages in chronological order (oldest first)
      return messages.reverse();
    } catch (error) {
      console.error('Error getting messages:', error);
      throw error;
    }
  }

  /**
   * Mark messages as read for a user
   * @param {string} conversationId - Conversation ID
   * @param {string} userId - User ID
   * @param {Array} messageIds - Array of message IDs to mark as read
   * @returns {Promise<Object>} Update result
   */
  async markMessagesAsRead(conversationId, userId, messageIds) {
    try {
      if (!messageIds || messageIds.length === 0) {
        return { updated: 0 };
      }

      const batch = db.batch();
      let updatedCount = 0;

      // Update each message
      for (const messageId of messageIds) {
        const messageRef = db.collection(this.messagesCollection).doc(messageId);
        batch.update(messageRef, {
          readBy: db.FieldValue.arrayUnion(userId)
        });
        updatedCount++;
      }

      // Reset unread count for this user in the conversation
      const conversationRef = db.collection(this.conversationsCollection).doc(conversationId);
      batch.update(conversationRef, {
        [`unreadCount.${userId}`]: 0
      });

      await batch.commit();
      
      return { updated: updatedCount };
    } catch (error) {
      console.error('Error marking messages as read:', error);
      throw error;
    }
  }

  /**
   * Get conversations for a user
   * @param {string} userId - User ID
   * @param {Object} options - Query options
   * @param {number} options.limit - Number of conversations to fetch
   * @param {string} options.before - Conversation ID to fetch conversations before
   * @returns {Promise<Array>} Array of conversations
   */
  async getUserConversations(userId, options = {}) {
    try {
      const { limit = 20, before } = options;
      
      // Temporary fix: Remove complex ordering until Firestore index is created
      // TODO: Re-enable ordering once index is ready
      let query = db.collection(this.conversationsCollection)
        .where('participantIds', 'array-contains', userId)
        .where('metadata.isActive', '==', true)
        .limit(limit);

      if (before) {
        const beforeDoc = await db.collection(this.conversationsCollection).doc(before).get();
        if (beforeDoc.exists) {
          query = query.startAfter(beforeDoc);
        }
      }

      const snapshot = await query.get();
      const conversations = [];
      
      snapshot.forEach(doc => {
        conversations.push({
          id: doc.id,
          ...doc.data()
        });
      });

      // Sort in memory as temporary workaround
      conversations.sort((a, b) => {
        const aTime = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
        const bTime = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
        return bTime - aTime; // Descending order
      });

      return conversations;
    } catch (error) {
      console.error('Error getting user conversations:', error);
      throw error;
    }
  }

  /**
   * Generate default conversation title
   * @param {Array} participantIds - Array of participant IDs
   * @param {string} createdBy - ID of user who created the conversation
   * @returns {string} Default title
   */
  generateDefaultTitle(participantIds, createdBy) {
    if (participantIds.length === 2) {
      // For direct messages, show the other person's name
      const otherParticipant = participantIds.find(id => id !== createdBy);
      return `Chat with ${otherParticipant}`;
    } else {
      // For group chats, show participant count
      return `Group Chat (${participantIds.length} people)`;
    }
  }

  /**
   * Delete a message (soft delete)
   * @param {string} messageId - Message ID
   * @param {string} userId - User ID requesting deletion
   * @returns {Promise<Object>} Deletion result
   */
  async deleteMessage(messageId, userId) {
    try {
      const messageRef = db.collection(this.messagesCollection).doc(messageId);
      const messageSnap = await messageRef.get();
      
      if (!messageSnap.exists) {
        throw new Error('Message not found');
      }
      
      const message = messageSnap.data();
      
      // Only allow sender or conversation admin to delete
      if (message.senderId !== userId) {
        throw new Error('Unauthorized to delete this message');
      }

      // Soft delete by marking as deleted
      await messageRef.update({
        isDeleted: true,
        deletedAt: new Date(),
        deletedBy: userId
      });

      return { success: true, messageId };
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
      const { limit = 20 } = options;
      
      // Note: This is a basic search. For production, consider using Algolia or similar
      // Temporary fix: Remove complex ordering until Firestore index is created
      // TODO: Re-enable ordering once index is ready
      const snapshot = await db.collection(this.messagesCollection)
        .where('conversationId', '==', conversationId)
        .where('type', '==', 'text')
        .where('isDeleted', '!=', true)
        .limit(limit)
        .get();

      const messages = [];
      const searchQuery = query.toLowerCase();
      
      snapshot.forEach(doc => {
        const message = doc.data();
        if (message.content.toLowerCase().includes(searchQuery)) {
          messages.push({
            id: doc.id,
            ...message
          });
        }
      });

      // Sort in memory as temporary workaround
      messages.sort((a, b) => {
        const aTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
        const bTime = b.timestamp ? new Date(b.timestamp).getTime() : 0;
        return bTime - aTime; // Descending order
      });

      return messages;
    } catch (error) {
      console.error('Error searching messages:', error);
      throw error;
    }
  }
}

module.exports = new MessagingService();
