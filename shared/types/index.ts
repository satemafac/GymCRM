// shared/types/index.ts
// Core data model interfaces for the GymCRM application

/**
 * Timestamp type - can be Firebase Timestamp or Date
 */
export type Timestamp = Date | { seconds: number; nanoseconds: number };

// ===== ENUMS =====

/**
 * User roles in the system
 */
export enum UserRole {
  TRAINER = 'trainer',
  CLIENT = 'client'
}

/**
 * Session status types
 */
export enum SessionStatus {
  SCHEDULED = 'scheduled',
  CONFIRMED = 'confirmed',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  NO_SHOW = 'no_show'
}

/**
 * Session location/mode types
 */
export enum SessionMode {
  IN_PERSON = 'in_person',
  ZOOM = 'zoom',
  HYBRID = 'hybrid'
}

/**
 * Invoice status types
 */
export enum InvoiceStatus {
  DRAFT = 'draft',
  SENT = 'sent',
  VIEWED = 'viewed',
  PAID = 'paid',
  OVERDUE = 'overdue',
  CANCELLED = 'cancelled'
}

/**
 * Payment methods
 */
export enum PaymentMethod {
  CREDIT_CARD = 'credit_card',
  CRYPTOCURRENCY = 'cryptocurrency',
  CASH = 'cash',
  BANK_TRANSFER = 'bank_transfer'
}

/**
 * Message types
 */
export enum MessageType {
  SMS = 'sms',
  EMAIL = 'email',
  PUSH_NOTIFICATION = 'push_notification'
}

/**
 * Message delivery status
 */
export enum MessageStatus {
  QUEUED = 'queued',
  SENT = 'sent',
  DELIVERED = 'delivered',
  READ = 'read',
  FAILED = 'failed'
}

/**
 * Notification preferences
 */
export enum NotificationPreference {
  SMS = 'sms',
  EMAIL = 'email',
  BOTH = 'both',
  NONE = 'none'
}

// ===== BASE INTERFACES =====

/**
 * Base interface for all Firestore documents
 */
export interface BaseDocument {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
}

/**
 * Contact information interface
 */
export interface ContactInfo {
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
}

// ===== USER INTERFACES =====

/**
 * User authentication metadata
 */
export interface UserAuthMetadata {
  lastLoginAt?: Timestamp;
  emailVerified: boolean;
  phoneVerified?: boolean;
  twoFactorEnabled?: boolean;
  loginCount?: number;
  lastLoginIP?: string;
  accountStatus: 'active' | 'suspended' | 'deactivated';
}

/**
 * Main User interface
 */
export interface User extends BaseDocument {
  uid: string; // Firebase Auth UID
  email: string;
  role: UserRole;
  profile: ContactInfo;
  authMetadata: UserAuthMetadata;
  preferences: {
    timezone: string;
    language: string;
    notifications: NotificationPreference;
    theme: 'light' | 'dark' | 'system';
  };
  // Reference to trainer (if client) or clients (if trainer)
  trainerRef?: string; // Reference to trainer's user ID (for clients)
  isActive: boolean;
}

// ===== CLIENT PROFILE INTERFACES =====

/**
 * Billing preferences for clients
 */
export interface BillingPreferences {
  preferredPaymentMethod: PaymentMethod;
  billingAddress?: ContactInfo['address'];
  invoiceDeliveryMethod: 'email' | 'sms' | 'both';
  autoPayEnabled: boolean;
  billingCycle: 'weekly' | 'monthly' | 'per_session';
}

/**
 * Client emergency contact information
 */
export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
  email?: string;
}

/**
 * Client health and fitness information
 */
export interface HealthInfo {
  dateOfBirth?: Timestamp;
  height?: number; // in inches
  weight?: number; // in pounds
  fitnessGoals?: string[];
  medicalConditions?: string[];
  medications?: string[];
  injuries?: string[];
  allergies?: string[];
  emergencyContact?: EmergencyContact;
}

/**
 * Client profile extending base user information
 */
export interface ClientProfile extends BaseDocument {
  userId: string; // Reference to User document
  trainerId: string; // Reference to trainer's User document
  contactInfo: ContactInfo;
  healthInfo: HealthInfo;
  billingPreferences: BillingPreferences;
  notificationSettings: {
    sessionReminders: NotificationPreference;
    paymentReminders: NotificationPreference;
    generalUpdates: NotificationPreference;
    marketingMessages: NotificationPreference;
  };
  joinDate: Timestamp;
  status: 'active' | 'inactive' | 'suspended';
  notes?: string; // Trainer's notes about the client
  tags?: string[]; // Custom tags for organization
}

// ===== SESSION INTERFACES =====

/**
 * Session pricing information
 */
export interface SessionPricing {
  baseRate: number;
  duration: number; // in minutes
  totalCost: number;
  currency: string;
  discountApplied?: {
    type: 'percentage' | 'fixed';
    amount: number;
    reason: string;
  };
}

/**
 * Session location information
 */
export interface SessionLocation {
  mode: SessionMode;
  address?: string;
  zoomLink?: string;
  roomNumber?: string;
  parkingInfo?: string;
  specialInstructions?: string;
}

/**
 * Training session interface
 */
export interface Session extends BaseDocument {
  trainerId: string; // Reference to trainer's User document
  clientId: string; // Reference to client's User document
  clientProfileId: string; // Reference to ClientProfile document
  
