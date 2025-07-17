const { auth, getUserById, USER_ROLES } = require('../config/firebase');

// Middleware to verify Firebase JWT token
const verifyToken = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;
    
    if (!authorization || !authorization.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Authorization token required',
        code: 'UNAUTHORIZED'
      });
    }
    
    const token = authorization.split(' ')[1];
    
    // Verify the token with Firebase Admin
    const decodedToken = await auth.verifyIdToken(token);
    
    // Get user profile from Firestore
    const userProfile = await getUserById(decodedToken.uid);
    
    if (!userProfile) {
      return res.status(401).json({
        error: 'User profile not found',
        code: 'USER_NOT_FOUND'
      });
    }
    
    if (!userProfile.isActive) {
      return res.status(401).json({
        error: 'Account is disabled',
        code: 'ACCOUNT_DISABLED'
      });
    }
    
    // Add user info to request object
    req.user = {
      uid: decodedToken.uid,
      email: decodedToken.email,
      role: userProfile.role,
      profile: userProfile,
      claims: decodedToken
    };
    
    next();
    
  } catch (error) {
    console.error('Token verification error:', error);
    
    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({
        error: 'Token expired',
        code: 'TOKEN_EXPIRED'
      });
    }
    
    if (error.code === 'auth/id-token-revoked') {
      return res.status(401).json({
        error: 'Token revoked',
        code: 'TOKEN_REVOKED'
      });
    }
    
    return res.status(401).json({
      error: 'Invalid token',
      code: 'INVALID_TOKEN'
    });
  }
};

// Middleware to check if user has required role
const requireRole = (requiredRole) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'UNAUTHORIZED'
      });
    }
    
    if (req.user.role !== requiredRole) {
      return res.status(403).json({
        error: `Access denied. Required role: ${requiredRole}`,
        code: 'FORBIDDEN'
      });
    }
    
    next();
  };
};

