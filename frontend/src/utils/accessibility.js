// Accessibility utilities for WCAG 2.1 AA compliance
import { useEffect, useRef, useState, useCallback } from 'react';

// WCAG 2.1 AA Color Contrast Utilities
export const colorContrast = {
  // Calculate relative luminance (WCAG formula)
  getLuminance: (color) => {
    const hex = color.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16) / 255;
    const g = parseInt(hex.substr(2, 2), 16) / 255;
    const b = parseInt(hex.substr(4, 2), 16) / 255;
    
    const [rs, gs, bs] = [r, g, b].map(c => 
      c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    );
    
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
  },
  
  // Calculate contrast ratio
  getContrastRatio: (color1, color2) => {
    const l1 = colorContrast.getLuminance(color1);
    const l2 = colorContrast.getLuminance(color2);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  },
  
  // Check if contrast meets WCAG AA standards
  meetsWCAGAA: (foreground, background) => {
    const ratio = colorContrast.getContrastRatio(foreground, background);
    return {
      ratio,
      normal: ratio >= 4.5, // AA normal text
      large: ratio >= 3, // AA large text (18pt+ or 14pt+ bold)
      aaa: ratio >= 7 // AAA standard
    };
  }
};

// Keyboard Navigation Utilities
export const keyboardNavigation = {
  // Trap focus within an element
  trapFocus: (element) => {
    const focusableElements = element.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    
    const handleKeyDown = (e) => {
      if (e.key === 'Tab') {
        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            lastElement.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === lastElement) {
            firstElement.focus();
            e.preventDefault();
          }
        }
      }
    };
    
    element.addEventListener('keydown', handleKeyDown);
    return () => element.removeEventListener('keydown', handleKeyDown);
  },
  
  // Handle escape key
  handleEscape: (callback) => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        callback();
      }
    };
    
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  },
  
  // Arrow key navigation for lists/menus
  arrowNavigation: (container, items) => {
    let currentIndex = 0;
    
    const handleKeyDown = (e) => {
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          currentIndex = (currentIndex + 1) % items.length;
          items[currentIndex].focus();
          break;
        case 'ArrowUp':
          e.preventDefault();
          currentIndex = currentIndex === 0 ? items.length - 1 : currentIndex - 1;
          items[currentIndex].focus();
          break;
        case 'Home':
          e.preventDefault();
          currentIndex = 0;
          items[currentIndex].focus();
          break;
        case 'End':
          e.preventDefault();
          currentIndex = items.length - 1;
          items[currentIndex].focus();
          break;
      }
    };
    
    container.addEventListener('keydown', handleKeyDown);
    return () => container.removeEventListener('keydown', handleKeyDown);
  }
};

// Screen Reader Utilities
export const screenReader = {
  // Announce content to screen readers
  announce: (message, priority = 'polite') => {
    const announcement = document.createElement('div');
    announcement.setAttribute('aria-live', priority);
    announcement.setAttribute('aria-atomic', 'true');
    announcement.className = 'sr-only';
    announcement.textContent = message;
    
    document.body.appendChild(announcement);
    
    setTimeout(() => {
      document.body.removeChild(announcement);
    }, 1000);
  },
  
  // Generate unique IDs for ARIA labels
  generateId: (prefix = 'a11y') => {
    return `${prefix}-${Math.random().toString(36).substr(2, 9)}`;
  },
  
  // Screen reader only text
  srOnly: 'absolute w-px h-px p-0 -m-px overflow-hidden whitespace-nowrap border-0'
};

// Focus Management Utilities
export const focusManagement = {
  // Get all focusable elements
  getFocusableElements: (container) => {
    return container.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])'
    );
  },
  
  // Save and restore focus
  createFocusManager: () => {
    let previousFocus = null;
    
    return {
      saveFocus: () => {
        previousFocus = document.activeElement;
      },
      restoreFocus: () => {
        if (previousFocus && previousFocus.focus) {
          previousFocus.focus();
        }
      }
    };
  },
  
  // Check if element is focusable
  isFocusable: (element) => {
    const focusableSelectors = [
      'button:not([disabled])',
      '[href]',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"]):not([disabled])'
    ];
    
    return focusableSelectors.some(selector => element.matches(selector));
  }
};

