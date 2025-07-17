import React from 'react';
import { cn } from '../../design-system/utils';

// Base Table component
export const Table = ({ 
  className, 
  children, 
  striped = false, 
  hoverable = false, 
  ...props 
}) => {
  return (
    <div className="overflow-hidden shadow ring-1 ring-black ring-opacity-5 rounded-lg">
      <table
        className={cn(
          'min-w-full divide-y divide-gray-300',
          className
        )}
        {...props}
      >
        {children}
      </table>
    </div>
  );
};

// Table Header component
export const TableHeader = ({ className, children, ...props }) => {
  return (
    <thead
      className={cn(
        'bg-gray-50',
        className
      )}
      {...props}
    >
      {children}
    </thead>
  );
};

// Table Body component
export const TableBody = ({ className, children, ...props }) => {
  return (
    <tbody
      className={cn(
        'bg-white divide-y divide-gray-200',
        className
      )}
      {...props}
    >
      {children}
    </tbody>
  );
};

// Table Row component
export const TableRow = ({ className, children, hoverable = true, ...props }) => {
  return (
    <tr
      className={cn(
        hoverable && 'hover:bg-gray-50',
        className
      )}
      {...props}
    >
      {children}
    </tr>
  );
};

// Table Header Cell component
export const TableHeaderCell = ({ className, children, ...props }) => {
  return (
    <th
      className={cn(
        'px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider',
        className
      )}
      {...props}
    >
      {children}
    </th>
  );
};

// Table Cell component
export const TableCell = ({ className, children, ...props }) => {
  return (
    <td
      className={cn(
        'px-6 py-4 whitespace-nowrap text-sm text-gray-900',
        className
      )}
      {...props}
    >
      {children}
    </td>
  );
};

// Simple Table component (pre-styled for basic usage)
export const SimpleTable = ({ 
  headers, 
  data, 
  className, 
  renderRow,
  emptyMessage = 'No data available',
  ...props 
}) => {
  return (
    <Table className={className} {...props}>
      <TableHeader>
        <TableRow>
          {headers.map((header, index) => (
            <TableHeaderCell key={index}>
              {header}
            </TableHeaderCell>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={headers.length} className="text-center text-gray-500">
              {emptyMessage}
            </TableCell>
          </TableRow>
        ) : (
          data.map((row, index) => (
            <TableRow key={index}>
              {renderRow ? 
                renderRow(row, index) : 
                Object.values(row).map((cell, cellIndex) => (
                  <TableCell key={cellIndex}>
                    {cell}
                  </TableCell>
                ))
              }
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
};

Table.displayName = 'Table';
TableHeader.displayName = 'TableHeader';
TableBody.displayName = 'TableBody';
TableRow.displayName = 'TableRow';
TableHeaderCell.displayName = 'TableHeaderCell';
TableCell.displayName = 'TableCell';
SimpleTable.displayName = 'SimpleTable'; 