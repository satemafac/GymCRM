import { db, auth, functions } from '../config/firebase';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  getDocs, 
  getDoc,
  updateDoc,
  doc,
  Timestamp,
  serverTimestamp
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getEmailTemplate, renderTemplate } from './emailTemplateService';

// Constants
const INVITATION_COLLECTION = 'invitations';
const INVITATION_EXPIRY_HOURS = 48;

/**
 * Generate mailto: URL for sending invitation email
 * @param {string} email - Recipient email
 * @param {string} subject - Email subject
 * @param {string} body - Email body (plain text)
 * @returns {string} mailto: URL
 */
const generateMailtoUrl = (email, subject, body) => {
  console.log('🔗 generateMailtoUrl called with:', { 
    email, 
    subject, 
    bodyLength: body?.length,
    bodyPreview: body?.substring(0, 100) + '...'
  });

  // Clean and prepare the body text
  const cleanBody = body
    .replace(/\r\n/g, '\n')  // Normalize line endings
    .replace(/\r/g, '\n')    // Convert remaining \r to \n
    .trim();                 // Remove leading/trailing whitespace

  // Manual encoding to avoid + signs for spaces
  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(cleanBody);

  const mailtoUrl = `mailto:${encodeURIComponent(email)}?subject=${encodedSubject}&body=${encodedBody}`;
  
  console.log('🔗 Generated mailto URL:', {
    url: mailtoUrl,
    urlLength: mailtoUrl.length,
    isOverLimit: mailtoUrl.length > 2000
  });

  // Warn if URL might be too long
  if (mailtoUrl.length > 2000) {
    console.warn('⚠️ mailto: URL is very long (' + mailtoUrl.length + ' chars). Some email clients may truncate it.');
  }

  return mailtoUrl;
};

/**
 * Get default invitation template data
 * @returns {Object} Default template object
 */
const getDefaultInvitationTemplate = () => {
  return {
    type: 'client-invitation',
    name: 'Default Client Invitation',
    subject: 'Invitation to join {{trainerName}}\'s training program',
    htmlContent: `Hi {{clientName}},

{{trainerName}} has invited you to join their personal training program through GymCRM.

What's next?
1. Click the link below to create your account
2. Complete your profile setup
3. Start tracking your fitness journey!

Accept your invitation: {{invitationLink}}

This invitation will expire in {{expiryHours}} hours. If you have any questions, please contact {{trainerName}} directly.

This email was sent by GymCRM on behalf of {{trainerName}}. If you didn't expect this invitation, you can safely ignore this email.`,
    textContent: `Hi {{clientName}},

{{trainerName}} has invited you to join their personal training program through GymCRM.

What's next?
1. Click the link below to create your account
2. Complete your profile setup
3. Start tracking your fitness journey!

Accept your invitation: {{invitationLink}}

This invitation will expire in {{expiryHours}} hours. If you have any questions, please contact {{trainerName}} directly.

This email was sent by GymCRM on behalf of {{trainerName}}. If you didn't expect this invitation, you can safely ignore this email.`,
    variables: ['clientName', 'trainerName', 'invitationLink', 'expiryHours'],
    isDefault: true,
    isActive: true
  };
};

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
 * Create a new client invitation and prepare email content
 * @param {string} email - Client's email address
 * @param {string} clientName - Optional client name
 * @param {string} templateId - Optional email template ID
 * @param {boolean} isResend - Whether this is a resend operation
 * @param {string} phoneNumber - Optional phone number for SMS invitations
 * @returns {Promise<Object>} Invitation object with mailto URL
 */
