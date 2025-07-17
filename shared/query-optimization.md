# Firestore Query Optimization Guide

This document provides comprehensive guidance on optimizing queries in the GymCRM application using Firestore indexes and best practices.

## Index Strategy Overview

The GymCRM application uses a comprehensive indexing strategy to ensure optimal query performance across all collections. Indexes are designed to support common query patterns while minimizing storage overhead and maintenance complexity.

### Key Principles

1. **Query-First Design**: Indexes are created based on actual query patterns in the application
2. **Composite Indexes**: Used for multi-field queries to avoid query limitations
3. **Single-Field Indexes**: Applied to frequently filtered or sorted fields
4. **Array Indexes**: Configured for array-contains queries (e.g., tags, skills)
5. **Pagination Support**: Indexes include proper ordering for efficient pagination

---

## Collection-Specific Query Patterns

### 1. Users Collection

**Common Query Patterns:**
- List all trainers: `role == 'trainer' && isActive == true`
- List active users by role: `role == 'trainer' && isActive == true`
- Find user by email: `email == 'user@example.com'`
- Client's trainer lookup: `trainerRef == 'trainerId'`

**Optimized Queries:**
```javascript
// Get all active trainers
const trainers = await db.collection('users')
  .where('role', '==', 'trainer')
  .where('isActive', '==', true)
  .orderBy('createdAt', 'desc')
  .get();

// Find user by email (exact match)
const user = await db.collection('users')
  .where('email', '==', email)
  .get();

// Get clients of a specific trainer
const clients = await db.collection('users')
  .where('trainerRef', '==', trainerId)
  .get();
```

**Performance Tips:**
- Use equality filters before range filters
- Leverage single-field indexes for simple lookups
- Use composite indexes for multi-field queries

### 2. ClientProfiles Collection

**Common Query Patterns:**
- Trainer's clients: `trainerId == 'trainerId' && status == 'active'`
- Client search by name: `trainerId == 'trainerId' && contactInfo.lastName >= 'Smith'`
- Active clients by join date: `status == 'active' && joinDate >= startDate`
- Clients with specific tags: `tags array-contains 'vip'`

**Optimized Queries:**
```javascript
// Get trainer's active clients
const activeClients = await db.collection('clientProfiles')
  .where('trainerId', '==', trainerId)
  .where('status', '==', 'active')
  .orderBy('createdAt', 'desc')
  .get();

// Search clients by last name
const clientsByName = await db.collection('clientProfiles')
  .where('trainerId', '==', trainerId)
  .orderBy('contactInfo.lastName')
  .startAt(searchTerm)
  .endAt(searchTerm + '\uf8ff')
  .get();

// Get clients with specific tags
const vipClients = await db.collection('clientProfiles')
  .where('trainerId', '==', trainerId)
  .where('tags', 'array-contains', 'vip')
  .get();

// Recent clients by join date
const recentClients = await db.collection('clientProfiles')
  .where('status', '==', 'active')
  .orderBy('joinDate', 'desc')
  .limit(10)
  .get();
```

**Performance Tips:**
- Use array-contains for tag filtering
- Implement prefix search for name lookups
- Combine status filtering with date ranges efficiently

### 3. Sessions Collection

**Common Query Patterns:**
- Trainer's sessions by date: `trainerId == 'trainerId' && scheduledDate >= today`
- Client's sessions: `clientId == 'clientId' && scheduledDate >= startDate`
- Sessions by status: `trainerId == 'trainerId' && status == 'scheduled'`
- Upcoming sessions: `status == 'scheduled' && scheduledDate >= now`
- Virtual sessions: `trainerId == 'trainerId' && location.mode == 'zoom'`

**Optimized Queries:**
```javascript
// Get trainer's upcoming sessions
const upcomingSessions = await db.collection('sessions')
  .where('trainerId', '==', trainerId)
  .where('scheduledDate', '>=', new Date())
  .orderBy('scheduledDate', 'asc')
  .get();

// Get client's session history
const sessionHistory = await db.collection('sessions')
  .where('clientId', '==', clientId)
  .orderBy('scheduledDate', 'desc')
  .get();

// Get sessions by status and date
const scheduledSessions = await db.collection('sessions')
  .where('trainerId', '==', trainerId)
  .where('status', '==', 'scheduled')
  .where('scheduledDate', '>=', startDate)
  .orderBy('scheduledDate', 'asc')
  .get();

// Get virtual sessions for a trainer
const virtualSessions = await db.collection('sessions')
  .where('trainerId', '==', trainerId)
  .where('location.mode', '==', 'zoom')
  .orderBy('scheduledDate', 'asc')
  .get();

// Get recurring sessions
const recurringSessions = await db.collection('sessions')
  .where('isRecurring', '==', true)
  .orderBy('scheduledDate', 'asc')
  .get();
```

