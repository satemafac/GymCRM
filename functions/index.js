/**
 * Import function triggers from their respective submodules:
 *
 * const {onCall} = require("firebase-functions/v2/https");
 * const {onDocumentWritten} = require("firebase-functions/v2/firestore");
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

const admin = require('firebase-admin');
admin.initializeApp();

// Import and export invitation functions
const invitations = require('./src/invitations');

exports.sendInvitationEmail = invitations.sendInvitationEmail;
exports.expireInvitations = invitations.expireInvitations;
