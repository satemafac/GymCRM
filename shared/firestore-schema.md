# Firestore Collection Schema Design

This document outlines the Firestore collection schemas for the GymCRM application, mapping the TypeScript interfaces to optimized Firestore data structures.

## Schema Overview

### Collection Structure
```
/users/{userId}
/clientProfiles/{clientProfileId}
/sessions/{sessionId}
/invoices/{invoiceId}
/messageLogs/{messageLogId}
/templates/{templateId}
/recurringPatterns/{patternId}
```

### Subcollection Structure
```
/users/{userId}/notifications/{notificationId}
/clientProfiles/{clientProfileId}/healthHistory/{recordId}
/sessions/{sessionId}/reminders/{reminderId}
/invoices/{invoiceId}/payments/{paymentId}
/messageLogs/{messageLogId}/recipients/{recipientId}
```

---

## 1. Users Collection (`/users/{userId}`)

**Document ID**: Firebase Auth UID

**Purpose**: Core user authentication and profile data

**Schema**:
```typescript
{
  // Document ID is the Firebase Auth UID
  uid: string;                    // Firebase Auth UID (same as document ID)
  email: string;                  // User's email address
  role: 'trainer' | 'client';     // User role
  
  // Profile information
  profile: {
    firstName: string;
    lastName: string;
    email: string;                // Duplicate for easy access
    phone?: string;
    address?: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
    };
  };
  
  // Authentication metadata
  authMetadata: {
    lastLoginAt?: Timestamp;
    emailVerified: boolean;
    phoneVerified?: boolean;
    twoFactorEnabled?: boolean;
    loginCount?: number;
    lastLoginIP?: string;
    accountStatus: 'active' | 'suspended' | 'deactivated';
  };
  
  // User preferences
  preferences: {
    timezone: string;
    language: string;
    notifications: 'sms' | 'email' | 'both' | 'none';
    theme: 'light' | 'dark' | 'system';
  };
  
  // Relationships
  trainerRef?: string;            // Reference to trainer's user ID (for clients)
  isActive: boolean;
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

**Indexes**:
- `role` (single field)
- `email` (single field)
- `isActive` (single field)
- `trainerRef` (single field)
- `role, isActive` (composite)

**Security Rules**:
- Users can read/write their own document
- Trainers can read basic info of their clients
- Admins can read all users

---

## 2. ClientProfiles Collection (`/clientProfiles/{clientProfileId}`)

**Document ID**: Auto-generated

**Purpose**: Extended client information and preferences

**Schema**:
```typescript
{
  // References
  userId: string;                 // Reference to Users collection
  trainerId: string;              // Reference to trainer's Users document
  
  // Contact information (can be different from User profile)
  contactInfo: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    address?: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
    };
  };
  
  // Health and fitness information
  healthInfo: {
    dateOfBirth?: Timestamp;
    height?: number;              // in inches
    weight?: number;              // in pounds
    fitnessGoals?: string[];
    medicalConditions?: string[];
    medications?: string[];
    injuries?: string[];
    allergies?: string[];
    emergencyContact?: {
      name: string;
      relationship: string;
      phone: string;
      email?: string;
    };
  };
  
  // Billing preferences
  billingPreferences: {
    preferredPaymentMethod: 'credit_card' | 'cryptocurrency' | 'cash' | 'bank_transfer';
    billingAddress?: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
    };
    invoiceDeliveryMethod: 'email' | 'sms' | 'both';
    autoPayEnabled: boolean;
    billingCycle: 'weekly' | 'monthly' | 'per_session';
  };
  
  // Notification settings
  notificationSettings: {
    sessionReminders: 'sms' | 'email' | 'both' | 'none';
    paymentReminders: 'sms' | 'email' | 'both' | 'none';
    generalUpdates: 'sms' | 'email' | 'both' | 'none';
    marketingMessages: 'sms' | 'email' | 'both' | 'none';
  };
  
  // Client status
  joinDate: Timestamp;
  status: 'active' | 'inactive' | 'suspended';
  notes?: string;                 // Trainer's notes
  tags?: string[];                // Custom tags
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

**Indexes**:
- `trainerId` (single field)
- `userId` (single field)
- `status` (single field)
- `trainerId, status` (composite)
- `tags` (array-contains)

**Subcollections**:
- `/healthHistory/{recordId}` - Historical health records
- `/notes/{noteId}` - Detailed trainer notes

