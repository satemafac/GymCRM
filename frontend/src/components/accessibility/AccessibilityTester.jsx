import React, { useEffect, useState, useRef } from 'react';
import axe from 'axe-core';
import { a11yTesting, colorContrast, screenReader } from '../../utils/accessibility';

const AccessibilityTester = ({ children, runOnMount = true, showResults = true }) => {
  const [violations, setViolations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastTestTime, setLastTestTime] = useState(null);
  const containerRef = useRef();

  // Configure axe-core
  useEffect(() => {
    axe.configure({
      rules: {
        // Enable all WCAG 2.1 AA rules
        'color-contrast': { enabled: true },
        'keyboard-navigation': { enabled: true },
        'focus-order': { enabled: true },
        'aria-valid-attr': { enabled: true },
        'aria-required-attr': { enabled: true },
        'label': { enabled: true },
        'button-name': { enabled: true },
        'link-name': { enabled: true },
        'image-alt': { enabled: true },
        'heading-order': { enabled: true },
        'landmark-one-main': { enabled: true },
        'bypass': { enabled: true },
        'document-title': { enabled: true },
        'lang': { enabled: true },
        'meta-viewport': { enabled: true },
        'region': { enabled: true },
        'skip-link': { enabled: true },
        'tabindex': { enabled: true },
        'duplicate-id': { enabled: true },
        'form-field-multiple-labels': { enabled: true },
        'html-has-lang': { enabled: true },
        'html-lang-valid': { enabled: true },
        'input-image-alt': { enabled: true },
        'label-title-only': { enabled: true },
        'scrollable-region-focusable': { enabled: true },
        'select-name': { enabled: true },
        'server-side-image-map': { enabled: true },
        'valid-lang': { enabled: true }
      },
      tags: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']
    });
  }, []);

  // Run accessibility tests
  const runTests = async () => {
    if (!containerRef.current) return;
    
    setIsLoading(true);
    try {
      const results = await axe.run(containerRef.current);
      setViolations(results.violations);
      setLastTestTime(new Date());
      
      // Log violations to console
      a11yTesting.logViolations(results.violations);
      
      // Announce test completion
      screenReader.announce(`Accessibility test completed. ${results.violations.length} violations found.`);
    } catch (error) {
      console.error('Accessibility test failed:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Run tests on mount if enabled
  useEffect(() => {
    if (runOnMount) {
      const timer = setTimeout(runTests, 1000); // Delay to allow DOM to settle
      return () => clearTimeout(timer);
    }
  }, [runOnMount]);

  // Test specific accessibility features
  const testFeatures = {
    colorContrast: () => {
      const elements = containerRef.current.querySelectorAll('*');
      const failures = [];
      
      elements.forEach(el => {
        const styles = window.getComputedStyle(el);
        const color = styles.color;
        const backgroundColor = styles.backgroundColor;
        
        if (color !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'rgba(0, 0, 0, 0)') {
          const result = colorContrast.meetsWCAGAA(color, backgroundColor);
          if (!result.normal) {
            failures.push({
              element: el,
              color,
              backgroundColor,
              ratio: result.ratio
            });
          }
        }
      });
      
      return failures;
    },
    
    keyboardNavigation: () => {
      return a11yTesting.testKeyboardNavigation(containerRef.current);
    },
    
    focusManagement: () => {
      const focusableElements = containerRef.current.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      const issues = [];
      
      focusableElements.forEach((el, index) => {
        if (!el.getAttribute('aria-label') && !el.textContent.trim() && !el.getAttribute('aria-labelledby')) {
          issues.push(`Element ${index} has no accessible name`);
        }
      });
      
      return issues;
    },
    
    semanticStructure: () => {
      const issues = [];
      const headings = containerRef.current.querySelectorAll('h1, h2, h3, h4, h5, h6');
      
      // Check heading hierarchy
      let lastLevel = 0;
      headings.forEach(heading => {
        const level = parseInt(heading.tagName.charAt(1));
        if (level > lastLevel + 1) {
          issues.push(`Heading level ${level} follows level ${lastLevel}, skipping levels`);
        }
        lastLevel = level;
      });
      
      // Check for main landmark
      const main = containerRef.current.querySelector('main');
      if (!main) {
        issues.push('No main landmark found');
      }
      
      return issues;
    }
  };

  const ViolationDetails = ({ violation }) => (
    <div className="border-l-4 border-red-500 pl-4 py-2 mb-4">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className={`px-2 py-1 text-xs font-medium rounded ${
              violation.impact === 'critical' ? 'bg-red-100 text-red-800' :
              violation.impact === 'serious' ? 'bg-orange-100 text-orange-800' :
              violation.impact === 'moderate' ? 'bg-yellow-100 text-yellow-800' :
              'bg-gray-100 text-gray-800'
            }`}>
              {violation.impact}
            </span>
            <h4 className="font-medium text-gray-900">{violation.help}</h4>
          </div>
          <p className="text-sm text-gray-600 mt-1">{violation.description}</p>
          <div className="mt-2">
            <details className="group">
              <summary className="cursor-pointer text-sm text-blue-600 hover:text-blue-800">
                Affected Elements ({violation.nodes.length})
              </summary>
              <div className="mt-2 pl-4 border-l-2 border-gray-200">
                {violation.nodes.map((node, index) => (
                  <div key={index} className="text-sm text-gray-700 mb-2">
                    <code className="bg-gray-100 px-2 py-1 rounded text-xs">
                      {node.target.join(', ')}
                    </code>
                    {node.failureSummary && (
                      <p className="text-xs text-red-600 mt-1">{node.failureSummary}</p>
                    )}
                  </div>
                ))}
              </div>
            </details>
          </div>
        </div>
        <a
          href={violation.helpUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:text-blue-800 text-sm"
        >
          Learn more →
        </a>
      </div>
    </div>
  );

  const TestResults = () => (
    <div className="mt-6 p-4 bg-gray-50 rounded-lg">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-medium text-gray-900">Accessibility Test Results</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={runTests}
            disabled={isLoading}
            className="px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
          >
            {isLoading ? 'Testing...' : 'Run Tests'}
          </button>
          {lastTestTime && (
            <span className="text-sm text-gray-500">
              Last tested: {lastTestTime.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {violations.length === 0 ? (
        <div className="flex items-center gap-2 text-green-700">
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
          </svg>
          <span>No accessibility violations found! 🎉</span>
        </div>
      ) : (
        <div>
          <div className="mb-4">
            <span className="text-sm font-medium text-gray-700">
              {violations.length} violation{violations.length !== 1 ? 's' : ''} found
            </span>
          </div>
          <div className="space-y-4">
            {violations.map((violation, index) => (
              <ViolationDetails key={index} violation={violation} />
            ))}
          </div>
        </div>
      )}

      {/* Additional test features */}
      <div className="mt-6 pt-4 border-t border-gray-200">
        <h4 className="font-medium text-gray-900 mb-2">Additional Tests</h4>
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => {
              const failures = testFeatures.colorContrast();
              console.log('Color contrast failures:', failures);
            }}
            className="text-left p-3 bg-white rounded border hover:bg-gray-50"
          >
            <div className="font-medium">Color Contrast</div>
            <div className="text-sm text-gray-600">Test WCAG AA compliance</div>
          </button>
          <button
            onClick={() => {
              const issues = testFeatures.keyboardNavigation();
              console.log('Keyboard navigation issues:', issues);
            }}
            className="text-left p-3 bg-white rounded border hover:bg-gray-50"
          >
            <div className="font-medium">Keyboard Navigation</div>
            <div className="text-sm text-gray-600">Test keyboard accessibility</div>
          </button>
          <button
            onClick={() => {
              const issues = testFeatures.focusManagement();
              console.log('Focus management issues:', issues);
            }}
            className="text-left p-3 bg-white rounded border hover:bg-gray-50"
          >
            <div className="font-medium">Focus Management</div>
            <div className="text-sm text-gray-600">Test focus indicators</div>
          </button>
          <button
            onClick={() => {
              const issues = testFeatures.semanticStructure();
              console.log('Semantic structure issues:', issues);
            }}
            className="text-left p-3 bg-white rounded border hover:bg-gray-50"
          >
            <div className="font-medium">Semantic Structure</div>
            <div className="text-sm text-gray-600">Test HTML semantics</div>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div ref={containerRef}>
        {children}
      </div>
      {showResults && <TestResults />}
    </div>
  );
};

export default AccessibilityTester; 