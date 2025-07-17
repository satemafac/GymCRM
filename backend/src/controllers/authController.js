const { 
  auth, 
  db, 
  COLLECTIONS, 
  USER_ROLES, 
  createUserDocument, 
  getUserById, 
  validateUserRole 
} = require('../config/firebase');

// Register trainer
const registerTrainer = async (req, res) => {
  try {
    const { email, password, name, phone, businessName, address } = req.body;
    
    // Validate required fields
    if (!email || !password || !name) {
      return res.status(400).json({
        error: 'Email, password, and name are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }
    
    // Create user in Firebase Auth
    const userRecord = await auth.createUser({
      email,
      password,
      displayName: name,
      emailVerified: false
    });
    
    // Create user profile in Firestore
    const userData = {
      email,
      name,
      role: USER_ROLES.TRAINER,
      phone: phone || '',
      businessName: businessName || '',
      address: address || '',
      isActive: true,
      emailVerified: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    await createUserDocument(userRecord.uid, userData);
    
    // Set custom claims
    await auth.setCustomUserClaims(userRecord.uid, {
      role: USER_ROLES.TRAINER,
      isActive: true
    });
    
    res.status(201).json({
      message: 'Trainer registered successfully',
      user: {
        uid: userRecord.uid,
        email: userRecord.email,
        name: userData.name,
        role: userData.role
      }
    });
    
  } catch (error) {
    console.error('Registration error:', error);
    
    if (error.code === 'auth/email-already-exists') {
      return res.status(400).json({
        error: 'Email already registered',
        code: 'EMAIL_ALREADY_EXISTS'
      });
    }
    
    if (error.code === 'auth/weak-password') {
      return res.status(400).json({
        error: 'Password is too weak',
        code: 'WEAK_PASSWORD'
      });
    }
    
    res.status(500).json({
      error: 'Registration failed',
      code: 'REGISTRATION_ERROR'
    });
  }
};

// Create client account via trainer invitation
const createClientAccount = async (req, res) => {
  try {
    const { email, password, name, phone, trainerId, dateOfBirth, goals, medicalConditions, emergencyContact } = req.body;
    
    // Validate required fields
    if (!email || !password || !name || !trainerId) {
      return res.status(400).json({
        error: 'Email, password, name, and trainerId are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }
    
    // Verify trainer exists
    const trainer = await getUserById(trainerId);
    if (!trainer || trainer.role !== USER_ROLES.TRAINER) {
      return res.status(400).json({
        error: 'Invalid trainer ID',
        code: 'INVALID_TRAINER'
      });
    }
    
    // Create user in Firebase Auth
    const userRecord = await auth.createUser({
      email,
      password,
      displayName: name,
      emailVerified: false
    });
    
    // Create user profile in Firestore
    const userData = {
      email,
      name,
      role: USER_ROLES.CLIENT,
      phone: phone || '',
      trainerId,
      dateOfBirth: dateOfBirth || '',
      goals: goals || [],
      medicalConditions: medicalConditions || [],
      emergencyContact: emergencyContact || {},
      isActive: true,
      emailVerified: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    await createUserDocument(userRecord.uid, userData);
    
    // Set custom claims
    await auth.setCustomUserClaims(userRecord.uid, {
      role: USER_ROLES.CLIENT,
      isActive: true,
      trainerId
    });
    
    res.status(201).json({
      message: 'Client account created successfully',
      user: {
        uid: userRecord.uid,
        email: userRecord.email,
        name: userData.name,
        role: userData.role,
        trainerId: userData.trainerId
      }
    });
    
  } catch (error) {
    console.error('Client account creation error:', error);
    
    if (error.code === 'auth/email-already-exists') {
      return res.status(400).json({
        error: 'Email already registered',
        code: 'EMAIL_ALREADY_EXISTS'
      });
    }
    
    if (error.code === 'auth/weak-password') {
      return res.status(400).json({
        error: 'Password is too weak',
        code: 'WEAK_PASSWORD'
      });
    }
    
    res.status(500).json({
      error: 'Client account creation failed',
      code: 'ACCOUNT_CREATION_ERROR'
    });
  }
};

// Get user profile
const getUserProfile = async (req, res) => {
  try {
    const { uid } = req.user;
    
    const userProfile = await getUserById(uid);
    
    if (!userProfile) {
      return res.status(404).json({
        error: 'User profile not found',
        code: 'USER_NOT_FOUND'
      });
    }
    
    res.json({
      profile: userProfile
    });
    
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      error: 'Failed to get user profile',
      code: 'PROFILE_ERROR'
    });
  }
};

// Update user profile
const updateUserProfile = async (req, res) => {
  try {
    const { uid } = req.user;
    const updates = req.body;
    
    // Remove fields that shouldn't be updated directly
    delete updates.email;
    delete updates.role;
    delete updates.uid;
    delete updates.createdAt;
    delete updates.trainerId; // Clients can't change their trainer
    
    // Add timestamp
    updates.updatedAt = new Date().toISOString();
    
    const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
    await userRef.update(updates);
    
    // Get updated profile
    const updatedProfile = await getUserById(uid);
    
    res.json({
      message: 'Profile updated successfully',
      profile: updatedProfile
    });
    
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      error: 'Failed to update profile',
      code: 'UPDATE_ERROR'
    });
  }
};

// Change user password
const changePassword = async (req, res) => {
  try {
    const { uid } = req.user;
    const { newPassword } = req.body;
    
    if (!newPassword) {
      return res.status(400).json({
        error: 'New password is required',
        code: 'MISSING_PASSWORD'
      });
    }
    
    await auth.updateUser(uid, {
      password: newPassword
    });
    
    res.json({
      message: 'Password changed successfully'
    });
    
  } catch (error) {
    console.error('Change password error:', error);
    
    if (error.code === 'auth/weak-password') {
      return res.status(400).json({
        error: 'Password is too weak',
        code: 'WEAK_PASSWORD'
      });
    }
    
    res.status(500).json({
      error: 'Failed to change password',
      code: 'PASSWORD_CHANGE_ERROR'
    });
  }
};

// Disable user account
const disableAccount = async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Update Firebase Auth
    await auth.updateUser(userId, {
      disabled: true
    });
    
    // Update Firestore
    const userRef = db.collection(COLLECTIONS.USERS).doc(userId);
    await userRef.update({
      isActive: false,
      updatedAt: new Date().toISOString()
    });
    
    // Update custom claims
    await auth.setCustomUserClaims(userId, {
      isActive: false
    });
    
    res.json({
      message: 'Account disabled successfully'
    });
    
  } catch (error) {
    console.error('Disable account error:', error);
    res.status(500).json({
      error: 'Failed to disable account',
      code: 'DISABLE_ERROR'
    });
  }
};

// Enable user account
const enableAccount = async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Update Firebase Auth
    await auth.updateUser(userId, {
      disabled: false
    });
    
    // Update Firestore
    const userRef = db.collection(COLLECTIONS.USERS).doc(userId);
    await userRef.update({
      isActive: true,
      updatedAt: new Date().toISOString()
    });
    
    // Update custom claims
    const userProfile = await getUserById(userId);
    await auth.setCustomUserClaims(userId, {
      role: userProfile.role,
      isActive: true,
      ...(userProfile.trainerId && { trainerId: userProfile.trainerId })
    });
    
    res.json({
      message: 'Account enabled successfully'
    });
    
  } catch (error) {
    console.error('Enable account error:', error);
    res.status(500).json({
      error: 'Failed to enable account',
      code: 'ENABLE_ERROR'
    });
  }
};