---

## 3. Sessions Collection (`/sessions/{sessionId}`)

**Document ID**: Auto-generated

**Purpose**: Training session management and tracking

**Schema**:
```typescript
{
  // References
  trainerId: string;              // Reference to trainer's Users document
  clientId: string;               // Reference to client's Users document
  clientProfileId: string;        // Reference to ClientProfile document
  
  // Scheduling information
  scheduledDate: Timestamp;
  scheduledTime: Timestamp;
  duration: number;               // in minutes
  endTime: Timestamp;             // calculated field
  
  // Session details
  title: string;
  description?: string;
  sessionType: string;            // 'personal_training', 'consultation', 'assessment'
  
  // Location information
  location: {
    mode: 'in_person' | 'zoom' | 'hybrid';
    address?: string;
    zoomLink?: string;
    roomNumber?: string;
    parkingInfo?: string;
    specialInstructions?: string;
  };
  
  status: 'scheduled' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  
  // Pricing
  pricing: {
    baseRate: number;
    duration: number;             // in minutes
    totalCost: number;
    currency: string;
    discountApplied?: {
      type: 'percentage' | 'fixed';
      amount: number;
      reason: string;
    };
  };
  
  // Session notes and tracking
  preSessionNotes?: string;
  postSessionNotes?: string;
  clientFeedback?: string;
  exercisesPerformed?: string[];
  
  // Cancellation/rescheduling
  cancellationReason?: string;
  cancelledAt?: Timestamp;
  rescheduleRequested?: boolean;
  originalScheduledDate?: Timestamp;
  
  // References
  invoiceId?: string;             // Reference to invoice
  
  // Recurring session information
  isRecurring: boolean;
  recurringPatternId?: string;
  recurrenceRule?: string;        // RRULE format
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

**Indexes**:
- `trainerId` (single field)
- `clientId` (single field)
- `scheduledDate` (single field)
- `status` (single field)
- `trainerId, scheduledDate` (composite)
- `clientId, scheduledDate` (composite)
- `trainerId, status` (composite)
- `clientId, status` (composite)

**Subcollections**:
- `/reminders/{reminderId}` - Session reminders sent
- `/exercises/{exerciseId}` - Detailed exercise tracking

---

## 4. Invoices Collection (`/invoices/{invoiceId}`)

**Document ID**: Auto-generated

**Purpose**: Invoice management and payment tracking

**Schema**:
```typescript
{
  // Invoice identification
  invoiceNumber: string;          // Unique invoice number
  
  // References
  trainerId: string;              // Reference to trainer's Users document
  clientId: string;               // Reference to client's Users document
  clientProfileId: string;        // Reference to ClientProfile document
  
  // Invoice details
  issueDate: Timestamp;
  dueDate: Timestamp;
  status: 'draft' | 'sent' | 'viewed' | 'paid' | 'overdue' | 'cancelled';
  
  // Line items (embedded for performance)
  lineItems: {
    id: string;
    description: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    taxRate?: number;
    taxAmount?: number;
    serviceDate?: Timestamp;
    sessionId?: string;           // Reference to Session if applicable
  }[];
  
  // Pricing totals
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discountAmount?: number;
  totalAmount: number;
  currency: string;
  
  // Payment link
  paymentLink?: string;
  
  // Delivery and tracking
  sentAt?: Timestamp;
  viewedAt?: Timestamp;
  lastViewedAt?: Timestamp;
  viewCount: number;
  
  // Terms and notes
  terms?: string;
  notes?: string;
  
  // Late fees
  lateFeeApplied?: boolean;
  lateFeeAmount?: number;
  lateFeeDate?: Timestamp;
  
  // Session references
  sessionIds?: string[];          // References to Session documents
  
  // Recurring invoice information
  isRecurring: boolean;
  recurringPatternId?: string;
  nextInvoiceDate?: Timestamp;
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

**Indexes**:
- `trainerId` (single field)
- `clientId` (single field)
- `invoiceNumber` (single field)
- `status` (single field)
- `dueDate` (single field)
- `trainerId, status` (composite)
- `clientId, status` (composite)
- `trainerId, dueDate` (composite)
- `status, dueDate` (composite)

**Subcollections**:
- `/payments/{paymentId}` - Payment records
- `/views/{viewId}` - Invoice view tracking

---

## 5. MessageLogs Collection (`/messageLogs/{messageLogId}`)

**Document ID**: Auto-generated

**Purpose**: Communication tracking and audit trail

**Schema**:
```typescript
{
  // Sender information
  senderId: string;               // Reference to sender's Users document
  type: 'sms' | 'email' | 'push_notification';
  
  // Message content
  subject?: string;               // For emails
  content: string;
  htmlContent?: string;           // For emails
  
  // Recipients summary
  totalRecipients: number;
  
  // Delivery tracking
  sentAt?: Timestamp;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  
  // Template information
  templateUsed?: {
    id: string;
    name: string;
    variables: Record<string, string>;
  };
  
  // Campaign information
  campaignId?: string;
  campaignName?: string;
  
  // Related entities
  relatedEntityType?: 'session' | 'invoice' | 'general';
  relatedEntityId?: string;
  
  // Cost tracking
  cost?: number;
  currency?: string;
  
  // Scheduling
  scheduledAt?: Timestamp;
  isScheduled: boolean;
  
  // Provider information
  provider: 'twilio' | 'sendgrid' | 'firebase' | 'custom';
  providerId?: string;
  
  // Response tracking
  responseExpected: boolean;
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

**Indexes**:
- `senderId` (single field)
- `type` (single field)
- `sentAt` (single field)
- `campaignId` (single field)
- `senderId, type` (composite)
- `senderId, sentAt` (composite)
- `type, sentAt` (composite)

**Subcollections**:
- `/recipients/{recipientId}` - Individual recipient status
- `/responses/{responseId}` - Message responses

---

## 6. Supporting Collections

### Templates Collection (`/templates/{templateId}`)

**Purpose**: Message templates for automated communications

```typescript
{
  name: string;
  type: 'sms' | 'email';
  subject?: string;               // For emails
  content: string;
  htmlContent?: string;           // For emails
  variables: string[];            // Available variables
  isActive: boolean;
  category: 'session_reminder' | 'payment_reminder' | 'general';
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

### RecurringPatterns Collection (`/recurringPatterns/{patternId}`)

**Purpose**: Recurring session and invoice patterns

```typescript
{
  type: 'session' | 'invoice';
  rrule: string;                  // RRULE format
  endDate?: Timestamp;
  occurrences?: number;
  isActive: boolean;
  
  // References
  ownerId: string;                // trainerId
  clientId?: string;              // For client-specific patterns
  
  // Metadata
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}
```

---

## Best Practices Applied

### 1. Document Size Optimization
- **Line items embedded in invoices**: Since invoices typically have few line items, embedding prevents extra queries
- **Recipient details in subcollections**: For message logs with many recipients, using subcollections prevents document size issues

### 2. Reference Strategy
- **User references**: Using string IDs for user references to avoid deep embedding
- **Related entities**: Clear relationship mapping with explicit reference fields

### 3. Query Optimization
- **Composite indexes**: Created for common query patterns (trainer + date, client + status)
- **Single field indexes**: For filtering and sorting operations
- **Array-contains indexes**: For tag-based queries

### 4. Denormalization for Performance
- **User email in profiles**: Duplicated for easy access without joins
- **Calculated fields**: End time calculated and stored for efficient queries
- **Counts in parent documents**: Delivery counts stored in message logs

### 5. Security Considerations
- **Role-based access**: Structure supports trainer-client isolation
- **Audit trail**: All documents include created/updated metadata
- **Sensitive data separation**: Health information in separate profiles collection

### 6. Scalability Patterns
- **Subcollections for high-volume data**: Reminders, payments, recipients
- **Pagination support**: Indexed fields for efficient pagination
- **Archiving strategy**: Status fields allow for soft deletion

---

## Migration Strategy

### Phase 1: Core Collections
1. Create Users collection with basic auth data
2. Set up ClientProfiles for trainer-client relationships
3. Implement basic Sessions collection

### Phase 2: Business Logic
1. Add Invoices collection with payment tracking
2. Implement MessageLogs for communication
3. Add Templates for automated messaging

### Phase 3: Advanced Features
1. Set up RecurringPatterns collection
2. Add subcollections for detailed tracking
3. Implement archiving and cleanup procedures

### Phase 4: Optimization
1. Add remaining indexes based on usage patterns
2. Implement data aggregation collections if needed
3. Set up automated maintenance procedures 