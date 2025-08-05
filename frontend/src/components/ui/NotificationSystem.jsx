import React, { createContext, useContext, useReducer, useCallback } from 'react';
import { createPortal } from 'react-dom';

// Notification types
export const NOTIFICATION_TYPES = {
  SUCCESS: 'success',
  ERROR: 'error',
  WARNING: 'warning',
  INFO: 'info',
  LOADING: 'loading'
};

// Notification reducer
// Animation states for notifications
const ANIMATION_STATES = {
  ENTER: 'enter',
  LEAVE: 'leave',
  IDLE: 'idle'
};

const notificationReducer = (state, action) => {
  switch (action.type) {
    case 'ADD_NOTIFICATION': {
      const newNotification = {
        ...action.payload,
        animationState: ANIMATION_STATES.ENTER,
        timestamp: Date.now()
      };
      return [...state, newNotification];
    }
    case 'REMOVE_NOTIFICATION': {
      return state.map(notification =>
        notification.id === action.payload
          ? { ...notification, animationState: ANIMATION_STATES.LEAVE }
          : notification
      );
    }
    case 'CLEAN_REMOVED': {
      return state.filter(notification => notification.animationState !== ANIMATION_STATES.LEAVE);
    }
    case 'UPDATE_NOTIFICATION':
      return state.map(notification =>
        notification.id === action.payload.id
          ? { ...notification, ...action.payload.updates }
          : notification
      );
    case 'CLEAR_ALL': {
      return state.map(notification => ({
        ...notification,
        animationState: ANIMATION_STATES.LEAVE
      }));
    }
    default:
      return state;
  }
};

// Context
const NotificationContext = createContext();

// Provider component
export const NotificationProvider = ({ children }) => {
  const [notifications, dispatch] = useReducer(notificationReducer, []);

  const addNotification = useCallback((notification) => {
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const newNotification = {
      id,
      type: NOTIFICATION_TYPES.INFO,
      duration: 5000,
      persistent: false,
      closable: true,
      ...notification,
    };

    dispatch({ type: 'ADD_NOTIFICATION', payload: newNotification });

    // Auto-remove after duration (unless persistent)
    if (!newNotification.persistent && newNotification.duration > 0) {
      setTimeout(() => {
        dispatch({ type: 'REMOVE_NOTIFICATION', payload: id });
      }, newNotification.duration);
    }

    return id;
  }, []);

  const removeNotification = useCallback((id) => {
    // Start the leave animation
    dispatch({ type: 'REMOVE_NOTIFICATION', payload: id });
    
    // After animation completes, clean up the notification
    setTimeout(() => {
      dispatch({ type: 'CLEAN_REMOVED' });
    }, 500); // Match this with your animation duration
  }, []);

  const updateNotification = useCallback((id, updates) => {
    dispatch({ type: 'UPDATE_NOTIFICATION', payload: { id, updates } });
  }, []);

  const clearAll = useCallback(() => {
    dispatch({ type: 'CLEAR_ALL' });
  }, []);

  // Convenience methods
  const success = useCallback((messageOrConfig, options = {}) => {
    if (typeof messageOrConfig === 'string') {
      return addNotification({
        type: NOTIFICATION_TYPES.SUCCESS,
        message: messageOrConfig,
        ...options
      });
    } else {
      return addNotification({
        type: NOTIFICATION_TYPES.SUCCESS,
        ...messageOrConfig
      });
    }
  }, [addNotification]);

  const error = useCallback((messageOrConfig, options = {}) => {
    if (typeof messageOrConfig === 'string') {
      return addNotification({
        type: NOTIFICATION_TYPES.ERROR,
        message: messageOrConfig,
        persistent: true,
        ...options
      });
    } else {
      return addNotification({
        type: NOTIFICATION_TYPES.ERROR,
        persistent: true,
        ...messageOrConfig
      });
    }
  }, [addNotification]);

  const warning = useCallback((messageOrConfig, options = {}) => {
    if (typeof messageOrConfig === 'string') {
      return addNotification({
        type: NOTIFICATION_TYPES.WARNING,
        message: messageOrConfig,
        duration: 7000,
        ...options
      });
    } else {
      return addNotification({
        type: NOTIFICATION_TYPES.WARNING,
        duration: 7000,
        ...messageOrConfig
      });
    }
  }, [addNotification]);

  const info = useCallback((messageOrConfig, options = {}) => {
    if (typeof messageOrConfig === 'string') {
      return addNotification({
        type: NOTIFICATION_TYPES.INFO,
        message: messageOrConfig,
        ...options
      });
    } else {
      return addNotification({
        type: NOTIFICATION_TYPES.INFO,
        ...messageOrConfig
      });
    }
  }, [addNotification]);

  const loading = useCallback((messageOrConfig, options = {}) => {
    if (typeof messageOrConfig === 'string') {
      return addNotification({
        type: NOTIFICATION_TYPES.LOADING,
        message: messageOrConfig,
        persistent: true,
        closable: false,
        ...options
      });
    } else {
      return addNotification({
        type: NOTIFICATION_TYPES.LOADING,
        persistent: true,
        closable: false,
        ...messageOrConfig
      });
    }
  }, [addNotification]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        addNotification,
        removeNotification,
        updateNotification,
        clearAll,
        success,
        error,
        warning,
        info,
        loading
      }}
    >
      {children}
      <NotificationContainer />
    </NotificationContext.Provider>
  );
};