// Get trainer's clients
const getTrainerClients = async (req, res) => {
  try {
    const { uid } = req.user;
    
    const clientsRef = db.collection(COLLECTIONS.USERS);
    const snapshot = await clientsRef
      .where('role', '==', USER_ROLES.CLIENT)
      .where('trainerId', '==', uid)
      .get();
    
    const clients = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      clients.push({
        id: doc.id,
        name: data.name,
        email: data.email,
        phone: data.phone,
        dateOfBirth: data.dateOfBirth,
        goals: data.goals,
        medicalConditions: data.medicalConditions,
        emergencyContact: data.emergencyContact,
        isActive: data.isActive,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
      });
    });
    
    res.json({
      clients
    });
    
  } catch (error) {
    console.error('Get clients error:', error);
    res.status(500).json({
      error: 'Failed to get clients',
      code: 'GET_CLIENTS_ERROR'
    });
  }
};

// Get client's trainer
const getClientTrainer = async (req, res) => {
  try {
    const { profile } = req.user;
    
    if (!profile.trainerId) {
      return res.status(404).json({
        error: 'No trainer assigned',
        code: 'NO_TRAINER'
      });
    }
    
    const trainer = await getUserById(profile.trainerId);
    
    if (!trainer) {
      return res.status(404).json({
        error: 'Trainer not found',
        code: 'TRAINER_NOT_FOUND'
      });
    }
    
    res.json({
      trainer: {
        id: trainer.id,
        name: trainer.name,
        email: trainer.email,
        phone: trainer.phone,
        businessName: trainer.businessName,
        address: trainer.address
      }
    });
    
  } catch (error) {
    console.error('Get trainer error:', error);
    res.status(500).json({
      error: 'Failed to get trainer',
      code: 'GET_TRAINER_ERROR'
    });
  }
};

// Verify token and get user info
const verifyToken = async (req, res) => {
  try {
    const { user } = req;
    
    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        role: user.role,
        profile: user.profile
      }
    });
    
  } catch (error) {
    console.error('Token verification error:', error);
    res.status(500).json({
      error: 'Token verification failed',
      code: 'TOKEN_VERIFICATION_ERROR'
    });
  }
};

module.exports = {
  registerTrainer,
  createClientAccount,
  getUserProfile,
  updateUserProfile,
  changePassword,
  disableAccount,
  enableAccount,
  getTrainerClients,
  getClientTrainer,
  verifyToken
}; 