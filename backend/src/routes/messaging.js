const express = require('express');
const router = express.Router();
const messagingService = require('../services/messagingService');
const notificationService = require('../services/notificationService');
const { validatePhoneField } = require('../middleware/phoneValidation');
const { verifyToken } = require('../middleware/auth');

/**
 * @route   POST /api/messaging/conversations
 * @desc    Create a new conversation
 * @access  Private
 */
router.post('/conversations', verifyToken, async (req, res) => {
  try {
    const { participantIds, title, type, trainerPhone, clientPhone } = req.body;
    const createdBy = req.user.uid;

    if (!participantIds || !Array.isArray(participantIds)) {
      return res.status(400).json({
        error: 'participantIds is required and must be an array'
      });
    }

    // Ensure the creator is included in participants
    if (!participantIds.includes(createdBy)) {
      participantIds.push(createdBy);
    }

    const conversation = await messagingService.createConversation({
      participantIds,
      title,
      type,
      createdBy,
      trainerPhone,
      clientPhone
    });

    res.status(201).json({
      success: true,
      conversation
    });
  } catch (error) {
    console.error('Error creating conversation:', error);
    res.status(500).json({
      error: 'Failed to create conversation',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/messaging/conversations
 * @desc    Get user's conversations
 * @access  Private
 */
router.get('/conversations', verifyToken, async (req, res) => {
  try {
    const { limit = 20, before } = req.query;
    const userId = req.user.uid;

    const conversations = await messagingService.getUserConversations(userId, {
      limit: parseInt(limit),
      before
    });

    res.json({
      success: true,
      conversations
    });
  } catch (error) {
    console.error('Error getting conversations:', error);
    res.status(500).json({
      error: 'Failed to get conversations',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/messaging/conversations/:id
 * @desc    Get conversation details
 * @access  Private
 */
router.get('/conversations/:id', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.uid;

    // Get conversation and verify user is participant
    const conversationRef = require('../config/firebase').db.collection('conversations').doc(id);
    const conversationSnap = await conversationRef.get();

    if (!conversationSnap.exists) {
      return res.status(404).json({
        error: 'Conversation not found'
      });
    }

    const conversation = conversationSnap.data();
    
    if (!conversation.participantIds.includes(userId)) {
      return res.status(403).json({
        error: 'Access denied to this conversation'
      });
    }

    res.json({
      success: true,
      conversation: {
        id,
        ...conversation
      }
    });
  } catch (error) {
    console.error('Error getting conversation:', error);
    res.status(500).json({
      error: 'Failed to get conversation',
      details: error.message
    });
  }
});

/**
 * @route   POST /api/messaging/conversations/:id/messages
 * @desc    Send a message in a conversation
 * @access  Private
 */
router.post('/conversations/:id/messages', verifyToken, async (req, res) => {
  try {
    const { id: conversationId } = req.params;
    const { content, type = 'text', metadata = {}, senderPhone } = req.body;
    const senderId = req.user.uid;

    if (!content || content.trim() === '') {
      return res.status(400).json({
        error: 'Message content is required'
      });
    }

    const message = await messagingService.sendMessage({
      conversationId,
      senderId,
      content: content.trim(),
      type,
      metadata: {
        ...metadata,
        senderPhone: senderPhone || null
      }
    });

    // Send push notifications to other participants
    try {
      const conversationRef = require('../config/firebase').db.collection('conversations').doc(conversationId);
      const conversationSnap = await conversationRef.get();
      
      if (conversationSnap.exists) {
        const conversation = conversationSnap.data();
        
        // Get sender's user info for notification
        const senderRef = require('../config/firebase').db.collection('users').doc(senderId);
        const senderSnap = await senderRef.get();
        let senderName = 'Someone';
        
        if (senderSnap.exists) {
          const senderData = senderSnap.data();
          senderName = senderData.displayName || senderData.name || senderData.email || 'Someone';
        }

        const notificationData = {
          conversationId,
          senderId,
          content: content.trim(),
          participantIds: conversation.participantIds,
          senderName,
          messageId: message.id
        };

        await notificationService.sendMessageNotification(notificationData);
      }
    } catch (notificationError) {
      console.warn('Failed to send notification:', notificationError.message);
      // Don't fail the message send if notification fails
    }

    res.status(201).json({
      success: true,
      message
    });
  } catch (error) {
    console.error('Error sending message:', error);
    res.status(500).json({
      error: 'Failed to send message',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/messaging/conversations/:id/messages
 * @desc    Get messages for a conversation
 * @access  Private
 */
router.get('/conversations/:id/messages', verifyToken, async (req, res) => {
  try {
    const { id: conversationId } = req.params;
    const { limit = 50, before, after } = req.query;
    const userId = req.user.uid;

    // Verify user is participant in conversation
    const conversationRef = require('../config/firebase').db.collection('conversations').doc(conversationId);
    const conversationSnap = await conversationRef.get();

    if (!conversationSnap.exists) {
      return res.status(404).json({
        error: 'Conversation not found'
      });
    }

    const conversation = conversationSnap.data();
    if (!conversation.participantIds.includes(userId)) {
      return res.status(403).json({
        error: 'Access denied to this conversation'
      });
    }

    const messages = await messagingService.getMessages(conversationId, {
      limit: parseInt(limit),
      before,
      after
    });

    res.json({
      success: true,
      messages,
      conversationId
    });
  } catch (error) {
    console.error('Error getting messages:', error);
    res.status(500).json({
      error: 'Failed to get messages',
      details: error.message
    });
  }
});

/**
 * @route   POST /api/messaging/conversations/:id/messages/read
 * @desc    Mark messages as read
 * @access  Private
 */
router.post('/conversations/:id/messages/read', verifyToken, async (req, res) => {
  try {
    const { id: conversationId } = req.params;
    const { messageIds } = req.body;
    const userId = req.user.uid;

    if (!messageIds || !Array.isArray(messageIds)) {
      return res.status(400).json({
        error: 'messageIds is required and must be an array'
      });
    }

    const result = await messagingService.markMessagesAsRead(
      conversationId,
      userId,
      messageIds
    );

    res.json({
      success: true,
      result
    });
  } catch (error) {
    console.error('Error marking messages as read:', error);
    res.status(500).json({
      error: 'Failed to mark messages as read',
      details: error.message
    });
  }
});

/**
 * @route   DELETE /api/messaging/messages/:id
 * @desc    Delete a message
 * @access  Private
 */
router.delete('/messages/:id', verifyToken, async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const userId = req.user.uid;

    const result = await messagingService.deleteMessage(messageId, userId);

    res.json({
      success: true,
      result
    });
  } catch (error) {
    console.error('Error deleting message:', error);
    
    if (error.message.includes('Unauthorized')) {
      return res.status(403).json({
        error: 'Unauthorized to delete this message'
      });
    }

    res.status(500).json({
      error: 'Failed to delete message',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/messaging/conversations/:id/search
 * @desc    Search messages in a conversation
 * @access  Private
 */
router.get('/conversations/:id/search', verifyToken, async (req, res) => {
  try {
    const { id: conversationId } = req.params;
    const { q: query, limit = 20 } = req.query;
    const userId = req.user.uid;

    if (!query || query.trim() === '') {
      return res.status(400).json({
        error: 'Search query is required'
      });
    }

    // Verify user is participant in conversation
    const conversationRef = require('../config/firebase').db.collection('conversations').doc(conversationId);
    const conversationSnap = await conversationRef.get();

    if (!conversationSnap.exists) {
      return res.status(404).json({
        error: 'Conversation not found'
      });
    }

    const conversation = conversationSnap.data();
    if (!conversation.participantIds.includes(userId)) {
      return res.status(403).json({
        error: 'Access denied to this conversation'
      });
    }

    const messages = await messagingService.searchMessages(conversationId, query, {
      limit: parseInt(limit)
    });

    res.json({
      success: true,
      messages,
      query: query.trim(),
      conversationId
    });
  } catch (error) {
    console.error('Error searching messages:', error);
    res.status(500).json({
      error: 'Failed to search messages',
      details: error.message
    });
  }
});

/**
 * @route   POST /api/messaging/conversations/:id/participants
 * @desc    Add participants to a conversation
 * @access  Private
 */
router.post('/conversations/:id/participants', verifyToken, async (req, res) => {
  try {
    const { id: conversationId } = req.params;
    const { participantIds } = req.body;
    const userId = req.user.uid;

    if (!participantIds || !Array.isArray(participantIds)) {
      return res.status(400).json({
        error: 'participantIds is required and must be an array'
      });
    }

    // Verify user is participant in conversation
    const conversationRef = require('../config/firebase').db.collection('conversations').doc(conversationId);
    const conversationSnap = await conversationRef.get();

    if (!conversationSnap.exists) {
      return res.status(404).json({
        error: 'Conversation not found'
      });
    }

    const conversation = conversationSnap.data();
    if (!conversation.participantIds.includes(userId)) {
      return res.status(403).json({
        error: 'Access denied to this conversation'
      });
    }

    // Add new participants
    const newParticipantIds = participantIds.filter(id => 
      !conversation.participantIds.includes(id)
    );

    if (newParticipantIds.length === 0) {
      return res.json({
        success: true,
        message: 'All participants are already in the conversation'
      });
    }

    // Update conversation with new participants
    const updatedParticipantIds = [...conversation.participantIds, ...newParticipantIds];
    
    await conversationRef.update({
      participantIds: updatedParticipantIds,
      updatedAt: new Date(),
      'metadata.participantCount': updatedParticipantIds.length
    });

    // Initialize unread count for new participants
    const updateData = {};
    newParticipantIds.forEach(id => {
      updateData[`unreadCount.${id}`] = 0;
    });

    if (Object.keys(updateData).length > 0) {
      await conversationRef.update(updateData);
    }

    res.json({
      success: true,
      message: 'Participants added successfully',
      addedParticipants: newParticipantIds
    });
  } catch (error) {
    console.error('Error adding participants:', error);
    res.status(500).json({
      error: 'Failed to add participants',
      details: error.message
    });
  }
});

/**
 * @route   POST /api/messaging/notifications/test
 * @desc    Test notification functionality
 * @access  Private
 */
router.post('/notifications/test', verifyToken, async (req, res) => {
  try {
    const userId = req.user.uid;
    const result = await notificationService.testNotification(userId);
    
    res.json({
      success: true,
      result
    });
  } catch (error) {
    console.error('Error testing notification:', error);
    res.status(500).json({
      error: 'Failed to test notification',
      details: error.message
    });
  }
});

/**
 * @route   GET /api/messaging/notifications/stats
 * @desc    Get notification statistics
 * @access  Private
 */
router.get('/notifications/stats', verifyToken, async (req, res) => {
  try {
    const stats = await notificationService.getStats();
    
    res.json({
      success: true,
      stats
    });
  } catch (error) {
    console.error('Error getting notification stats:', error);
    res.status(500).json({
      error: 'Failed to get notification stats',
      details: error.message
    });
  }
});

module.exports = router;