// Hook
export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};

// Individual notification component
const Notification = ({ notification, onClose }) => {
  const getIcon = () => {
    const baseClasses = "w-5 h-5 transition-transform duration-200 ease-in-out transform";
    switch (notification.type) {
      case NOTIFICATION_TYPES.SUCCESS:
        return (
          <svg className={`${baseClasses} text-green-500`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
      case NOTIFICATION_TYPES.ERROR:
        return (
          <svg className={`${baseClasses} text-red-500`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
      case NOTIFICATION_TYPES.WARNING:
        return (
          <svg className={`${baseClasses} text-yellow-500`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.268 18.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
        );
      case NOTIFICATION_TYPES.INFO:
        return (
          <svg className={`${baseClasses} text-blue-500`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
      case NOTIFICATION_TYPES.LOADING:
        return (
          <svg className={`${baseClasses} text-blue-500 animate-spin`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        );
      default:
        return null;
    }
  };

  const getStyles = () => {
    const baseStyles = {
      background: {
        success: 'bg-white border-green-100',
        error: 'bg-white border-red-100',
        warning: 'bg-white border-yellow-100',
        info: 'bg-white border-blue-100',
        loading: 'bg-white border-blue-100'
      },
      text: {
        success: 'text-green-900',
        error: 'text-red-900',
        warning: 'text-yellow-900',
        info: 'text-blue-900',
        loading: 'text-blue-900'
      },
      shadow: {
        success: 'shadow-green-100',
        error: 'shadow-red-100',
        warning: 'shadow-yellow-100',
        info: 'shadow-blue-100',
        loading: 'shadow-blue-100'
      }
    };

    const type = notification.type.toLowerCase();
    return {
      background: baseStyles.background[type] || 'bg-white border-gray-100',
      text: baseStyles.text[type] || 'text-gray-900',
      shadow: baseStyles.shadow[type] || 'shadow-gray-100'
    };
  };

  const styles = getStyles();

  const getAnimationClasses = () => {
    switch (notification.animationState) {
      case ANIMATION_STATES.ENTER:
        return 'animate-notification-enter';
      case ANIMATION_STATES.LEAVE:
        return 'animate-notification-leave';
      default:
        return '';
    }
  };

  return (
    <div 
      className={`
        w-full pointer-events-auto backdrop-blur-sm bg-opacity-95 border
        rounded-lg shadow-lg transition-all duration-300 ease-in-out
        hover:shadow-xl transform hover:-translate-y-0.5
        ${styles.background} ${styles.shadow}
        ${getAnimationClasses()}
      `}
      role="alert"
      aria-live="assertive"
      style={{
        // Add animation keyframes inline for better control
        '--notification-slide-amount': '30px',
        '--notification-scale-amount': '0.98',
      }}
    >
      <div className="p-4">
        <div className="flex items-start">
          <div className="flex-shrink-0 pt-0.5">
            {getIcon()}
          </div>
          <div className="ml-3 w-0 flex-1">
            {notification.title && (
              <h3 className={`text-sm font-semibold ${styles.text}`}>
                {notification.title}
              </h3>
            )}
            <div className={`text-sm ${styles.text} ${notification.title ? 'mt-1' : ''}`}>
              {notification.message}
            </div>
            {notification.actions && (
              <div className="mt-3 flex flex-wrap gap-2">
                {notification.actions.map((action, index) => (
                  <button
                    key={index}
                    onClick={action.onClick}
                    className={`
                      text-sm font-medium px-3 py-1 rounded-md
                      transition-colors duration-200
                      ${styles.text} hover:bg-opacity-10 hover:bg-current
                      focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-current
                    `}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {notification.closable && (
            <div className="ml-4 flex-shrink-0 flex">
              <button
                onClick={() => onClose(notification.id)}
                className={`
                  rounded-md inline-flex ${styles.text}
                  hover:bg-opacity-10 hover:bg-current
                  focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-current
                  transition-colors duration-200 p-1
                `}
                aria-label="Close notification"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Container component
const NotificationContainer = () => {
  const { notifications, removeNotification } = useNotification();

  if (notifications.length === 0) return null;

  // Group notifications by type for better organization
  const groupedNotifications = notifications.reduce((acc, notification) => {
    const type = notification.type;
    if (!acc[type]) acc[type] = [];
    acc[type].push(notification);
    return acc;
  }, {});

  return createPortal(
    <div 
      className="fixed inset-x-0 top-0 z-[9999] pointer-events-none sm:flex sm:justify-center"
      style={{ perspective: '1000px' }}
    >
      <div className="max-w-[95vw] w-full sm:max-w-md md:max-w-lg p-4">
        <div 
          className="flex flex-col items-center space-y-2"
          style={{ maxHeight: '90vh', overflowY: 'auto', scrollbarWidth: 'none' }}
        >
          {Object.entries(groupedNotifications).map(([type, typeNotifications]) => (
            <div key={type} className="w-full space-y-2">
              {typeNotifications.map((notification, index) => (
                <div
                  key={notification.id}
                  className="transform transition-all duration-500 ease-in-out"
                  style={{
                    opacity: 1,
                    transform: `
                      perspective(1000px)
                      translateY(${index * 2}px)
                      scale(${1 - index * 0.02})
                      rotateX(${index * -1}deg)
                    `,
                    zIndex: notifications.length - index,
                  }}
                >
                  <Notification
                    notification={notification}
                    onClose={removeNotification}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};

// Enhanced notification hook with common patterns
export const useNotificationHelpers = () => {
  const notification = useNotification();

  const apiSuccess = useCallback((message = 'Operation completed successfully') => {
    return notification.success(message, {
      title: 'Success',
      duration: 3000
    });
  }, [notification]);

  const apiError = useCallback((error, fallbackMessage = 'An error occurred') => {
    const message = error?.response?.data?.message || error?.message || fallbackMessage;
    return notification.error(message, {
      title: 'Error',
      persistent: true
    });
  }, [notification]);

  const confirm = useCallback((message, onConfirm, onCancel) => {
    return notification.warning(message, {
      title: 'Confirm Action',
      persistent: true,
      actions: [
        {
          label: 'Confirm',
          onClick: () => {
            onConfirm();
            notification.clearAll();
          }
        },
        {
          label: 'Cancel',
          onClick: () => {
            onCancel && onCancel();
            notification.clearAll();
          }
        }
      ]
    });
  }, [notification]);

  const loadingWithPromise = useCallback(async (promise, loadingMessage = 'Loading...', successMessage = 'Completed') => {
    const loadingId = notification.loading(loadingMessage);
    
    try {
      const result = await promise;
      notification.removeNotification(loadingId);
      notification.success(successMessage);
      return result;
    } catch (error) {
      notification.removeNotification(loadingId);
      apiError(error);
      throw error;
    }
  }, [notification, apiError]);

  return {
    ...notification,
    apiSuccess,
    apiError,
    confirm,
    loadingWithPromise
  };
};

export default NotificationProvider; 