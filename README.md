# Fitness CRM

A modern, stylistic, and user-friendly CRM system for fitness trainers and their clients.

## Overview

This application provides two main portals:
- **Trainer Portal**: Manage clients, schedule sessions, send communications, and handle billing
- **Client Portal**: View appointments, receive notifications, and process payments

## Features

### Trainer Portal
- 🔐 Secure authentication and authorization
- 👥 Client management (add, edit, delete, import/export)
- 📅 Advanced scheduling with calendar integration
- 💬 Mass communication (SMS & Email)
- 🧾 Invoice generation and payment processing
- 📊 Dashboard with analytics and reporting

### Client Portal
- 🔐 Secure client authentication
- 👤 Profile management
- 📅 View and manage appointments
- 📧 Communication center
- 💳 Invoice viewing and payment processing

## Tech Stack

### Frontend
- **React 18** with **Vite** for fast development
- **Tailwind CSS** for modern styling
- **React Router** for navigation
- **React Query** for data fetching
- **React Hook Form** for form management
- **Firebase** for authentication
- **Zustand** for state management

### Backend
- **Node.js** with **Express.js**
- **Firebase Firestore** for database
- **Firebase Authentication** for user management
- **Twilio** for SMS services
- **SendGrid** for email services
- **Stripe** for card payments
- **Coinbase Commerce** for crypto payments

### Deployment
- **Heroku** for hosting
- **GitHub** for version control
- **Firebase** for backend services

## Project Structure

```
fitness-crm/
├── frontend/           # React frontend application
│   ├── src/
│   │   ├── components/ # Reusable UI components
│   │   ├── pages/     # Page components
│   │   ├── hooks/     # Custom React hooks
│   │   ├── services/  # API services
│   │   ├── stores/    # State management
│   │   ├── utils/     # Utility functions
│   │   └── types/     # TypeScript types
│   ├── public/        # Static assets
│   └── package.json
├── backend/           # Node.js backend API
│   ├── src/
│   │   ├── routes/    # API routes
│   │   ├── controllers/ # Route handlers
│   │   ├── services/  # Business logic
│   │   ├── models/    # Data models
│   │   ├── middleware/ # Express middleware
│   │   └── config/    # Configuration files
│   └── package.json
├── shared/            # Shared utilities and types
├── docs/              # Project documentation
└── README.md
```

## Getting Started

### Prerequisites
- Node.js (v18 or higher)
- npm or yarn
- Firebase project
- Twilio account
- SendGrid account
- Stripe account
- Coinbase Commerce account (optional)

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/fitness-crm.git
cd fitness-crm
```

2. Install backend dependencies:
```bash
cd backend
npm install
```

3. Install frontend dependencies:
```bash
cd ../frontend
npm install
```

4. Set up environment variables:
   - Copy `backend/env.example` to `backend/.env`
   - Fill in your API keys and configuration

5. Start the development servers:

Backend:
```bash
cd backend
npm run dev
```

Frontend:
```bash
cd frontend
npm run dev
```

The application will be available at:
- Frontend: http://localhost:3000
- Backend: http://localhost:5000

## Environment Variables

### Backend (.env)
```
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:3000

# Firebase
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_PRIVATE_KEY=your-private-key
FIREBASE_CLIENT_EMAIL=your-client-email

# Twilio
TWILIO_ACCOUNT_SID=your-account-sid
TWILIO_AUTH_TOKEN=your-auth-token
TWILIO_PHONE_NUMBER=your-phone-number

# SendGrid
SENDGRID_API_KEY=your-api-key

# Stripe
STRIPE_SECRET_KEY=your-secret-key
STRIPE_PUBLISHABLE_KEY=your-publishable-key

# Coinbase Commerce
COINBASE_COMMERCE_API_KEY=your-api-key
```

## Scripts

### Backend
- `npm run dev` - Start development server with nodemon
- `npm start` - Start production server
- `npm test` - Run tests
- `npm run lint` - Run ESLint

### Frontend
- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm test` - Run tests
- `npm run lint` - Run ESLint

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/register` - User registration
- `POST /api/auth/logout` - User logout

### Clients
- `GET /api/clients` - Get all clients
- `POST /api/clients` - Create new client
- `GET /api/clients/:id` - Get client by ID
- `PUT /api/clients/:id` - Update client
- `DELETE /api/clients/:id` - Delete client

### Sessions
- `GET /api/sessions` - Get all sessions
- `POST /api/sessions` - Create new session
- `PUT /api/sessions/:id` - Update session
- `DELETE /api/sessions/:id` - Delete session

### Invoices
- `GET /api/invoices` - Get all invoices
- `POST /api/invoices` - Create new invoice
- `GET /api/invoices/:id` - Get invoice by ID
- `PUT /api/invoices/:id` - Update invoice

### Communications
- `POST /api/communications/sms` - Send SMS
- `POST /api/communications/email` - Send email

## Database Schema

### Users
- id (string)
- email (string)
- name (string)
- role (trainer | client)
- createdAt (timestamp)
- updatedAt (timestamp)

### Clients
- id (string)
- trainerId (string)
- name (string)
- email (string)
- phone (string)
- address (object)
- preferences (object)
- createdAt (timestamp)
- updatedAt (timestamp)

### Sessions
- id (string)
- trainerId (string)
- clientId (string)
- title (string)
- startTime (timestamp)
- endTime (timestamp)
- location (string)
- status (scheduled | completed | cancelled)
- createdAt (timestamp)
- updatedAt (timestamp)

### Invoices
- id (string)
- trainerId (string)
- clientId (string)
- items (array)
- total (number)
- status (pending | paid | overdue)
- dueDate (timestamp)
- createdAt (timestamp)
- updatedAt (timestamp)

## Deployment

### Heroku Deployment

1. Install Heroku CLI
2. Login to Heroku: `heroku login`
3. Create Heroku app: `heroku create your-app-name`
4. Set environment variables: `heroku config:set VAR_NAME=value`
5. Deploy: `git push heroku main`

### Environment Setup
- Set all production environment variables in Heroku
- Configure Firebase for production
- Set up custom domain (optional)

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For support, email support@fitness-crm.com or create an issue in the GitHub repository.

## Roadmap

- [ ] Mobile app development
- [ ] Advanced analytics
- [ ] Multi-trainer support
- [ ] Integration with fitness trackers
- [ ] Advanced reporting
- [ ] Automated marketing campaigns

## Authors

- **Stalanic Anu** - Initial work

## Acknowledgments

- Thanks to all contributors
- Firebase for backend services
- Tailwind CSS for styling
- React community for amazing libraries 