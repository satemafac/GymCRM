import React, { forwardRef, useRef, useImperativeHandle } from 'react';
import { cn } from '../../design-system/utils';
import { useUniqueId, useAnnouncements, aria, motion } from '../../utils/accessibility';

const Button = forwardRef(({ 
  variant = 'primary', 
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className,
  children,
  // Accessibility props
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'aria-pressed': ariaPressed,
  'aria-expanded': ariaExpanded,
  'aria-controls': ariaControls,
  'aria-live': ariaLive,
  // Enhanced accessibility props
  loadingText = 'Loading...',
  announcementText,
  onPress,
  onClick,
  ...props 
}, ref) => {
  const buttonRef = useRef();
  const buttonId = useUniqueId('button');
  const { announce } = useAnnouncements();
  
  // Expose button methods to parent
  useImperativeHandle(ref, () => ({
    focus: () => buttonRef.current?.focus(),
    blur: () => buttonRef.current?.blur(),
    click: () => buttonRef.current?.click()
  }));

  // Base button styles with improved focus states
  const baseStyles = cn(
    // Base styles
    'inline-flex items-center justify-center gap-2 font-medium transition-all duration-200',
    'rounded-md border border-transparent',
    'focus:outline-none focus:ring-2 focus:ring-offset-2',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
    // Enhanced focus styles for better visibility
    'focus:ring-blue-500 focus:ring-offset-2',
    // Ensure minimum touch target size (44px)
    'min-h-[44px] min-w-[44px]',
    // Motion preferences
    motion.getAnimationClasses(
      'hover:scale-[1.02] active:scale-[0.98]',
      'hover:brightness-110 active:brightness-90'
    )
  );

  const variants = {
    primary: cn(
      'bg-blue-600 text-white shadow-sm',
      'hover:bg-blue-700 active:bg-blue-800',
      'focus:ring-blue-500',
      // High contrast support
      'contrast-more:border-blue-800 contrast-more:bg-blue-700'
    ),
    secondary: cn(
      'bg-gray-100 text-gray-900 shadow-sm',
      'hover:bg-gray-200 active:bg-gray-300',
      'focus:ring-gray-500',
      'contrast-more:border-gray-400 contrast-more:bg-gray-200'
    ),
    success: cn(
      'bg-green-600 text-white shadow-sm',
      'hover:bg-green-700 active:bg-green-800',
      'focus:ring-green-500',
      'contrast-more:border-green-800 contrast-more:bg-green-700'
    ),
    warning: cn(
      'bg-yellow-500 text-white shadow-sm',
      'hover:bg-yellow-600 active:bg-yellow-700',
      'focus:ring-yellow-500',
      'contrast-more:border-yellow-700 contrast-more:bg-yellow-600'
    ),
    error: cn(
      'bg-red-600 text-white shadow-sm',
      'hover:bg-red-700 active:bg-red-800',
      'focus:ring-red-500',
      'contrast-more:border-red-800 contrast-more:bg-red-700'
    ),
    ghost: cn(
      'bg-transparent text-gray-700 hover:bg-gray-100 active:bg-gray-200',
      'focus:ring-gray-500',
      'contrast-more:border contrast-more:border-gray-400'
    ),
    link: cn(
      'bg-transparent text-blue-600 hover:text-blue-800 active:text-blue-900',
      'hover:underline focus:underline',
      'focus:ring-blue-500',
      'contrast-more:underline contrast-more:text-blue-700'
    )
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
    xl: 'px-8 py-4 text-lg'
  };

  // Enhanced click handler with accessibility announcements
  const handleClick = (event) => {
    // Prevent click if disabled or loading
    if (disabled || loading) {
      event.preventDefault();
      return;
    }

    // Announce action to screen readers if specified
    if (announcementText) {
      announce(announcementText);
    }

    // Call onClick or onPress handlers
    if (onPress) {
      onPress(event);
    } else if (onClick) {
      onClick(event);
    }
  };

  // Enhanced keyboard handler
  const handleKeyDown = (event) => {
    // Handle space and enter keys for button activation
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      handleClick(event);
    }
  };

  // Generate comprehensive ARIA attributes
  const ariaAttributes = {
    ...aria.button(
      ariaLabel || (typeof children === 'string' ? children : ''),
      ariaPressed,
      ariaExpanded,
      ariaControls
    ),
    id: buttonId,
    'aria-describedby': ariaDescribedBy,
    'aria-live': ariaLive,
    'aria-busy': loading ? 'true' : 'false',
    'aria-disabled': disabled || loading ? 'true' : 'false',
    // Enhanced loading state
    ...(loading && {
      'aria-label': `${ariaLabel || children} ${loadingText}`,
      'aria-live': 'polite'
    })
  };

  // Loading spinner component
  const LoadingSpinner = () => (
    <svg
      className="animate-spin h-4 w-4"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v8H4z"
      />
    </svg>
  );

  return (
    <button
      ref={buttonRef}
      type={type}
      className={cn(
        baseStyles,
        variants[variant],
        sizes[size],
        className
      )}
      disabled={disabled || loading}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      {...ariaAttributes}
      {...props}
    >
      {loading && <LoadingSpinner />}
      {children}
      {loading && (
        <span className="sr-only">
          {loadingText}
        </span>
      )}
    </button>
  );
});