**Performance Tips:**
- Use compound queries for trainer + date filtering
- Separate historical and upcoming session queries
- Index nested fields like `location.mode` for efficient filtering

### 4. Invoices Collection

**Common Query Patterns:**
- Trainer's invoices: `trainerId == 'trainerId' && status == 'sent'`
- Overdue invoices: `status == 'overdue' && dueDate < today`
- Client's invoices: `clientId == 'clientId' && status != 'draft'`
- Monthly revenue: `trainerId == 'trainerId' && issueDate >= monthStart`
- Recurring invoices: `isRecurring == true && nextInvoiceDate <= today`

**Optimized Queries:**
```javascript
// Get trainer's pending invoices
const pendingInvoices = await db.collection('invoices')
  .where('trainerId', '==', trainerId)
  .where('status', '==', 'sent')
  .orderBy('dueDate', 'asc')
  .get();

// Get overdue invoices
const overdueInvoices = await db.collection('invoices')
  .where('status', '==', 'overdue')
  .orderBy('dueDate', 'asc')
  .get();

// Get client's invoice history
const clientInvoices = await db.collection('invoices')
  .where('clientId', '==', clientId)
  .orderBy('issueDate', 'desc')
  .get();

// Get high-value invoices
const highValueInvoices = await db.collection('invoices')
  .where('trainerId', '==', trainerId)
  .orderBy('totalAmount', 'desc')
  .limit(10)
  .get();

// Get invoices due for recurring generation
const recurringDue = await db.collection('invoices')
  .where('isRecurring', '==', true)
  .where('nextInvoiceDate', '<=', new Date())
  .get();
```

**Performance Tips:**
- Use status-based filtering for invoice management
- Implement date range queries for financial reporting
- Index total amounts for revenue analysis queries

### 5. MessageLogs Collection

**Common Query Patterns:**
- Trainer's message history: `senderId == 'trainerId' && type == 'sms'`
- Campaign messages: `campaignId == 'campaignId' && sentAt >= startDate`
- Scheduled messages: `isScheduled == true && scheduledAt <= now`
- Related entity messages: `relatedEntityType == 'session' && relatedEntityId == 'sessionId'`

**Optimized Queries:**
```javascript
// Get trainer's sent messages
const sentMessages = await db.collection('messageLogs')
  .where('senderId', '==', trainerId)
  .orderBy('sentAt', 'desc')
  .get();

// Get messages by type
const smsMessages = await db.collection('messageLogs')
  .where('senderId', '==', trainerId)
  .where('type', '==', 'sms')
  .orderBy('sentAt', 'desc')
  .get();

// Get campaign messages
const campaignMessages = await db.collection('messageLogs')
  .where('campaignId', '==', campaignId)
  .orderBy('sentAt', 'desc')
  .get();

// Get scheduled messages ready to send
const readyToSend = await db.collection('messageLogs')
  .where('isScheduled', '==', true)
  .where('scheduledAt', '<=', new Date())
  .orderBy('scheduledAt', 'asc')
  .get();

// Get messages related to a specific entity
const sessionMessages = await db.collection('messageLogs')
  .where('relatedEntityType', '==', 'session')
  .where('relatedEntityId', '==', sessionId)
  .orderBy('sentAt', 'desc')
  .get();
```

**Performance Tips:**
- Use composite indexes for sender + type queries
- Implement efficient campaign message tracking
- Index scheduling fields for automated message processing

### 6. Templates Collection

**Common Query Patterns:**
- Trainer's templates: `ownerId == 'trainerId' && type == 'email'`
- Active templates: `isActive == true && type == 'sms'`
- Templates by category: `ownerId == 'trainerId' && category == 'session_reminder'`