export const createInvitation = async (email, clientName = '', templateId = null, isResend = false, phoneNumber = '') => {
  try {
    console.log('invitationService: createInvitation called', { email, clientName, templateId, isResend });
    
    const trainer = auth.currentUser;
    console.log('invitationService: current user:', trainer ? trainer.uid : 'not authenticated');
    
    if (!trainer) {
      throw new Error('Trainer must be authenticated to send invitations');
    }

    console.log('invitationService: Checking for existing invitations...');
    // Check for existing draft or pending invitations
    const existingDraftInvitations = await getDocs(
      query(
        collection(db, INVITATION_COLLECTION),
        where('email', '==', email),
        where('status', '==', 'draft')
      )
    );

    const existingPendingInvitations = await getDocs(
      query(
        collection(db, INVITATION_COLLECTION),
        where('email', '==', email),
        where('status', '==', 'pending')
      )
    );

    if (!isResend && (!existingDraftInvitations.empty || !existingPendingInvitations.empty)) {
      throw new Error('An invitation already exists for this email');
    }

    // If this is a resend, invalidate all existing draft and pending invitations for this email
    if (isResend) {
      console.log('invitationService: Invalidating old invitations for resend...');
      
      // Invalidate existing draft invitations
      for (const doc of existingDraftInvitations.docs) {
        await updateDoc(doc.ref, { 
          status: 'superseded',
          supersededAt: serverTimestamp(),
          supersededReason: 'New invitation created'
        });
        console.log(`Invalidated draft invitation: ${doc.id}`);
      }
      
      // Invalidate existing pending invitations
      for (const doc of existingPendingInvitations.docs) {
        await updateDoc(doc.ref, { 
          status: 'superseded',
          supersededAt: serverTimestamp(),
          supersededReason: 'New invitation created'
        });
        console.log(`Invalidated pending invitation: ${doc.id}`);
      }
    }

    console.log('invitationService: Creating new invitation...');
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
      phoneNumber: phoneNumber || null,
      token,
      templateId: templateId || null,
      createdAt: serverTimestamp(),
      expiresAt,
      status: 'draft',
      invitedBy: trainer.uid,
      emailStatus: 'prepared',
      isResend,
      lastSentAt: isResend ? serverTimestamp() : null,
      resendCount: isResend ? 1 : 0
    };

    console.log('invitationService: Saving to Firestore...');
    // Save to Firestore
    const docRef = await addDoc(collection(db, INVITATION_COLLECTION), invitation);
    console.log('invitationService: Saved with ID:', docRef.id);

    console.log('invitationService: Preparing email content...');
    // Prepare email content using templates
    const emailContent = await prepareInvitationEmail({
      email,
      clientName,
      token,
      templateId,
      trainerName: trainer.displayName || 'Your Trainer',
      invitationId: docRef.id
    });

    const result = { 
      id: docRef.id, 
      ...invitation, 
      mailtoUrl: emailContent.mailtoUrl,
      emailSubject: emailContent.subject,
      emailBody: emailContent.body
    };

    console.log('invitationService: Invitation prepared successfully');
    return result;
  } catch (error) {
    console.error('Error creating invitation:', error);
    throw error;
  }
};

/**
 * Prepare invitation email content and generate mailto URL
 * @param {Object} params - Email parameters
 * @returns {Promise<Object>} Email content with mailto URL
 */
