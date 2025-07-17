#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Colors for console output
const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  reset: '\x1b[0m'
};

function log(message, color = 'white') {
  console.log(colors[color] + message + colors.reset);
}

function checkFirebaseCLI() {
  try {
    execSync('firebase --version', { stdio: 'pipe' });
    log('✅ Firebase CLI is installed', 'green');
    return true;
  } catch (error) {
    log('❌ Firebase CLI is not installed', 'red');
    log('Please install it using: npm install -g firebase-tools', 'yellow');
    return false;
  }
}

function checkFirebaseLogin() {
  try {
    execSync('firebase projects:list', { stdio: 'pipe' });
    log('✅ Firebase CLI is logged in', 'green');
    return true;
  } catch (error) {
    log('❌ Firebase CLI is not logged in', 'red');
    log('Please login using: firebase login', 'yellow');
    return false;
  }
}

function createFirebaseProject() {
  log('\n🔥 Firebase Project Setup', 'cyan');
  log('Please follow these steps to set up your Firebase project:', 'blue');
  
  log('\n1. Go to https://console.firebase.google.com/', 'yellow');
  log('2. Click "Create a project"', 'yellow');
  log('3. Enter project name (e.g., "fitness-crm-app")', 'yellow');
  log('4. Choose whether to enable Google Analytics', 'yellow');
  log('5. Click "Create project"', 'yellow');
  
  log('\n6. Once created, click "Continue" and then:', 'yellow');
  log('   - Go to "Authentication" → "Sign-in method"', 'yellow');
  log('   - Enable "Email/Password" provider', 'yellow');
  log('   - Go to "Firestore Database" → "Create database"', 'yellow');
  log('   - Choose "Start in test mode" (we\'ll deploy rules later)', 'yellow');
  log('   - Select your preferred location', 'yellow');
  log('   - Go to "Storage" → "Get started"', 'yellow');
  log('   - Choose "Start in test mode"', 'yellow');
  log('   - Select the same location as Firestore', 'yellow');
  
  log('\n7. Get your Firebase config:', 'yellow');
  log('   - Go to "Project settings" (gear icon)', 'yellow');
  log('   - Scroll down to "Your apps"', 'yellow');
  log('   - Click "Add app" → Web app icon', 'yellow');
  log('   - Enter app name and click "Register app"', 'yellow');
  log('   - Copy the firebaseConfig object', 'yellow');
}

function initializeFirebaseProject() {
  log('\n🚀 Initializing Firebase project...', 'cyan');
  
  try {
    // Initialize Firebase project
    execSync('firebase init firestore storage hosting', { stdio: 'inherit' });
    log('✅ Firebase project initialized successfully', 'green');
    
    // Deploy security rules
    log('\n📋 Deploying security rules...', 'cyan');
    execSync('firebase deploy --only firestore:rules,storage:rules', { stdio: 'inherit' });
    log('✅ Security rules deployed successfully', 'green');
    
    return true;
  } catch (error) {
    log('❌ Failed to initialize Firebase project', 'red');
    log('Error: ' + error.message, 'red');
    return false;
  }
}

function createServiceAccount() {
  log('\n🔐 Service Account Setup', 'cyan');
  log('To set up the service account for backend authentication:', 'blue');
  
  log('\n1. Go to https://console.firebase.google.com/', 'yellow');
  log('2. Select your project', 'yellow');
  log('3. Go to "Project settings" → "Service accounts"', 'yellow');
  log('4. Click "Generate new private key"', 'yellow');
  log('5. Download the JSON file', 'yellow');
  log('6. Extract the following values and add them to your backend/.env file:', 'yellow');
  
  log('\n   FIREBASE_PROJECT_ID=your-project-id', 'cyan');
  log('   FIREBASE_PRIVATE_KEY_ID=your-private-key-id', 'cyan');
  log('   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n"', 'cyan');
  log('   FIREBASE_CLIENT_EMAIL=your-service-account-email', 'cyan');
  log('   FIREBASE_CLIENT_ID=your-client-id', 'cyan');
  log('   FIREBASE_CLIENT_X509_CERT_URL=your-cert-url', 'cyan');
  
  log('\n⚠️  IMPORTANT: Never commit the service account JSON file to version control!', 'red');
}

function setupEnvironmentFiles() {
  log('\n📝 Setting up environment files...', 'cyan');
  
  // Backend environment file
  const backendEnvPath = path.join(__dirname, '../backend/.env');
  const backendEnvExamplePath = path.join(__dirname, '../backend/env.example');
  
  if (!fs.existsSync(backendEnvPath) && fs.existsSync(backendEnvExamplePath)) {
    try {
      fs.copyFileSync(backendEnvExamplePath, backendEnvPath);
      log('✅ Created backend/.env from template', 'green');
      log('⚠️  Please update backend/.env with your actual Firebase credentials', 'yellow');
    } catch (error) {
      log('❌ Failed to create backend/.env file', 'red');
    }
  }
  
  // Frontend environment file
  const frontendEnvPath = path.join(__dirname, '../frontend/.env');
  const frontendEnvExamplePath = path.join(__dirname, '../frontend/env.example');
  
  if (!fs.existsSync(frontendEnvPath) && fs.existsSync(frontendEnvExamplePath)) {
    try {
      fs.copyFileSync(frontendEnvExamplePath, frontendEnvPath);
      log('✅ Created frontend/.env from template', 'green');
      log('⚠️  Please update frontend/.env with your actual Firebase config', 'yellow');
    } catch (error) {
      log('❌ Failed to create frontend/.env file', 'red');
    }
  }
}

