const functions = require('firebase-functions');
const admin = require('firebase-admin');
const sgMail = require('@sendgrid/mail');

// Initialize SendGrid with API key
sgMail.setApiKey(functions.config().sendgrid.key);

/**
 * Cloud Function to send invitation emails
 */
exports.sendInvitationEmail = functions.https.onCall(async (data, context) => {
  try {
    // Verify the caller is authenticated and is a trainer
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
    }

    const trainerDoc = await admin.firestore()
      .collection('users')
      .doc(context.auth.uid)
      .get();

    if (!trainerDoc.exists || trainerDoc.data().role !== 'trainer') {
      throw new functions.https.HttpsError('permission-denied', 'Only trainers can send invitations');
    }

    const { invitationId, email, clientName, token } = data;
    if (!invitationId || !email || !token) {
      throw new functions.https.HttpsError('invalid-argument', 'Missing required fields');
    }

    // Get trainer's name for the email
    const trainerName = trainerDoc.data().name || 'Your Trainer';

    // Generate the invitation link
    const appUrl = functions.config().app.url || 'http://localhost:3000';
    const invitationLink = `${appUrl}/register?token=${token}`;

    // Create email content using SendGrid dynamic template
    const msg = {
      to: email,
      from: {
        email: functions.config().sendgrid.from_email,
        name: 'GymCRM'
      },
      templateId: functions.config().sendgrid.invitation_template_id,
      dynamicTemplateData: {
        clientName: clientName || 'there',
        trainerName,
        invitationLink,
        expiryHours: 48
      },
      trackingSettings: {
        clickTracking: { enable: true },
        openTracking: { enable: true }
      }
    };

    // Send the email using SendGrid
    await sgMail.send(msg);

    // Log the email sending in Firestore
    await admin.firestore()
      .collection('invitations')
      .doc(invitationId)
      .update({
        emailSentAt: admin.firestore.FieldValue.serverTimestamp(),
        emailStatus: 'sent'
      });

    return { success: true };
  } catch (error) {
    console.error('Error sending invitation email:', error);
    throw new functions.https.HttpsError('internal', 'Error sending invitation email');
  }
});

/**
 * Background function to automatically expire invitations
 */
exports.expireInvitations = functions.pubsub
  .schedule('every 1 hours')
  .onRun(async (context) => {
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