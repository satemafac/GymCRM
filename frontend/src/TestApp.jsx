import React, { useEffect } from 'react';

// Simple test component to verify React is working
const TestApp = () => {
  useEffect(() => {
    console.log('TestApp rendered successfully');
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">React App is Working!</h1>
        <p className="text-gray-600 mb-8">This is a minimal test to verify React is rendering correctly.</p>
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-lg shadow-sm">
            <h2 className="text-lg font-semibold text-gray-800 mb-2">Test Results:</h2>
            <ul className="text-sm text-gray-600 space-y-1">
              <li>✅ React is rendering</li>
              <li>✅ Tailwind CSS is working</li>
              <li>✅ Component structure is correct</li>
            </ul>
          </div>
          <div className="flex space-x-4 justify-center">
            <button 
              onClick={() => window.location.href = '/login'} 
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
            >
              Go to Login
            </button>
            <button 
              onClick={() => window.location.href = '/register'} 
              className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
            >
              Go to Register
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TestApp;