const prepareInvitationEmail = async ({
  email,
  clientName,
  token,
  templateId,
  trainerName,
  invitationId
}) => {
  try {
    console.log('📧 prepareInvitationEmail called with:', {
      email,
      clientName,
      templateId,
      trainerName,
      invitationId
    });

    // Get email template
    let template;
    if (templateId) {
      console.log('📋 Loading specific template with ID:', templateId);
      try {
        template = await getEmailTemplate(templateId);
        console.log('✅ Successfully loaded template:', {
          id: templateId,
          name: template.name,
          type: template.type,
          hasSubject: !!template.subject,
          hasHtmlContent: !!template.htmlContent,
          hasTextContent: !!template.textContent,
          subjectPreview: template.subject?.substring(0, 50) + '...',
          textContentLength: template.textContent?.length
        });
      } catch (error) {
        console.warn('❌ Could not load specified template, using default:', error);
        template = getDefaultInvitationTemplate();
        console.log('🔄 Fallback to default template:', template.name);
      }
    } else {
      console.log('📋 No template specified, using default template');
      template = getDefaultInvitationTemplate();
      console.log('✅ Using default template:', template.name);
    }

    console.log('🔍 Final template structure:', {
      name: template.name,
      type: template.type,
      subject: template.subject,
      htmlContentLength: template.htmlContent?.length,
      textContentLength: template.textContent?.length,
      variables: template.variables
    });

    // Generate invitation link
    const appUrl = window.location.origin;
    const invitationLink = `${appUrl}/register?token=${token}`;
    console.log('🔗 Generated invitation link:', invitationLink);

    // Prepare template data
    const templateData = {
      clientName: clientName || 'there',
      trainerName,
      invitationLink,
      expiryHours: INVITATION_EXPIRY_HOURS
    };
    console.log('📝 Template data for rendering:', templateData);
    console.log('📝 Detailed template data:', {
      clientName: `"${templateData.clientName}"`,
      clientNameLength: templateData.clientName.length,
      trainerName: `"${templateData.trainerName}"`,
      invitationLink: templateData.invitationLink
    });

    // Render template (use text content for mailto since HTML isn't well supported)
    console.log('🎨 Rendering template with data...');
    const renderedContent = renderTemplate(template, templateData);
    console.log('✅ Template rendered successfully:', {
      subject: renderedContent.subject,
      textLength: renderedContent.text?.length,
      htmlLength: renderedContent.html?.length,
      textPreview: renderedContent.text?.substring(0, 100) + '...',
      actualTextContent: renderedContent.text
    });

    // Fallback: if textContent is empty, convert HTML to plain text
    let finalTextContent = renderedContent.text;
    if (!finalTextContent || finalTextContent.trim() === '') {
      console.warn('⚠️ textContent is empty, creating fallback from HTML content');
      if (renderedContent.html) {
        // Simple HTML to text conversion
        finalTextContent = renderedContent.html
          .replace(/<[^>]*>/g, '') // Remove HTML tags
          .replace(/&nbsp;/g, ' ') // Replace HTML entities
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/\s+/g, ' ') // Normalize whitespace
          .trim();
        console.log('✅ Created fallback text content from HTML:', finalTextContent.substring(0, 100) + '...');
      } else {
        // Last resort fallback
        finalTextContent = `Hi ${templateData.clientName},

${templateData.trainerName} has invited you to join their personal training program.

Please visit this link to accept your invitation:
${templateData.invitationLink}

This invitation will expire in ${templateData.expiryHours} hours.`;
        console.log('⚠️ Using last resort fallback text content');
      }
    }
    
    // Generate mailto URL
    console.log('🔗 Generating mailto URL...');
    const mailtoUrl = generateMailtoUrl(
      email,
      renderedContent.subject,
      finalTextContent
    );

    const result = {
      subject: renderedContent.subject,
      body: finalTextContent,
      html: renderedContent.html,
      mailtoUrl
    };

    console.log('✅ prepareInvitationEmail completed successfully');
    return result;
  } catch (error) {
    console.error('❌ Error preparing invitation email:', error);
    console.error('❌ Error stack:', error.stack);
    throw error;
  }
};

/**
 * Mark invitation as pending (user has attempted to send)
 * @param {string} invitationId - The ID of the invitation to mark as pending
 * @returns {Promise<void>}
 */
export const markInvitationPending = async (invitationId) => {
  try {
    const invitationRef = doc(db, INVITATION_COLLECTION, invitationId);
    await updateDoc(invitationRef, {
      status: 'pending',
      emailStatus: 'attempted',
      emailAttemptedAt: serverTimestamp()
    });
    console.log('Invitation marked as pending:', invitationId);
  } catch (error) {
    console.error('Error marking invitation as pending:', error);
    throw error;
  }
};

