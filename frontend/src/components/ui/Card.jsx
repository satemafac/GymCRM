import React from 'react';
import { cn } from '../../design-system/utils';

// Base Card component
export const Card = ({ className, children, ...props }) => {
  return (
    <div
      className={cn(
        'bg-white rounded-lg shadow-soft border border-gray-200',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

// Card Header component
export const CardHeader = ({ className, children, ...props }) => {
  return (
    <div
      className={cn(
        'px-6 py-4 border-b border-gray-200',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

// Card Body component
export const CardBody = ({ className, children, ...props }) => {
  return (
    <div
      className={cn(
        'px-6 py-4',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

// Card Footer component
export const CardFooter = ({ className, children, ...props }) => {
  return (
    <div
      className={cn(
        'px-6 py-4 border-t border-gray-200 bg-gray-50',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.displayName = 'Card';
CardHeader.displayName = 'CardHeader';
CardBody.displayName = 'CardBody';
CardFooter.displayName = 'CardFooter';

/**
 * Card Title Component
 * Semantic title component for cards
 */
export const CardTitle = ({
  children,
  className,
  level = 3,
  ...rest
}) => {
  const Component = `h${level}`;
  
  const titleClasses = cn(
    'font-display font-semibold text-gray-900',
    level === 1 && 'text-3xl',
    level === 2 && 'text-2xl',
    level === 3 && 'text-xl',
    level === 4 && 'text-lg',
    level === 5 && 'text-base',
    level === 6 && 'text-sm',
    className
  );

  return (
    <Component
      className={titleClasses}
      {...rest}
    >
      {children}
    </Component>
  );
};

/**
 * Card Description Component
 * Subtitle or description text for cards
 */
export const CardDescription = ({
  children,
  className,
  ...rest
}) => {
  return (
    <p
      className={cn(
        'text-sm text-gray-600 mt-1',
        className
      )}
      {...rest}
    >
      {children}
    </p>
  );
};

/**
 * Stats Card Component
 * Specialized card for displaying statistics
 */
export const StatsCard = ({
  title,
  value,
  change,
  changeType = 'neutral',
  icon: Icon,
  className,
  ...rest
}) => {
  const changeClasses = cn(
    'text-sm font-medium',
    changeType === 'positive' && 'text-success-600',
    changeType === 'negative' && 'text-error-600',
    changeType === 'neutral' && 'text-gray-600'
  );

  return (
    <Card
      variant="default"
      className={cn('p-6', className)}
      {...rest}
    >
      <div className="flex items-center justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-gray-600 mb-1">
            {title}
          </p>
          <p className="text-3xl font-bold text-gray-900">
            {value}
          </p>
          {change && (
            <p className={changeClasses}>
              {change}
            </p>
          )}
        </div>
        {Icon && (
          <div className="flex-shrink-0">
            <Icon className="h-8 w-8 text-gray-400" />
          </div>
        )}
      </div>
    </Card>
  );
};

/**
 * Feature Card Component
 * Specialized card for feature highlights
 */
export const FeatureCard = ({
  icon: Icon,
  title,
  description,
  action,
  className,
  ...rest
}) => {
  return (
    <Card
      variant="default"
      hoverable
      className={cn('p-6', className)}
      {...rest}
    >
      <div className="text-center">
        {Icon && (
          <div className="mx-auto w-12 h-12 bg-primary-100 rounded-lg flex items-center justify-center mb-4">
            <Icon className="h-6 w-6 text-primary-600" />
          </div>
        )}
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          {title}
        </h3>
        <p className="text-gray-600 mb-4">
          {description}
        </p>
        {action && (
          <div className="mt-4">
            {action}
          </div>
        )}
      </div>
    </Card>
  );
};

/**
 * Product Card Component
 * Specialized card for product/service listings
 */
export const ProductCard = ({
  image,
  title,
  price,
  description,
  badge,
  actions,
  className,
  onClick,
  ...rest
}) => {
  return (
    <Card
      variant="default"
      hoverable
      clickable={!!onClick}
      onClick={onClick}
      className={cn('overflow-hidden', className)}
      {...rest}
    >
      {/* Image */}
      {image && (
        <div className="aspect-w-16 aspect-h-9">
          <img
            src={image}
            alt={title}
            className="w-full h-48 object-cover"
          />
        </div>
      )}
      
      {/* Content */}
      <div className="p-6">
        {/* Badge */}
        {badge && (
          <div className="mb-2">
            {badge}
          </div>
        )}
        
        {/* Title and Price */}
        <div className="flex items-start justify-between mb-2">
          <h3 className="text-lg font-semibold text-gray-900 flex-1">
            {title}
          </h3>
          {price && (
            <p className="text-lg font-bold text-primary-600 ml-2">
              {price}
            </p>
          )}
        </div>
        
        {/* Description */}
        {description && (
          <p className="text-gray-600 mb-4">
            {description}
          </p>
        )}
        
        {/* Actions */}
        {actions && (
          <div className="flex items-center space-x-2">
            {actions}
          </div>
        )}
      </div>
    </Card>
  );
};

/**
 * Profile Card Component
 * Specialized card for user profiles
 */
export const ProfileCard = ({
  avatar,
  name,
  role,
  bio,
  stats,
  actions,
  className,
  ...rest
}) => {
  return (
    <Card
      variant="default"
      className={cn('p-6', className)}
      {...rest}
    >
      <div className="text-center">
        {/* Avatar */}
        {avatar && (
          <div className="mx-auto w-16 h-16 rounded-full overflow-hidden mb-4">
            <img
              src={avatar}
              alt={name}
              className="w-full h-full object-cover"
            />
          </div>
        )}
        
        {/* Name and Role */}
        <h3 className="text-lg font-semibold text-gray-900 mb-1">
          {name}
        </h3>
        {role && (
          <p className="text-sm text-gray-600 mb-4">
            {role}
          </p>
        )}
        
        {/* Bio */}
        {bio && (
          <p className="text-sm text-gray-700 mb-4">
            {bio}
          </p>
        )}
        
        {/* Stats */}
        {stats && (
          <div className="grid grid-cols-3 gap-4 mb-4">
            {stats.map((stat, index) => (
              <div key={index} className="text-center">
                <p className="text-lg font-bold text-gray-900">
                  {stat.value}
                </p>
                <p className="text-xs text-gray-600">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        )}
        
        {/* Actions */}
        {actions && (
          <div className="flex items-center justify-center space-x-2">
            {actions}
          </div>
        )}
      </div>
    </Card>
  );
}; 