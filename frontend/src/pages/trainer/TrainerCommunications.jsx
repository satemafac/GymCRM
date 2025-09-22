import React, { useState, useEffect, useRef } from 'react';
import {
  ChatBubbleLeftIcon,
  PaperAirplaneIcon,
  UserCircleIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  PhoneIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  UsersIcon,
  BellIcon,
  BellSlashIcon
} from '@heroicons/react/24/outline';
import { useAuth } from '../../contexts/AuthContext';
import messagingService from '../../services/messagingService';
import notificationService from '../../services/notificationService';
import userTokenService from '../../services/userTokenService';
import PhoneInput from '../../components/ui/PhoneInput';
import SMSVerification from '../../components/ui/SMSVerification';
import { validatePhoneNumber, formatPhoneNumber } from '../../utils/phoneValidation';

const TrainerCommunications = () => {
  const { user, userProfile, updateProfile } = useAuth();
  
  // Safety check - if user is not loaded yet, show loading
  if (!user || !userProfile) {
    return (
      <div className="max-w-7xl mx-auto p-4">
        <div className="flex items-center justify-center h-[calc(100vh-200px)]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto mb-4"></div>
            <p className="text-gray-500">Loading user data...</p>
          </div>
        </div>
      </div>
    );
  }

  const [selectedConversation, setSelectedConversation] = useState(null);
  const [newMessage, setNewMessage] = useState('');
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewConversation, setShowNewConversation] = useState(false);
  const [showSMSVerification, setShowSMSVerification] = useState(false);
  const [newConversationData, setNewConversationData] = useState({
    title: '',
    clientPhone: '',
    message: ''
  });
  const [phoneValidation, setPhoneValidation] = useState({
    isValid: false,
    error: null,
    formatted: null
  });
  const [verifiedPhoneNumber, setVerifiedPhoneNumber] = useState(null);
  const [trainerPhone, setTrainerPhone] = useState('');
  const [showPhoneSetup, setShowPhoneSetup] = useState(false);
  const [showPhoneVerification, setShowPhoneVerification] = useState(false);
  const [phoneSetupData, setPhoneSetupData] = useState('');
  const [phoneSetupValidation, setPhoneSetupValidation] = useState({
    isValid: false,
    error: null,
    formatted: null
  });
  const [verificationStep, setVerificationStep] = useState('input'); // 'input', 'verify', 'complete'
  
  // Notification states
  const [notificationPermission, setNotificationPermission] = useState('default');
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [showNotificationSetup, setShowNotificationSetup] = useState(false);

  const messagesEndRef = useRef(null);
  const searchTimeoutRef = useRef(null);

  // Initialize trainer's phone number from profile
  useEffect(() => {
    // Check for phone in multiple possible locations due to schema differences
    const phoneNumber = userProfile?.phone || userProfile?.phoneNumber?.number;
    const isPhoneVerified = userProfile?.phoneVerified || userProfile?.phoneNumber?.verified;
    
    if (phoneNumber) {
      setTrainerPhone(phoneNumber);
      setPhoneSetupData(phoneNumber);
      
      // Only set as verified if actually verified
      if (isPhoneVerified) {
        setVerifiedPhoneNumber(phoneNumber);
      }
    } else {
      // Show setup flow if no phone number
      setShowPhoneSetup(true);
    }
  }, [userProfile]);

  // Initialize notification service
  useEffect(() => {
    const initializeNotifications = async () => {
      if (user?.uid) {
        try {
          // Initialize user token service
          await userTokenService.initialize(user.uid);
          
          // Check current notification status
          const isEnabled = await userTokenService.isNotificationEnabled();
          setNotificationEnabled(isEnabled);
          setNotificationPermission(notificationService.getPermissionStatus());
          
          // Set up message handler for foreground notifications
          notificationService.setMessageHandler((payload) => {
            console.log('Foreground message received:', payload);
            
            // Show in-app notification or update UI
            if (payload.data?.conversationId) {
              // Reload conversations to show new message indicator
              loadConversations();
              
              // If viewing the conversation, reload messages
              if (selectedConversation?.id === payload.data.conversationId) {
                loadMessages(payload.data.conversationId);
              }
            }
          });
          
          // Listen for navigation events from service worker
          const handleNavigation = (event) => {
            if (event.detail?.conversationId) {
              // Find and select the conversation
              const conversation = conversations.find(c => c.id === event.detail.conversationId);
              if (conversation) {
                setSelectedConversation(conversation);
              }
            }
          };
          
          window.addEventListener('navigate-to-conversation', handleNavigation);
          
          // Cleanup
          return () => {
            window.removeEventListener('navigate-to-conversation', handleNavigation);
            notificationService.removeMessageHandler();
          };
        } catch (error) {
          console.error('Error initializing notifications:', error);
        }
      }
    };
    
    initializeNotifications();
  }, [user?.uid]);

  // Load conversations on component mount
  useEffect(() => {
    loadConversations();
  }, []);

  // Load messages when conversation is selected
  useEffect(() => {
    if (selectedConversation) {
      loadMessages(selectedConversation.id);
    }
  }, [selectedConversation]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load trainer conversations
  const loadConversations = async () => {
    try {
      setLoading(true);
      setError(null);
      const trainerConversations = await messagingService.getConversations();
      setConversations(trainerConversations);
    } catch (err) {
      setError('Failed to load conversations');
      console.error('Error loading conversations:', err);
    } finally {
      setLoading(false);
    }
  };

  // Load messages for a conversation
  const loadMessages = async (conversationId) => {
    try {
      setError(null);
      const conversationMessages = await messagingService.getMessages(conversationId);
      setMessages(conversationMessages);
      
      // Mark messages as read
      const unreadMessageIds = conversationMessages
        .filter(msg => !msg.readBy?.includes(user.uid))
        .map(msg => msg.id);
      
      if (unreadMessageIds.length > 0) {
        await messagingService.markMessagesAsRead(conversationId, unreadMessageIds);
      }
    } catch (err) {
      setError('Failed to load messages');
      console.error('Error loading messages:', err);
    }
  };

  // Handle sending message
  const handleSendMessage = async () => {
    if (!newMessage.trim() || !selectedConversation) return;

    try {
      const messageData = {
        content: newMessage.trim(),
        type: 'text',
        senderPhone: trainerPhone // Include trainer's phone for SMS sending
      };

      await messagingService.sendMessage(selectedConversation.id, messageData);
      setNewMessage('');
      
      // Reload messages to show the new one
      await loadMessages(selectedConversation.id);
    } catch (err) {
      setError('Failed to send message');
      console.error('Error sending message:', err);
    }
  };

  // Handle phone number validation
  const handlePhoneValidation = (validation) => {
    setPhoneValidation(validation);
  };

  // Handle phone setup validation
  const handlePhoneSetupValidation = (validation) => {
    setPhoneSetupValidation(validation);
  };

  // Handle phone number setup - start verification process
  const handlePhoneSetup = async () => {
    if (!phoneSetupValidation?.isValid) {
      return;
    }

    // If phone is already verified (update scenario), proceed directly
    if (trainerPhone && trainerPhone === phoneSetupValidation.formatted) {
      try {
        setError(null);
        alert('Phone number is already verified and active!');
        setShowPhoneSetup(false);
        return;
      } catch (err) {
        console.error('Error:', err);
      }
    }

    // Start verification process
    setVerificationStep('verify');
    setShowPhoneVerification(true);
  };

  // Handle successful phone verification
  const handlePhoneVerificationComplete = async (result) => {
    try {
      setError(null);
      
      // Backend SMS verification service already updates the profile
      // We just need to update local state and refresh the user profile
      setTrainerPhone(result.phoneNumber);
      setVerifiedPhoneNumber(result.phoneNumber);
      setVerificationStep('complete');
      setShowPhoneVerification(false);
      setShowPhoneSetup(false);
      
      // Reset form
      setPhoneSetupData('');
      
      // Refresh user profile to get the updated verification status
      // The auth context will automatically refresh on next profile check
      setPhoneSetupValidation({ isValid: false, error: null, formatted: null });
      
      // Show success message
      alert('Phone number verified and saved successfully!');
    } catch (err) {
      setError('Failed to save verified phone number');
      console.error('Error saving verified phone number:', err);
    }
  };

  // Handle verification cancellation
  const handlePhoneVerificationCancel = () => {
    setShowPhoneVerification(false);
    setVerificationStep('input');
    // Keep the phone setup modal open so user can try again or cancel
  };

  // Handle creating new conversation with client
  const handleCreateConversation = async () => {
    // Only require a message to be entered - no phone verification needed with FCM
    if (!newConversationData.message.trim()) {
      setError('Please enter a message to start the conversation');
      return;
    }

    // Optional: If client phone is provided, validate it, but don't require verification
    if (newConversationData.clientPhone && !phoneValidation?.isValid) {
      setError('Please enter a valid client phone number or leave it empty');
      return;
    }

    try {
      // Create a conversation with the trainer (and optionally client if phone provided)
      const conversationData = {
        participantIds: [user.uid], // Will be expanded when client is found/added
        title: newConversationData.title || `New Conversation${phoneValidation?.formatted ? ` with ${phoneValidation.formatted}` : ''}`,
        type: 'direct',
        // Optional phone data for reference, but not required for FCM messaging
        trainerPhone: trainerPhone || null,
        clientPhone: phoneValidation?.formatted || null
      };

      const newConversation = await messagingService.createConversation(conversationData);
      
      // Send initial message
      if (newConversationData.message.trim()) {
        await messagingService.sendMessage(newConversation.id, {
          content: newConversationData.message.trim(),
          type: 'text'
        });
      }

      // Reset form and close modal
      setNewConversationData({ title: '', clientPhone: '', message: '' });
      setShowNewConversation(false);
      setPhoneValidation({ isValid: false, error: null, formatted: null });

      // Reload conversations and select the new one
      await loadConversations();
      setSelectedConversation(newConversation);
    } catch (err) {
      setError('Failed to create conversation');
      console.error('Error creating conversation:', err);
    }
  };

  // Handle notification permission request
  const handleRequestNotificationPermission = async () => {
    try {
      setError(null);
      
      const result = await userTokenService.requestNotificationPermission();
      
      if (result.success) {
        setNotificationEnabled(true);
        setNotificationPermission('granted');
        setShowNotificationSetup(false);
        
        // Test notification
        setTimeout(() => {
          notificationService.testNotification();
        }, 1000);
      } else {
        setError(result.error || 'Failed to enable notifications');
        setNotificationPermission(result.permission || 'denied');
      }
    } catch (error) {
      console.error('Error requesting notification permission:', error);
      setError('Failed to enable notifications');
    }
  };
  
  // Handle disable notifications
  const handleDisableNotifications = async () => {
    try {
      const success = await userTokenService.disableNotifications();
      
      if (success) {
        setNotificationEnabled(false);
        setNotificationPermission('denied');
      }
    } catch (error) {
      console.error('Error disabling notifications:', error);
    }
  };

  // Handle search
  const handleSearch = (query) => {
    setSearchQuery(query);
    
    // Debounce search
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    
    searchTimeoutRef.current = setTimeout(() => {
      // Filter conversations locally for now
      // In a real app, you'd search the backend
    }, 300);
  };

  // Filter conversations based on search
  const filteredConversations = conversations.filter(conversation => {
    if (!searchQuery) return true;
    return conversation.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
           conversation.lastMessage?.content.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const formatTimestamp = (timestamp) => {
    if (!timestamp) return '';
    
    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    const now = new Date();
    const diffInHours = (now - date) / (1000 * 60 * 60);
    
    if (diffInHours < 24) {
      return date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      });
    } else if (diffInHours < 48) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric'
      });
    }
  };

  // Get conversation display name
  const getConversationDisplayName = (conversation) => {
    if (conversation.title && conversation.title !== `Chat with ${conversation.id}`) {
      return conversation.title;
    }
    
    // Show participant count for group chats
    if (conversation.type === 'group') {
      return `Group Chat (${conversation.metadata?.participantCount || conversation.participantIds?.length || 0})`;
    }
    
    return conversation.clientPhone ? `Client ${conversation.clientPhone}` : 'New Chat';
  };

  // Get conversation avatar
  const getConversationAvatar = (conversation) => {
    if (conversation.type === 'group') {
      return (
        <div className="h-10 w-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center">
          <span className="text-white text-sm font-medium">
            {conversation.metadata?.participantCount || conversation.participantIds?.length || 0}
          </span>
        </div>
      );
    }
    
    return (
      <div className="h-10 w-10 rounded-full bg-gradient-to-r from-green-500 to-blue-500 flex items-center justify-center">
        <span className="text-white text-sm font-medium">
          {getConversationDisplayName(conversation).charAt(0)}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Communications</h2>
            <p className="text-gray-600 mt-1">
              Send in-app messages to your clients with push notifications
            </p>
          </div>
          <div className="text-right space-y-3">
            {/* Notification Status */}
            <div>
              <p className="text-sm text-gray-500">Push notifications:</p>
              <div className="flex items-center justify-end space-x-2">
                {notificationEnabled ? (
                  <>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                      <BellIcon className="h-3 w-3 mr-1" />
                      Enabled
                    </span>
                    <button
                      onClick={handleDisableNotifications}
                      className="text-xs text-red-600 hover:text-red-700 underline"
                    >
                      Disable
                    </button>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800">
                      <BellSlashIcon className="h-3 w-3 mr-1" />
                      Disabled
                    </span>
                    <button
                      onClick={() => setShowNotificationSetup(true)}
                      className="text-xs text-blue-600 hover:text-blue-700 underline"
                    >
                      Enable
                    </button>
                  </>
                )}
              </div>
            </div>
            
            {trainerPhone ? (
              <div className="space-y-2">
                <div>
                  <p className="text-sm text-gray-500">Your SMS number:</p>
                  <div className="flex items-center space-x-2">
                    <p className="text-sm font-medium text-gray-900">{trainerPhone}</p>
                    {(userProfile?.phoneVerified || userProfile?.phoneNumber?.verified) ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                        <CheckCircleIcon className="h-3 w-3 mr-1" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800">
                        <ExclamationCircleIcon className="h-3 w-3 mr-1" />
                        Unverified
                      </span>
                    )}
                  </div>
                </div>
                <div className="space-x-2">
                  <button
                    onClick={() => setShowPhoneSetup(true)}
                    className="text-xs text-blue-600 hover:text-blue-700 underline"
                  >
                    Update number
                  </button>
                  {!(userProfile?.phoneVerified || userProfile?.phoneNumber?.verified) && (
                    <button
                      onClick={() => {
                        setPhoneSetupData(trainerPhone);
                        setPhoneSetupValidation({ isValid: true, formatted: trainerPhone, error: null });
                        setShowPhoneSetup(true);
                      }}
                      className="text-xs text-green-600 hover:text-green-700 underline"
                    >
                      Verify now
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-red-600">No phone number set</p>
                <button
                  onClick={() => setShowPhoneSetup(true)}
                  className="px-3 py-1 bg-blue-500 text-white text-xs rounded hover:bg-blue-600 transition-colors"
                >
                  Add & Verify Phone
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex h-[calc(100vh-300px)] bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          {/* Conversations List */}
          <div className="w-1/3 border-r border-gray-200 flex flex-col bg-gray-50">
            <div className="p-4 border-b border-gray-200 bg-white">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Client Messages</h3>
                <button 
                  onClick={() => setShowNewConversation(true)}
                  className="p-2 text-gray-400 hover:text-gray-500 rounded-md hover:bg-gray-100 transition-colors"
                >
                  <PlusIcon className="h-5 w-5" />
                </button>
              </div>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search conversations..."
                  value={searchQuery}
                  onChange={(e) => handleSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <MagnifyingGlassIcon className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="p-6 text-center text-gray-500">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500 mx-auto mb-3"></div>
                  <p>Loading conversations...</p>
                </div>
              ) : error ? (
                <div className="p-6 text-center text-red-500">
                  <ExclamationCircleIcon className="h-6 w-6 mx-auto mb-3" />
                  <p className="mb-3">{error}</p>
                  <button 
                    onClick={loadConversations}
                    className="text-blue-500 hover:text-blue-600 underline"
                  >
                    Try again
                  </button>
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="p-6 text-center text-gray-500">
                  <ChatBubbleLeftIcon className="h-8 w-8 mx-auto mb-3 text-gray-300" />
                  <p className="mb-2">No conversations yet</p>
                  <button 
                    onClick={() => setShowNewConversation(true)}
                    className="text-blue-500 hover:text-blue-600 underline"
                  >
                    Message a client
                  </button>
                </div>
              ) : (
                filteredConversations.map((conversation) => (
                  <div
                    key={conversation.id}
                    onClick={() => setSelectedConversation(conversation)}
                    className={`p-4 cursor-pointer border-b border-gray-100 hover:bg-gray-50 transition-colors ${
                      selectedConversation?.id === conversation.id ? 'bg-blue-50 border-l-4 border-l-blue-500' : ''
                    }`}
                  >
                    <div className="flex items-start space-x-3">
                      <div className="flex-shrink-0">
                        {getConversationAvatar(conversation)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {getConversationDisplayName(conversation)}
                          </p>
                          <p className="text-xs text-gray-500 flex-shrink-0 ml-2">
                            {conversation.lastMessageAt ? formatTimestamp(conversation.lastMessageAt) : ''}
                          </p>
                        </div>
                        <p className="text-xs text-gray-500 mb-2">
                          {conversation.clientPhone ? `📱 ${conversation.clientPhone}` : 'Direct Message'}
                        </p>
                        <p className="text-sm text-gray-600 truncate">
                          {conversation.lastMessage?.content || 'No messages yet'}
                        </p>
                      </div>
                      {conversation.unreadCount?.[user.uid] > 0 && (
                        <div className="flex-shrink-0">
                          <div className="h-5 w-5 bg-blue-500 rounded-full flex items-center justify-center">
                            <span className="text-white text-xs font-medium">
                              {conversation.unreadCount[user.uid]}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 flex flex-col">
            {selectedConversation ? (
              <>
                {/* Conversation Header */}
                <div className="p-4 border-b border-gray-200 bg-gray-50">
                  <div className="flex items-center space-x-3">
                    <div className="h-10 w-10 rounded-full bg-gradient-to-r from-green-500 to-blue-500 flex items-center justify-center">
                      <span className="text-white text-sm font-medium">
                        {getConversationDisplayName(selectedConversation).charAt(0)}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">
                        {getConversationDisplayName(selectedConversation)}
                      </h3>
                      <p className="text-sm text-gray-500">
                        {selectedConversation.clientPhone ? `SMS to ${selectedConversation.clientPhone}` : 'Direct Message'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4">
                  <div className="space-y-4">
                    {loading ? (
                      <div className="text-center text-gray-500 py-8">
                        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500 mx-auto mb-2"></div>
                        <p>Loading messages...</p>
                      </div>
                    ) : error ? (
                      <div className="text-center text-red-500 py-8">
                        <ExclamationCircleIcon className="h-6 w-6 mx-auto mb-2" />
                        <p className="mb-2">{error}</p>
                        <button 
                          onClick={() => loadMessages(selectedConversation.id)}
                          className="text-blue-500 hover:text-blue-600 underline"
                        >
                          Try again
                        </button>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="text-center text-gray-500 py-8">
                        <ChatBubbleLeftIcon className="h-6 w-6 mx-auto mb-2" />
                        <p className="mb-1">No messages yet</p>
                        <p className="text-sm">Send your first message to this client!</p>
                      </div>
                    ) : (
                      messages.map((message) => (
                        <div
                          key={message.id}
                          className={`flex ${message.senderId === user.uid ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
                              message.senderId === user.uid
                                ? 'bg-green-500 text-white'
                                : 'bg-gray-100 text-gray-900'
                            }`}
                          >
                            <p className="text-sm">{message.content}</p>
                            <div className="flex items-center justify-between mt-1">
                              <p
                                className={`text-xs ${
                                  message.senderId === user.uid ? 'text-green-100' : 'text-gray-500'
                                }`}
                              >
                                {formatTimestamp(message.timestamp)}
                              </p>
                              {message.senderId === user.uid && (
                                <div className="flex items-center space-x-1">
                                  {message.readBy?.length > 0 ? (
                                    <CheckCircleIcon className="h-3 w-3 text-green-200" />
                                  ) : (
                                    <div className="h-3 w-3 rounded-full border border-green-200"></div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Message Input */}
                <div className="p-4 border-t border-gray-200">
                  <div className="flex items-end space-x-3">
                    <div className="flex-1">
                      <textarea
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        placeholder="Type your message..."
                        className="w-full px-3 py-2 border border-gray-300 rounded-md resize-none focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                        rows={2}
                        onKeyPress={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                      />
                    </div>
                    <button
                      onClick={handleSendMessage}
                      disabled={!newMessage.trim()}
                      className="p-3 bg-green-500 text-white rounded-md hover:bg-green-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex-shrink-0"
                    >
                      <PaperAirplaneIcon className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center bg-gray-50">
                <div className="text-center p-8">
                  <ChatBubbleLeftIcon className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-xl font-medium text-gray-900 mb-3">
                    Select a conversation
                  </h3>
                  <p className="text-gray-500 mb-4">
                    Choose a conversation from the list to start messaging your clients
                  </p>
                  <button
                    onClick={() => setShowNewConversation(true)}
                    className="inline-flex items-center px-4 py-2 bg-green-500 text-white rounded-md hover:bg-green-600 transition-colors"
                  >
                    <PlusIcon className="h-4 w-4 mr-2" />
                    Message Client
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* New Conversation Modal */}
        {showNewConversation && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Message Client</h3>
                <button
                  onClick={() => setShowNewConversation(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Conversation Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={newConversationData.title}
                    onChange={(e) => setNewConversationData(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="Enter conversation title..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Client Phone Number <span className="text-gray-400">(Optional)</span>
                  </label>
                  <PhoneInput
                    value={newConversationData.clientPhone}
                    onChange={(phone) => setNewConversationData(prev => ({ ...prev, clientPhone: phone }))}
                    onValidationChange={handlePhoneValidation}
                    placeholder="Enter client's phone number (optional)..."
                    required={false}
                    showValidation={true}
                    country="us"
                  />
                  <p className="mt-2 text-sm text-gray-500">
                    With push notifications enabled, phone numbers are optional. Messages will be delivered via in-app notifications.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Message <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    value={newConversationData.message}
                    onChange={(e) => setNewConversationData(prev => ({ ...prev, message: e.target.value }))}
                    placeholder="Type your message to the client..."
                    rows={3}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent resize-none"
                  />
                </div>

                <div className="flex items-center space-x-2">
                  <PhoneIcon className="h-4 w-4 text-gray-400" />
                  <span className="text-xs text-gray-500">
                    {newConversationData.clientPhone ? (
                      phoneValidation?.isValid ? (
                        <span className="text-green-600 flex items-center">
                          <CheckCircleIcon className="h-4 w-4 mr-1" />
                          Valid phone number ✓
                        </span>
                      ) : (
                        <span className="text-yellow-600">
                          Please enter a valid phone number or leave empty
                        </span>
                      )
                    ) : (
                      <span className="text-gray-500">
                        Phone number is optional - notifications work without it
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex space-x-3 pt-4">
                  <button
                    onClick={() => setShowNewConversation(false)}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleCreateConversation}
                    disabled={!newConversationData.message.trim()}
                    className="flex-1 px-4 py-2 bg-green-500 text-white rounded-md hover:bg-green-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                  >
                    Start Conversation
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Phone Setup Modal */}
        {showPhoneSetup && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">
                  {trainerPhone ? 'Update Phone Number' : 'Setup Phone Number'}
                </h3>
                <button
                  onClick={() => setShowPhoneSetup(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="flex items-start space-x-2">
                    <PhoneIcon className="h-5 w-5 text-blue-600 mt-0.5" />
                    <div>
                      <p className="text-blue-800 font-medium text-sm">Phone Verification Required</p>
                      <p className="text-blue-700 text-xs mt-1">
                        We'll send you an SMS code to verify ownership of this phone number. 
                        This ensures secure messaging with your clients.
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Your Phone Number <span className="text-red-500">*</span>
                  </label>
                  <PhoneInput
                    value={phoneSetupData}
                    onChange={(phone) => setPhoneSetupData(phone)}
                    onValidationChange={handlePhoneSetupValidation}
                    placeholder="Enter your phone number..."
                    required={true}
                    showValidation={true}
                    country="us"
                  />
                </div>

                <div className="flex items-center space-x-2">
                  <PhoneIcon className="h-4 w-4 text-gray-400" />
                  <span className="text-xs text-gray-500">
                    {phoneSetupValidation?.isValid ? (
                      <span className="text-green-600 flex items-center">
                        <CheckCircleIcon className="h-4 w-4 mr-1" />
                        Valid phone number ✓
                      </span>
                    ) : (
                      <span className="text-gray-500">
                        Enter a valid phone number for SMS messaging
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex space-x-3 pt-4">
                  <button
                    onClick={() => setShowPhoneSetup(false)}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handlePhoneSetup}
                    disabled={!phoneSetupValidation?.isValid}
                    className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                  >
                    {trainerPhone ? 'Verify & Update' : 'Verify & Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Phone Verification Modal */}
        {showPhoneVerification && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <SMSVerification
              initialPhoneNumber={phoneSetupValidation?.formatted || phoneSetupData}
              onVerificationComplete={handlePhoneVerificationComplete}
              onVerificationCancel={handlePhoneVerificationCancel}
              title="Verify Your Phone Number"
              description="Enter the verification code sent to your phone to complete setup"
              showCancelButton={true}
            />
          </div>
        )}

        {/* Notification Setup Modal */}
        {showNotificationSetup && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">
                  Enable Push Notifications
                </h3>
                <button
                  onClick={() => setShowNotificationSetup(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="flex items-start space-x-2">
                    <BellIcon className="h-5 w-5 text-blue-600 mt-0.5" />
                    <div>
                      <p className="text-blue-800 font-medium text-sm">Stay Connected with Your Clients</p>
                      <p className="text-blue-700 text-xs mt-1">
                        Get instant notifications when clients send you messages, even when the app is closed.
                        This replaces SMS notifications and is completely free!
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <CheckCircleIcon className="h-4 w-4 text-green-600" />
                    <span className="text-sm text-gray-700">Instant message notifications</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <CheckCircleIcon className="h-4 w-4 text-green-600" />
                    <span className="text-sm text-gray-700">Works when app is closed</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <CheckCircleIcon className="h-4 w-4 text-green-600" />
                    <span className="text-sm text-gray-700">Free - no SMS costs</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <CheckCircleIcon className="h-4 w-4 text-green-600" />
                    <span className="text-sm text-gray-700">Rich notifications with client info</span>
                  </div>
                </div>

                {error && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                    <div className="flex items-center space-x-2">
                      <ExclamationCircleIcon className="h-4 w-4 text-red-600" />
                      <span className="text-red-700 text-sm">{error}</span>
                    </div>
                  </div>
                )}

                <div className="flex space-x-3 pt-4">
                  <button
                    onClick={() => setShowNotificationSetup(false)}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Maybe Later
                  </button>
                  <button
                    onClick={handleRequestNotificationPermission}
                    className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors"
                  >
                    Enable Notifications
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TrainerCommunications; 