function setupFirebaseEmulators() {
  log('\n🔧 Setting up Firebase emulators...', 'cyan');
  
  try {
    // Install Firebase emulators
    execSync('firebase setup:emulators:firestore', { stdio: 'pipe' });
    execSync('firebase setup:emulators:auth', { stdio: 'pipe' });
    execSync('firebase setup:emulators:storage', { stdio: 'pipe' });
    
    log('✅ Firebase emulators installed successfully', 'green');
    log('💡 You can start emulators with: firebase emulators:start', 'blue');
    
    return true;
  } catch (error) {
    log('❌ Failed to setup Firebase emulators', 'red');
    log('You can install them manually with:', 'yellow');
    log('firebase setup:emulators:firestore', 'yellow');
    log('firebase setup:emulators:auth', 'yellow');
    log('firebase setup:emulators:storage', 'yellow');
    return false;
  }
}

function createPackageScripts() {
  log('\n📦 Adding Firebase scripts to package.json...', 'cyan');
  
  const rootPackageJsonPath = path.join(__dirname, '../package.json');
  
  try {
    let packageJson = {};
    
    // Create package.json if it doesn't exist
    if (!fs.existsSync(rootPackageJsonPath)) {
      packageJson = {
        name: 'fitness-crm',
        version: '1.0.0',
        description: 'Modern CRM for fitness trainers and clients',
        scripts: {},
        private: true
      };
    } else {
      packageJson = JSON.parse(fs.readFileSync(rootPackageJsonPath, 'utf8'));
    }
    
    // Add Firebase scripts
    packageJson.scripts = {
      ...packageJson.scripts,
      'firebase:emulators': 'firebase emulators:start',
      'firebase:deploy': 'firebase deploy',
      'firebase:deploy:rules': 'firebase deploy --only firestore:rules,storage:rules',
      'firebase:deploy:indexes': 'firebase deploy --only firestore:indexes',
      'firebase:deploy:hosting': 'firebase deploy --only hosting',
      'firebase:backup': 'firebase firestore:export gs://your-bucket-name/backups/$(date +%Y%m%d-%H%M%S)',
      'dev:full': 'concurrently "npm run firebase:emulators" "cd backend && npm run dev" "cd frontend && npm run dev"'
    };
    
    // Add devDependencies
    packageJson.devDependencies = {
      ...packageJson.devDependencies,
      'concurrently': '^8.2.2'
    };
    
    fs.writeFileSync(rootPackageJsonPath, JSON.stringify(packageJson, null, 2));
    log('✅ Added Firebase scripts to package.json', 'green');
    
    return true;
  } catch (error) {
    log('❌ Failed to update package.json', 'red');
    log('Error: ' + error.message, 'red');
    return false;
  }
}

function displayNextSteps() {
  log('\n🎉 Firebase setup completed!', 'green');
  log('\n📋 Next steps:', 'cyan');
  
  log('\n1. Update environment variables:', 'yellow');
  log('   - Update backend/.env with your Firebase service account credentials', 'white');
  log('   - Update frontend/.env with your Firebase config', 'white');
  
  log('\n2. Install dependencies:', 'yellow');
  log('   npm install', 'white');
  log('   cd backend && npm install', 'white');
  log('   cd ../frontend && npm install', 'white');
  
  log('\n3. Start development servers:', 'yellow');
  log('   npm run dev:full  # Starts emulators, backend, and frontend', 'white');
  log('   # OR run separately:', 'white');
  log('   npm run firebase:emulators  # Firebase emulators', 'white');
  log('   cd backend && npm run dev   # Backend server', 'white');
  log('   cd frontend && npm run dev  # Frontend server', 'white');
  
  log('\n4. Access your application:', 'yellow');
  log('   - Frontend: http://localhost:3000', 'white');
  log('   - Backend: http://localhost:5000', 'white');
  log('   - Firebase Emulator UI: http://localhost:4000', 'white');
  
  log('\n5. Deploy to production:', 'yellow');
  log('   npm run firebase:deploy', 'white');
  
  log('\n📚 Documentation:', 'cyan');
  log('   - Data model: docs/data-model.md', 'white');
  log('   - API documentation: README.md', 'white');
  log('   - Firebase rules: firestore.rules & storage.rules', 'white');
}

// Main execution
async function main() {
  log('🔥 Firebase Setup Script for Fitness CRM', 'magenta');
  log('=' .repeat(50), 'magenta');
  
  // Check prerequisites
  if (!checkFirebaseCLI()) {
    process.exit(1);
  }
  
  if (!checkFirebaseLogin()) {
    process.exit(1);
  }
  
  // Check if Firebase is already initialized
  if (fs.existsSync('firebase.json')) {
    log('✅ Firebase project already initialized', 'green');
  } else {
    createFirebaseProject();
    log('\nPress Enter when you have completed the Firebase Console setup...');
    
    // Wait for user input
    await new Promise(resolve => {
      process.stdin.once('data', resolve);
    });
    
    if (!initializeFirebaseProject()) {
      process.exit(1);
    }
  }
  
  // Setup additional components
  createServiceAccount();
  setupEnvironmentFiles();
  setupFirebaseEmulators();
  createPackageScripts();
  
  displayNextSteps();
}

// Run the script
if (require.main === module) {
  main().catch(error => {
    log('❌ Setup failed: ' + error.message, 'red');
    process.exit(1);
  });
}

module.exports = {
  checkFirebaseCLI,
  checkFirebaseLogin,
  setupEnvironmentFiles,
  setupFirebaseEmulators
}; 