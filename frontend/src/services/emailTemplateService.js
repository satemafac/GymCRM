import { db, auth } from '../config/firebase';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  getDocs, 
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp
} from 'firebase/firestore';

// Constants
const EMAIL_TEMPLATES_COLLECTION = 'emailTemplates';

/**
 * Get all email templates for the current trainer
 * @returns {Promise<Array>} List of email templates
 */
export const getEmailTemplates = async () => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated to view templates');
    }

    const templatesRef = collection(db, EMAIL_TEMPLATES_COLLECTION);
    const q = query(templatesRef, where('createdBy', '==', trainer.uid));
    const snapshot = await getDocs(q);

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  } catch (error) {
    console.error('Error fetching email templates:', error);
    throw error;
  }
};

/**
 * Get a specific email template by ID
 * @param {string} templateId - The ID of the template to fetch
 * @returns {Promise<Object>} Email template object
 */
export const getEmailTemplate = async (templateId) => {
  try {
    const templateRef = doc(db, EMAIL_TEMPLATES_COLLECTION, templateId);
    const templateDoc = await getDoc(templateRef);
    
    if (!templateDoc.exists()) {
      throw new Error('Template not found');
    }

    return {
      id: templateDoc.id,
      ...templateDoc.data()
    };
  } catch (error) {
    console.error('Error fetching email template:', error);
    throw error;
  }
};

/**
 * Get email template by type (e.g., 'client-invitation')
 * @param {string} templateType - The type of template to fetch
 * @returns {Promise<Object>} Email template object
 */
export const getEmailTemplateByType = async (templateType) => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated');
    }

    const templatesRef = collection(db, EMAIL_TEMPLATES_COLLECTION);
    const q = query(
      templatesRef, 
      where('type', '==', templateType),
      where('createdBy', '==', trainer.uid),
      where('isActive', '==', true)
    );
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
      // Return default template if none found
      return getDefaultTemplate(templateType);
    }

    // Return the first active template of this type
    const template = snapshot.docs[0];
    return {
      id: template.id,
      ...template.data()
    };
  } catch (error) {
    console.error('Error fetching email template by type:', error);
    throw error;
  }
};

/**
 * Create a new email template
 * @param {Object} templateData - Template data
 * @returns {Promise<Object>} Created template object
 */
export const createEmailTemplate = async (templateData) => {
  try {
    console.log('🔥 emailTemplateService: createEmailTemplate called');
    console.log('📋 Template data received:', templateData);
    
    const trainer = auth.currentUser;
    console.log('👤 Current trainer:', trainer ? { uid: trainer.uid, email: trainer.email } : 'null');
    
    if (!trainer) {
      throw new Error('Trainer must be authenticated to create templates');
    }

    const template = {
      ...templateData,
      createdBy: trainer.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      isActive: templateData.isActive !== undefined ? templateData.isActive : true
    };

    console.log('💾 Final template object to save:', template);
    console.log('🗂️ Saving to collection:', EMAIL_TEMPLATES_COLLECTION);

    const docRef = await addDoc(collection(db, EMAIL_TEMPLATES_COLLECTION), template);
    console.log('✅ Document created with ID:', docRef.id);
    
    const result = { id: docRef.id, ...template };
    console.log('📤 Returning result:', result);
    return result;
  } catch (error) {
    console.error('❌ Error creating email template:', error);
    console.error('❌ Error code:', error.code);
    console.error('❌ Error message:', error.message);
    throw error;
  }
};

/**
 * Update an existing email template
 * @param {string} templateId - The ID of the template to update
 * @param {Object} updateData - Data to update
 * @returns {Promise<void>}
 */
export const updateEmailTemplate = async (templateId, updateData) => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated to update templates');
    }

    const templateRef = doc(db, EMAIL_TEMPLATES_COLLECTION, templateId);
    const updates = {
      ...updateData,
      updatedAt: serverTimestamp()
    };

    await updateDoc(templateRef, updates);
  } catch (error) {
    console.error('Error updating email template:', error);
    throw error;
  }
};