**Optimized Queries:**
```javascript
// Get trainer's email templates
const emailTemplates = await db.collection('templates')
  .where('ownerId', '==', trainerId)
  .where('type', '==', 'email')
  .orderBy('createdAt', 'desc')
  .get();

// Get active templates by category
const reminderTemplates = await db.collection('templates')
  .where('ownerId', '==', trainerId)
  .where('category', '==', 'session_reminder')
  .orderBy('createdAt', 'desc')
  .get();

// Get all active templates
const activeTemplates = await db.collection('templates')
  .where('isActive', '==', true)
  .where('type', '==', 'sms')
  .orderBy('createdAt', 'desc')
  .get();
```

### 7. RecurringPatterns Collection

**Common Query Patterns:**
- Trainer's patterns: `ownerId == 'trainerId' && type == 'session'`
- Client-specific patterns: `clientId == 'clientId' && type == 'invoice'`
- Active patterns: `isActive == true && endDate >= today`

**Optimized Queries:**
```javascript
// Get trainer's session patterns
const sessionPatterns = await db.collection('recurringPatterns')
  .where('ownerId', '==', trainerId)
  .where('type', '==', 'session')
  .where('isActive', '==', true)
  .get();

// Get client's recurring patterns
const clientPatterns = await db.collection('recurringPatterns')
  .where('clientId', '==', clientId)
  .where('type', '==', 'invoice')
  .where('isActive', '==', true)
  .get();

// Get expiring patterns
const expiringPatterns = await db.collection('recurringPatterns')
  .where('isActive', '==', true)
  .where('endDate', '<=', new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  .get();
```

---

## Advanced Query Optimization Techniques

### 1. Pagination Implementation

```javascript
// Efficient pagination with cursors
const getSessionsPage = async (trainerId, lastDoc = null, limit = 10) => {
  let query = db.collection('sessions')
    .where('trainerId', '==', trainerId)
    .orderBy('scheduledDate', 'desc')
    .limit(limit);

  if (lastDoc) {
    query = query.startAfter(lastDoc);
  }

  const snapshot = await query.get();
  const docs = snapshot.docs;
  const hasMore = docs.length === limit;
  
  return {
    sessions: docs.map(doc => ({ id: doc.id, ...doc.data() })),
    lastDoc: hasMore ? docs[docs.length - 1] : null,
    hasMore
  };
};
```

### 2. Batch Operations

```javascript
// Efficient batch queries
const getBulkData = async (trainerId) => {
  const batch = db.batch();
  
  // Get multiple collections in parallel
  const [clients, sessions, invoices] = await Promise.all([
    db.collection('clientProfiles')
      .where('trainerId', '==', trainerId)
      .where('status', '==', 'active')
      .get(),
    db.collection('sessions')
      .where('trainerId', '==', trainerId)
      .where('scheduledDate', '>=', new Date())
      .orderBy('scheduledDate', 'asc')
      .limit(5)
      .get(),
    db.collection('invoices')
      .where('trainerId', '==', trainerId)
      .where('status', '==', 'sent')
      .orderBy('dueDate', 'asc')
      .limit(5)
      .get()
  ]);

  return {
    clients: clients.docs.map(doc => ({ id: doc.id, ...doc.data() })),
    sessions: sessions.docs.map(doc => ({ id: doc.id, ...doc.data() })),
    invoices: invoices.docs.map(doc => ({ id: doc.id, ...doc.data() }))
  };
};
```

### 3. Real-time Updates with Efficient Listeners

```javascript
// Optimized real-time listeners
const subscribeToUpcomingSessions = (trainerId, callback) => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);

  return db.collection('sessions')
    .where('trainerId', '==', trainerId)
    .where('scheduledDate', '>=', new Date())
    .where('scheduledDate', '<', tomorrow)
    .where('status', '==', 'scheduled')
    .orderBy('scheduledDate', 'asc')
    .onSnapshot(callback);
};
```

### 4. Search Implementation

