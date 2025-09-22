import { 
  auth, 
  db, 
  COLLECTIONS, 
  AUTH_ERROR_CODES 
} from '../config/firebase';
import { 
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  setPersistence,
  browserSessionPersistence,
  browserLocalPersistence
} from 'firebase/auth';
import { 
  doc, 
  setDoc, 
  getDoc, 
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp
} from 'firebase/firestore';

const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // 1 second

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const retryOperation = async (operation, retries = MAX_RETRIES, delay = RETRY_DELAY) => {
  try {
    return await operation();
  } catch (error) {
    if (retries > 0 && (error.code === 'unavailable' || error.message.includes('offline'))) {
      await wait(delay);
      return retryOperation(operation, retries - 1, delay * 2);
    }
    throw error;
  }
};

class AuthService {
  constructor() {
    this.user = null;
    this.isAuthenticated = false;
    this.userRole = null;
    this.listeners = [];
    this.unsubscribe = null;
    this.initialized = false;
  }

  // Initialize auth state listener
  init() {
    return new Promise((resolve, reject) => {
      try {
        if (this.initialized) {
          resolve(this.user);
          return;
        }

        // Handle Firebase configuration errors
        if (!auth) {
          console.error('Firebase auth not initialized');
          console.warn('⚠️ Continuing without Firebase auth');
          this.initialized = true;
          resolve(null);
          return;
        }

        try {
          const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
              this.user = user;
              this.isAuthenticated = true;
              
              // Get user role from Firestore
              try {
                const userDoc = await this.getUserProfile(user.uid);
                this.userRole = userDoc?.role || null;
              } catch (error) {
                console.error('Error fetching user role:', error);
                this.userRole = null;
              }
            } else {
              this.user = null;
              this.isAuthenticated = false;
              this.userRole = null;
            }
            
            // Notify listeners with enriched user data
            this.listeners.forEach(listener => {
              try {
                const enrichedUser = this.user ? {
                  ...this.user,
                  role: this.userRole
                } : null;
                listener(enrichedUser);
              } catch (error) {
                console.error('Error in auth listener:', error);
              }
            });
            
            if (!this.initialized) {
              this.initialized = true;
              resolve(this.user);
            }
          }, (error) => {
            console.error('Auth state change error:', error);
            if (!this.initialized) {
              this.initialized = true;
              resolve(null);
            }
          });
          
          // Store unsubscribe function
          this.unsubscribe = unsubscribe;
        } catch (authError) {
          console.error('Firebase auth initialization error:', authError);
          this.initialized = true;
          resolve(null);
        }
        
        
      } catch (error) {
        console.error('Error initializing auth service:', error);
        this.initialized = true;
        resolve(null);
      }
    });
  }

  // Subscribe to auth state changes
  onAuthStateChange(callback) {
    this.listeners.push(callback);
    
    // Return unsubscribe function
    return () => {
      this.listeners = this.listeners.filter(listener => listener !== callback);
    };
  }

  // Set persistence for "remember me" functionality
  async setPersistence(remember = false) {
    try {
      const persistence = remember ? browserLocalPersistence : browserSessionPersistence;
      await setPersistence(auth, persistence);
    } catch (error) {
      console.error('Error setting persistence:', error);
      throw this.handleAuthError(error);
    }
  }

  // Register new user (trainer)
  async registerTrainer(email, password, userData, rememberMe = false) {
    try {
      await this.setPersistence(rememberMe);
      
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      // Update user profile
      await user.updateProfile({
        displayName: userData.name
      });
      
      // Create user document in Firestore
      await this.createUserProfile(user.uid, {
        email: user.email,
        name: userData.name,
        role: 'trainer',
        phone: userData.phone || '',
        businessName: userData.businessName || '',
        address: userData.address || '',
        isActive: true,
        emailVerified: user.emailVerified,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      
      // Small delay to ensure Firestore documents are properly synced
      await new Promise(resolve => setTimeout(resolve, 500));
      
      this.userRole = 'trainer';
      return { user, role: 'trainer' };
      
    } catch (error) {
      console.error('Registration error:', error);
      throw this.handleAuthError(error);
    }
  }

  // Create client account (both direct and invitation-based)
  async createClientAccount(email, password, userData, rememberMe = false) {
    try {
      await this.setPersistence(rememberMe);
      
      // If there's an invitation token, validate it first
      if (userData.invitationToken) {
              const invitationsRef = collection(db, COLLECTIONS.INVITATIONS);
      const q = query(invitationsRef,
        where('token', '==', userData.invitationToken),
        where('status', '==', 'pending'));
      
      const snapshot = await getDocs(q);
        if (snapshot.empty) {
          throw new Error('invalid-invitation');
        }
        
        const invitation = snapshot.docs[0].data();
        
        // For phone-only invitations, skip email validation
        if (invitation.email && invitation.email !== email) {
          throw new Error('email-mismatch');
        }
        
        if (invitation.expiresAt.toDate() < new Date()) {
          throw new Error('invitation-expired');
        }
        
        // For phone-only invitations, validate phone number if provided
        if (invitation.phoneNumber && userData.phone && invitation.phoneNumber !== userData.phone) {
          throw new Error('phone-mismatch');
        }
      }
      
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      // Update user profile
      await user.updateProfile({
        displayName: `${userData.firstName} ${userData.lastName}`.trim()
      });
      
      // Prepare client profile data
      const clientProfileData = {
        email: user.email,
        name: `${userData.firstName} ${userData.lastName}`.trim(),
        firstName: userData.firstName || '',
        lastName: userData.lastName || '',
        role: 'client',
        phone: userData.phone || '',
        dateOfBirth: userData.dateOfBirth ? new Date(userData.dateOfBirth).toISOString().split('T')[0] : '',
        gender: userData.gender || '',
        height: userData.height ? {
          feet: userData.height.feet || 0,
          inches: userData.height.inches || 0
        } : { feet: 0, inches: 0 },
        weight: userData.weight || 0,
        fitnessGoals: userData.fitnessGoals || [],
        healthConditions: userData.healthConditions || '',
        isActive: true,
        emailVerified: user.emailVerified,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      
      // Add emergency contact if provided
      if (userData.emergencyContact && 
          userData.emergencyContact.name && 
          userData.emergencyContact.phone && 
          userData.emergencyContact.relationship) {
        clientProfileData.emergencyContact = userData.emergencyContact;
      }
      
      // If this was an invited registration, update the invitation and link to trainer
      if (userData.invitationToken) {
        const invitationsRef = collection(db, COLLECTIONS.INVITATIONS);
        const q = query(invitationsRef,
          where('token', '==', userData.invitationToken),
          where('status', '==', 'pending'));
        
        const snapshot = await getDocs(q);
        const invitationDoc = snapshot.docs[0];
        const invitation = invitationDoc.data();
        
        // Link client to trainer
        clientProfileData.trainerId = invitation.invitedBy;
        
        // Update invitation status
        const invitationDocRef = doc(db, COLLECTIONS.INVITATIONS, invitationDoc.id);
        await updateDoc(invitationDocRef, {
          status: 'accepted',
          clientId: user.uid,
          acceptedAt: new Date().toISOString()
        });
      }
      
      // Create user document in Firestore
      await this.createUserProfile(user.uid, clientProfileData);
      
      // Also create a document in the clients collection
      const clientRef = doc(db, COLLECTIONS.CLIENTS, user.uid);
      await setDoc(clientRef, {
        ...clientProfileData,
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      
      // Small delay to ensure Firestore documents are properly synced
      await new Promise(resolve => setTimeout(resolve, 500));
      
      this.userRole = 'client';
      return { user, role: 'client' };
      
    } catch (error) {
      console.error('Client account creation error:', error);
      throw this.handleAuthError(error);
    }
  }

  // Login user
  async login(email, password, rememberMe = false) {
    try {
      await this.setPersistence(rememberMe);
      
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      // Get user profile from Firestore
      const userProfile = await this.getUserProfile(user.uid);
      
      if (!userProfile) {
        throw new Error('User profile not found');
      }
      
      if (!userProfile.isActive) {
        throw new Error('Account is disabled');
      }
      
      this.userRole = userProfile.role;
      
      // Update last login
      await this.updateUserProfile(user.uid, {
        lastLogin: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      
      return { user, role: userProfile.role, profile: userProfile };
      
    } catch (error) {
      console.error('Login error:', error);
      throw this.handleAuthError(error);
    }
  }

  // Logout user
  async logout() {
    try {
      await signOut(auth);
      this.user = null;
      this.isAuthenticated = false;
      this.userRole = null;
    } catch (error) {
      console.error('Logout error:', error);
      throw this.handleAuthError(error);
    }
  }

  // Send password reset email
  async resetPassword(email) {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      console.error('Password reset error:', error);
      throw this.handleAuthError(error);
    }
  }

  // Create user profile in Firestore
  async createUserProfile(uid, userData) {
    try {
      return await retryOperation(async () => {
              const userRef = doc(db, COLLECTIONS.USERS, uid);
      await setDoc(userRef, userData);
        return userData;
      });
    } catch (error) {
      console.error('Error creating user profile:', error);
      throw error;
    }
  }

  // Get user profile from Firestore
  async getUserProfile(uid) {
    try {
      return await retryOperation(async () => {
              const userRef = doc(db, COLLECTIONS.USERS, uid);
      const userDoc = await getDoc(userRef);
        
        if (userDoc.exists()) {
          return { id: userDoc.id, ...userDoc.data() };
        }
        
        throw new Error('User profile not found');
      });
    } catch (error) {
      console.error('Error getting user profile:', error);
      throw error;
    }
  }

  // Update user profile in Firestore
  async updateUserProfile(uid, updates) {
    try {
      const userRef = doc(db, COLLECTIONS.USERS, uid);
      await updateDoc(userRef, {
        ...updates,
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error updating user profile:', error);
      throw error;
    }
  }

  // Get current user
  getCurrentUser() {
    return this.user;
  }

  // Get current user role
  getCurrentUserRole() {
    return this.userRole;
  }

  // Check if user is authenticated
  isLoggedIn() {
    return this.isAuthenticated;
  }

  // Check if user has specific role
  hasRole(role) {
    return this.userRole === role;
  }

  // Check if user is trainer
  isTrainer() {
    return this.userRole === 'trainer';
  }

  // Check if user is client
  isClient() {
    return this.userRole === 'client';
  }

  // Get user token
  async getToken() {
    if (!this.user) return null;
    
    try {
      return await this.user.getIdToken();
    } catch (error) {
      console.error('Error getting token:', error);
      return null;
    }
  }

  // Get user token with claims
  async getTokenWithClaims() {
    if (!this.user) return null;
    
    try {
      const token = await this.user.getIdToken();
      const decodedToken = await this.user.getIdTokenResult();
      
      return {
        token,
        claims: decodedToken.claims
      };
    } catch (error) {
      console.error('Error getting token with claims:', error);
      return null;
    }
  }

  // Validate email format
  validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  // Validate password strength
  validatePassword(password) {
    // At least 8 characters, one uppercase, one lowercase, one number
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/;
    return passwordRegex.test(password);
  }

  // Handle authentication errors
  handleAuthError(error) {
    // Map Firebase error codes to user-friendly messages
    const errorMessages = {
      [AUTH_ERROR_CODES.EMAIL_EXISTS]: 'An account with this email already exists.',
      [AUTH_ERROR_CODES.INVALID_EMAIL]: 'Please enter a valid email address.',
      [AUTH_ERROR_CODES.OPERATION_NOT_ALLOWED]: 'Email/password accounts are not enabled. Please contact support.',
      [AUTH_ERROR_CODES.WEAK_PASSWORD]: 'Password should be at least 8 characters with numbers and letters.',
      [AUTH_ERROR_CODES.USER_DISABLED]: 'This account has been disabled. Please contact support.',
      [AUTH_ERROR_CODES.USER_NOT_FOUND]: 'No account found with this email.',
      [AUTH_ERROR_CODES.WRONG_PASSWORD]: 'Incorrect password.',
      [AUTH_ERROR_CODES.TOO_MANY_ATTEMPTS_TRY_LATER]: 'Too many failed attempts. Please try again later.',
      [AUTH_ERROR_CODES.REQUIRES_RECENT_LOGIN]: 'This operation requires recent authentication. Please log in again.',
      [AUTH_ERROR_CODES.INVALID_CREDENTIAL]: 'Invalid email or password.',
      'invalid-invitation': 'Invalid invitation token. Please check your invitation link.',
      'email-mismatch': 'The email address does not match the invitation.',
      'phone-mismatch': 'The phone number does not match the invitation.',
      'invitation-expired': 'This invitation has expired. Please request a new invitation.',
    };

    // Get user-friendly message or use Firebase's message
    const message = errorMessages[error.code || error.message] || error.message;

    // Return error with user-friendly message
    return new Error(message);
  }

  // Clean up
  destroy() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    this.listeners = [];
  }
}

// Create singleton instance
const authService = new AuthService();

export default authService; 