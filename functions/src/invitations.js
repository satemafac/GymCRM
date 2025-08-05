const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');
const express = require('express');
const cors = require('cors');

// Initialize nodemailer transporter
let transporter = null;

const initializeTransporter = () => {
  if (!transporter) {
    const smtpConfig = {
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    };

    transporter = nodemailer.createTransporter(smtpConfig);
    console.log('Nodemailer transporter initialized successfully');
  }
  return transporter;
};

/**
 * Create Express app for handling invitation emails
 */
const app = express();

// Configure CORS
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'https://fitness-crm-gym.web.app',
    'https://fitness-crm-gym.firebaseapp.com'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

/**
 * Helper function to verify Firebase ID token
 */
const verifyAuth = async (authHeader) => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or invalid Authorization header');
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    return decodedToken;
  } catch (error) {
    console.error('Error verifying token:', error);
    throw new Error('Invalid authentication token');
  }
};

/**
 * POST /sendInvitationEmail - Send invitation email
 */
app.post('/sendInvitationEmail', async (req, res) => {
  try {
    console.log('sendInvitationEmail called with body:', req.body);
    console.log('SENDGRID_API_KEY available:', !!SENDGRID_API_KEY);
    
    // Verify authentication
    const decodedToken = await verifyAuth(req.headers.authorization);
    console.log('Authenticated user:', decodedToken.uid);

    // Verify the caller is a trainer
    const trainerDoc = await admin.firestore()
      .collection('users')
      .doc(decodedToken.uid)
      .get();

    if (!trainerDoc.exists || trainerDoc.data().role !== 'trainer') {
      return res.status(403).json({ error: 'Only trainers can send invitations' });
    }

    const { invitationId, email, clientName, token, templateId } = req.body;
    if (!invitationId || !email || !token) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    console.log('Request parameters:', { invitationId, email, clientName, token, templateId });

    // Get trainer's name for the email
    const trainerName = trainerDoc.data().name || 'Your Trainer';

    // Get configuration from environment variables
    const appUrl = process.env.APP_URL || 'http://localhost:3000';
    const fromEmail = process.env.FROM_EMAIL || 'noreply@gymcrm.com';
    const fromName = process.env.FROM_NAME || 'GymCRM';
    
    // Generate the invitation link
    const invitationLink = `${appUrl}/register?token=${token}`;

    // Get email template from Firestore
    let template;
    try {
      if (templateId) {
        // Use specific template if provided
        console.log('Fetching specific template:', templateId);
        const templateDoc = await admin.firestore()
          .collection('emailTemplates')
          .doc(templateId)
          .get();

        if (templateDoc.exists && templateDoc.data().createdBy === decodedToken.uid) {
          template = templateDoc.data();
          console.log('Using specified template:', template.name);
        } else {
          console.log('Specified template not found or unauthorized, using default');
          template = getDefaultInvitationTemplate();
        }
      } else {
        // Find any active client-invitation template
        console.log('No template specified, searching for active invitation template');
        const templatesQuery = await admin.firestore()
          .collection('emailTemplates')
          .where('type', '==', 'client-invitation')
          .where('createdBy', '==', decodedToken.uid)
          .where('isActive', '==', true)
          .limit(1)
          .get();

        if (!templatesQuery.empty) {
          template = templatesQuery.docs[0].data();
          console.log('Using found template:', template.name);
        } else {
          // Use default template if none found
          console.log('No templates found, using default template');
          template = getDefaultInvitationTemplate();
        }
      }
    } catch (templateError) {
      console.error('Error fetching template, using default:', templateError);
      template = getDefaultInvitationTemplate();
    }

    // Prepare template data
    const templateData = {
      clientName: clientName || 'there',
      trainerName,
      invitationLink,
      expiryHours: 48
    };

    // Render template
    const renderedContent = renderTemplate(template, templateData);

    // Initialize transporter
    const transporter = initializeTransporter();
    
    // Check if SMTP is properly configured
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(500).json({ error: 'SMTP credentials are not configured' });
    }

    // Create email message
    const mailOptions = {
      from: `"${fromName}" <${fromEmail}>`,
      to: email,
      subject: renderedContent.subject,
      text: renderedContent.text,
      html: renderedContent.html
    };

    console.log('Sending email with options:', JSON.stringify({
      ...mailOptions,
      html: '[HTML content]', // Don't log full HTML
      text: '[Text content]'   // Don't log full text
    }, null, 2));
    
    // Send the email using nodemailer
    try {
      const result = await transporter.sendMail(mailOptions);
      console.log('Email sent successfully:', result.messageId);
    } catch (emailError) {
      console.error('Email sending error:', emailError);
      return res.status(500).json({ error: `Failed to send email: ${emailError.message}` });
    }

    // Log the email sending in Firestore
    await admin.firestore()
      .collection('invitations')
      .doc(invitationId)
      .update({
        emailSentAt: admin.firestore.FieldValue.serverTimestamp(),
        emailStatus: 'sent'
      });

    return res.status(200).json({ success: true, message: 'Invitation email sent successfully' });
  } catch (error) {
    console.error('Error in sendInvitationEmail function:', error);
    
    // Log the error in Firestore for debugging
    try {
      await admin.firestore()
        .collection('invitations')
        .doc(invitationId)
        .update({
          emailStatus: 'failed',
          emailError: error.message,
          lastAttempt: admin.firestore.FieldValue.serverTimestamp()
        });
    } catch (logError) {
      console.error('Failed to log error to Firestore:', logError);
    }
    
    return res.status(500).json({ error: error.message || 'Failed to send invitation email' });
  }
});

