import { 
  collection, 
  query, 
  getDocs, 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  where, 
  orderBy,
  limit,
  startAfter,
  writeBatch,
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../config/firebase';
import Papa from 'papaparse';

class ClientService {
  constructor() {
    this.collectionName = 'users';
  }

  // Get all clients for a trainer with pagination and filtering
  async getClients(trainerId, options = {}) {
    try {
      const {
        searchTerm = '',
        sortBy = 'name',
        sortOrder = 'asc',
        status = 'all',
        limit: limitCount = 20,
        lastDoc = null
      } = options;

      // Start with basic query
      let q = query(
        collection(db, this.collectionName),
        where('role', '==', 'client'),
        where('trainerId', '==', trainerId)
      );

      try {
        // Try with full query first
        if (status !== 'all') {
          q = query(q, where('isActive', '==', status === 'active'));
        }
        q = query(q, orderBy(sortBy, sortOrder));
        if (limitCount) {
          q = query(q, limit(limitCount));
        }
        if (lastDoc) {
          q = query(q, startAfter(lastDoc));
        }

        const snapshot = await getDocs(q);
        const clients = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));

        // Apply search filter (client-side)
        let filteredClients = clients;
        if (searchTerm) {
          const searchLower = searchTerm.toLowerCase();
          filteredClients = clients.filter(client => 
            client.name?.toLowerCase().includes(searchLower) ||
            client.email?.toLowerCase().includes(searchLower) ||
            client.phone?.toLowerCase().includes(searchLower)
          );
        }

        return {
          clients: filteredClients,
          hasMore: snapshot.docs.length === limitCount,
          lastDoc: snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null
        };

      } catch (indexError) {
        // If index error, fall back to basic query and handle filtering in memory
        if (indexError.message?.includes('requires an index')) {
          console.warn('Index not ready, falling back to client-side filtering');
          
          // Use basic query without complex filters
          const snapshot = await getDocs(q);
          let clients = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }));

          // Apply filters in memory
          if (status !== 'all') {
            clients = clients.filter(client => client.isActive === (status === 'active'));
          }

          // Apply search filter
          if (searchTerm) {
            const searchLower = searchTerm.toLowerCase();
            clients = clients.filter(client => 
              client.name?.toLowerCase().includes(searchLower) ||
              client.email?.toLowerCase().includes(searchLower) ||
              client.phone?.toLowerCase().includes(searchLower)
            );
          }

          // Apply sorting
          clients.sort((a, b) => {
            const aValue = a[sortBy] || '';
            const bValue = b[sortBy] || '';
            return sortOrder === 'asc' 
              ? aValue.localeCompare(bValue)
              : bValue.localeCompare(aValue);
          });

          // Apply pagination in memory
          const startIndex = lastDoc ? clients.findIndex(c => c.id === lastDoc.id) + 1 : 0;
          const paginatedClients = clients.slice(startIndex, startIndex + limitCount);

          return {
            clients: paginatedClients,
            hasMore: startIndex + limitCount < clients.length,
            lastDoc: paginatedClients.length > 0 ? paginatedClients[paginatedClients.length - 1] : null
          };
        } else {
          // If it's not an index error, rethrow
          throw indexError;
        }
      }
    } catch (error) {
      console.error('Error fetching clients:', error);
      throw new Error('Failed to fetch clients');
    }
  }

  // Get a single client by ID
  async getClient(clientId) {
    try {
      const docRef = doc(db, this.collectionName, clientId);
      const docSnap = await getDoc(docRef);
      
      if (docSnap.exists()) {
        return {
          id: docSnap.id,
          ...docSnap.data()
        };
      } else {
        throw new Error('Client not found');
      }
    } catch (error) {
      console.error('Error fetching client:', error);
      throw new Error('Failed to fetch client');
    }
  }

  // Create a new client
  async createClient(clientData, trainerId) {
    try {
      const newClientRef = doc(collection(db, this.collectionName));
      
      const clientProfile = {
        ...clientData,
        role: 'client',
        trainerId,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      await setDoc(newClientRef, clientProfile);
      
      return {
        id: newClientRef.id,
        ...clientProfile
      };
    } catch (error) {
      console.error('Error creating client:', error);
      throw new Error('Failed to create client');
    }
  }

  // Update a client
  async updateClient(clientId, updates) {
    try {
      const docRef = doc(db, this.collectionName, clientId);
      
      const updateData = {
        ...updates,
        updatedAt: serverTimestamp()
      };

      await updateDoc(docRef, updateData);
      
      // Return updated client
      return await this.getClient(clientId);
    } catch (error) {
      console.error('Error updating client:', error);
      throw new Error('Failed to update client');
    }
  }

  // Delete a client
  async deleteClient(clientId) {
    try {
      const docRef = doc(db, this.collectionName, clientId);
      await deleteDoc(docRef);
      return true;
    } catch (error) {
      console.error('Error deleting client:', error);
      throw new Error('Failed to delete client');
    }
  }

  // Soft delete (deactivate) a client
  async deactivateClient(clientId) {
    try {
      const docRef = doc(db, this.collectionName, clientId);
      await updateDoc(docRef, {
        isActive: false,
        updatedAt: serverTimestamp()
      });
      return true;
    } catch (error) {
      console.error('Error deactivating client:', error);
      throw new Error('Failed to deactivate client');
    }
  }

  // Activate a client
  async activateClient(clientId) {
    try {
      const docRef = doc(db, this.collectionName, clientId);
      await updateDoc(docRef, {
        isActive: true,
        updatedAt: serverTimestamp()
      });
      return true;
    } catch (error) {
      console.error('Error activating client:', error);
      throw new Error('Failed to activate client');
    }
  }

  // CSV Import functionality
  async parseCSV(file) {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header) => {
          // Normalize header names to match our data structure
          const headerMap = {
            'name': 'name',
            'full name': 'name',
            'first name': 'firstName',
            'last name': 'lastName',
            'email': 'email',
            'email address': 'email',
            'phone': 'phone',
            'phone number': 'phone',
            'date of birth': 'dateOfBirth',
            'dob': 'dateOfBirth',
            'goals': 'goals',
            'fitness goals': 'goals',
            'medical conditions': 'medicalConditions',
            'health conditions': 'medicalConditions',
            'emergency contact name': 'emergencyContactName',
            'emergency contact phone': 'emergencyContactPhone',
            'emergency contact relationship': 'emergencyContactRelationship',
            'active': 'isActive',
            'status': 'status'
          };
          
          const normalizedHeader = header.toLowerCase().trim();
          return headerMap[normalizedHeader] || header;
        },
        complete: (results) => {
          if (results.errors.length > 0) {
            reject(new Error(`CSV parsing error: ${results.errors[0].message}`));
          } else {
            resolve(results.data);
          }
        },
        error: (error) => {
          reject(new Error(`CSV parsing failed: ${error.message}`));
        }
      });
    });
  }

  // Validate CSV data before import
  validateCSVData(data) {
    const errors = [];
    const validatedData = [];
    
    data.forEach((row, index) => {
      const rowErrors = [];
      const cleanRow = {};
      
      // Required fields validation
      if (!row.name && (!row.firstName || !row.lastName)) {
        rowErrors.push('Name is required');
      } else {
        cleanRow.name = row.name || `${row.firstName} ${row.lastName}`.trim();
      }
      
      if (!row.email) {
        rowErrors.push('Email is required');
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
        rowErrors.push('Invalid email format');
      } else {
        cleanRow.email = row.email.toLowerCase().trim();
      }
      
      // Optional fields with validation
      if (row.phone) {
        cleanRow.phone = row.phone.trim();
      }
      
      if (row.dateOfBirth) {
        const date = new Date(row.dateOfBirth);
        if (isNaN(date.getTime())) {
          rowErrors.push('Invalid date of birth format');
        } else {
          cleanRow.dateOfBirth = date.toISOString().split('T')[0];
        }
      }
      
      // Handle goals (can be comma-separated)
      if (row.goals) {
        cleanRow.goals = row.goals.split(',').map(goal => goal.trim()).filter(goal => goal);
      }
      
      // Handle medical conditions (can be comma-separated)
      if (row.medicalConditions) {
        cleanRow.medicalConditions = row.medicalConditions.split(',').map(condition => condition.trim()).filter(condition => condition);
      }
      
      // Handle emergency contact
      if (row.emergencyContactName || row.emergencyContactPhone || row.emergencyContactRelationship) {
        cleanRow.emergencyContact = {
          name: row.emergencyContactName || '',
          phone: row.emergencyContactPhone || '',
          relationship: row.emergencyContactRelationship || ''
        };
      }
      
      // Handle active status
      if (row.isActive !== undefined) {
        cleanRow.isActive = row.isActive === 'true' || row.isActive === true || row.isActive === 1;
      } else if (row.status) {
        cleanRow.isActive = row.status.toLowerCase() === 'active';
      } else {
        cleanRow.isActive = true; // Default to active
      }
      
      if (rowErrors.length > 0) {
        errors.push({
          row: index + 1,
          data: row,
          errors: rowErrors
        });
      } else {
        validatedData.push(cleanRow);
      }
    });
    
    return {
      validData: validatedData,
      errors: errors,
      isValid: errors.length === 0
    };
  }

  // Import clients from CSV with batch operations
  async importClients(validatedData, trainerId, options = {}) {
    const {
      onProgress = () => {},
      handleDuplicates = 'skip', // 'skip', 'update', 'create'
      batchSize = 10
    } = options;

    try {
      const results = {
        success: 0,
        skipped: 0,
        errors: 0,
        details: []
      };

      // Process in batches
      for (let i = 0; i < validatedData.length; i += batchSize) {
        const batch = validatedData.slice(i, i + batchSize);
        const batchResults = await this.processBatch(batch, trainerId, handleDuplicates);
        
        results.success += batchResults.success;
        results.skipped += batchResults.skipped;
        results.errors += batchResults.errors;
        results.details.push(...batchResults.details);
        
        // Report progress
        onProgress({
          processed: Math.min(i + batchSize, validatedData.length),
          total: validatedData.length,
          percentage: Math.round((Math.min(i + batchSize, validatedData.length) / validatedData.length) * 100)
        });
      }

      return results;
    } catch (error) {
      console.error('Error importing clients:', error);
      throw new Error('Failed to import clients');
    }
  }

  // Process a batch of clients
  async processBatch(batch, trainerId, handleDuplicates) {
    const results = {
      success: 0,
      skipped: 0,
      errors: 0,
      details: []
    };

    const batchOperation = writeBatch(db);
    let batchHasOperations = false;

    for (const clientData of batch) {
      try {
        // Check for existing client by email
        const existingClient = await this.findClientByEmail(clientData.email, trainerId);
        
        if (existingClient) {
          if (handleDuplicates === 'skip') {
            results.skipped++;
            results.details.push({
              email: clientData.email,
              status: 'skipped',
              reason: 'Client already exists'
            });
            continue;
          } else if (handleDuplicates === 'update') {
            // Update existing client
            const docRef = doc(db, this.collectionName, existingClient.id);
            batchOperation.update(docRef, {
              ...clientData,
              updatedAt: serverTimestamp()
            });
            batchHasOperations = true;
            results.success++;
            results.details.push({
              email: clientData.email,
              status: 'updated',
              reason: 'Client updated successfully'
            });
          } else {
            // Create new client (duplicate emails allowed)
            const newClientRef = doc(collection(db, this.collectionName));
            batchOperation.set(newClientRef, {
              ...clientData,
              role: 'client',
              trainerId,
              isActive: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
            batchHasOperations = true;
            results.success++;
            results.details.push({
              email: clientData.email,
              status: 'created',
              reason: 'New client created'
            });
          }
        } else {
          // Create new client
          const newClientRef = doc(collection(db, this.collectionName));
          batchOperation.set(newClientRef, {
            ...clientData,
            role: 'client',
            trainerId,
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          batchHasOperations = true;
          results.success++;
          results.details.push({
            email: clientData.email,
            status: 'created',
            reason: 'New client created'
          });
        }
      } catch (error) {
        results.errors++;
        results.details.push({
          email: clientData.email,
          status: 'error',
          reason: error.message
        });
      }
    }

    // Commit the batch if there are operations
    if (batchHasOperations) {
      await batchOperation.commit();
    }

    return results;
  }

  // Find client by email
  async findClientByEmail(email, trainerId) {
    try {
      const q = query(
        collection(db, this.collectionName),
        where('email', '==', email),
        where('trainerId', '==', trainerId),
        where('role', '==', 'client')
      );
      
      const snapshot = await getDocs(q);
      
      if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        return {
          id: doc.id,
          ...doc.data()
        };
      }
      
      return null;
    } catch (error) {
      console.error('Error finding client by email:', error);
      return null;
    }
  }

  // CSV Export functionality
  async exportClients(trainerId, options = {}) {
    try {
      const {
        selectedFields = ['name', 'email', 'phone', 'dateOfBirth', 'goals', 'medicalConditions', 'isActive'],
        includeHeaders = true,
        delimiter = ',',
        filename = `clients_export_${new Date().toISOString().split('T')[0]}.csv`
      } = options;

      // Get all clients for the trainer
      const { clients } = await this.getClients(trainerId, { limit: null });
      
      // Transform data for CSV export
      const csvData = clients.map(client => {
        const exportRow = {};
        
        selectedFields.forEach(field => {
          switch (field) {
            case 'name':
              exportRow['Name'] = client.name || '';
              break;
            case 'email':
              exportRow['Email'] = client.email || '';
              break;
            case 'phone':
              exportRow['Phone'] = client.phone || '';
              break;
            case 'dateOfBirth':
              exportRow['Date of Birth'] = client.dateOfBirth || '';
              break;
            case 'goals':
              exportRow['Goals'] = Array.isArray(client.goals) ? client.goals.join(', ') : '';
              break;
            case 'medicalConditions':
              exportRow['Medical Conditions'] = Array.isArray(client.medicalConditions) ? client.medicalConditions.join(', ') : '';
              break;
            case 'isActive':
              exportRow['Status'] = client.isActive ? 'Active' : 'Inactive';
              break;
            case 'emergencyContact':
              if (client.emergencyContact) {
                exportRow['Emergency Contact Name'] = client.emergencyContact.name || '';
                exportRow['Emergency Contact Phone'] = client.emergencyContact.phone || '';
                exportRow['Emergency Contact Relationship'] = client.emergencyContact.relationship || '';
              }
              break;
            case 'createdAt':
              exportRow['Created At'] = client.createdAt ? new Date(client.createdAt.seconds * 1000).toISOString().split('T')[0] : '';
              break;
            default:
              exportRow[field] = client[field] || '';
          }
        });
        
        return exportRow;
      });

      // Generate CSV string
      const csv = Papa.unparse(csvData, {
        delimiter,
        header: includeHeaders
      });

      // Create and download file
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      
      if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }

      return {
        success: true,
        filename,
        recordCount: csvData.length
      };
    } catch (error) {
      console.error('Error exporting clients:', error);
      throw new Error('Failed to export clients');
    }
  }

  // Get export statistics
  async getExportStats(trainerId) {
    try {
      const { clients } = await this.getClients(trainerId, { limit: null });
      
      return {
        totalClients: clients.length,
        activeClients: clients.filter(client => client.isActive).length,
        inactiveClients: clients.filter(client => !client.isActive).length,
        withEmergencyContacts: clients.filter(client => client.emergencyContact?.name).length,
        withGoals: clients.filter(client => client.goals?.length > 0).length,
        withMedicalConditions: clients.filter(client => client.medicalConditions?.length > 0).length
      };
    } catch (error) {
      console.error('Error getting export stats:', error);
      throw new Error('Failed to get export statistics');
    }
  }
}

export default new ClientService(); 