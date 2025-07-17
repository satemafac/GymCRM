import React from 'react';
import { breakpointHelpers, cn } from '../design-system/utils';

const ResponsiveDemo = () => {
  const currentBreakpoint = {
    sm: 'sm:bg-blue-100 sm:text-blue-800',
    md: 'md:bg-green-100 md:text-green-800',
    lg: 'lg:bg-purple-100 lg:text-purple-800',
    xl: 'xl:bg-orange-100 xl:text-orange-800',
    '2xl': '2xl:bg-red-100 2xl:text-red-800',
  };

  return (
    <div className="space-y-8">
      {/* Breakpoint Indicator */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Current Breakpoint Indicator</h3>
          <p className="text-sm text-gray-600 mt-1">
            Resize your browser window to see the active breakpoint
          </p>
        </div>
        <div className="card-body">
          <div className={cn(
            'p-4 rounded-lg font-medium text-center transition-all duration-200',
            'bg-gray-100 text-gray-800', // Default (mobile)
            currentBreakpoint.sm,
            currentBreakpoint.md,
            currentBreakpoint.lg,
            currentBreakpoint.xl,
            currentBreakpoint['2xl']
          )}>
            <div className="block sm:hidden">📱 Mobile (Default) - &lt; 640px</div>
            <div className="hidden sm:block md:hidden">📱 Small (SM) - ≥ 640px</div>
            <div className="hidden md:block lg:hidden">📱 Medium (MD) - ≥ 768px</div>
            <div className="hidden lg:block xl:hidden">💻 Large (LG) - ≥ 1024px</div>
            <div className="hidden xl:block 2xl:hidden">🖥️ Extra Large (XL) - ≥ 1280px</div>
            <div className="hidden 2xl:block">🖥️ 2X Large (2XL) - ≥ 1536px</div>
          </div>
        </div>
      </div>

      {/* Responsive Grid Demo */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Responsive Grid System</h3>
          <p className="text-sm text-gray-600 mt-1">
            Grid changes from 1 column to 4 columns based on screen size
          </p>
        </div>
        <div className="card-body">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((item) => (
              <div
                key={item}
                className="bg-primary-50 border-2 border-primary-200 rounded-lg p-4 text-center"
              >
                <div className="text-2xl font-bold text-primary-600">
                  {item}
                </div>
                <div className="text-sm text-primary-700">
                  Grid Item
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Responsive Typography */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Responsive Typography</h3>
          <p className="text-sm text-gray-600 mt-1">
            Text size adapts to screen size
          </p>
        </div>
        <div className="card-body space-y-4">
          <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl xl:text-6xl font-display font-bold text-gray-900">
            Responsive Heading
          </h1>
          <p className="text-sm sm:text-base md:text-lg lg:text-xl text-gray-700">
            This paragraph text scales with screen size. On mobile it's smaller, 
            on tablet it's medium, and on desktop it's larger for better readability.
          </p>
        </div>
      </div>

      {/* Responsive Spacing */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Responsive Spacing</h3>
          <p className="text-sm text-gray-600 mt-1">
            Padding and margins adjust based on screen size
          </p>
        </div>
        <div className="card-body">
          <div className="bg-gray-50 rounded-lg p-2 sm:p-4 md:p-6 lg:p-8 xl:p-10">
            <div className="bg-white rounded-lg p-2 sm:p-4 md:p-6 lg:p-8 shadow-soft">
              <h4 className="heading-6 mb-2 sm:mb-3 md:mb-4 lg:mb-6">
                Adaptive Spacing
              </h4>
              <p className="text-gray-700">
                The padding around this content increases as the screen size grows.
                This creates better visual hierarchy and readability on larger screens.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Responsive Navigation Demo */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Responsive Navigation Pattern</h3>
          <p className="text-sm text-gray-600 mt-1">
            Navigation adapts from mobile menu to desktop nav
          </p>
        </div>
        <div className="card-body">
          <nav className="bg-gray-50 rounded-lg p-4">
            {/* Mobile Menu Button */}
            <div className="flex items-center justify-between lg:hidden">
              <div className="font-semibold text-gray-900">Menu</div>
              <button className="p-2 rounded-md hover:bg-gray-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>

            {/* Desktop Navigation */}
            <div className="hidden lg:flex lg:items-center lg:space-x-8">
              <div className="font-semibold text-gray-900">Logo</div>
              <div className="flex space-x-6">
                <a href="#" className="text-gray-700 hover:text-primary-600 transition-colors">
                  Home
                </a>
                <a href="#" className="text-gray-700 hover:text-primary-600 transition-colors">
                  About
                </a>
                <a href="#" className="text-gray-700 hover:text-primary-600 transition-colors">
                  Services
                </a>
                <a href="#" className="text-gray-700 hover:text-primary-600 transition-colors">
                  Contact
                </a>
              </div>
              <div className="ml-auto">
                <button className="btn btn-primary btn-sm">
                  Get Started
                </button>
              </div>
            </div>
          </nav>
        </div>
      </div>

      {/* Responsive Card Layout */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Responsive Card Layout</h3>
          <p className="text-sm text-gray-600 mt-1">
            Cards stack on mobile, arrange in rows on desktop
          </p>
        </div>
        <div className="card-body">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {[
              { title: 'Feature 1', description: 'This is a feature description' },
              { title: 'Feature 2', description: 'This is another feature description' },
              { title: 'Feature 3', description: 'This is a third feature description' },
            ].map((feature, index) => (
              <div key={index} className="bg-white border border-gray-200 rounded-lg p-6 shadow-soft">
                <h4 className="heading-6 mb-3">{feature.title}</h4>
                <p className="text-gray-600">{feature.description}</p>
                <button className="btn btn-primary btn-sm mt-4">
                  Learn More
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Breakpoint Reference */}
      <div className="card">
        <div className="card-header">
          <h3 className="heading-5">Breakpoint Reference</h3>
        </div>
        <div className="card-body">
          <div className="overflow-x-auto">
            <table className="table">
              <thead className="table-header">
                <tr>
                  <th className="table-header-cell">Breakpoint</th>
                  <th className="table-header-cell">Min Width</th>
                  <th className="table-header-cell">CSS Media Query</th>
                  <th className="table-header-cell">Common Use</th>
                </tr>
              </thead>
              <tbody className="table-body">
                <tr className="table-row">
                  <td className="table-cell font-medium">sm</td>
                  <td className="table-cell">{breakpointHelpers.sm}</td>
                  <td className="table-cell font-mono text-sm">@media (min-width: 640px)</td>
                  <td className="table-cell">Large phones, small tablets</td>
                </tr>
                <tr className="table-row">
                  <td className="table-cell font-medium">md</td>
                  <td className="table-cell">{breakpointHelpers.md}</td>
                  <td className="table-cell font-mono text-sm">@media (min-width: 768px)</td>
                  <td className="table-cell">Tablets</td>
                </tr>
                <tr className="table-row">
                  <td className="table-cell font-medium">lg</td>
                  <td className="table-cell">{breakpointHelpers.lg}</td>
                  <td className="table-cell font-mono text-sm">@media (min-width: 1024px)</td>
                  <td className="table-cell">Small laptops</td>
                </tr>
                <tr className="table-row">
                  <td className="table-cell font-medium">xl</td>
                  <td className="table-cell">{breakpointHelpers.xl}</td>
                  <td className="table-cell font-mono text-sm">@media (min-width: 1280px)</td>
                  <td className="table-cell">Desktop</td>
                </tr>
                <tr className="table-row">
                  <td className="table-cell font-medium">2xl</td>
                  <td className="table-cell">{breakpointHelpers['2xl']}</td>
                  <td className="table-cell font-mono text-sm">@media (min-width: 1536px)</td>
                  <td className="table-cell">Large desktop</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResponsiveDemo; 