/**
 * Get default invitation template
 */
function getDefaultInvitationTemplate() {
  return {
    type: 'client-invitation',
    name: 'Default Client Invitation',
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
    textContent: `Hi {{clientName}},

{{trainerName}} has invited you to join their personal training program through GymCRM.

What's next?
1. Visit the link below to create your account
2. Complete your profile setup
3. Start tracking your fitness journey!

Accept your invitation: {{invitationLink}}

This invitation will expire in {{expiryHours}} hours. If you have any questions, please contact {{trainerName}} directly.

This email was sent by GymCRM on behalf of {{trainerName}}. If you didn't expect this invitation, you can safely ignore this email.`,
    variables: ['clientName', 'trainerName', 'invitationLink', 'expiryHours'],
    isDefault: true,
    isActive: true
  };
}

/**
 * Render template with data
 */
function renderTemplate(template, data) {
  const renderString = (str, data) => {
    return str.replace(/\{\{(\w+)\}\}/g, (match, key) => {
      return data[key] !== undefined ? data[key] : match;
    });
  };

  return {
    subject: renderString(template.subject, data),
    html: renderString(template.htmlContent, data),
    text: renderString(template.textContent, data)
  };
}

/**
 * Export the Express app as a Firebase HTTP Function
 */
exports.sendInvitationEmail = onRequest({
  invoker: 'public'
}, app);

/**
 * Background function to automatically expire invitations
 */
exports.expireInvitations = onSchedule('every 1 hours', async (event) => {
  try {
    const now = admin.firestore.Timestamp.now();
    
    // Query for expired pending invitations
    const snapshot = await admin.firestore()
      .collection('invitations')
      .where('status', '==', 'pending')
      .where('expiresAt', '<', now)
      .get();

    // Batch update expired invitations
    const batch = admin.firestore().batch();
    snapshot.docs.forEach(doc => {
      batch.update(doc.ref, { status: 'expired' });
    });

    await batch.commit();
    
    console.log(`Expired ${snapshot.size} invitations`);
    return null;
  } catch (error) {
    console.error('Error in expireInvitations:', error);
    return null;
  }
}); 