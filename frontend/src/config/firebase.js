// Import the functions you need from the SDKs you need
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, enableMultiTabIndexedDbPersistence } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'localhost:9099',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-project',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-project.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '123456789',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:123456789:web:abcdef123456',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-XXXXXXXXXX'
};

// Initialize Firebase
let app;
try {
  app = initializeApp(firebaseConfig);
  console.log('✅ Firebase initialized successfully');
} catch (error) {
  console.error('❌ Firebase initialization failed:', error);
  // Don't throw error, just log it and continue
  console.warn('⚠️ Continuing without Firebase initialization');
}

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Emulator connections disabled - using real Firebase
// if (import.meta.env.DEV) {
//   console.log('🔧 Connecting to Firebase emulators...');
//   try {
//     auth.useEmulator('http://localhost:9099');
//     console.log('✅ Auth emulator connected');
//   } catch (error) {
//     console.warn('⚠️ Could not connect to auth emulator:', error.message);
//   }
//   
//   try {
//     db.useEmulator('localhost', 8080);
//     console.log('✅ Firestore emulator connected');
//   } catch (error) {
//     console.warn('⚠️ Could not connect to Firestore emulator:', error.message);
//   }
//   
//   console.log('🔧 Emulator connection attempt completed');
// }

// Enable offline persistence for Firestore
try {
  enableMultiTabIndexedDbPersistence(db)
    .then(() => {
      console.log('✅ Firestore offline persistence enabled');
    })
    .catch((err) => {
      if (err.code === 'failed-precondition') {
        console.warn('Multiple tabs open, persistence can only be enabled in one tab at a time.');
      } else if (err.code === 'unimplemented') {
        console.warn('The current browser does not support offline persistence.');
      } else {
        console.error('Error enabling offline persistence:', err);
      }
    });
} catch (error) {
  console.warn('⚠️ Could not enable Firestore persistence:', error.message);
}

// Export the app for any additional configuration
export { app };

// Collection names
export const COLLECTIONS = {
  USERS: 'users',
  TRAINERS: 'trainers',
  CLIENTS: 'clients',
  INVITATIONS: 'invitations',
  PROGRESS_METRICS: 'progressMetrics',
  SESSIONS: 'sessions',
  MESSAGES: 'messages',
  PAYMENTS: 'payments'
};

// Firebase Auth error codes
export const AUTH_ERROR_CODES = {
  EMAIL_EXISTS: 'auth/email-already-in-use',
  INVALID_EMAIL: 'auth/invalid-email',
  OPERATION_NOT_ALLOWED: 'auth/operation-not-allowed',
  WEAK_PASSWORD: 'auth/weak-password',
  USER_DISABLED: 'auth/user-disabled',
  USER_NOT_FOUND: 'auth/user-not-found',
  WRONG_PASSWORD: 'auth/wrong-password',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'auth/too-many-requests',
  REQUIRES_RECENT_LOGIN: 'auth/requires-recent-login',
  INVALID_INVITATION: 'invalid-invitation',
  EMAIL_MISMATCH: 'email-mismatch',
  INVITATION_EXPIRED: 'invitation-expired',
  INVALID_CREDENTIAL: 'auth/invalid-credential'
};

// Firestore error codes
export const FIRESTORE_ERROR_CODES = {
  PERMISSION_DENIED: 'permission-denied',
  NOT_FOUND: 'not-found',
  ALREADY_EXISTS: 'already-exists',
  UNAVAILABLE: 'unavailable',
  OFFLINE: 'offline'
}; 