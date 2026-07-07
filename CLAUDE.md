# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Documentation (read first for product decisions)

- `docs/PRD.md` — requirements v2.0 (2026-07-03), prioritized P0–P2 with non-goals; the source of truth for scope
- `docs/roadmap.md` — the north-star product roadmap: features, phases, UX, technical priorities, business/retention/scale capabilities
- `docs/build-phases.md` — tactical engineering companion to the roadmap: phases mapped onto the codebase with exit criteria
- `docs/market-research.md` — verified competitive analysis (My PT Hub, Acuity, Trainerize, TrueCoach, Everfit, PT Distinction + landscape)
- `docs/competitor-ux-notes.md` — UX teardown of client-provided My PT Hub/Vagaro screenshots with design directives for our PWA
- `docs/exercise-library-seed.json` — the trainer's curated 127-exercise library (6 categories), seed data for Phase 2
- `docs/data-model.md` — **Postgres/Supabase** data model (v2.1, 2026-07-07) for the re-platformed app

Raw client-provided competitor captures (screenshots + strategy PDF) live outside the repo at `/Volumes/Developing/GymCRM Competitor Captures/`.

## ⚠️ Active app is `web/` (Next.js + Supabase + Vercel)

As of 2026-07-07 (Phase 0), the app is being rebuilt in **`web/`** on Next.js (App Router, TS) + Supabase (Postgres/Auth/Storage/RLS) + Stripe, deployed on Vercel. The legacy Firebase prototype (`frontend/`, `backend/`, `functions/`, `firebase.*`, `firestore.*`, `storage.rules`, `emulator-data/`) is **superseded and pending removal** once the new stack is runtime-verified. The stack details and command sections below marked "legacy" describe the old prototype — ignore them for new work.

### Active app — `web/`
```bash
cd web
pnpm install
supabase start          # local Postgres/Auth (needs Docker); copy printed keys into .env.local
pnpm db:reset           # apply migrations in supabase/migrations
pnpm seed               # first tenant + dev trainer/client
pnpm dev                # Next.js dev (webpack) at http://localhost:3000
pnpm typecheck && pnpm lint && pnpm build
```
Env: copy `web/.env.example` to `web/.env.local`. Supabase owns migrations (`web/supabase/migrations/`); Drizzle (`web/src/db/`) is the typed query layer. PWA via Serwist (service worker at `web/public/sw.js`).

## Development Commands (legacy — Firebase prototype, pending removal)

### Starting the Development Environment
```bash
# Start all services (recommended for development)
npm run dev:full

# Start individual services
cd backend && npm run dev     # Backend server at http://localhost:5000
cd frontend && npm run dev    # Frontend server at http://localhost:3000
npm run firebase:emulators    # Firebase emulators
```

### Testing and Quality Assurance
```bash
# Backend
cd backend && npm test        # Run tests
cd backend && npm run test:watch  # Watch mode
cd backend && npm run lint    # ESLint
cd backend && npm run lint:fix    # Fix linting issues

# Frontend  
cd frontend && npm test       # Run tests with Vitest
cd frontend && npm run test:ui     # Test UI
cd frontend && npm run test:coverage  # Coverage report
cd frontend && npm run lint   # ESLint
cd frontend && npm run lint:fix   # Fix linting issues
```

### Building and Deployment
```bash
# Frontend build
cd frontend && npm run build
cd frontend && npm run preview  # Preview production build

# Firebase deployment
npm run firebase:deploy         # Full deployment
npm run firebase:deploy:rules   # Deploy Firestore/Storage rules only
npm run firebase:deploy:indexes # Deploy indexes only
npm run firebase:deploy:hosting # Deploy hosting only
```

## Architecture Overview

### Project Structure
This is a full-stack fitness CRM with separate frontend and backend applications:

- **Frontend**: React 18 + Vite application with Tailwind CSS
- **Backend**: Node.js + Express API server
- **Database**: Firebase Firestore with Firebase Authentication
- **Shared**: Common types and utilities across frontend/backend

### Key Technologies
- **Frontend**: React, React Router, React Query, Zustand (state), React Hook Form, Tailwind CSS
- **Backend**: Express.js, Firebase Admin SDK, Stripe, Twilio, SendGrid
- **Development**: Vite, ESLint, Prettier, Jest/Vitest, Firebase Emulators

### User Roles and Portals
The application serves two distinct user types:
1. **Trainers**: Manage clients, scheduling, communications, and billing
2. **Clients**: View appointments, receive notifications, process payments

### Authentication & Authorization
- Firebase Authentication for user management
- Role-based access control (trainer/client roles)
- Protected routes with `ProtectedRoute` and `RoleProtectedRoute` components
- JWT tokens for API authentication

### State Management
- **Frontend**: Zustand for global state, React Query for server state
- **Backend**: Stateless API with Firebase for persistence
- **Context**: AuthContext for authentication state

## Development Workflow

### Environment Setup
1. Copy `backend/env.example` to `backend/.env` and configure API keys
2. Copy `frontend/env.example` to `frontend/.env` if needed
3. Set up Firebase project and configure `firebase.json`
4. Install dependencies in both backend and frontend directories

### Database Schema
Key Firestore collections:
- `users` - User profiles and authentication data
- `clients` - Client information managed by trainers
- `sessions` - Training session scheduling
- `invoices` - Billing and payment records
- `communications` - Message history

### API Structure
RESTful API endpoints organized by feature:
- `/api/auth/*` - Authentication endpoints
- `/api/clients/*` - Client management
- `/api/sessions/*` - Session scheduling
- `/api/invoices/*` - Billing and invoicing
- `/api/communications/*` - SMS/Email services

### Component Architecture
Frontend components are organized by feature and UI hierarchy:
- `components/auth/` - Authentication forms and routes
- `components/dashboard/` - Dashboard content by role
- `components/layout/` - Layout components by role
- `components/ui/` - Reusable UI components
- `pages/` - Page components organized by user role

### Design System
- Tailwind CSS for styling with custom design tokens
- Consistent component patterns in `components/ui/`
- Accessibility considerations with dedicated testing components
- Responsive design with mobile-first approach

## Key Integration Points

### Payment Processing
- Stripe for card payments
- Coinbase Commerce for crypto payments (optional)
- Invoice generation with PDFKit

### Communication Services
- Twilio for SMS communications
- SendGrid for email services
- Mass communication capabilities for trainers

### Calendar and Scheduling
- React Big Calendar for trainer scheduling interface
- React Calendar for client appointment views
- iCal generation for calendar exports

## Development Guidelines

### Code Style
- ESLint configuration with Airbnb base rules
- Prettier for code formatting
- Consistent import organization
- TypeScript support in shared utilities

### Testing Strategy
- Jest for backend unit tests
- Vitest for frontend testing
- React Testing Library for component tests
- Supertest for API endpoint testing

### Error Handling
- Express error middleware with helmet and rate limiting
- React Error Boundaries for frontend error handling
- Proper validation with express-validator
- User-friendly error messages

### Performance Considerations
- React Query for efficient data fetching and caching
- Lazy loading for code splitting
- Optimized Firebase queries
- Compression middleware for API responses

## Firebase Configuration
- Firestore rules in `firestore.rules`
- Storage rules in `storage.rules`
- Indexes defined in `firestore.indexes.json`
- Firebase emulators for local development

## Security Considerations
- Environment variables for sensitive data
- Firebase security rules for data access
- Rate limiting on API endpoints
- Input validation and sanitization
- CORS configuration for cross-origin requests