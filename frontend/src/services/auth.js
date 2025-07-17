import { 
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { auth, db, COLLECTIONS, AUTH_ERROR_CODES } from '../config/firebase';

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
      await updateProfile(user, {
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
      
      this.userRole = 'trainer';
      return { user, role: 'trainer' };
      
    } catch (error) {
      console.error('Registration error:', error);
      throw this.handleAuthError(error);
    }
  }

  // Create client account via invitation
  async createClientAccount(email, password, userData, trainerId, rememberMe = false) {
    try {
      await this.setPersistence(rememberMe);
      
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      // Update user profile
      await updateProfile(user, {
        displayName: userData.name
      });
      
      // Prepare client profile data
      const clientProfileData = {
        email: user.email,
        name: userData.name,
        role: 'client',
        phone: userData.phone || '',
        dateOfBirth: userData.dateOfBirth ? new Date(userData.dateOfBirth).toISOString().split('T')[0] : '',
        goals: userData.goals || [],
        medicalConditions: userData.medicalConditions || [],
        isActive: true,
        emailVerified: user.emailVerified,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      
      // Only add trainerId if it's provided and not null
      if (trainerId) {
        clientProfileData.trainerId = trainerId;
      }
      
      // Only add emergencyContact if it has required fields
      if (userData.emergencyContact && 
          userData.emergencyContact.name && 
          userData.emergencyContact.phone && 
          userData.emergencyContact.relationship) {
        clientProfileData.emergencyContact = userData.emergencyContact;
      }
      
      // Create user document in Firestore
      await this.createUserProfile(user.uid, clientProfileData);
      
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
      const userRef = doc(db, COLLECTIONS.USERS, uid);
      await setDoc(userRef, userData);
      return userData;
    } catch (error) {
      console.error('Error creating user profile:', error);
      throw error;
    }
  }

  // Get user profile from Firestore
  async getUserProfile(uid) {
    try {
      const userRef = doc(db, COLLECTIONS.USERS, uid);
      const userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        return { id: userDoc.id, ...userDoc.data() };
      }
      
      return null;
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
    const errorCode = error.code;
    
    switch (errorCode) {
      case AUTH_ERROR_CODES.EMAIL_ALREADY_IN_USE:
        return new Error('An account with this email already exists');
      case AUTH_ERROR_CODES.WEAK_PASSWORD:
        return new Error('Password is too weak. Please use at least 8 characters with uppercase, lowercase, and numbers');
      case AUTH_ERROR_CODES.USER_NOT_FOUND:
        return new Error('No account found with this email');
      case AUTH_ERROR_CODES.WRONG_PASSWORD:
        return new Error('Invalid password');
      case AUTH_ERROR_CODES.INVALID_EMAIL:
        return new Error('Invalid email format');
      case AUTH_ERROR_CODES.USER_DISABLED:
        return new Error('This account has been disabled');
      case AUTH_ERROR_CODES.TOO_MANY_REQUESTS:
        return new Error('Too many failed attempts. Please try again later');
      default:
        return new Error(error.message || 'Authentication error occurred');
    }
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