```javascript
// Efficient text search with prefix matching
const searchClients = async (trainerId, searchTerm) => {
  const searchLower = searchTerm.toLowerCase();
  const searchUpper = searchTerm.toLowerCase() + '\uf8ff';
  
  const [firstNameResults, lastNameResults] = await Promise.all([
    db.collection('clientProfiles')
      .where('trainerId', '==', trainerId)
      .where('contactInfo.firstName', '>=', searchLower)
      .where('contactInfo.firstName', '<=', searchUpper)
      .get(),
    db.collection('clientProfiles')
      .where('trainerId', '==', trainerId)
      .where('contactInfo.lastName', '>=', searchLower)
      .where('contactInfo.lastName', '<=', searchUpper)
      .get()
  ]);

  // Combine and deduplicate results
  const results = new Map();
  
  [...firstNameResults.docs, ...lastNameResults.docs].forEach(doc => {
    results.set(doc.id, { id: doc.id, ...doc.data() });
  });

  return Array.from(results.values());
};
```

---

## Performance Monitoring and Optimization

### 1. Query Performance Metrics

Monitor these key metrics:
- **Query execution time**: Should be < 100ms for simple queries
- **Index utilization**: Ensure all queries use appropriate indexes
- **Read operations**: Minimize document reads through efficient filtering
- **Cost optimization**: Balance between query speed and Firestore costs

### 2. Index Management

```javascript
// Check index requirements programmatically
const validateIndexes = async () => {
  // This would be run during development to ensure indexes exist
  try {
    await db.collection('sessions')
      .where('trainerId', '==', 'test')
      .where('status', '==', 'scheduled')
      .where('scheduledDate', '>=', new Date())
      .orderBy('scheduledDate', 'asc')
      .get();
    
    console.log('Sessions index validated');
  } catch (error) {
    console.error('Missing index for sessions query:', error);
  }
};
```

### 3. Query Optimization Checklist

- [ ] Use equality filters before range filters
- [ ] Limit result sets appropriately
- [ ] Use cursor-based pagination for large datasets
- [ ] Implement efficient caching strategies
- [ ] Monitor query costs and optimize expensive operations
- [ ] Use composite indexes for multi-field queries
- [ ] Avoid query limitations (e.g., multiple array-contains)
- [ ] Use subcollections for hierarchical data when appropriate

### 4. Common Anti-Patterns to Avoid

❌ **Don't:**
- Use `!=` filters when `==` combined with client-side filtering is more efficient
- Create indexes for every possible query combination
- Use `array-contains-any` with large arrays
- Implement complex joins at the application level
- Use sequential document IDs that create hotspots

✅ **Do:**
- Use batch operations for multiple document updates
- Implement proper error handling for query failures
- Use security rules to validate data before queries
- Cache frequently accessed data
- Use appropriate data types for efficient indexing

---

## Development and Testing Guidelines

### 1. Local Development

```javascript
// Use Firestore emulator for local development
if (process.env.NODE_ENV === 'development') {
  db.useEmulator('localhost', 8080);
}

// Test queries with sample data
const testQueries = async () => {
  const startTime = Date.now();
  
  const results = await db.collection('sessions')
    .where('trainerId', '==', 'test-trainer')
    .where('scheduledDate', '>=', new Date())
    .orderBy('scheduledDate', 'asc')
    .get();
  
  const queryTime = Date.now() - startTime;
  console.log(`Query completed in ${queryTime}ms, returned ${results.size} documents`);
};
```

### 2. Performance Testing

```javascript
// Performance testing utilities
const measureQueryPerformance = async (queryFn, iterations = 10) => {
  const times = [];
  
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await queryFn();
    const end = performance.now();
    times.push(end - start);
  }
  
  const avgTime = times.reduce((a, b) => a + b) / times.length;
  console.log(`Average query time: ${avgTime}ms`);
  
  return {
    average: avgTime,
    min: Math.min(...times),
    max: Math.max(...times),
    times
  };
};
```

### 3. Index Deployment

```bash
# Deploy indexes to production
firebase deploy --only firestore:indexes

# Check index status
firebase firestore:indexes

# Delete unused indexes
firebase firestore:indexes:delete
```

---

## Best Practices Summary

1. **Design indexes based on actual query patterns**
2. **Use composite indexes for multi-field queries**
3. **Implement efficient pagination with cursors**
4. **Monitor query performance and costs**
5. **Use batch operations for multiple document operations**
6. **Implement proper error handling and fallbacks**
7. **Test queries thoroughly in development**
8. **Keep indexes updated with schema changes**
9. **Use appropriate data types for efficient indexing**
10. **Balance query performance with storage costs**

This query optimization guide should be updated as new query patterns emerge and performance requirements change. Regular monitoring and optimization ensure the GymCRM application maintains optimal performance as it scales. 