import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility function for combining classes
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// Breakpoint helpers for responsive design
export const breakpointHelpers = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
};

// Screen size detection utilities
export const getScreenSize = () => {
  if (typeof window === 'undefined') return 'md';
  
  const width = window.innerWidth;
  if (width < 640) return 'mobile';
  if (width < 768) return 'sm';
  if (width < 1024) return 'md';
  if (width < 1280) return 'lg';
  if (width < 1536) return 'xl';
  return '2xl';
};

// Responsive value helpers
export const getResponsiveValue = (values, screenSize) => {
  const sizeOrder = ['mobile', 'sm', 'md', 'lg', 'xl', '2xl'];
  const currentIndex = sizeOrder.indexOf(screenSize);
  
  // Find the closest defined value
  for (let i = currentIndex; i >= 0; i--) {
    if (values[sizeOrder[i]]) {
      return values[sizeOrder[i]];
    }
  }
  
  // Fallback to first available value
  return values[Object.keys(values)[0]];
};

// Container queries helper
export const containerQueries = {
  sm: '(min-width: 24rem)',
  md: '(min-width: 28rem)',
  lg: '(min-width: 32rem)',
  xl: '(min-width: 36rem)',
  '2xl': '(min-width: 42rem)',
  '3xl': '(min-width: 48rem)',
  '4xl': '(min-width: 56rem)',
  '5xl': '(min-width: 64rem)',
  '6xl': '(min-width: 72rem)',
  '7xl': '(min-width: 80rem)',
};

// Aspect ratio helpers
export const aspectRatios = {
  square: 'aspect-square',
  video: 'aspect-video',
  '4/3': 'aspect-[4/3]',
  '3/2': 'aspect-[3/2]',
  '16/9': 'aspect-[16/9]',
  '21/9': 'aspect-[21/9]',
};

// Typography scale helper
export const getTypographyScale = (level, screenSize = 'md') => {
  const scales = {
    mobile: {
      xs: 'text-xs',
      sm: 'text-sm',
      base: 'text-base',
      lg: 'text-lg',
      xl: 'text-xl',
      '2xl': 'text-2xl',
      '3xl': 'text-3xl',
      '4xl': 'text-4xl',
    },
    md: {
      xs: 'text-sm',
      sm: 'text-base',
      base: 'text-lg',
      lg: 'text-xl',
      xl: 'text-2xl',
      '2xl': 'text-3xl',
      '3xl': 'text-4xl',
      '4xl': 'text-5xl',
    },
    lg: {
      xs: 'text-base',
      sm: 'text-lg',
      base: 'text-xl',
      lg: 'text-2xl',
      xl: 'text-3xl',
      '2xl': 'text-4xl',
      '3xl': 'text-5xl',
      '4xl': 'text-6xl',
    },
  };
  
  return scales[screenSize]?.[level] || scales.md[level] || 'text-base';
};

/**
 * Button variant classes
 */
export const buttonVariants = {
  variant: {
    primary: 'bg-primary-600 border-primary-600 text-white hover:bg-primary-700 hover:border-primary-700 focus:ring-primary-500',
    secondary: 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50 focus:ring-primary-500',
    success: 'bg-success-600 border-success-600 text-white hover:bg-success-700 hover:border-success-700 focus:ring-success-500',
    warning: 'bg-warning-600 border-warning-600 text-white hover:bg-warning-700 hover:border-warning-700 focus:ring-warning-500',
    error: 'bg-error-600 border-error-600 text-white hover:bg-error-700 hover:border-error-700 focus:ring-error-500',
    ghost: 'border-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus:ring-gray-500',
    link: 'border-transparent text-primary-600 hover:text-primary-700 focus:ring-primary-500 underline-offset-4 hover:underline',
  },
  size: {
    sm: 'px-3 py-1.5 text-sm h-8',
    md: 'px-4 py-2 text-sm h-10',
    lg: 'px-6 py-3 text-base h-12',
    xl: 'px-8 py-4 text-lg h-14',
  },
};

/**
 * Input variant classes
 */
export const inputVariants = {
  size: {
    sm: 'px-3 py-1.5 text-sm h-8',
    md: 'px-3 py-2 text-sm h-10',
    lg: 'px-4 py-3 text-base h-12',
  },
  variant: {
    default: 'border-gray-300 focus:border-primary-500 focus:ring-primary-500',
    error: 'border-error-300 focus:border-error-500 focus:ring-error-500',
    success: 'border-success-300 focus:border-success-500 focus:ring-success-500',
  },
};

/**
 * Status badge variant classes
 */
export const statusVariants = {
  success: 'bg-success-100 text-success-800 border-success-200',
  warning: 'bg-warning-100 text-warning-800 border-warning-200',
  error: 'bg-error-100 text-error-800 border-error-200',
  info: 'bg-primary-100 text-primary-800 border-primary-200',
  neutral: 'bg-gray-100 text-gray-800 border-gray-200',
};