// ARIA Utilities
export const aria = {
  // Generate ARIA attributes for form controls
  formControl: (id, label, error, description) => {
    const attrs = {
      id,
      'aria-label': label,
      'aria-invalid': !!error,
      'aria-describedby': []
    };
    
    if (error) {
      attrs['aria-describedby'].push(`${id}-error`);
    }
    
    if (description) {
      attrs['aria-describedby'].push(`${id}-description`);
    }
    
    if (attrs['aria-describedby'].length > 0) {
      attrs['aria-describedby'] = attrs['aria-describedby'].join(' ');
    } else {
      delete attrs['aria-describedby'];
    }
    
    return attrs;
  },
  
  // Button ARIA attributes
  button: (label, pressed, expanded, controls) => {
    const attrs = {
      'aria-label': label,
      type: 'button'
    };
    
    if (pressed !== undefined) {
      attrs['aria-pressed'] = pressed;
    }
    
    if (expanded !== undefined) {
      attrs['aria-expanded'] = expanded;
    }
    
    if (controls) {
      attrs['aria-controls'] = controls;
    }
    
    return attrs;
  },
  
  // Modal ARIA attributes
  modal: (labelledBy, describedBy) => {
    return {
      role: 'dialog',
      'aria-modal': true,
      'aria-labelledby': labelledBy,
      'aria-describedby': describedBy
    };
  },
  
  // List ARIA attributes
  list: (label, orientation = 'vertical') => {
    return {
      role: 'list',
      'aria-label': label,
      'aria-orientation': orientation
    };
  },
  
  // Listitem ARIA attributes
  listitem: (selected, index, setSize) => {
    const attrs = {
      role: 'listitem',
      'aria-selected': selected,
      'aria-posinset': index + 1,
      'aria-setsize': setSize
    };
    
    return attrs;
  }
};

// Accessibility Testing Utilities
export const a11yTesting = {
  // Log accessibility violations
  logViolations: (violations) => {
    violations.forEach(violation => {
      console.group(`%c${violation.impact} - ${violation.help}`, `color: ${violation.impact === 'critical' ? 'red' : violation.impact === 'serious' ? 'orange' : 'yellow'}`);
      console.log('Description:', violation.description);
      console.log('Help URL:', violation.helpUrl);
      console.log('Elements:', violation.nodes.map(node => node.target));
      console.groupEnd();
    });
  },
  
  // Test color contrast
  testContrast: (foreground, background) => {
    const result = colorContrast.meetsWCAGAA(foreground, background);
    if (!result.normal) {
      console.warn(`Color contrast fail: ${foreground} on ${background} (ratio: ${result.ratio.toFixed(2)})`);
    }
    return result;
  },
  
  // Test keyboard navigation
  testKeyboardNavigation: (element) => {
    const focusableElements = focusManagement.getFocusableElements(element);
    const issues = [];
    
    focusableElements.forEach((el, index) => {
      if (el.tabIndex === -1) {
        issues.push(`Element ${index} has tabindex="-1" but is focusable`);
      }
      if (!el.getAttribute('aria-label') && !el.textContent.trim()) {
        issues.push(`Element ${index} has no accessible name`);
      }
    });
    
    if (issues.length > 0) {
      console.warn('Keyboard navigation issues:', issues);
    }
    
    return issues;
  }
};

// Motion and Animation Utilities
export const motion = {
  // Respect user's motion preferences
  prefersReducedMotion: () => {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  },
  
  // Get animation classes based on user preference
  getAnimationClasses: (normalClasses, reducedClasses = '') => {
    return motion.prefersReducedMotion() ? reducedClasses : normalClasses;
  }
};

// Accessibility Hooks
export const useA11y = () => {
  return {
    colorContrast,
    keyboardNavigation,
    screenReader,
    focusManagement,
    aria,
    a11yTesting,
    motion
  };
};

// Focus trap hook
export const useFocusTrap = (isActive = true) => {
  const containerRef = useRef();
  
  useEffect(() => {
    if (!isActive || !containerRef.current) return;
    
    const cleanup = keyboardNavigation.trapFocus(containerRef.current);
    return cleanup;
  }, [isActive]);
  
  return containerRef;
};

// Escape key hook
export const useEscapeKey = (callback) => {
  useEffect(() => {
    const cleanup = keyboardNavigation.handleEscape(callback);
    return cleanup;
  }, [callback]);
};

// Accessible announcements hook
export const useAnnouncements = () => {
  const announce = useCallback((message, priority = 'polite') => {
    screenReader.announce(message, priority);
  }, []);
  
  return { announce };
};

// Focus management hook
export const useFocusManager = () => {
  const managerRef = useRef();
  
  if (!managerRef.current) {
    managerRef.current = focusManagement.createFocusManager();
  }
  
  return managerRef.current;
};

// Unique ID hook for ARIA labels
export const useUniqueId = (prefix = 'a11y') => {
  const [id] = useState(() => screenReader.generateId(prefix));
  return id;
};

export default {
  colorContrast,
  keyboardNavigation,
  screenReader,
  focusManagement,
  aria,
  a11yTesting,
  motion,
  useA11y,
  useFocusTrap,
  useEscapeKey,
  useAnnouncements,
  useFocusManager,
  useUniqueId
}; 