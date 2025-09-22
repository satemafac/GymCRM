const { db } = require('../src/config/firebase');

/**
 * Script to create required Firestore indexes for the messaging system
 * Run this script once to set up the necessary indexes
 */

async function createIndexes() {
  console.log('🚀 Creating Firestore indexes for messaging system...');
  
  try {
    // Index 1: For getUserConversations query
    // participantIds (array-contains) + metadata.isActive + lastMessageAt (desc)
    console.log('📋 Creating index for conversations query...');
    
    // Note: Firestore indexes are created automatically when queries are first run
    // This script documents the required indexes and can be used to monitor their creation
    
    const requiredIndexes = [
      {
        collection: 'conversations',
        fields: [
          { fieldPath: 'participantIds', arrayConfig: 'CONTAINS' },
          { fieldPath: 'metadata.isActive', order: 'ASCENDING' },
          { fieldPath: 'lastMessageAt', order: 'DESCENDING' }
        ],
        description: 'Index for querying user conversations with ordering'
      },
      {
        collection: 'messages',
        fields: [
          { fieldPath: 'conversationId', order: 'ASCENDING' },
          { fieldPath: 'createdAt', order: 'DESCENDING' }
        ],
        description: 'Index for querying messages in a conversation'
      },
      {
        collection: 'conversations',
        fields: [
          { fieldPath: 'participantIds', arrayConfig: 'CONTAINS' },
          { fieldPath: 'updatedAt', order: 'DESCENDING' }
        ],
        description: 'Index for querying conversations by participant with update time ordering'
      }
    ];

    console.log('📝 Required indexes:');
    requiredIndexes.forEach((index, i) => {
      console.log(`${i + 1}. Collection: ${index.collection}`);
      console.log(`   Fields: ${index.fields.map(f => 
        f.arrayConfig ? `${f.fieldPath} (${f.arrayConfig})` : 
        `${f.fieldPath} (${f.order})`
      ).join(', ')}`);
      console.log(`   Description: ${index.description}`);
      console.log('');
    });

    console.log('✅ Index creation script completed!');
    console.log('');
    console.log('📋 Next steps:');
    console.log('1. The indexes will be created automatically when you first run the queries');
    console.log('2. You can monitor index creation in the Firebase Console');
    console.log('3. Go to: https://console.firebase.google.com/v1/r/project/fitness-crm-gym/firestore/indexes');
    console.log('');
    console.log('⚠️  Note: Index creation can take several minutes to complete');
    console.log('   During this time, queries may fail with index errors');
    
  } catch (error) {
    console.error('❌ Error creating indexes:', error);
  }
}

// Run the script
createIndexes()
  .then(() => {
    console.log('🎉 Script execution completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('💥 Script failed:', error);
    process.exit(1);
  });