/**
 * Delete an email template
 * @param {string} templateId - The ID of the template to delete
 * @returns {Promise<void>}
 */
export const deleteEmailTemplate = async (templateId) => {
  try {
    const trainer = auth.currentUser;
    if (!trainer) {
      throw new Error('Trainer must be authenticated to delete templates');
    }

    const templateRef = doc(db, EMAIL_TEMPLATES_COLLECTION, templateId);
    await deleteDoc(templateRef);
  } catch (error) {
    console.error('Error deleting email template:', error);
    throw error;
  }
};

/**
 * Get default template for a given type
 * @param {string} templateType - The type of template
 * @returns {Object} Default template object
 */
const getDefaultTemplate = (templateType) => {
  const defaultTemplates = {
    'client-invitation': {
      type: 'client-invitation',
      name: 'Client Invitation Email',
      subject: 'Invitation to join {{trainerName}}\'s training program',
      htmlContent: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #2563eb;">You're Invited!</h2>
          
          <p>Hi {{clientName}},</p>
          
          <p>{{trainerName}} has invited you to join their personal training program through GymCRM.</p>
          
          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p><strong>What's next?</strong></p>
            <ol>
              <li>Click the button below to create your account</li>
              <li>Complete your profile setup</li>
              <li>Start tracking your fitness journey!</li>
            </ol>
          </div>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{invitationLink}}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
              Accept Invitation
            </a>
          </div>
          
          <p style="color: #6b7280; font-size: 14px;">
            This invitation will expire in {{expiryHours}} hours. If you have any questions, please contact {{trainerName}} directly.
          </p>
          
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;">
          
          <p style="color: #9ca3af; font-size: 12px;">
            This email was sent by GymCRM on behalf of {{trainerName}}. If you didn't expect this invitation, you can safely ignore this email.
          </p>
        </div>
      `,
      textContent: `
Hi {{clientName}},

{{trainerName}} has invited you to join their personal training program through GymCRM.

What's next?
1. Visit the link below to create your account
2. Complete your profile setup  
3. Start tracking your fitness journey!

Accept your invitation: {{invitationLink}}

This invitation will expire in {{expiryHours}} hours. If you have any questions, please contact {{trainerName}} directly.

This email was sent by GymCRM on behalf of {{trainerName}}. If you didn't expect this invitation, you can safely ignore this email.
      `,
      variables: ['clientName', 'trainerName', 'invitationLink', 'expiryHours'],
      isDefault: true,
      isActive: true
    }
  };

  return defaultTemplates[templateType] || null;
};

/**
 * Render template with data
 * @param {Object} template - Template object
 * @param {Object} data - Data to replace variables
 * @returns {Object} Rendered template with subject, html, and text
 */
export const renderTemplate = (template, data) => {
  try {
    console.log('🎨 renderTemplate called with:', {
      templateSubject: template.subject,
      templateHasHtml: !!template.htmlContent,
      templateHasText: !!template.textContent,
      dataKeys: Object.keys(data),
      data
    });

    const renderString = (str, data) => {
      if (!str) return '';
      
      console.log('🔄 Rendering string:', {
        original: str.substring(0, 100) + '...',
        variables: str.match(/\{\{(\w+)\}\}/g) || []
      });
      
      const result = str.replace(/\{\{(\w+)\}\}/g, (match, key) => {
        const value = data[key] !== undefined ? data[key] : match;
        console.log(`🔄 Variable substitution: ${match} → "${value}"`);
        return value;
      });
      
      console.log('✅ Rendered result:', result.substring(0, 100) + '...');
      return result;
    };

    const rendered = {
      subject: renderString(template.subject, data),
      html: renderString(template.htmlContent, data),
      text: renderString(template.textContent, data)
    };

    console.log('✅ Final rendered template:', {
      subject: rendered.subject,
      htmlLength: rendered.html?.length,
      textLength: rendered.text?.length,
      textPreview: rendered.text?.substring(0, 100) + '...'
    });

    return rendered;
  } catch (error) {
    console.error('❌ Error rendering template:', error);
    throw error;
  }
};