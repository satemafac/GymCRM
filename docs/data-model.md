# Firestore Data Model

> ⚠️ **Stale — July 2025 prototype schema.** Superseded by [PRD.md](PRD.md) §4: the v2.0 redesign adds `tenantId` scoping and new collections (`tenants`, `packages`, `creditLedger`, `bookingRequests`, `checkInForms`, `checkIns`, `exercises`, `programs`, `workouts`, `workoutLogs`, `products`) and drops `address`/`emergencyContact` from onboarding. This document gets rewritten during Phase 0 ([build-phases.md](build-phases.md)). Until then, trust the PRD over anything below.

This document outlines the complete data model for the Fitness CRM application using Firebase Firestore.

## Collections Overview

- **users**: User profiles and authentication data
- **clients**: Client profiles managed by trainers
- **sessions**: Training sessions and appointments
- **invoices**: Billing and payment information
- **messages**: Communication between trainers and clients
- **messageLogs**: Audit trail for mass communications
- **templates**: Reusable message templates
- **notifications**: System notifications

## Collection Schemas

### Users Collection
```javascript
{
  id: string, // Document ID (matches Firebase Auth UID)
  email: string, // Required, unique
  name: string, // Required
  role: 'trainer' | 'client' | 'admin', // Required
  phone?: string,
  profileImageUrl?: string,
  address?: {
    street: string,
    city: string,
    state: string,
    zipCode: string,
    country: string
  },
  preferences?: {
    timezone: string,
    notifications: {
      email: boolean,
      sms: boolean,
      push: boolean
    },
    theme: 'light' | 'dark' | 'system'
  },
  lastLoginAt: timestamp,
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### Clients Collection
```javascript
{
  id: string, // Auto-generated document ID
  trainerId: string, // Required, references users collection
  name: string, // Required
  email: string, // Required
  phone?: string,
  profileImageUrl?: string,
  address?: {
    street: string,
    city: string,
    state: string,
    zipCode: string,
    country: string
  },
  emergencyContact?: {
    name: string,
    phone: string,
    relationship: string
  },
  fitnessGoals?: string[],
  medicalConditions?: string[],
  notes?: string,
  status: 'active' | 'inactive' | 'suspended', // Default: 'active'
  billingInfo?: {
    paymentMethod: 'card' | 'crypto' | 'cash',
    stripeCustomerId?: string,
    coinbaseCustomerId?: string
  },
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### Sessions Collection
```javascript
{
  id: string, // Auto-generated document ID
  trainerId: string, // Required, references users collection
  clientId: string, // Required, references clients collection
  title: string, // Required
  description?: string,
  startTime: timestamp, // Required
  endTime: timestamp, // Required
  duration: number, // In minutes
  location?: string,
  type: 'in-person' | 'virtual', // Default: 'in-person'
  meetingUrl?: string, // For virtual sessions
  status: 'scheduled' | 'completed' | 'cancelled' | 'no-show', // Default: 'scheduled'
  notes?: string,
  completionNotes?: string,
  rate?: number, // Session rate
  currency: string, // Default: 'USD'
  invoiceId?: string, // References invoices collection
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### Invoices Collection
```javascript
{
  id: string, // Auto-generated document ID
  trainerId: string, // Required, references users collection
  clientId: string, // Required, references clients collection
  invoiceNumber: string, // Required, unique
  title: string, // Required
  description?: string,
  items: [
    {
      id: string,
      description: string,
      quantity: number,
      rate: number,
      total: number
    }
  ],
  subtotal: number, // Required
  tax?: number,
  discount?: number,
  total: number, // Required
  currency: string, // Default: 'USD'
  status: 'draft' | 'pending' | 'paid' | 'overdue' | 'cancelled', // Default: 'draft'
  dueDate: timestamp,
  paidAt?: timestamp,
  paymentMethod?: 'stripe' | 'coinbase' | 'cash',
  stripePaymentIntentId?: string,
  coinbaseChargeId?: string,
  pdfUrl?: string, // Firebase Storage URL
  notes?: string,
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### Messages Collection
```javascript
{
  id: string, // Auto-generated document ID
  senderId: string, // Required, references users collection
  recipientId: string, // Required, references users collection
  type: 'sms' | 'email' | 'push', // Required
  subject?: string, // For emails
  content: string, // Required
  template?: string, // Template name used
  status: 'draft' | 'sent' | 'delivered' | 'failed', // Default: 'draft'
  readAt?: timestamp,
  metadata?: {
    twilioSid?: string,
    sendgridMessageId?: string,
    errorMessage?: string
  },
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### MessageLogs Collection
```javascript
{
  id: string, // Auto-generated document ID
  trainerId: string, // Required, references users collection
  type: 'sms' | 'email', // Required
  subject?: string, // For emails
  content: string, // Required
  templateUsed?: string,
  recipients: [
    {
      clientId: string,
      name: string,
      email?: string,
      phone?: string,
      status: 'sent' | 'delivered' | 'failed',
      errorMessage?: string
    }
  ],
  totalSent: number,
  totalDelivered: number,
  totalFailed: number,
  cost?: number, // Total cost for mass message
  currency: string, // Default: 'USD'
  createdAt: timestamp
}
```

### Templates Collection
```javascript
{
  id: string, // Auto-generated document ID
  trainerId: string, // Required, references users collection
  name: string, // Required
  type: 'sms' | 'email', // Required
  subject?: string, // For email templates
  content: string, // Required, supports placeholders
  placeholders?: string[], // Available placeholders
  category?: string, // Template category
  isDefault: boolean, // Default: false
  usageCount: number, // Default: 0
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### Notifications Collection
```javascript
{
  id: string, // Auto-generated document ID
  userId: string, // Required, references users collection
  type: 'info' | 'success' | 'warning' | 'error', // Required
  title: string, // Required
  message: string, // Required
  actionUrl?: string,
  actionText?: string,
  read: boolean, // Default: false
  readAt?: timestamp,
  expiresAt?: timestamp,
  metadata?: object, // Additional data
  createdAt: timestamp
}
```

## Indexes

### Composite Indexes
- `clients`: `trainerId` + `createdAt` (DESC)
- `clients`: `trainerId` + `name` (ASC)
- `sessions`: `trainerId` + `startTime` (ASC)
- `sessions`: `trainerId` + `status` + `startTime` (ASC)
- `sessions`: `clientId` + `startTime` (ASC)
- `sessions`: `clientId` + `status` + `startTime` (ASC)
- `invoices`: `trainerId` + `status` + `createdAt` (DESC)
- `invoices`: `trainerId` + `dueDate` (ASC)
- `invoices`: `clientId` + `status` + `dueDate` (ASC)
- `messages`: `senderId` + `createdAt` (DESC)
- `messages`: `recipientId` + `createdAt` (DESC)
- `messageLogs`: `trainerId` + `type` + `createdAt` (DESC)
- `notifications`: `userId` + `read` + `createdAt` (DESC)
- `templates`: `trainerId` + `type` + `createdAt` (DESC)

### Single Field Indexes
- `users.email`: ASC
- `clients.email`: ASC
- `sessions.startTime`: ASC, DESC
- `invoices.dueDate`: ASC

## Security Rules Summary

### Users Collection
- **Read**: Own profile, trainers can read client profiles, admins can read all
- **Create**: Users can create their own profile
- **Update**: Users can update their own profile, trainers can update client profiles
- **Delete**: Admin only

### Clients Collection
- **Read**: Trainers can read their clients, clients can read their own profile
- **Create**: Trainers can create client profiles
- **Update**: Trainers can update their clients, clients can update their own profile
- **Delete**: Trainers can delete their clients, admin can delete all

### Sessions Collection
- **Read**: Trainers can read their sessions, clients can read their own sessions
- **Create**: Trainers can create sessions
- **Update**: Trainers can update their sessions, clients can update their own sessions
- **Delete**: Trainers can delete their sessions, admin can delete all

### Invoices Collection
- **Read**: Trainers can read their invoices, clients can read their own invoices
- **Create**: Trainers can create invoices
- **Update**: Trainers can update their invoices
- **Delete**: Trainers can delete their invoices, admin can delete all

### Messages Collection
- **Read**: Senders and recipients can read messages
- **Create**: Authenticated users can create messages
- **Update**: Senders and recipients can update messages
- **Delete**: Senders can delete messages, trainers can delete all

### MessageLogs Collection
- **Read**: Trainers and admins only
- **Create**: Trainers and admins only
- **Update**: Not allowed (audit trail)
- **Delete**: Admin only

### Templates Collection
- **Read**: Trainers can read their templates, clients can read trainer's templates
- **Create**: Trainers can create templates
- **Update**: Trainers can update their templates
- **Delete**: Trainers can delete their templates, admin can delete all

### Notifications Collection
- **Read**: Users can read their own notifications
- **Create**: Trainers and admins can create notifications
- **Update**: Users can update their own notifications (mark as read)
- **Delete**: Users can delete their own notifications

## Storage Structure

### Firebase Storage Paths
- `profile-images/{userId}/` - Profile images
- `invoices/{trainerId}/{invoiceId}/` - Invoice PDFs
- `documents/{userId}/` - General documents
- `temp/{userId}/` - Temporary files
- `backups/` - System backups (admin only)

### File Size Limits
- Profile images: 5MB
- Invoice PDFs: 10MB
- General documents: 10MB
- Temporary files: 5MB

## Common Queries

### For Trainers
```javascript
// Get all clients for a trainer
db.collection('clients')
  .where('trainerId', '==', trainerId)
  .orderBy('createdAt', 'desc')

// Get upcoming sessions
db.collection('sessions')
  .where('trainerId', '==', trainerId)
  .where('startTime', '>=', new Date())
  .orderBy('startTime', 'asc')

// Get overdue invoices
db.collection('invoices')
  .where('trainerId', '==', trainerId)
  .where('status', '==', 'overdue')
  .orderBy('dueDate', 'asc')
```

### For Clients
```javascript
// Get client's upcoming sessions
db.collection('sessions')
  .where('clientId', '==', clientId)
  .where('startTime', '>=', new Date())
  .orderBy('startTime', 'asc')

// Get client's unpaid invoices
db.collection('invoices')
  .where('clientId', '==', clientId)
  .where('status', 'in', ['pending', 'overdue'])
  .orderBy('dueDate', 'asc')
```

## Data Validation

### Client-side Validation
- Use React Hook Form with Yup schemas
- Real-time validation feedback
- File type and size validation

### Server-side Validation
- Express-validator middleware
- Firebase security rules
- Data sanitization

### Firestore Rules Validation
- Required fields validation
- Data type validation
- Field constraints validation
- Role-based access control

## Performance Considerations

### Optimization Strategies
1. **Pagination**: Use `limit()` and `startAfter()` for large datasets
2. **Indexing**: Ensure all queries have appropriate indexes
3. **Caching**: Use React Query for client-side caching
4. **Realtime Updates**: Use Firestore listeners sparingly
5. **Batch Operations**: Use batch writes for multiple operations

### Monitoring
- Firebase Performance Monitoring
- Query performance tracking
- Error monitoring with Sentry
- Cost monitoring and alerts

## Backup Strategy

### Automated Backups
- Daily Firestore exports to Cloud Storage
- Weekly full database backups
- Point-in-time recovery capability

### Manual Backups
- Critical data export before major updates
- User data export functionality
- Disaster recovery procedures 