  // Scheduling information
  scheduledDate: Timestamp;
  scheduledTime: Timestamp;
  duration: number; // in minutes
  endTime: Timestamp; // calculated field
  
  // Session details
  title: string;
  description?: string;
  sessionType: string; // e.g., 'personal_training', 'consultation', 'assessment'
  location: SessionLocation;
  status: SessionStatus;
  
  // Pricing
  pricing: SessionPricing;
  
  // Session notes and tracking
  preSessionNotes?: string;
  postSessionNotes?: string;
  clientFeedback?: string;
  exercisesPerformed?: string[];
  
  // Reminders and notifications
  remindersSent: {
    type: MessageType;
    sentAt: Timestamp;
    delivered: boolean;
  }[];
  
  // Cancellation/rescheduling
  cancellationReason?: string;
  cancelledAt?: Timestamp;
  rescheduleRequested?: boolean;
  originalScheduledDate?: Timestamp;
  
  // Invoice reference
  invoiceId?: string;
  
  // Recurring session information
  isRecurring: boolean;
  recurringPatternId?: string;
  recurrenceRule?: string; // RRULE format
}

// ===== INVOICE INTERFACES =====

/**
 * Invoice line item
 */
export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  taxRate?: number;
  taxAmount?: number;
  serviceDate?: Timestamp;
  sessionId?: string; // Reference to Session if applicable
}

/**
 * Payment information
 */
export interface PaymentInfo {
  method: PaymentMethod;
  transactionId?: string;
  paidAt?: Timestamp;
  amount: number;
  currency: string;
  processorFee?: number;
  netAmount?: number;
  refundedAmount?: number;
  refundedAt?: Timestamp;
  refundReason?: string;
}

/**
 * Invoice interface
 */
export interface Invoice extends BaseDocument {
  invoiceNumber: string;
  trainerId: string; // Reference to trainer's User document
  clientId: string; // Reference to client's User document
  clientProfileId: string; // Reference to ClientProfile document
  
  // Invoice details
  issueDate: Timestamp;
  dueDate: Timestamp;
  status: InvoiceStatus;
  
  // Line items and pricing
  lineItems: InvoiceLineItem[];
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discountAmount?: number;
  totalAmount: number;
  currency: string;
  
  // Payment information
  paymentInfo?: PaymentInfo;
  paymentLink?: string;
  
  // Delivery and tracking
  sentAt?: Timestamp;
  viewedAt?: Timestamp;
  lastViewedAt?: Timestamp;
  viewCount: number;
  
  // Terms and notes
  terms?: string;
  notes?: string;
  
  // Late fees and penalties
  lateFeeApplied?: boolean;
  lateFeeAmount?: number;
  lateFeeDate?: Timestamp;
  
  // References
  sessionIds?: string[]; // References to Session documents
  
  // Recurring invoice information
  isRecurring: boolean;
  recurringPatternId?: string;
  nextInvoiceDate?: Timestamp;
}

// ===== MESSAGE LOG INTERFACES =====

/**
 * Message recipient information
 */
export interface MessageRecipient {
  userId: string;
  email?: string;
  phone?: string;
  name: string;
  deliveryStatus: MessageStatus;
  deliveredAt?: Timestamp;
  readAt?: Timestamp;
  errorMessage?: string;
}

/**
 * Message template information
 */
export interface MessageTemplate {
  id: string;
  name: string;
  variables: Record<string, string>;
}

/**
 * Message log interface
 */
export interface MessageLog extends BaseDocument {
  senderId: string; // Reference to sender's User document
  type: MessageType;
  
  // Message content
  subject?: string; // For emails
  content: string;
  htmlContent?: string; // For emails
  
  // Recipients
  recipients: MessageRecipient[];
  totalRecipients: number;
  
  // Delivery tracking
  sentAt?: Timestamp;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  
  // Template and personalization
  templateUsed?: MessageTemplate;
  personalizedContent?: Record<string, string>; // User ID -> personalized content
  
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
  responses?: {
    userId: string;
    content: string;
    receivedAt: Timestamp;
  }[];
}

// ===== UTILITY TYPES =====

/**
 * Firestore document reference type
 */
export type DocumentReference = string;

/**
 * Pagination parameters
 */
export interface PaginationParams {
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'asc' | 'desc';
  cursor?: string;
}

/**
 * Query filter parameters
 */
export interface QueryFilter {
  field: string;
  operator: '==' | '!=' | '<' | '<=' | '>' | '>=' | 'array-contains' | 'in' | 'not-in';
  value: any;
}

/**
 * Common API response structure
 */
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    hasNext?: boolean;
    hasPrevious?: boolean;
  };
}

/**
 * Database operation result
 */
export interface DbOperationResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  id?: string;
}

// ===== TYPE GUARDS =====

/**
 * Type guard to check if user is a trainer
 */
export function isTrainer(user: User): boolean {
  return user.role === UserRole.TRAINER;
}

/**
 * Type guard to check if user is a client
 */
export function isClient(user: User): boolean {
  return user.role === UserRole.CLIENT;
}

/**
 * Type guard to check if invoice is paid
 */
export function isInvoicePaid(invoice: Invoice): boolean {
  return invoice.status === InvoiceStatus.PAID;
}

/**
 * Type guard to check if session is completed
 */
export function isSessionCompleted(session: Session): boolean {
  return session.status === SessionStatus.COMPLETED;
} 