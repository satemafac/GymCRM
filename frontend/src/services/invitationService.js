import { db, auth } from '../config/firebase';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  getDocs, 
  updateDoc,
  doc,
  Timestamp,
  serverTimestamp
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Constants
const INVITATION_COLLECTION = 'invitations';
const INVITATION_EXPIRY_HOURS = 48;

/**
 * Generate a cryptographically secure random token
 * @returns {string} Base64URL encoded token
 */
const generateToken = () => {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode.apply(null, array))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
};

/**
 * Create and send a new client invitation
 * @param {string} email - Client's email address
 * @param {string} clientName - Optional client name
 * @returns {Promise<Object>} Created invitation object
 */
export const createInvitation = async (email, clientName = '') => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated to send invitations');
    }

    // Check for existing pending invitations
    const existingInvitations = await getDocs(
      query(
        collection(db, INVITATION_COLLECTION),
        where('email', '==', email),
        where('status', '==', 'pending')
      )
    );

    if (!existingInvitations.empty) {
      throw new Error('A pending invitation already exists for this email');
    }

    // Create new invitation
    const token = generateToken();
    const now = Timestamp.now();
    const expiresAt = new Timestamp(
      now.seconds + (INVITATION_EXPIRY_HOURS * 3600),
      now.nanoseconds
    );

    const invitation = {
      email,
      clientName,
      token,
      createdAt: serverTimestamp(),
      expiresAt,
      status: 'pending',
      invitedBy: trainer.uid
    };

    // Save to Firestore
    const docRef = await addDoc(collection(db, INVITATION_COLLECTION), invitation);

    // Send invitation email using Cloud Functions
    const functions = getFunctions();
    const sendInvitationEmail = httpsCallable(functions, 'sendInvitationEmail');
    await sendInvitationEmail({ 
      invitationId: docRef.id,
      email,
      clientName,
      token
    });

    return { id: docRef.id, ...invitation };
  } catch (error) {
    console.error('Error creating invitation:', error);
    throw error;
  }
};

/**
 * Validate an invitation token
 * @param {string} token - The invitation token to validate
 * @returns {Promise<Object>} Validated invitation object
 */
export const validateInvitation = async (token) => {
  try {
    const invitationsRef = collection(db, INVITATION_COLLECTION);
    const q = query(
      invitationsRef,
      where('token', '==', token),
      where('status', '==', 'pending')
    );

    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      throw new Error('Invalid or expired invitation token');
    }

    const invitation = {
      id: snapshot.docs[0].id,
      ...snapshot.docs[0].data()
    };

    // Check if invitation has expired
    if (invitation.expiresAt.toDate() < new Date()) {
      await updateInvitationStatus(invitation.id, 'expired');
      throw new Error('Invitation has expired');
    }

    return invitation;
  } catch (error) {
    console.error('Error validating invitation:', error);
    throw error;
  }
};

/**
 * Update the status of an invitation
 * @param {string} invitationId - The ID of the invitation to update
 * @param {string} status - New status ('accepted', 'expired', 'revoked')
 * @param {string} clientId - Optional client ID (required for 'accepted' status)
 * @returns {Promise<void>}
 */
export const updateInvitationStatus = async (invitationId, status, clientId = null) => {
  try {
    const invitationRef = doc(db, INVITATION_COLLECTION, invitationId);
    const updateData = { status };
    
    if (status === 'accepted' && !clientId) {
      throw new Error('Client ID is required when accepting an invitation');
    }
    
    if (clientId) {
      updateData.clientId = clientId;
    }

    await updateDoc(invitationRef, updateData);
  } catch (error) {
    console.error('Error updating invitation status:', error);
    throw error;
  }
};

/**
 * Get all invitations for a trainer
 * @returns {Promise<Array>} List of invitations
 */
export const getTrainerInvitations = async () => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated to view invitations');
    }

    const invitationsRef = collection(db, INVITATION_COLLECTION);
    const q = query(invitationsRef, where('invitedBy', '==', trainer.uid));
    const snapshot = await getDocs(q);

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  } catch (error) {
    console.error('Error fetching trainer invitations:', error);
    throw error;
  }
};

/**
 * Resend an invitation
 * @param {string} invitationId - The ID of the invitation to resend
 * @returns {Promise<void>}
 */
export const resendInvitation = async (invitationId) => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated to resend invitations');
    }

    // Generate new token and update expiry
    const token = generateToken();
    const now = Timestamp.now();
    const expiresAt = new Timestamp(
      now.seconds + (INVITATION_EXPIRY_HOURS * 3600),
      now.nanoseconds
    );

    const invitationRef = doc(db, INVITATION_COLLECTION, invitationId);
    await updateDoc(invitationRef, {
      token,
      expiresAt,
      status: 'pending'
    });

    // Resend invitation email
    const functions = getFunctions();
    const sendInvitationEmail = httpsCallable(functions, 'sendInvitationEmail');
    await sendInvitationEmail({ 
      invitationId,
      token
    });
  } catch (error) {
    console.error('Error resending invitation:', error);
    throw error;
  }
}; 