Button.displayName = 'Button';

// Enhanced ButtonGroup with keyboard navigation
const ButtonGroup = ({ children, orientation = 'horizontal', ariaLabel = 'Button group', className }) => {
  const groupRef = useRef();
  const groupId = useUniqueId('button-group');

  // Keyboard navigation for button group
  React.useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    const buttons = group.querySelectorAll('button:not([disabled])');
    let currentIndex = 0;

    const handleKeyDown = (event) => {
      if (buttons.length <= 1) return;

      const isHorizontal = orientation === 'horizontal';
      const nextKey = isHorizontal ? 'ArrowRight' : 'ArrowDown';
      const prevKey = isHorizontal ? 'ArrowLeft' : 'ArrowUp';

      switch (event.key) {
        case nextKey:
          event.preventDefault();
          currentIndex = (currentIndex + 1) % buttons.length;
          buttons[currentIndex].focus();
          break;
        case prevKey:
          event.preventDefault();
          currentIndex = currentIndex === 0 ? buttons.length - 1 : currentIndex - 1;
          buttons[currentIndex].focus();
          break;
        case 'Home':
          event.preventDefault();
          currentIndex = 0;
          buttons[currentIndex].focus();
          break;
        case 'End':
          event.preventDefault();
          currentIndex = buttons.length - 1;
          buttons[currentIndex].focus();
          break;
      }
    };

    group.addEventListener('keydown', handleKeyDown);
    return () => group.removeEventListener('keydown', handleKeyDown);
  }, [orientation]);

  return (
    <div
      ref={groupRef}
      className={cn(
        'inline-flex',
        orientation === 'horizontal' ? 'flex-row' : 'flex-col',
        'rounded-md shadow-sm',
        className
      )}
      role="group"
      aria-label={ariaLabel}
      aria-orientation={orientation}
      id={groupId}
    >
      {React.Children.map(children, (child, index) => {
        if (React.isValidElement(child) && child.type === Button) {
          return React.cloneElement(child, {
            className: cn(
              child.props.className,
              orientation === 'horizontal' ? [
                'rounded-none',
                index === 0 && 'rounded-l-md',
                index === React.Children.count(children) - 1 && 'rounded-r-md',
                index > 0 && 'border-l-0'
              ] : [
                'rounded-none',
                index === 0 && 'rounded-t-md',
                index === React.Children.count(children) - 1 && 'rounded-b-md',
                index > 0 && 'border-t-0'
              ]
            )
          });
        }
        return child;
      })}
    </div>
  );
};

// Enhanced IconButton with proper labeling
const IconButton = forwardRef(({ 
  icon: Icon, 
  'aria-label': ariaLabel,
  tooltip,
  size = 'md',
  variant = 'ghost',
  className,
  ...props 
}, ref) => {
  const [showTooltip, setShowTooltip] = React.useState(false);
  const tooltipId = useUniqueId('tooltip');

  if (!ariaLabel) {
    console.warn('IconButton requires aria-label for accessibility');
  }

  const sizes = {
    sm: 'p-1.5',
    md: 'p-2',
    lg: 'p-3',
    xl: 'p-4'
  };

  return (
    <div className="relative inline-block">
      <Button
        ref={ref}
        variant={variant}
        className={cn(
          'relative',
          sizes[size],
          className
        )}
        aria-label={ariaLabel}
        aria-describedby={tooltip ? tooltipId : undefined}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        {...props}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </Button>
      {tooltip && showTooltip && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute z-10 px-2 py-1 text-sm bg-gray-900 text-white rounded shadow-lg -top-8 left-1/2 transform -translate-x-1/2 whitespace-nowrap"
        >
          {tooltip}
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-gray-900"></div>
        </div>
      )}
    </div>
  );
});

IconButton.displayName = 'IconButton';

// Enhanced FAB with accessibility
const FAB = forwardRef(({ 
  icon: Icon, 
  'aria-label': ariaLabel,
  position = 'bottom-right',
  size = 'md',
  className,
  ...props 
}, ref) => {
  const positions = {
    'top-left': 'top-4 left-4',
    'top-right': 'top-4 right-4',
    'bottom-left': 'bottom-4 left-4',
    'bottom-right': 'bottom-4 right-4'
  };

  const sizes = {
    sm: 'w-12 h-12',
    md: 'w-14 h-14',
    lg: 'w-16 h-16'
  };

  return (
    <Button
      ref={ref}
      variant="primary"
      className={cn(
        'fixed z-50 rounded-full shadow-lg',
        positions[position],
        sizes[size],
        'hover:shadow-xl',
        className
      )}
      aria-label={ariaLabel}
      {...props}
    >
      <Icon className="h-6 w-6" aria-hidden="true" />
    </Button>
  );
});

FAB.displayName = 'FAB';

export { Button, ButtonGroup, IconButton, FAB };
export default Button; 