const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');

// Firebase Admin configuration
let firebaseApp;

const initializeFirebase = () => {
  if (firebaseApp) {
    return firebaseApp;
  }

  try {
    const serviceAccount = {
      type: "service_account",
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      client_id: process.env.FIREBASE_CLIENT_ID,
      auth_uri: process.env.FIREBASE_AUTH_URI || "https://accounts.google.com/o/oauth2/auth",
      token_uri: process.env.FIREBASE_TOKEN_URI || "https://oauth2.googleapis.com/token",
      auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_X509_CERT_URL || "https://www.googleapis.com/oauth2/v1/certs",
      client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL
    };

    // Initialize Firebase Admin SDK
    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: process.env.FIREBASE_PROJECT_ID,
      storageBucket: `${process.env.FIREBASE_PROJECT_ID}.appspot.com`
    });

    console.log('🔥 Firebase Admin initialized successfully');
    return firebaseApp;
  } catch (error) {
    console.error('❌ Firebase Admin initialization failed:', error);
    throw error;
  }
};

// Initialize Firebase
const app = initializeFirebase();

// Export Firebase services
const db = getFirestore(app);
const auth = getAuth(app);
const storage = getStorage(app);

// Export collections constants
const COLLECTIONS = {
  USERS: 'users',
  CLIENTS: 'clients',
  SESSIONS: 'sessions',
  INVOICES: 'invoices',
  MESSAGES: 'messages',
  MESSAGE_LOGS: 'messageLogs',
  TEMPLATES: 'templates',
  NOTIFICATIONS: 'notifications'
};

// Export storage paths
const STORAGE_PATHS = {
  INVOICES: 'invoices',
  PROFILE_IMAGES: 'profile-images',
  DOCUMENTS: 'documents',
  TEMP: 'temp'
};

// User roles
const USER_ROLES = {
  TRAINER: 'trainer',
  CLIENT: 'client',
  ADMIN: 'admin'
};

// Session statuses
const SESSION_STATUS = {
  SCHEDULED: 'scheduled',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  NO_SHOW: 'no-show'
};

// Invoice statuses
const INVOICE_STATUS = {
  DRAFT: 'draft',
  PENDING: 'pending',
  PAID: 'paid',
  OVERDUE: 'overdue',
  CANCELLED: 'cancelled'
};

// Message types
const MESSAGE_TYPES = {
  SMS: 'sms',
  EMAIL: 'email',
  PUSH: 'push'
};

// Utility functions
const createTimestamp = () => admin.firestore.FieldValue.serverTimestamp();
const createId = () => db.collection('temp').doc().id;

// Helper function to validate user role
const validateUserRole = (role) => {
  return Object.values(USER_ROLES).includes(role);
};

// Helper function to create user document
const createUserDocument = async (uid, userData) => {
  const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
  const userDoc = {
    ...userData,
    createdAt: createTimestamp(),
    updatedAt: createTimestamp()
  };
  
  await userRef.set(userDoc);
  return userDoc;
};

// Helper function to get user by ID
const getUserById = async (uid) => {
  const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
  const userDoc = await userRef.get();
  
  if (!userDoc.exists) {
    throw new Error('User not found');
  }
  
  return { id: userDoc.id, ...userDoc.data() };
};

// Helper function to verify user token
const verifyUserToken = async (token) => {
  try {
    const decodedToken = await auth.verifyIdToken(token);
    return decodedToken;
  } catch (error) {
    throw new Error('Invalid token');
  }
};

// Helper function to create client document
const createClientDocument = async (trainerId, clientData) => {
  const clientRef = db.collection(COLLECTIONS.CLIENTS).doc();
  const clientDoc = {
    ...clientData,
    trainerId,
    createdAt: createTimestamp(),
    updatedAt: createTimestamp()
  };
  
  await clientRef.set(clientDoc);
  return { id: clientRef.id, ...clientDoc };
};

// Helper function to get clients by trainer ID
const getClientsByTrainerId = async (trainerId) => {
  const clientsRef = db.collection(COLLECTIONS.CLIENTS);
  const snapshot = await clientsRef.where('trainerId', '==', trainerId).get();
  
  const clients = [];
  snapshot.forEach(doc => {
    clients.push({ id: doc.id, ...doc.data() });
  });
  
  return clients;
};

// Helper function to create session document
const createSessionDocument = async (sessionData) => {
  const sessionRef = db.collection(COLLECTIONS.SESSIONS).doc();
  const sessionDoc = {
    ...sessionData,
    status: SESSION_STATUS.SCHEDULED,
    createdAt: createTimestamp(),
    updatedAt: createTimestamp()
  };
  
  await sessionRef.set(sessionDoc);
  return { id: sessionRef.id, ...sessionDoc };
};

// Helper function to create invoice document
const createInvoiceDocument = async (invoiceData) => {
  const invoiceRef = db.collection(COLLECTIONS.INVOICES).doc();
  const invoiceDoc = {
    ...invoiceData,
    status: INVOICE_STATUS.DRAFT,
    createdAt: createTimestamp(),
    updatedAt: createTimestamp()
  };
  
  await invoiceRef.set(invoiceDoc);
  return { id: invoiceRef.id, ...invoiceDoc };
};

// Helper function to log message
const logMessage = async (messageData) => {
  const messageRef = db.collection(COLLECTIONS.MESSAGE_LOGS).doc();
  const messageDoc = {
    ...messageData,
    createdAt: createTimestamp()
  };
  
  await messageRef.set(messageDoc);
  return { id: messageRef.id, ...messageDoc };
};

// Helper function to update user phone verification status
const updateUserPhoneVerification = async (uid, phoneNumber, verificationData) => {
  const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
  
  const updateData = {
    phoneNumber: {
      number: phoneNumber,
      verified: true,
      verifiedAt: createTimestamp(),
      verificationMethod: 'sms',
      ...verificationData
    },
    updatedAt: createTimestamp()
  };
  
  await userRef.update(updateData);
  
  // Get updated user profile
  const updatedUser = await getUserById(uid);
  return updatedUser;
};

// Helper function to get user phone verification status
const getUserPhoneVerification = async (uid) => {
  const user = await getUserById(uid);
  return user.phoneNumber || null;
};

module.exports = {
  app,
  db,
  auth,
  storage,
  admin,
  COLLECTIONS,
  STORAGE_PATHS,
  USER_ROLES,
  SESSION_STATUS,
  INVOICE_STATUS,
  MESSAGE_TYPES,
  createTimestamp,
  createId,
  validateUserRole,
  createUserDocument,
  getUserById,
  verifyUserToken,
  createClientDocument,
  getClientsByTrainerId,
  createSessionDocument,
  createInvoiceDocument,
  logMessage,
  updateUserPhoneVerification,
  getUserPhoneVerification
}; 