/**
 * Card variant classes
 */
export const cardVariants = {
  variant: {
    default: 'bg-white border border-gray-200 shadow-soft',
    elevated: 'bg-white border border-gray-200 shadow-soft-lg',
    outline: 'bg-white border-2 border-gray-200',
    ghost: 'bg-transparent border-transparent',
  },
  padding: {
    none: '',
    sm: 'p-4',
    md: 'p-6',
    lg: 'p-8',
    xl: 'p-10',
  },
};

/**
 * Typography classes
 */
export const typographyVariants = {
  h1: 'text-4xl font-display font-bold text-gray-900',
  h2: 'text-3xl font-display font-semibold text-gray-900',
  h3: 'text-2xl font-display font-semibold text-gray-900',
  h4: 'text-xl font-display font-semibold text-gray-900',
  h5: 'text-lg font-display font-medium text-gray-900',
  h6: 'text-base font-display font-medium text-gray-900',
  body: 'text-base text-gray-700',
  small: 'text-sm text-gray-600',
  caption: 'text-xs text-gray-500',
  lead: 'text-lg text-gray-700',
  muted: 'text-gray-500',
};

/**
 * Common animation classes
 */
export const animations = {
  fadeIn: 'animate-fade-in',
  slideUp: 'animate-slide-up',
  slideDown: 'animate-slide-down',
  scaleIn: 'animate-scale-in',
  pulse: 'animate-pulse-slow',
  spin: 'animate-spin',
  bounce: 'animate-bounce',
};

/**
 * Focus ring utility
 */
export const focusRing = 'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500';

/**
 * Screen reader only utility
 */
export const srOnly = 'sr-only';

/**
 * Transition utilities
 */
export const transitions = {
  default: 'transition-colors duration-200',
  fast: 'transition-all duration-150',
  slow: 'transition-all duration-300',
  colors: 'transition-colors duration-200',
  opacity: 'transition-opacity duration-200',
  transform: 'transition-transform duration-200',
  all: 'transition-all duration-200',
};

/**
 * Common spacing utilities
 */
export const spacing = {
  section: 'py-12 lg:py-16',
  container: 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8',
  stack: 'space-y-4',
  stackSm: 'space-y-2',
  stackLg: 'space-y-6',
  stackXl: 'space-y-8',
  inline: 'space-x-4',
  inlineSm: 'space-x-2',
  inlineLg: 'space-x-6',
};

/**
 * Accessibility helpers
 */
export const a11y = {
  focusVisible: 'focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
  skipLink: 'sr-only focus:not-sr-only focus:absolute focus:top-0 focus:left-0 bg-white p-4 z-max',
  highContrast: 'contrast-more:border-gray-900 contrast-more:text-gray-900',
};

/**
 * Generate responsive classes helper
 */
export function generateResponsiveClasses(baseClass, breakpoints = ['sm', 'md', 'lg', 'xl', '2xl']) {
  const responsiveClasses = [baseClass];
  
  breakpoints.forEach(breakpoint => {
    responsiveClasses.push(`${breakpoint}:${baseClass}`);
  });
  
  return responsiveClasses.join(' ');
}

/**
 * Color utility functions
 */
export const colorUtils = {
  isLight: (color) => {
    // Simple light color detection (you might want to use a more sophisticated method)
    const hex = color.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness > 128;
  },
  getContrastText: (backgroundColor) => {
    return colorUtils.isLight(backgroundColor) ? 'text-gray-900' : 'text-white';
  },
};

/**
 * Form validation utilities
 */
export const formUtils = {
  errorClasses: 'border-error-300 focus:border-error-500 focus:ring-error-500',
  successClasses: 'border-success-300 focus:border-success-500 focus:ring-success-500',
  warningClasses: 'border-warning-300 focus:border-warning-500 focus:ring-warning-500',
  
  getInputClasses: (hasError = false, hasSuccess = false) => {
    const baseClasses = 'block w-full rounded-lg shadow-sm focus:ring-1 transition-colors duration-200';
    
    if (hasError) return cn(baseClasses, formUtils.errorClasses);
    if (hasSuccess) return cn(baseClasses, formUtils.successClasses);
    
    return cn(baseClasses, inputVariants.variant.default);
  },
  
  getErrorMessage: (error) => {
    if (!error) return null;
    return `text-error-600 text-sm mt-1`;
  },
};

export default {
  cn,
  buttonVariants,
  inputVariants,
  statusVariants,
  cardVariants,
  typographyVariants,
  breakpointHelpers,
  animations,
  focusRing,
  srOnly,
  transitions,
  spacing,
  a11y,
  generateResponsiveClasses,
  colorUtils,
  formUtils,
}; 