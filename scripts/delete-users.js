const admin = require('firebase-admin');

// Initialize Firebase Admin with your service account
admin.initializeApp();

async function deleteAllUsers() {
  try {
    // List all users
    const listUsersResult = await admin.auth().listUsers();
    
    // Delete each user
    const deletePromises = listUsersResult.users.map(userRecord => 
      admin.auth().deleteUser(userRecord.uid)
    );
    
    await Promise.all(deletePromises);
    
    console.log(`Successfully deleted ${listUsersResult.users.length} users`);
  } catch (error) {
    console.error('Error deleting users:', error);
  } finally {
    process.exit();
  }
}

deleteAllUsers(); 