// Middleware to check if user has any of the required roles
const requireAnyRole = (requiredRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'UNAUTHORIZED'
      });
    }
    
    if (!requiredRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required roles: ${requiredRoles.join(', ')}`,
        code: 'FORBIDDEN'
      });
    }
    
    next();
  };
};

// Middleware to check if user is trainer
const requireTrainer = requireRole(USER_ROLES.TRAINER);

// Middleware to check if user is client
const requireClient = requireRole(USER_ROLES.CLIENT);

// Middleware to check if user is admin
const requireAdmin = requireRole(USER_ROLES.ADMIN);

// Middleware for trainer or admin access
const requireTrainerOrAdmin = requireAnyRole([USER_ROLES.TRAINER, USER_ROLES.ADMIN]);

// Middleware to check if user owns the resource or is admin
const requireOwnershipOrAdmin = (getResourceOwnerId) => {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'UNAUTHORIZED'
      });
    }
    
    // Admin can access everything
    if (req.user.role === USER_ROLES.ADMIN) {
      return next();
    }
    
    try {
      const resourceOwnerId = await getResourceOwnerId(req);
      
      if (req.user.uid !== resourceOwnerId) {
        return res.status(403).json({
          error: 'Access denied. You can only access your own resources',
          code: 'FORBIDDEN'
        });
      }
      
      next();
    } catch (error) {
      console.error('Ownership check error:', error);
      return res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR'
      });
    }
  };
};

// Middleware to check if trainer owns the client or is admin
const requireTrainerOwnership = async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required',
      code: 'UNAUTHORIZED'
    });
  }
  
  // Admin can access everything
  if (req.user.role === USER_ROLES.ADMIN) {
    return next();
  }
  
  // Only trainers can access client data
  if (req.user.role !== USER_ROLES.TRAINER) {
    return res.status(403).json({
      error: 'Access denied. Only trainers can access client data',
      code: 'FORBIDDEN'
    });
  }
  
  try {
    const clientId = req.params.clientId || req.body.clientId;
    
    if (!clientId) {
      return res.status(400).json({
        error: 'Client ID required',
        code: 'MISSING_CLIENT_ID'
      });
    }
    
    // Check if the client belongs to this trainer
    const { db, COLLECTIONS } = require('../config/firebase');
    const clientDoc = await db.collection(COLLECTIONS.CLIENTS).doc(clientId).get();
    
    if (!clientDoc.exists) {
      return res.status(404).json({
        error: 'Client not found',
        code: 'CLIENT_NOT_FOUND'
      });
    }
    
    const clientData = clientDoc.data();
    
    if (clientData.trainerId !== req.user.uid) {
      return res.status(403).json({
        error: 'Access denied. You can only access your own clients',
        code: 'FORBIDDEN'
      });
    }
    
    next();
    
  } catch (error) {
    console.error('Trainer ownership check error:', error);
    return res.status(500).json({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR'
    });
  }
};

// Middleware to check if client owns the resource or trainer owns the client
const requireClientOrTrainerOwnership = async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required',
      code: 'UNAUTHORIZED'
    });
  }
  
  // Admin can access everything
  if (req.user.role === USER_ROLES.ADMIN) {
    return next();
  }
  
  try {
    const { db, COLLECTIONS } = require('../config/firebase');
    
    if (req.user.role === USER_ROLES.CLIENT) {
      // Client can only access their own data
      const clientDoc = await db.collection(COLLECTIONS.USERS).doc(req.user.uid).get();
      
      if (!clientDoc.exists) {
        return res.status(404).json({
          error: 'Client profile not found',
          code: 'CLIENT_NOT_FOUND'
        });
      }
      
      req.clientProfile = clientDoc.data();
      return next();
    }
    
    if (req.user.role === USER_ROLES.TRAINER) {
      // Trainer can access their clients' data
      const clientId = req.params.clientId || req.body.clientId;
      
      if (!clientId) {
        return res.status(400).json({
          error: 'Client ID required',
          code: 'MISSING_CLIENT_ID'
        });
      }
      
      const clientDoc = await db.collection(COLLECTIONS.CLIENTS).doc(clientId).get();
      
      if (!clientDoc.exists) {
        return res.status(404).json({
          error: 'Client not found',
          code: 'CLIENT_NOT_FOUND'
        });
      }
      
      const clientData = clientDoc.data();
      
      if (clientData.trainerId !== req.user.uid) {
        return res.status(403).json({
          error: 'Access denied. You can only access your own clients',
          code: 'FORBIDDEN'
        });
      }
      
      req.clientProfile = clientData;
      return next();
    }
    
    return res.status(403).json({
      error: 'Access denied',
      code: 'FORBIDDEN'
    });
    
  } catch (error) {
    console.error('Client/Trainer ownership check error:', error);
    return res.status(500).json({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR'
    });
  }
};

// Optional authentication middleware (user can be authenticated or not)
const optionalAuth = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;
    
    if (!authorization || !authorization.startsWith('Bearer ')) {
      // No token provided, continue without authentication
      req.user = null;
      return next();
    }
    
    const token = authorization.split(' ')[1];
    
    // Verify the token with Firebase Admin
    const decodedToken = await auth.verifyIdToken(token);
    
    // Get user profile from Firestore
    const userProfile = await getUserById(decodedToken.uid);
    
    if (userProfile && userProfile.isActive) {
      req.user = {
        uid: decodedToken.uid,
        email: decodedToken.email,
        role: userProfile.role,
        profile: userProfile,
        claims: decodedToken
      };
    } else {
      req.user = null;
    }
    
    next();
    
  } catch (error) {
    // Token verification failed, continue without authentication
    req.user = null;
    next();
  }
};

// Rate limiting middleware for auth endpoints
const authRateLimit = (windowMs = 15 * 60 * 1000, max = 5) => {
  const rateLimit = require('express-rate-limit');
  
  return rateLimit({
    windowMs,
    max,
    message: {
      error: 'Too many authentication attempts, please try again later',
      code: 'RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
};

module.exports = {
  verifyToken,
  requireRole,
  requireAnyRole,
  requireTrainer,
  requireClient,
  requireAdmin,
  requireTrainerOrAdmin,
  requireOwnershipOrAdmin,
  requireTrainerOwnership,
  requireClientOrTrainerOwnership,
  optionalAuth,
  authRateLimit
}; 