/**
 * Mark invitation as sent by user
 * @param {string} invitationId - The ID of the invitation to mark as sent
 * @returns {Promise<void>}
 */
export const markInvitationSent = async (invitationId) => {
  try {
    const invitationRef = doc(db, INVITATION_COLLECTION, invitationId);
    await updateDoc(invitationRef, {
      status: 'pending', // Keep as pending until client accepts
      emailStatus: 'sent',
      emailSentAt: serverTimestamp()
    });
    console.log('Invitation marked as sent:', invitationId);
  } catch (error) {
    console.error('Error marking invitation as sent:', error);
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
      where('token', '==', token)
    );

    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      throw new Error('Invalid invitation token');
    }

    const invitation = {
      id: snapshot.docs[0].id,
      ...snapshot.docs[0].data()
    };

    // Check if invitation is superseded
    if (invitation.status === 'superseded') {
      throw new Error('This invitation has been replaced by a newer one. Please use the most recent invitation link.');
    }

    // Check if invitation is not pending
    if (invitation.status !== 'pending') {
      throw new Error('This invitation is no longer valid');
    }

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
      updateData.acceptedAt = serverTimestamp();
    }

    // Get the invitation to find the email
    const invitationDoc = await getDoc(invitationRef);
    if (!invitationDoc.exists()) {
      throw new Error('Invitation not found');
    }
    
    const invitation = invitationDoc.data();
    
    // Update the current invitation
    await updateDoc(invitationRef, updateData);
    
    // If this invitation was accepted, invalidate all other pending/draft invitations for the same email
    if (status === 'accepted') {
      console.log('Invalidating other invitations for email:', invitation.email);
      
      // Find all other draft or pending invitations for the same email
      const otherInvitationsQuery = query(
        collection(db, INVITATION_COLLECTION),
        where('email', '==', invitation.email),
        where('status', 'in', ['draft', 'pending'])
      );
      
      const otherInvitationsSnapshot = await getDocs(otherInvitationsQuery);
      
      // Invalidate all other invitations (except the one we just accepted)
      for (const doc of otherInvitationsSnapshot.docs) {
        if (doc.id !== invitationId) {
          await updateDoc(doc.ref, {
            status: 'superseded',
            supersededAt: serverTimestamp(),
            supersededReason: 'User accepted another invitation'
          });
          console.log(`Invalidated invitation ${doc.id} for ${invitation.email}`);
        }
      }
    }
  } catch (error) {
    console.error('Error updating invitation status:', error);
    throw error;
  }
};

/**
 * Get all invitations for a trainer (excludes superseded invitations)
 * @returns {Promise<Array>} List of active invitations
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

    // Filter out superseded invitations and return only active ones
    const allInvitations = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    // Group by email and keep only the most recent non-superseded invitation for each email
    const invitationsByEmail = {};
    
    allInvitations.forEach(invitation => {
      const email = invitation.email;
      
      // Skip superseded invitations
      if (invitation.status === 'superseded') {
        return;
      }
      
      // If no invitation exists for this email, or this one is newer, use it
      if (!invitationsByEmail[email] || 
          invitation.createdAt?.toDate() > invitationsByEmail[email].createdAt?.toDate()) {
        invitationsByEmail[email] = invitation;
      }
    });

    return Object.values(invitationsByEmail);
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

    // Get the existing invitation
    const invitationRef = doc(db, INVITATION_COLLECTION, invitationId);
    const invitationDoc = await getDoc(invitationRef);
    
    if (!invitationDoc.exists()) {
      throw new Error('Invitation not found');
    }

    const invitation = invitationDoc.data();

    // Create a new invitation with the same details
    const result = await createInvitation(
      invitation.email,
      invitation.clientName,
      invitation.templateId,
      true, // isResend flag
      invitation.phoneNumber // phone number
    );

    // Return the new invitation data
    return result;
  } catch (error) {
    console.error('Error resending invitation:', error);
    throw error;
  }
}; 