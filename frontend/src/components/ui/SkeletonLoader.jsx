import React from 'react';

const SkeletonLoader = ({ className = '', children }) => {
  return (
    <div className={`animate-pulse bg-gray-200 rounded ${className}`}>
      {children}
    </div>
  );
};

// Skeleton for dashboard stats cards
export const StatsCardSkeleton = () => (
  <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
    <div className="flex items-center justify-between">
      <div className="flex-1">
        <SkeletonLoader className="h-4 w-20 mb-2" />
        <SkeletonLoader className="h-8 w-16" />
      </div>
      <SkeletonLoader className="w-12 h-12 rounded-full" />
    </div>
    <div className="mt-4 flex items-center">
      <SkeletonLoader className="h-3 w-8 mr-2" />
      <SkeletonLoader className="h-3 w-24" />
    </div>
  </div>
);

// Skeleton for upcoming sessions
export const SessionSkeleton = () => (
  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
    <div className="flex items-center space-x-4">
      <SkeletonLoader className="w-10 h-10 rounded-full" />
      <div>
        <SkeletonLoader className="h-4 w-24 mb-1" />
        <SkeletonLoader className="h-3 w-32" />
      </div>
    </div>
    <div className="text-right">
      <SkeletonLoader className="h-4 w-16 mb-1" />
      <SkeletonLoader className="h-5 w-20 rounded-full" />
    </div>
  </div>
);

// Skeleton for activity feed
export const ActivitySkeleton = () => (
  <div className="flex items-start space-x-3">
    <SkeletonLoader className="w-8 h-8 rounded-full" />
    <div className="flex-1">
      <SkeletonLoader className="h-4 w-32 mb-1" />
      <SkeletonLoader className="h-3 w-48 mb-2" />
      <SkeletonLoader className="h-3 w-16" />
    </div>
  </div>
);

// Skeleton for dashboard content
export const DashboardSkeleton = () => (
  <div className="space-y-6">
    {/* Welcome section skeleton */}
    <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl p-6">
      <div className="flex items-center justify-between">
        <div>
          <SkeletonLoader className="h-8 w-64 mb-2 bg-white/20" />
          <SkeletonLoader className="h-4 w-48 bg-white/20" />
        </div>
        <div className="hidden md:block">
          <div className="bg-white/10 backdrop-blur-sm rounded-lg p-4">
            <SkeletonLoader className="h-6 w-16 mb-1 bg-white/20" />
            <SkeletonLoader className="h-4 w-24 bg-white/20" />
          </div>
        </div>
      </div>
    </div>

    {/* Stats cards skeleton */}
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      {[...Array(4)].map((_, index) => (
        <StatsCardSkeleton key={index} />
      ))}
    </div>

    {/* Main content grid skeleton */}
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Sessions skeleton */}
      <div className="lg:col-span-2">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="p-6 border-b border-gray-100">
            <div className="flex items-center justify-between">
              <SkeletonLoader className="h-6 w-32" />
              <SkeletonLoader className="h-4 w-16" />
            </div>
          </div>
          <div className="p-6 space-y-4">
            {[...Array(3)].map((_, index) => (
              <SessionSkeleton key={index} />
            ))}
          </div>
        </div>
      </div>

      {/* Activity skeleton */}
      <div className="lg:col-span-1">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="p-6 border-b border-gray-100">
            <SkeletonLoader className="h-6 w-32" />
          </div>
          <div className="p-6 space-y-4">
            {[...Array(4)].map((_, index) => (
              <ActivitySkeleton key={index} />
            ))}
          </div>
        </div>
      </div>
    </div>

    {/* Quick actions skeleton */}
    <div className="bg-white rounded-xl shadow-sm border border-gray-100">
      <div className="p-6 border-b border-gray-100">
        <SkeletonLoader className="h-6 w-32" />
      </div>
      <div className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, index) => (
            <div key={index} className="bg-gray-100 p-6 rounded-lg">
              <SkeletonLoader className="w-12 h-12 rounded-lg mb-4 mx-auto" />
              <SkeletonLoader className="h-4 w-24 mb-2 mx-auto" />
              <SkeletonLoader className="h-3 w-32 mx-auto" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

// Simple skeleton for general use
export const SimpleSkeleton = ({ width = 'full', height = '4' }) => (
  <SkeletonLoader className={`h-${height} w-${width}`} />
);

// Table skeleton
export const TableSkeleton = ({ rows = 5, columns = 4 }) => (
  <div className="bg-white rounded-xl shadow-sm border border-gray-100">
    <div className="p-6 border-b border-gray-100">
      <div className="flex items-center justify-between">
        <SkeletonLoader className="h-6 w-32" />
        <SkeletonLoader className="h-8 w-24" />
      </div>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-gray-50">
          <tr>
            {[...Array(columns)].map((_, index) => (
              <th key={index} className="px-6 py-3 text-left">
                <SkeletonLoader className="h-4 w-20" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...Array(rows)].map((_, rowIndex) => (
            <tr key={rowIndex} className="border-b border-gray-100">
              {[...Array(columns)].map((_, colIndex) => (
                <td key={colIndex} className="px-6 py-4">
                  <SkeletonLoader className="h-4 w-16" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

export default SkeletonLoader; 